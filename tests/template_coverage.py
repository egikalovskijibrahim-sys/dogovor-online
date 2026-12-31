"""Validate the statically generated editor on every catalog route."""
from pathlib import Path
from html.parser import HTMLParser
from collections import Counter

class EditorPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.question_ids = []
        self.classes = set()
        self.buttons = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.classes.update(a.get('class','').split())
        if 'id' in a:
            self.ids.append(a['id'])
            if a['id'].startswith('choice_'): self.question_ids.append(a['id'])
        if tag=='button': self.buttons.append(a)

pages=sorted(Path('out/templates').glob('*/index.html'))
assert len(pages)==817, f'Expected 817 editor routes (810 public + 7 legacy); got {len(pages)}'
counts=[]
for path in pages:
    page=EditorPage();page.feed(path.read_text())
    assert {'contract-paper','contract-toolbar','contract-sidebar','contract-bottom-bar','contract-progress','contract-download','contract-help'}.issubset(page.classes),path
    assert len(page.question_ids)>=2,(path,len(page.question_ids))
    assert len(page.question_ids)==len(set(page.question_ids)),path
    assert all(x in page.ids for x in ['status1','status2','city','date','contract-requisites']),path
    assert 'builder-steps' not in page.classes,path
    counts.append(len(page.question_ids))
print(f'PASS: {len(pages)} template pages; {min(counts)}–{max(counts)} interactive questions per initial document; common editor and tools.')
