"""Compare active and stale field markers inside the actual Word/PDF files."""
import json, os, re, zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
import fitz
root=Path(os.environ['EXPORT_DIR'])
manifest=json.loads((root/'manifest.json').read_text())
assert len(manifest)==300
def normalize(text): return re.sub(r'\s+', ' ', text).strip()
for slug, expected in manifest.items():
    with zipfile.ZipFile(root/(slug+'.docx')) as word:
        xml=ET.fromstring(word.read('word/document.xml'))
        doc=normalize(' '.join(n.text or '' for n in xml.iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t')))
    with fitz.open(root/(slug+'.pdf')) as pdf:
        pdf_text=normalize(' '.join(re.sub(r'(?m)^\s*\d+\s*/\s*\d+\s*$', '', p.get_text()) for p in pdf))
    for kind,text in [('DOCX',doc),('PDF',pdf_text)]:
        for marker in expected['used']:
            assert marker in text, (slug, kind, 'missing value', marker)
        for marker in expected['stale']:
            assert marker not in text, (slug, kind, 'stale value', marker)
        assert ('Приложение — проект акта' in text)==expected['annex'], (slug,kind,'unexpected/missing appendix')
        if expected['custom']:
            assert expected['custom'] in text, (slug,kind,'missing custom clause')
        else:
            assert 'Стороны согласовали контрольное дополнительное условие.' not in text
            assert 'Дополнительные положения' not in text, (slug,kind,'omitted section exported')
print('PASS: active/stale values and custom/omitted clauses in all 600 files')
