"""Browser-level acceptance tests for the document-first editor.
Run against a local static build or deployed site: BASE_URL=https://... python tests/editor_flow.py.
Requires Python Playwright and Chromium.
"""
import os, re, zipfile, json
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'));OUT.mkdir(parents=True,exist_ok=True)
def choose(page,id,label):
    page.locator('#choice_'+id+' label.contract-option').filter(has=page.locator('input[value='+json.dumps(label,ensure_ascii=False)+']')).click()
def party(page,i,name,status='Физическое лицо'):
    page.locator('#status'+str(i)).get_by_text(status,exact=True).click()
    page.locator('#party'+str(i)).fill(name)
def fill_visible_fields(page):
    for field in page.locator('.contract-paper .contract-field input, .contract-paper .contract-field textarea, .contract-paper .contract-field select, .contract-paper .contract-table-editor input').all():
        if not field.is_visible() or not field.is_enabled() or field.input_value(): continue
        tag=field.evaluate('(el)=>el.tagName')
        if tag=='SELECT':
            field.select_option(index=1)
        elif field.get_attribute('inputmode') in ('decimal','numeric'): field.fill('2')
        elif field.get_attribute('type')=='date': field.fill('2026-12-27')
        else: field.fill('Согласованные сведения')
def select_all_questions(page):
    for _ in range(100):
        unresolved=page.locator('.contract-question:not(.party-question):not(.answered)')
        if not unresolved.count(): return
        card=unresolved.first
        # Prefer omission where supported to check that it is not exported.
        omit=card.get_by_text('Не включать условие',exact=True)
        if omit.count(): omit.click()
        else: card.locator('label.contract-option').first.click()
    raise AssertionError('Too many/unresolved conditions')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
    # Vehicle sale has an independent document scenario rather than generic asset fields.
    page.goto(BASE+'/templates/kuplya-prodazha-avto/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    for id,value in [('vehicle_model','Тест авто'),('vin','XTEST123456789012'),('pts','Тест ПТС 123'),('sts','Тест СТС 456'),('price','850000')]:
        page.locator('#'+id).fill(value)
    choose(page,'mileage','Указать')
    page.locator('#mileage_km').fill('12345')
    choose(page,'mileage','Не включать условие')
    assert page.locator('#mileage_km').count()==0
    choose(page,'vehicle_condition','Имеются')
    page.locator('#vehicle_defects').fill('Царапина тест')
    choose(page,'payment','Частичная предоплата')
    page.locator('#structured_advance_amount').fill('100000')
    page.locator('#structured_advance_date').fill('2026-12-27')
    choose(page,'vehicle_balance_due','В течение срока')
    page.locator('#structured_balance_amount').fill('750000')
    page.locator('#structured_balance_days').fill('5')
    page.locator('#structured_balance_unit').select_option('рабочих дней')
    page.locator('#structured_balance_event').select_option('подписания документа о приёмке')
    choose(page,'payment','После исполнения')
    assert page.locator('#structured_advance_amount').count()==0 and page.locator('#structured_balance_unit').count()==0
    page.locator('#city').fill('Казань')
    page.locator('#date').fill('2026-12-27')
    party(page,1,'Продавец Тест');party(page,2,'Покупатель Тест')
    select_all_questions(page);fill_visible_fields(page)
    assert page.locator('.contract-progress-top b').inner_text()=='100%'
    page.get_by_role('button',name='Предпросмотр').click()
    final=page.locator('.contract-final')
    assert final.is_visible()
    output=final.inner_text()
    assert 'XTEST123456789012' in output and 'Тест ПТС 123' in output and 'Царапина тест' in output and '850000' in output
    assert '12345 км' not in output and 'Предоплата составляет 100000' not in output
    assert '1. Предмет договора' in output and '2. Порядок передачи автомобиля' in output
    assert '1.1.2. Идентификационный номер (VIN): XTEST123456789012' in output
    assert 'Продавец Тест, физическое лицо, далее — «Продавец»' in output
    assert 'Покупатель Тест, физическое лицо, далее — «Покупатель»' in output
    assert 'Должность:' not in output
    with page.expect_download(timeout=30000) as event:
        page.locator('.contract-download').get_by_role('button',name='Word (DOCX)',exact=True).click()
    file=OUT/'vehicle-sale.docx';event.value.save_as(file)
    xml=zipfile.ZipFile(file).read('word/document.xml').decode()
    assert 'XTEST123456789012' in xml and 'Царапина тест' in xml
    assert '100000 до передачи' not in xml and '12345 км' not in xml
    assert 'Должность:' not in xml and 'ФИО: __________________' not in xml
    assert 'Times New Roman' in xml and 'w:sz w:val="28"' in xml
    assert 'w:line="360"' in xml and 'w:firstLine="709"' in xml
    assert 'w:left="1701"' in xml and 'w:right="850"' in xml
    assert '1.1.2. Идентификационный номер (VIN)' in xml
    with page.expect_download(timeout=30000) as event:
        page.locator('.contract-download').get_by_role('button',name='PDF',exact=True).click()
    file=OUT/'vehicle-sale.pdf';event.value.save_as(file)
    assert file.read_bytes().startswith(b'%PDF') and file.stat().st_size>1000
    # Confirm that an annex is a separate usable project and can be downloaded as both formats.
    page.get_by_role('button',name='Редактировать',exact=True).click()
    choose(page,'acceptance','По подробному акту')
    page.locator('#vehicle_act_place').fill('Тестовое место передачи')
    page.locator('#vehicle_act_notes').fill('Тестовая комплектность')
    select_all_questions(page);fill_visible_fields(page)
    assert page.locator('.contract-progress-top b').inner_text()=='100%'
    page.get_by_role('button',name='Предпросмотр').click()
    assert 'Тестовое место передачи' in page.locator('.contract-final').inner_text()
    for fmt in ('docx','pdf'):
        with page.expect_download(timeout=30000) as event:
            page.locator('.contract-attachments').get_by_role('button',name=re.compile(r'проект акта приёма-передачи — '+('Word' if fmt=='docx' else 'PDF'))).click()
        file=OUT/('vehicle-annex.'+fmt);event.value.save_as(file)
        if fmt=='docx':
            xml=zipfile.ZipFile(file).read('word/document.xml').decode()
            assert 'Тестовое место передачи' in xml and 'XTEST123456789012' in xml
        else: assert file.read_bytes().startswith(b'%PDF') and file.stat().st_size>1000
    print('PASS vehicle PDF and Word')
    browser.close()
