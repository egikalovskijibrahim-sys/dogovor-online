"""Inspect actual DOCX/PDF exports produced by the all-contracts browser test.

Synthetic scenario only: format and content-preservation regressions, not legal
validation and not equivalence to any external contract system.
"""
import os
import re
import zipfile
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET
import fitz

ROOT = Path(os.getenv('EXPORT_DIR', '/tmp/dogovor-editor-test/all-contracts'))
EXPECTED = int(os.getenv('EXPORT_COUNT', '410'))
NS = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
W = '{' + NS['w'] + '}'
headings = ('РЕКВИЗИТЫ И ПОДПИСИ СТОРОН','РЕКВИЗИТЫ И ПОДПИСЬ ЗАЯВИТЕЛЯ','РЕКВИЗИТЫ И ПОДПИСЬ ПОЛУЧАТЕЛЯ','РЕКВИЗИТЫ И ПОДПИСЬ ДОВЕРИТЕЛЯ')

def word_text(el):
    return ''.join(t.text or '' for t in el.findall('.//w:t', NS))

def rubles(text):
    return len(re.findall(r'(?<!\w)руб\.', text, re.I))

def content_text(text):
    # Ignore page numbering and different lengths of signature blanks.
    text = re.sub(r'(?m)^\s*\d+\s*/\s*\d+\s*$', '', text)
    return re.sub(r'_+', ' ', text).casefold()

def content_tokens(text, expected=None):
    # A narrow PDF table cell can wrap an unbroken identifier over two
    # lines without inserting a hyphen. Only reconcile actual adjacent
    # line fragments when both fragments are surplus and the joined token
    # is missing from the Word token count. Never ignore extra/missing text.
    text = content_text(text)
    actual = Counter(re.findall(r'\w+|₽', text))
    if expected is None or actual == expected:
        return actual
    for match in re.finditer(r'(?=(\b\w+)[ \t]*\n[ \t]*(\w+))', text):
        left, right = match.groups()
        joined = left + right
        fragments = Counter((left, right))
        if actual[joined] < expected[joined] and all(
            actual[token] - expected[token] >= n for token,n in fragments.items()
        ):
            actual.subtract(fragments)
            actual[joined] += 1
    return +actual

def test_wrap_comparison():
    w=content_tokens('Сведения installment_detail_rows')
    assert content_tokens('Сведения install\nment_detail_rows',w)==w
    assert content_tokens('Сведения\ninstall\nment_detail_rows',w)==w
    assert content_tokens('Сведения install\nother_detail_rows',w)!=w
    assert content_tokens('Сведения install\nment_detail_rows лишнее',w)!=w
    assert content_tokens('Сведения install\nABC\nment_detail_rows',w)!=w

