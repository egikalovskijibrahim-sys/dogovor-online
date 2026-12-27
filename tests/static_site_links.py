"""Verify internal navigation targets in every static HTML page, without a browser or network."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit,unquote,urljoin
OUT=Path('out')
BASE='/dogovor-online'
class Page(HTMLParser):
    def __init__(self):
        super().__init__();self.links=[];self.ids=set()
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='a' and a.get('href'):self.links.append(a['href'])
        if a.get('id'):self.ids.add(a['id'])
pages={}
for file in OUT.rglob('index.html'):
    relative=file.parent.relative_to(OUT)
    url=BASE+'/' if relative==Path('.') else BASE+'/'+relative.as_posix()+'/'
    parser=Page();parser.feed(file.read_text());pages[url]=parser
assert len(pages)>=117
checked=0;missing=[]
for url,page in pages.items():
    for href in page.links:
        target=urlsplit(urljoin(url,href))
        if target.scheme or target.netloc:continue
        path=unquote(target.path)
        if not path.startswith(BASE+'/'):missing.append((url,href,'outside base path'));continue
        if path not in pages and path.rstrip('/')+'/' not in pages:
            if not (OUT/path.removeprefix(BASE+'/')).is_file():missing.append((url,href,'missing target'))
        elif target.fragment in ('how','faq'):
            actual=pages.get(path) or pages.get(path.rstrip('/')+'/')
            if target.fragment not in actual.ids:missing.append((url,href,'missing anchor'))
        checked+=1
assert not missing,missing[:25]
print(f'PASS: {len(pages)} static pages, {checked} internal links and home anchors')
