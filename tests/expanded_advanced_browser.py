"""Browser acceptance of optional expanded settings and dependent draft annex.
Uses synthetic data only; not a legal-content or external-service comparison.
"""
import os, zipfile, re
from pathlib import Path
import fitz
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'expanded-advanced'
OUT.mkdir(parents=True,exist_ok=True)
(OUT/'separate').mkdir(exist_ok=True)
APPENDIX='Приложение — проект акта приёма-передачи имущества'
MARKER='Проверочная доставка по адресу Северный проезд'
def choose(page,question,answer):
    page.locator('#choice_'+question).get_by_text(answer,exact=True).click()
def progress(page):
    indicator=page.locator('.contract-progress-top b')
    value=indicator.inner_text()
    if value!='100%':
        questions=page.locator('.contract-question:not(.party-question)').evaluate_all("(els)=>els.map(e=>({id:e.id,answered:e.classList.contains('answered'),text:e.innerText.slice(0,140)}))")
        fields=page.locator('.contract-field').evaluate_all("(els)=>els.filter(e=>!e.querySelector('input,textarea,select')?.value).map(e=>({id:e.id,label:e.getAttribute('aria-label')||e.innerText.slice(0,100)}))")
        invalid=page.locator('.contract-field.invalid').evaluate_all("(els)=>els.map(e=>({id:e.id,text:e.innerText.slice(0,120)}))")
        raise AssertionError(f"Expected 100% readiness, got {value}; questions={questions}; blank_fields={fields}; invalid={invalid}")
def fill(page):
    for f in page.locator('.contract-paper .contract-field input, .contract-paper .contract-field textarea, .contract-paper .contract-field select').all():
        if not f.is_visible() or not f.is_enabled() or f.input_value(): continue
        if f.evaluate('(el)=>el.tagName')=='SELECT': f.select_option(index=1)
        elif f.get_attribute('type')=='date': f.fill('2026-12-30')
        elif f.get_attribute('inputmode') in ('decimal','numeric'): f.fill('2')
        else: f.fill('Проверочные сведения')
def export(page,button,path):
    with page.expect_download(timeout=30000) as event: button.click()
    event.value.save_as(path)
    assert path.stat().st_size>1000
def content(path):
    if path.suffix=='.pdf':
        with fitz.open(path) as pdf: return ' '.join(' '.join(re.sub(r'(?m)^\s*\d+\s*/\s*\d+\s*$','',p.get_text()).split()) for p in pdf)
    with zipfile.ZipFile(path) as word:
        xml=ET.fromstring(word.read('word/document.xml'))
        return ' '.join(' '.join(xml.itertext()).split())

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
    if os.getenv('BLOCK_CLOUD_API')=='1':
        page.route('https://*.supabase.co/**',lambda route: route.abort())
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(BASE+'/templates/doc-sale-laptop/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    for side in (1,2):
        page.locator('#status'+str(side)).get_by_text('Физическое лицо',exact=True).click()
        page.locator('#party'+str(side)).fill('Тестовая сторона '+str(side))
    for _ in range(25):
        pending=page.locator('.contract-question:not(.party-question):not(.answered)')
        if not pending.count(): break
        pending.first.locator('label.contract-option').first.click()
    else: raise AssertionError('Unresolved base questions')
    fill(page);progress(page)
    assert page.locator('#choice_exp_adv_delivery').count()==0
    extended=page.get_by_role('button',name='Доп. настройки',exact=True)
    extended.click()
    expect(page.locator('#choice_exp_adv_delivery')).to_be_visible()
    progress(page) # opening optional settings must not invalidate an old draft
    choose(page,'exp_adv_delivery','Продавец организует доставку')
    page.locator('#exp_adv_delivery_terms').fill(MARKER)
    choose(page,'exp_adv_acceptance_annex','Сформировать проект акта')
    progress(page)
    expect(page.get_by_role('button',name=APPENDIX+' — Word',exact=True)).to_be_visible()
    extended.click()
    expect(page.locator('#choice_exp_adv_delivery')).to_be_visible() # chosen settings retained
    progress(page)
    page.get_by_role('button',name='Предпросмотр',exact=True).click()
    preview=page.locator('.contract-final')
    expect(preview).to_contain_text(MARKER)
    expect(preview).to_contain_text('проект акта')
    expect(preview).to_contain_text('не подтверждает передачу или приёмку')
    for ext,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        export(page,page.locator('.contract-download').get_by_role('button',name=label,exact=True),OUT/('combined.'+ext))
        export(page,page.get_by_role('button',name=APPENDIX+' — '+('Word' if ext=='docx' else 'PDF'),exact=True),OUT/'separate'/('act.'+ext))
        assert MARKER in content(OUT/('combined.'+ext))
        assert 'не подтверждает передачу или приёмку' in content(OUT/'separate'/('act.'+ext))
    page.get_by_role('button',name='Редактировать',exact=True).click()
    choose(page,'exp_acceptance','Иной согласованный документ')
    fill(page);progress(page)
    assert page.locator('#choice_exp_adv_acceptance_annex').count()==0
    assert page.get_by_role('button',name=APPENDIX+' — Word',exact=True).count()==0
    choose(page,'exp_adv_delivery','Покупатель забирает имущество')
    assert page.locator('#exp_adv_delivery_terms').count()==0
    progress(page)
    page.get_by_role('button',name='Предпросмотр',exact=True).click()
    expect(preview).not_to_contain_text(MARKER)
    expect(preview).not_to_contain_text('проект акта')
    page.get_by_role('button',name='Редактировать',exact=True).click()
    page.reload(wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    # A normal constructor visit (including reload without ?document=) starts fresh.
    expect(page.locator('.contract-progress-top b')).to_have_text('0%')
    assert page.locator('.contract-question:not(.party-question).answered').count()==0
    assert page.locator('#party1').input_value()==''
    assert page.locator('#party2').input_value()==''
    assert page.locator('#exp_adv_delivery_terms').count()==0
    assert page.locator('#choice_exp_adv_acceptance_annex').count()==0
    assert not errors,errors
    browser.close()
print('PASS: expanded optional settings, retained selection, separate/combined annex Word and PDF, hidden stale values, reload')
