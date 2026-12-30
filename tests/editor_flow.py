"""Browser-level acceptance tests for the document-first editor.
Run against a local static build or deployed site: BASE_URL=https://... python tests/editor_flow.py.
Requires Python Playwright and Chromium.
"""
import os, re, zipfile, json
import fitz
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'));OUT.mkdir(parents=True,exist_ok=True)
def choose(page,id,label):
    card=page.locator('#choice_'+id);option=card.locator('label.contract-option').filter(has=page.locator('input[value='+json.dumps(label,ensure_ascii=False)+']'))
    if not option.is_visible() and card.locator('.contract-more-options').count():card.locator('.contract-more-options').click()
    extended=page.get_by_role('button',name='Доп. настройки',exact=True)
    if not option.is_visible() and extended.count() and extended.get_attribute('aria-pressed')=='false':extended.click()
    option.click()
def party(page,i,name,status='Физическое лицо'):
    page.locator('#status'+str(i)+' label.contract-option').filter(has=page.locator('input[value='+json.dumps(status,ensure_ascii=False)+']')).click()
    page.locator('#party'+str(i)).fill(name)
def assert_party_status_order(page, mobile=False):
    options=page.locator('#status1 .party-status-options-three .contract-option')
    assert options.count()==3
    assert options.locator('.party-status-label').all_inner_texts()==[
        'Физическое лицо','Индивидуальный предприниматель','Юридическое лицо']
    boxes=[option.bounding_box() for option in options.all()]
    assert all(box and box['width']>0 and box['height']>0 for box in boxes)
    axis='y' if mobile else 'x'
    assert boxes[0][axis]<boxes[1][axis]<boxes[2][axis], boxes
    middle=options.nth(1)
    assert middle.get_by_text('Индивидуальный предприниматель',exact=True).is_visible()
    middle.click()
    assert middle.locator('input[type=radio]').is_checked()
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
    errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
    page.goto(BASE+'/templates/okazanie-uslug/',wait_until='networkidle')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    assert page.locator('.contract-question').count()>15
    assert page.locator('.builder-steps').count()==0
    assert_party_status_order(page)
    # Theme switching changes presentation only; saved preference survives reload.
    assert page.locator('html').get_attribute('data-theme')=='light'
    progress_button=page.locator('.contract-progress .button').first
    assert progress_button.evaluate('(el)=>getComputedStyle(el).backgroundColor')=='rgb(200, 46, 60)'
    field=page.locator('#number')
    field.fill('123')
    page.wait_for_function("getComputedStyle(document.querySelector('#number')).backgroundColor === 'rgb(255, 255, 255)'")
    light_field=field.evaluate('(el)=>getComputedStyle(el).backgroundColor')
    page.get_by_role('button',name='Включить тёмную тему').click()
    assert page.locator('html').get_attribute('data-theme')=='dark'
    # White paper remains legible even when the surrounding workspace is dark.
    assert page.locator('.contract-paper').get_attribute('data-paper-theme')=='light'
    page.wait_for_function("(light)=>getComputedStyle(document.querySelector('#number')).backgroundColor===light",arg=light_field)
    assert page.locator('.contract-paper').evaluate('(el)=>getComputedStyle(el).backgroundColor')=='rgb(255, 255, 255)'
    page.screenshot(path=str(OUT/'editor-dark-light-paper.png'))
    page.get_by_role('button',name='Светлый лист',exact=True).click()
    page.wait_for_function("getComputedStyle(document.querySelector('#number')).backgroundColor === 'rgb(25, 45, 70)'")
    assert field.input_value()=='123'
    page.screenshot(path=str(OUT/'editor-dark.png'))
    page.reload(wait_until='networkidle')
    assert page.locator('.contract-paper').get_attribute('data-paper-theme')=='site'
    page.get_by_role('button',name='Светлый лист',exact=True).click()
    page.get_by_role('button',name='Включить светлую тему').click()
    assert page.locator('html').get_attribute('data-theme')=='light'
    field.fill('')
    page.screenshot(path=str(OUT/'editor-desktop.png'))
    page.get_by_role('button',name='Предпросмотр').click()
    assert page.locator('.invalid').count()>0
    page.locator('#number').fill('123');page.locator('#city').fill('Казань');page.locator('#date').fill('2026-12-27')
    party(page,1,'ООО Тест','Юридическое лицо')
    page.locator('#representative1').fill('Иванов Иван Иванович')
    # Cyrillic names should fit the inline field without manual horizontal scrolling.
    page.evaluate("document.fonts.ready")
    page.wait_for_function("""() => {
        const el = document.querySelector('#representative1');
        const style = getComputedStyle(el);
        const context = document.createElement('canvas').getContext('2d');
        context.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
        const space = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return space + 2 >= context.measureText(el.value).width;
    }""", timeout=5000)
    page.locator('#authority1').fill('Устава')
    party(page,2,'Петров Пётр Петрович','Самозанятый')
    page.locator('#subject').fill('Разработка дизайн-макета')
    choose(page,'service_frequency','Несколько этапов')
    page.locator('#service_stages').fill('Этап 1 — дизайн; этап 2 — макет')
    choose(page,'service_frequency','Регулярное обслуживание')
    assert page.locator('#service_stages').count()==0
    page.locator('#service_interval').fill('Еженедельно')
    choose(page,'service_price_kind','По времени работы')
    assert page.locator('#service_hour_rate').is_visible()
    assert page.locator('#price').count()==0
    page.locator('#service_hour_rate').fill('1500')
    choose(page,'service_price_kind','Фиксированная цена')
    assert page.locator('#service_hour_rate').count()==0
    page.locator('#price').fill('30000')
    choose(page,'service_acceptance_period','Установить срок')
    assert page.locator('#choice_service_silence').count()==1
    choose(page,'service_acceptance_period','Не устанавливать отдельный срок')
    assert page.locator('#choice_service_silence').count()==0
    choose(page,'third','Свой вариант')
    page.locator('#choice_third textarea').fill('Исполнитель работает самостоятельно.')
    choose(page,'payment','После исполнения')
    page.locator('#service_payment_when').fill('5 рабочих дней')
    select_all_questions(page)
    with page.expect_download(timeout=30000) as event:
        page.get_by_role('button',name='Word: заполнить на устройстве').click()
    blank=OUT/'service-blank.docx';event.value.save_as(blank)
    assert '________________' in zipfile.ZipFile(blank).read('word/document.xml').decode()
    fill_visible_fields(page)
    page.locator('#extra').fill('Согласовано два раунда правок.')
    page.get_by_role('button',name='Предпросмотр').click()
    final=page.locator('.contract-final')
    assert final.is_visible()
    output=final.inner_text()
    assert 'Разработка дизайн-макета' in output
    assert '30000' in output and 'Еженедельно' in output
    assert 'Исполнитель работает самостоятельно.' in output
    assert '1500' not in output and 'Этап 1' not in output and 'Не включать условие' not in output
    assert '[[field:' not in output and '[[choice:' not in output
    assert final.locator('input,textarea').count()==0
    page.screenshot(path=str(OUT/'editor-preview.png'))
    for fmt,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with page.expect_download(timeout=30000) as event:
            page.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
        file=OUT/('contract.'+fmt);event.value.save_as(file)
        assert file.stat().st_size>1000
        if fmt=='docx':
            xml=zipfile.ZipFile(file).read('word/document.xml').decode()
            assert 'Разработка дизайн-макета' in xml and 'Исполнитель работает самостоятельно.' in xml
            assert '[[field:' not in xml and 'Этап 1' not in xml
        else: assert file.read_bytes().startswith(b'%PDF')
    page.goto(BASE+'/cabinet/',wait_until='networkidle')
    assert page.locator('.cabinet-doc h2').filter(has_text='Договор оказания услуг').count()==1
    # Local cabinet: real search, manual signature/execution, deadlines, analytics and calculator.
    page.get_by_role('textbox',name='Поиск по документам').fill('Разработка дизайн-макета')
    assert page.locator('.cabinet-doc').count()==1
    page.get_by_role('textbox',name='Поиск по документам').fill('Договор которого не существует')
    assert page.locator('.cabinet-doc').count()==0
    page.get_by_role('textbox',name='Поиск по документам').fill('')
    page.locator('.cabinet-doc').filter(has_text='Договор оказания услуг').get_by_role('button',name='Статус и сроки').click()
    dialog=page.get_by_role('dialog',name='Статус и сроки')
    dialog.get_by_label('Договор подписан').check()
    dialog.get_by_label('Окончание действия').fill('2027-01-15')
    dialog.get_by_label('Срок исполнения').fill('2027-01-20')
    dialog.get_by_role('button',name='Сохранить статус и сроки').click()
    assert page.locator('.cabinet-doc').get_by_text('Подписан',exact=True).is_visible()
    page.get_by_role('button',name='Учёт сроков',exact=True).click()
    assert page.locator('.cabinet-date-row').count()==2
    page.get_by_role('button',name='Аналитика',exact=True).click()
    assert page.locator('.cabinet-stat-grid').get_by_text('Подписано',exact=True).is_visible()
    page.get_by_role('button',name='Контрагенты',exact=True).click()
    page.get_by_role('button',name='Добавить',exact=True).click()
    contact=page.get_by_role('dialog',name='Карточка контрагента')
    contact.get_by_label('Наименование / ФИО').fill('Тестовый контрагент для кабинета')
    contact.get_by_label('ИНН',exact=True).fill('0000000000')
    contact.get_by_role('button',name='Сохранить карточку').click()
    assert page.get_by_text('Тестовый контрагент для кабинета',exact=True).is_visible()
    page.get_by_role('button',name='Расчёты',exact=True).click()
    page.get_by_label('Сумма, ₽').fill('10000')
    page.get_by_label('Аванс, %').fill('25')
    assert '2 500,00' in page.locator('.cabinet-calc-result').inner_text()
    page.reload(wait_until='networkidle')
    assert page.locator('.cabinet-doc').get_by_text('Подписан',exact=True).is_visible()
    # A new visit to the constructor must start with blank answers.
    page.goto(BASE+'/templates/okazanie-uslug/',wait_until='networkidle')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    assert page.locator('#subject').input_value()==''
    if page.locator('#price').count():
        assert page.locator('#price').input_value()==''
    # Generic template uses the same editor and real-time amount calculation.
    page.goto(BASE+'/templates/dogovor-postavki/',wait_until='networkidle')
    assert page.locator('.contract-question').count()>5
    choose(page,'supply_goods_kind','Готовые изделия')
    choose(page,'supply_list','В основных полях')
    page.locator('#goods_quantity').fill('12');page.locator('#unit_price').fill('1250')
    assert page.locator('#price').input_value()=='15000.00'
    page.locator('#city').fill('Казань');page.locator('#date').fill('2026-12-27')
    party(page,1,'Поставщик Тест');party(page,2,'Покупатель Тест')
    select_all_questions(page);fill_visible_fields(page)
    assert page.locator('.contract-progress-top b').inner_text()=='100%'
    page.get_by_role('button',name='Предпросмотр').click()
    assert page.locator('.contract-final').is_visible()
    assert '15000.00' in page.locator('.contract-final').inner_text()
    assert '[[field:' not in page.locator('.contract-final').inner_text()
    # Multi-line supply specification must calculate and export all rows.
    table_page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
    table_page.goto(BASE+'/templates/dogovor-postavki/',wait_until='networkidle')
    table_page.get_by_text('Черновик сохраняется автоматически').wait_for()
    choose(table_page,'supply_list','Таблица нескольких позиций')
    for j,v in enumerate(['Товар тест А','3','шт.','120']):
        table_page.locator('#supply_rows-0-'+str(j)).fill(v)
    table_page.locator('#supply_rows').get_by_role('button',name='Добавить строку').click()
    for j,v in enumerate(['Товар тест Б','2','шт.','250']):
        table_page.locator('#supply_rows-1-'+str(j)).fill(v)
    assert table_page.locator('#price').input_value()=='860.00'
    assert table_page.locator('#price').is_disabled()
    choose(table_page,'supply_list','В основных полях')
    assert table_page.locator('#supply_rows').count()==0 and table_page.locator('#price').is_enabled()
    choose(table_page,'supply_list','Таблица нескольких позиций')
    assert table_page.locator('#price').input_value()=='860.00'
    table_page.get_by_role('button',name='Только условия').click()
    assert table_page.locator('#price').count()==0
    table_page.get_by_role('button',name='Только условия').click()
    assert table_page.locator('#price').input_value()=='860.00'
    table_page.locator('#city').fill('Казань')
    table_page.locator('#date').fill('2026-12-27')
    party(table_page,1,'Поставщик Тест');party(table_page,2,'Покупатель Тест')
    select_all_questions(table_page);fill_visible_fields(table_page)
    assert table_page.locator('.contract-progress-top b').inner_text()=='100%'
    table_page.get_by_role('button',name='Предпросмотр').click()
    assert table_page.locator('.contract-final-table table').get_by_text('Товар тест Б',exact=True).is_visible()
    for fmt,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with table_page.expect_download(timeout=30000) as event:
            table_page.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
        file=OUT/('multi-supply.'+fmt);event.value.save_as(file)
        if fmt=='docx':
            xml=zipfile.ZipFile(file).read('word/document.xml').decode()
            assert 'Товар тест А' in xml and 'Товар тест Б' in xml and '860.00' in xml and 'w:tbl' in xml
        else: assert file.read_bytes().startswith(b'%PDF') and file.stat().st_size>1000
    table_page.close()
    # Adaptive field rules apply across categories and remain editable.
    for slug,choice,first,second,field,expected in [
      ('arenda','adapt_rent_return','По акту по окончании срока','В согласованную дату','rent_return','Согласованная дата возврата'),
      ('zaim','adapt_loan_repayment','Одним платежом','По графику','loan_repayment','График возврата тест'),
      ('trudovoy','adapt_work_place','Дистанционно','На рабочем месте','work_place','Адрес рабочего места тест'),
      ('akt-priema-peredachi','adapt_notice_delivery','Лично','Электронно','notice_delivery','Общий канал тест'),
      ('dogovor-razrabotki-sayta','adapt_digital_stages','Единая сдача','По этапам','digital_stages','Этапы проекта тест'),
    ]:
        page.goto(BASE+'/templates/'+slug+'/',wait_until='domcontentloaded')
        page.get_by_text('Черновик сохраняется автоматически').wait_for()
        choose(page,choice,first)
        assert page.locator('#'+field).count()==0,(slug,field)
        choose(page,choice,second)
        page.locator('#'+field).fill(expected)
        page.get_by_role('button',name='Свернуть выбранные').click()
        card=page.locator('#choice_'+choice)
        assert card.locator('.contract-folded').is_visible(),slug
        card.get_by_role('button',name='Изменить').click()
        assert card.locator('fieldset').is_visible(),slug
        page.get_by_role('button',name='Свернуть выбранные').click()
        page.locator('#city').fill('Казань');page.locator('#date').fill('2026-12-27')
        party(page,1,'Первая сторона');party(page,2,'Вторая сторона')
        select_all_questions(page);fill_visible_fields(page)
        assert page.locator('.contract-progress-top b').inner_text()=='100%',slug
        page.get_by_role('button',name='Предпросмотр').click()
        assert expected in page.locator('.contract-final').inner_text(),slug
        assert '[[field:' not in page.locator('.contract-final').inner_text(),slug
    # Vehicle sale has an independent document scenario rather than generic asset fields.
    page.goto(BASE+'/templates/kuplya-prodazha-avto/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    assert page.locator('#status1 input[value="Физическое лицо"]').is_checked()
    assert page.locator('#status2 input[value="Физическое лицо"]').is_checked()
    assert page.locator('#contract-section-0 h3').inner_text()=='1. Предмет договора'
    assert page.locator('#contract-section-1 h3').inner_text()=='2. Порядок передачи автомобиля'
    assert page.locator('#contract-section-0 #choice_mileage').count()==1
    assert page.locator('#contract-section-0 #choice_vehicle_condition').count()==1
    page.screenshot(path=str(OUT/'vehicle-paper-desktop.png'),full_page=False)
    for id,value in [('vehicle_model','Тест авто'),('vin','XTEST123456789012'),('pts','Тест ПТС 123'),('sts','Тест СТС 456'),('price','850000')]:
        page.locator('#'+id).fill(value)
    choose(page,'mileage','Указать')
    page.locator('#mileage_km').fill('12345')
    assert page.locator('#choice_mileage .contract-result .contract-clause-number').inner_text().strip()=='1.2.'
    assert page.locator('#choice_mileage .contract-result #mileage_km').input_value()=='12345'
    choose(page,'mileage','Не включать условие')
    assert page.locator('#mileage_km').count()==0
    choose(page,'vehicle_condition','Исправен, с описанием состояния')
    page.locator('#vehicle_condition_description').fill('Тест скрываемого состояния')
    choose(page,'vehicle_condition','Имеются')
    assert page.locator('#vehicle_condition_description').count()==0
    choose(page,'vehicle_encumbrance','Да')
    page.locator('#encumbrance_list').fill('Тест скрываемого залога')
    choose(page,'vehicle_encumbrance','Нет')
    assert page.locator('#encumbrance_list').count()==0
    choose(page,'vehicle_seller_assurance','Да')
    choose(page,'vehicle_buyer_assurance','Свой вариант')
    page.locator('#choice_vehicle_buyer_assurance textarea.contract-custom').fill('Тест индивидуального заверения')
    choose(page,'vehicle_buyer_assurance','Не включать условие')
    assert page.locator('#choice_vehicle_buyer_assurance textarea.contract-custom').count()==0
    choose(page,'vehicle_buyer_assurance','Свой вариант')
    assert page.locator('#choice_vehicle_buyer_assurance textarea.contract-custom').input_value()=='Тест индивидуального заверения'
    choose(page,'transfer','После полной предоплаты')
    page.locator('#vehicle_full_payment_transfer').fill('2')
    page.locator('#vehicle_full_payment_unit').select_option('рабочих дней')
    choose(page,'transfer','После полной оплаты')
    assert page.locator('#vehicle_full_payment_transfer').count()==0
    choose(page,'transfer','В день подписания')
    page.locator('#transfer_place').fill('Тест места передачи')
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
    choose(page,'acceptance','Самим договором')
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
    assert 'Продавец заверяет, что обладает необходимой правоспособностью' in output
    assert 'Покупатель заверяет, что обладает необходимой правоспособностью' not in output
    assert 'Тест индивидуального заверения' in output
    assert 'Стороны подтверждают добровольность' not in output
    assert 'Тест скрываемого состояния' not in output
    assert 'Тест скрываемого залога' not in output and 'два рабочих дня' not in output
    with page.expect_download(timeout=30000) as event:
        page.locator('.contract-download').get_by_role('button',name='Word (DOCX)',exact=True).click()
    file=OUT/'vehicle-sale.docx';event.value.save_as(file)
    xml=zipfile.ZipFile(file).read('word/document.xml').decode()
    assert 'XTEST123456789012' in xml and 'Царапина тест' in xml
    assert '100000 до передачи' not in xml and '12345 км' not in xml
    assert 'Тест индивидуального заверения' in xml and 'Тест скрываемого состояния' not in xml
    assert 'Продавец заверяет, что обладает необходимой правоспособностью' in xml and 'Покупатель заверяет, что обладает необходимой правоспособностью' not in xml
    assert 'Должность:' not in xml and 'ФИО: __________________' not in xml
    assert 'Times New Roman' in xml and 'w:sz w:val="28"' in xml
    assert 'w:line="360"' in xml and 'w:firstLine="709"' in xml
    assert 'w:left="1701"' in xml and 'w:right="850"' in xml
    assert '1.1.2. Идентификационный номер (VIN)' in xml
    with page.expect_download(timeout=30000) as event:
        page.locator('.contract-download').get_by_role('button',name='PDF',exact=True).click()
    file=OUT/'vehicle-sale.pdf';event.value.save_as(file)
    assert file.read_bytes().startswith(b'%PDF') and file.stat().st_size>1000
    with fitz.open(file) as pdf:
        pdf_text=' '.join(' '.join(p.get_text().split()) for p in pdf)
        assert 'Тест индивидуального заверения' in pdf_text
        assert 'Продавец заверяет, что обладает необходимой правоспособностью' in pdf_text
        assert 'Покупатель заверяет, что обладает необходимой правоспособностью' not in pdf_text
        assert 'Тест скрываемого состояния' not in pdf_text
        assert 'Должность:' not in pdf_text
    # A payment schedule is reachable directly and exports only the selected table.
    page.get_by_role('button',name='Настроить график платежей').click()
    choose(page,'payment','В рассрочку')
    page.locator('#installment_rows-0-0').fill('15.01.2027')
    page.locator('#installment_rows-0-1').fill('850000')
    page.locator('#installment_rows-0-2').fill('Проверочный платёж по графику')
    select_all_questions(page);fill_visible_fields(page)
    assert page.locator('.contract-progress-top b').inner_text()=='100%'
    page.get_by_role('button',name='Предпросмотр').click()
    assert 'Проверочный платёж по графику' in page.locator('.contract-final').inner_text()
    for fmt in ('docx','pdf'):
        with page.expect_download(timeout=30000) as event:
            page.locator('.contract-attachments').get_by_role('button',name='Приложение — График платежей — '+('Word' if fmt=='docx' else 'PDF')).click()
        file=OUT/('vehicle-schedule.'+fmt);event.value.save_as(file)
        if fmt=='docx':
            xml=zipfile.ZipFile(file).read('word/document.xml').decode()
            assert 'Проверочный платёж по графику' in xml and '850000' in xml and '15.01.2027' in xml
            assert 'Царапина тест' not in xml
        else:
            with fitz.open(file) as pdf:
                text=' '.join(' '.join(p.get_text().split()) for p in pdf)
                assert 'Проверочный платёж по графику' in text and '850000' in text
    page.get_by_role('button',name='Редактировать',exact=True).click()
    choose(page,'payment','После исполнения')
    assert page.locator('#installment_rows').count()==0
    assert page.get_by_role('button',name='Приложение — График платежей — Word').count()==0
    # Confirm that an annex is a separate usable project and can be downloaded as both formats.
    page.get_by_role('button',name='Настроить акт приёма-передачи').click()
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
            assert 'принятых работ' not in xml and 'Фактический пробег и состояние транспортного средства' in xml
        else: assert file.read_bytes().startswith(b'%PDF') and file.stat().st_size>1000
    page.get_by_role('button',name='Редактировать',exact=True).click()
    page.locator('#number').fill('Версия А')
    page.get_by_role('button',name='Сохранить документ',exact=True).click()
    page.locator('#number').fill('Версия Б')
    page.get_by_role('button',name='Сохранить новой версией',exact=True).click()
    page.goto(BASE+'/cabinet/',wait_until='networkidle')
    assert page.locator('.cabinet-doc h2').filter(has_text='Версия А').count()==1
    assert page.locator('.cabinet-doc h2').filter(has_text='Версия Б').count()==1
    page.locator('.cabinet-doc').filter(has_text='Версия А').get_by_role('link',name='Редактировать').click()
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    assert page.locator('#number').input_value()=='Версия А'
    # Storage price fields disappear on choosing a free service.
    page.goto(BASE+'/templates/dogovor-arendy-kvartiry/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    party(page,1,'Наймодатель Тест','Самозанятый')
    party(page,2,'Наниматель Тест','Иностранный гражданин')
    assert page.locator('#inn1').is_visible()
    assert page.locator('#citizenship2').is_visible() and page.locator('#identity_document2').is_visible()
    assert page.locator('#passport2').count()==0
    page.locator('#inn1').fill('123456789012')
    page.locator('#citizenship2').fill('Тестовое государство')
    page.locator('#identity_document2').fill('Тестовый документ')
    page.locator('#city').fill('Казань');page.locator('#date').fill('2026-12-27')
    select_all_questions(page);fill_visible_fields(page)
    assert page.locator('.contract-progress-top b').inner_text()=='100%'
    page.get_by_role('button',name='Предпросмотр').click()
    output=page.locator('.contract-final').inner_text()
    assert 'Наймодатель Тест (самозанятый)' in output and 'Наниматель Тест (иностранный гражданин)' in output
    assert 'Тестовый документ' in output and '123456789012' in output
    page.get_by_role('button',name='Редактировать',exact=True).click()
    party(page,2,'Наниматель Тест','Физическое лицо')
    assert page.locator('#identity_document2').count()==0 and page.locator('#passport2').is_visible()
    select_all_questions(page);fill_visible_fields(page)
    page.get_by_role('button',name='Предпросмотр').click()
    assert 'Тестовый документ' not in page.locator('.contract-final').inner_text()
    # Apartment tenancy with two named tenants, each with separate identity.
    page.get_by_role('button',name='Редактировать',exact=True).click()
    page.locator('#party_count').select_option('3')
    assert page.locator('#status3').is_visible()
    assert page.locator('#contract-requisites h4').all_inner_texts()==['Наймодатель','Наниматель 1','Наниматель 2']
    party(page,3,'Второй наниматель Тест','Иностранный гражданин')
    page.locator('#citizenship3').fill('Государство третьего участника')
    page.locator('#identity_document3').fill('Удостоверение третьего участника')
    fill_visible_fields(page);select_all_questions(page)
    assert page.locator('.contract-progress-top b').inner_text()=='100%'
    page.get_by_role('button',name='Предпросмотр').click()
    assert page.locator('.contract-final .contract-signatures>div').count()==3
    assert 'Удостоверение третьего участника' in page.locator('.contract-final').inner_text()
    for ext,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with page.expect_download(timeout=30000) as event:
            page.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
        file=OUT/('housing-three-parties.'+ext);event.value.save_as(file)
        if ext=='docx':
            xml=zipfile.ZipFile(file).read('word/document.xml').decode()
            assert 'Второй наниматель Тест' in xml and 'Удостоверение третьего участника' in xml
            assert xml.count('Подпись:')==3
        else:
            with fitz.open(file) as pdf:
                text=' '.join(' '.join(p.get_text().split()) for p in pdf)
            assert 'Второй наниматель Тест' in text and 'Удостоверение третьего участника' in text
            assert text.count('Подпись:')==3
    page.reload(wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    assert page.locator('#party_count').input_value()=='3' and page.locator('#party3').input_value()=='Второй наниматель Тест'
    page.locator('#party_count').select_option('2')
    assert page.locator('#party3').count()==0 and page.locator('#identity_document3').count()==0
    page.get_by_role('button',name='Предпросмотр').click()
    assert page.locator('.contract-final .contract-signatures>div').count()==2
    assert 'Второй наниматель Тест' not in page.locator('.contract-final').inner_text()
    page.goto(BASE+'/templates/partnerstvo/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    party(page,1,'Партнёр Первый');party(page,2,'Партнёр Второй')
    choose(page,'final_coop_distribution','Раз в квартал')
    page.locator('#coop_quarterly_settlement').fill('Тест срока распределения')
    choose(page,'final_coop_marketing','Сумма на период')
    page.locator('#coop_marketing_amount').fill('Тест исключаемого бюджета')
    choose(page,'final_coop_marketing','Не включать условие')
    assert page.locator('#coop_marketing_amount').count()==0
    choose(page,'final_coop_meeting','Регулярные дистанционные встречи')
    page.locator('#coop_remote_meeting').fill('Тест графика встреч')
    choose(page,'final_coop_new_member','Только с согласия всех')
    page.locator('#city').fill('Казань');page.locator('#date').fill('2026-12-27')
    select_all_questions(page);fill_visible_fields(page)
    assert page.locator('.contract-progress-top b').inner_text()=='100%'
    page.get_by_role('button',name='Предпросмотр').click()
    output=page.locator('.contract-final').inner_text()
    assert 'Тест срока распределения' in output and 'Тест графика встреч' in output
    assert 'согласия всех действующих участников' in output
    assert 'Тест исключаемого бюджета' not in output
    # Partnership: activate 4 participants with distinct contributions;
    # also ensure the tenth row can be added without colliding with party1.
    page.get_by_role('button',name='Редактировать',exact=True).click()
    page.locator('#party_count').select_option('10')
    assert page.locator('#status10').is_visible() and page.locator('#contribution10').is_visible()
    page.locator('#party_count').select_option('4')
    party(page,3,'Партнёр Третий','Юридическое лицо')
    party(page,4,'Партнёр Четвёртый','Индивидуальный предприниматель')
    page.locator('#representative3').fill('Представитель третьего')
    page.locator('#authority3').fill('Устав третьего')
    page.locator('#contribution3').fill('Уникальный вклад третьего')
    page.locator('#contribution4').fill('Уникальный вклад четвёртого')
    fill_visible_fields(page);select_all_questions(page)
    assert page.locator('.contract-progress-top b').inner_text()=='100%'
    page.get_by_role('button',name='Доп. настройки',exact=True).click()
    page.locator('#choice_final_attachment_mode').get_by_text('Подтверждение исполнения',exact=True).click()
    page.get_by_role('button',name='Предпросмотр').click()
    text=page.locator('.contract-final').inner_text()
    assert 'Партнёр Третий' in text and 'Партнёр Четвёртый' in text and 'Уникальный вклад четвёртого' in text
    assert page.locator('.contract-final .contract-signatures>div').count()==4
    for ext,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with page.expect_download(timeout=30000) as event:
            page.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
        file=OUT/('partnership-four-parties.'+ext);event.value.save_as(file)
        if ext=='docx':
            xml=zipfile.ZipFile(file).read('word/document.xml').decode()
            assert 'Партнёр Третий' in xml and 'Уникальный вклад четвёртого' in xml
            assert xml.count('Подпись:')==4
        else:
            with fitz.open(file) as pdf:
                text=' '.join(' '.join(p.get_text().split()) for p in pdf)
            assert 'Партнёр Третий' in text and 'Уникальный вклад четвёртого' in text
            assert text.count('Подпись:')==4
    page.get_by_role('button',name='Редактировать',exact=True).click()
    page.locator('#party_count').select_option('2')
    assert page.locator('#contribution3').count()==0
    page.get_by_role('button',name='Предпросмотр').click()
    text=page.locator('.contract-final').inner_text()
    assert 'Партнёр Третий' not in text and 'Партнёр Четвёртый' not in text
    assert 'Уникальный вклад четвёртого' not in text
    page.goto(BASE+'/templates/dogovor-hraneniya/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    page.get_by_role('button',name='Доп. настройки',exact=True).click()
    choose(page,'final_storage_object','Транспорт')
    page.locator('#storage_vehicle_vin').fill('TESTVIN-CONTROL')
    assert page.locator('#storage_vehicle_plate').is_visible()
    choose(page,'final_storage_object','Скоропортящиеся товары')
    assert page.locator('#storage_vehicle_vin').count()==0
    page.locator('#storage_food_expiry').fill('2027-01-31')
    page.locator('#storage_food_regime').fill('Контрольный режим')
    choose(page,'final_storage_object','Перечень в описи')
    assert page.locator('#storage_food_regime').count()==0
    assert page.locator('#storage_inventory_table-0-0').is_visible()
    choose(page,'storage_paid','Платное хранение')
    choose(page,'storage_start','От аванса')
    choose(page,'final_storage_payment','Предоплата и доплата')
    page.locator('#storage_advance_pct').fill('40')
    assert page.locator('#storage_advance_due').is_visible()
    choose(page,'final_storage_calc','За день')
    page.locator('#final_storage_daily').fill('1250')
    choose(page,'storage_paid','Безвозмездное')
    assert page.locator('#choice_final_storage_calc').count()==0
    assert page.locator('#final_storage_daily').count()==0
    assert page.locator('#choice_final_storage_payment').count()==0
    assert page.locator('#choice_storage_start').count()==0
    assert page.locator('#storage_advance_pct').count()==0
    assert page.locator('#choice_storage_continued_fee').count()==0
    # New no-payment path in the standard service constructor.
    page.goto(BASE+'/templates/okazanie-uslug/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    choose(page,'service_price_kind','Безвозмездно')
    assert page.locator('#choice_payment').count()==0
    assert page.locator('#choice_service_payment_method').count()==0
    assert page.locator('#price').count()==0
    choose(page,'service_price_kind','Фиксированная цена')
    assert page.locator('#price').is_visible() and page.locator('#choice_payment').is_visible()
    choose(page,'service_payment_method','СБП')
    assert 'Систему быстрых платежей' in page.locator('#choice_service_payment_method').inner_text()
    page.goto(BASE+'/templates/podryad/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    choose(page,'price_calculation','Почасовая ставка')
    assert page.locator('#hour_price').is_visible() and page.locator('#price').count()==0
    choose(page,'price_calculation','Безвозмездно')
    assert page.locator('#choice_payment').count()==0 and page.locator('#hour_price').count()==0
    choose(page,'price_calculation','Фиксированная сумма')
    assert page.locator('#price').is_visible() and page.locator('#choice_payment').is_visible()
    page.locator('#price').fill('9000')
    page.get_by_role('button',name='Начать заново').click()
    page.get_by_role('button',name='Только поля').click()
    assert page.locator('#price').input_value()=='' and page.locator('#choice_price_calculation .contract-option.selected').inner_text()=='Фиксированная сумма'
    mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    mobile.on('pageerror',lambda err:errors.append(str(err)))
    mobile.goto(BASE+'/templates/okazanie-uslug/',wait_until='networkidle')
    assert_party_status_order(mobile,mobile=True)
    mobile.screenshot(path=str(OUT/'editor-mobile.png'))
    assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    assert mobile.locator('.contract-bottom-bar').is_visible()
    assert not errors,errors
    browser.close()
print('PASS: service branches, custom clause, optional omission, persistence, preview, DOCX/PDF, cabinet, supply calculation, mobile.')