def check_pair(file):
    with zipfile.ZipFile(file) as archive:
        assert archive.testzip() is None
        word = ET.fromstring(archive.read('word/document.xml'))
    full_word = '\n'.join(word_text(p) for p in word.findall('.//w:p', NS))
    # Numbered body clauses must belong to the surrounding main section.
    # Annexes and table content are intentionally excluded from this check.
    main_section=0
    for paragraph in word.findall('./w:body/w:p', NS):
        value=word_text(paragraph).strip()
        if value in headings:break
        clause=re.match(r'^(\d+)\.(\d+)(?:\.\d+)*\.\s',value)
        if clause:
            assert int(clause.group(1))==main_section,(file.name,main_section,value[:100])
        else:
            section=re.match(r'^(\d+)\.\s',value)
            if section:main_section=int(section.group(1))
    assert {f.get(W+'ascii') for f in word.findall('.//w:rFonts', NS)} == {'Times New Roman'}
    body_nodes=list(word.find('w:body', NS))
    assert len(body_nodes)>1 and body_nodes[1].tag==W+'tbl', 'DOCX date/city line must use a two-column row'
    meta_cells=body_nodes[1].findall('./w:tr/w:tc', NS)
    assert len(meta_cells)==2 and word_text(meta_cells[0]).strip() and 'г.' in word_text(meta_cells[1]), 'DOCX date/city row is incomplete'
    right_alignment=meta_cells[1].find('.//w:pPr/w:jc', NS)
    assert right_alignment is not None and right_alignment.get(W+'val')=='right', 'DOCX city must be right aligned'
    assert all(word.find('.//w:pgMar', NS).get(W+key) == val
               for key,val in [('left','1701'),('right','850'),('top','1134'),('bottom','1134')])
    assert all(word.find('.//w:pgSz', NS).get(W+key) == val
               for key,val in [('w','11906'),('h','16838')])
    assert any(
        p.find('./w:pPr/w:ind[@w:firstLine="709"]', NS) is not None
        and p.find('./w:pPr/w:spacing[@w:line="360"]', NS) is not None
        and p.find('.//w:sz[@w:val="28"]', NS) is not None
        for p in word.findall('.//w:p', NS))
    body = list(word.find('w:body', NS))
    signature_indices = [i for i,node in enumerate(body) if word_text(node) in headings]
    assert signature_indices
    expected_signatures=[]
    for i in signature_indices:
        table = body[i+1]
        assert table.tag == W+'tbl'
        assert table.find('.//w:trPr/w:cantSplit', NS) is not None
        assert not re.search(r'Должность\s*:', word_text(table), re.I)
        expected_signatures.append(word_text(table).count('Подпись:'))
    with fitz.open(file.with_suffix('.pdf')) as pdf:
        texts = [p.get_text() for p in pdf]
        if file.stem.startswith('boundary-') and 'Проверочное приложение выдачи' in full_word:
            assert any('Проверочное приложение выдачи' in ' '.join(t.split()) and 'Назначение' in t for t in texts), 'short table row split across pages'
        assert all(t.strip() for t in texts)
        metadata_spans=[]
        for block in pdf[0].get_text('dict')['blocks']:
            for line in block.get('lines',[]):
                for span in line.get('spans',[]):
                    if span['text'].strip() and span['bbox'][1]<120:
                        metadata_spans.append(span)
        left_date=[span for span in metadata_spans if span['bbox'][0]<=90]
        right_city=[span for span in metadata_spans if 'г.' in span['text'] and span['bbox'][2]>=pdf[0].rect.width-48]
        assert left_date and right_city, 'PDF date/city metadata line missing'
        assert any(abs(left['bbox'][1]-right['bbox'][1])<=2 for left in left_date for right in right_city), 'PDF date and city must share one baseline with opposite alignment'
        pdf_text = '\n'.join(texts)
        assert '₽' not in full_word and '₽' not in pdf_text
        assert 'руб..' not in full_word and 'руб..' not in pdf_text
        # The bundled typeface lacks the ruble glyph; both formats must express the currency.
        assert rubles(full_word) == rubles(pdf_text), (rubles(full_word),rubles(pdf_text))
        word_tokens = content_tokens(full_word)
        pdf_tokens = content_tokens(pdf_text, word_tokens)
        assert word_tokens == pdf_tokens, ('Content differs', dict(word_tokens - pdf_tokens), dict(pdf_tokens - word_tokens))
        assert all(abs(p.rect.width-595.28)<1 and abs(p.rect.height-841.89)<1 for p in pdf)
        # The normal-length synthetic signature block must stay on one page.
        sig_pages = [t for t in texts if any(h in t for h in headings)]
        assert len(sig_pages)==len(expected_signatures) and all(t.count('Подпись:') >= n > 0 for t,n in zip(sig_pages,expected_signatures)), 'split signature block'
        for p in pdf:
            for b in p.get_text('dict')['blocks']:
                for l in b.get('lines',[]):
                    for s in l['spans']:
                        txt = s['text'].strip()
                        if not txt or re.fullmatch(r'\d+ / \d+', txt):
                            continue
                        x0,y0,x1,y1 = s['bbox']
                        assert x0 >= 85.04-3 and y0 >= 56.69-3 and x1 <= p.rect.width-42.52+3 and y1 <= p.rect.height-56.69+3, (p.number+1,txt,s['bbox'])
                        assert 'LiberationSerif' in s['font']
        assert not re.search(r'\[\[(?:field|choice):',full_word+'\n'+pdf_text)
        return len(pdf)

def main():
    test_wrap_comparison()
    files=sorted(ROOT.glob('*.docx'))
    assert len(files)==EXPECTED and len(list(ROOT.glob('*.pdf')))==EXPECTED
    failures=[];pages=0
    for file in files:
        try:
            pages += check_pair(file)
        except Exception as e:
            failures.append((file.stem,repr(e)))
            print('FAIL export quality',file.stem,repr(e),flush=True)
    print(f'Export quality: {len(files)-len(failures)}/{len(files)} pairs; {pages} PDF pages checked')
    assert not failures, failures

if __name__=='__main__':
    main()
