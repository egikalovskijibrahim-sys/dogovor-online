"""Vehicle-specific acceptance: ordered functional decisions, all option switches,
nested groups, status gating, exports and old draft recovery. Synthetic data only."""
import json, os, zipfile
from pathlib import Path
import fitz
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
URL=BASE+'/templates/kuplya-prodazha-avto/'
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'vehicle-scenarios'
OUT.mkdir(parents=True,exist_ok=True)
OMIT='Не включать условие'; CUSTOM='Свой вариант'
BASE_IDS=['mileage','vehicle_condition','vehicle_encumbrance','final_vehicle_trailer','final_vehicle_marital','vehicle_seller_assurance','vehicle_buyer_assurance','transfer','acceptance','payment','payment_method','final_vehicle_liability','final_vehicle_refusal','disputes','final_vehicle_force','vehicle_effective','vehicle_copies','final_appendix']
LIABILITY=['final_car_transfer_delay','vehicle_hidden_defects','final_car_payment_delay']
APPENDIX=['vehicle_appendix_act','vehicle_appendix_schedule','vehicle_appendix_spouse','vehicle_appendix_other']
REFUSAL=['vehicle_refusal_payment','vehicle_refusal_transfer','vehicle_refusal_documents','vehicle_refusal_defects','vehicle_refusal_other']
EXPECTED={
 'mileage':[OMIT,'Указать',CUSTOM],
 'vehicle_condition':[OMIT,'Технически исправен','Исправен, с описанием состояния','Имеются',CUSTOM],
 'vehicle_encumbrance':['Нет','Да',CUSTOM],
 'vehicle_encumbrance_resolution':[OMIT,'Снять ограничение','Получить согласие','Согласовать порядок'],
 'final_vehicle_trailer':['Не передаётся','Передаётся',CUSTOM],
 'final_vehicle_marital':[OMIT,'Не состоит в браке','Согласие супруга получено','Согласие оформлено документом',CUSTOM],
 'vehicle_seller_assurance':[OMIT,'Да',CUSTOM], 'vehicle_buyer_assurance':[OMIT,'Да',CUSTOM],
 'transfer':['После внесения аванса','В день подписания','После полной оплаты','В согласованную дату','После полной предоплаты',CUSTOM],
 'acceptance':['По акту','По подробному акту','Самим договором'],
 'tax':['НДС не выделяется','Освобождение от НДС','Указать НДС',CUSTOM],
 'payment':['При подписании','Частичная предоплата','После исполнения','Полная предоплата','В рассрочку',CUSTOM],
 'vehicle_balance_due':['В течение срока','При передаче','К указанной дате',CUSTOM],
 'payment_method':['Безналичный перевод','Наличными','Перевод на карту','По счёту','Выбор плательщика','Выбор продавца',CUSTOM],
 'final_vehicle_liability':[OMIT,'По закону','Точная настройка ответственности',CUSTOM],
 'final_car_transfer_delay':[OMIT,'Пени','Штраф',CUSTOM],
 'vehicle_hidden_defects':[OMIT,'Уменьшение цены','Устранение недостатков','Возмещение расходов','По выбору покупателя',CUSTOM],
 'final_car_payment_delay':[OMIT,'Пени','Штраф','Приостановить передачу','По выбору продавца',CUSTOM],
 'final_vehicle_refusal':[OMIT,'По закону','Точная настройка',CUSTOM],
 **{id:['Право на отказ от договора','Нет',CUSTOM] for id in REFUSAL[:-1]},
 'vehicle_refusal_other':['Да','Нет'],
 'disputes':[OMIT,'Стандартная формулировка',CUSTOM],
 'vehicle_dispute_court_mode':['Определяется законом','Определяется сторонами в договоре',CUSTOM],
 'final_vehicle_force':[OMIT,'Общая формулировка','Точное описание обстоятельств',CUSTOM],
 'vehicle_effective':['С подписания','С определённой даты',CUSTOM],
 'vehicle_copies':['Три экземпляра','Два экземпляра','Иное распределение',CUSTOM],
 'final_appendix':['Указать условия','Нет'],
 'vehicle_appendix_act':['Да','Нет'],
 **{id:['Да','Нет',CUSTOM] for id in APPENDIX[1:]}
}
def card(page,id): return page.locator('#choice_'+id)
def choose(page,id,value):
    card(page,id).locator('label.contract-option').filter(has=page.locator('input[value='+json.dumps(value,ensure_ascii=False)+']')).click()
    expect(card(page,id).locator('input[value='+json.dumps(value,ensure_ascii=False)+']')).to_be_checked()
def order(page):
    return [x.removeprefix('choice_') for x in page.locator('.contract-question:not(.party-question)').evaluate_all("(els)=>els.map(e=>e.id)")]
def assert_choices(page,id):
    actual=card(page,id).locator('input[type=radio]').evaluate_all("(els)=>els.map(e=>e.value)")
    assert actual==EXPECTED[id],(id,actual)
def choose_all_options(page,id):
    assert_choices(page,id)
    for v in EXPECTED[id]:
        choose(page,id,v)
        if v==CUSTOM:card(page,id).locator('textarea.contract-custom').fill('Тест собственного условия '+id)
    # Return to initial branch so conditional fields and choices are not retained in the document.
    choose(page,id,EXPECTED[id][0])
def fill_remaining(page):
    for f in page.locator('.contract-paper .contract-field input,.contract-paper .contract-field textarea,.contract-paper .contract-field select,.contract-paper .contract-table-editor input').all():
        if not f.is_visible() or not f.is_enabled() or f.input_value():continue
        if f.evaluate("(el)=>el.tagName")=='SELECT':f.select_option(index=1)
        elif f.get_attribute('inputmode') in ('decimal','numeric'):f.fill('2')
        elif f.get_attribute('type')=='date':f.fill('2026-12-28')
        else:f.fill('Тест '+str(f.get_attribute('id')))
def pair(page,name,required,forbidden):
    expect(page.locator('.contract-progress-top b')).to_have_text('100%')
    page.get_by_role('button',name='Предпросмотр').click()
    final=page.locator('.contract-final')
    expect(final).to_be_visible()
    preview=' '.join(final.inner_text().split())
    for ext,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with page.expect_download(timeout=30000) as e:
            page.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
        path=OUT/(name+'.'+ext);e.value.save_as(path)
        assert path.stat().st_size>1000
        if ext=='docx':
            from xml.etree import ElementTree as ET
            with zipfile.ZipFile(path) as z:
                assert z.testzip() is None
                xml=z.read('word/document.xml')
                assert b'Times New Roman' in xml
                content=' '.join(' '.join(ET.fromstring(xml).itertext()).split())
        else:
            with fitz.open(path) as pdf:content=' '.join(' '.join(p.get_text().split()) for p in pdf)
        for t in required:assert t in preview and t in content,(name,ext,t)
        for t in forbidden:assert t not in preview and t not in content,(name,ext,t)
    page.get_by_role('button',name='Редактировать',exact=True).click()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(URL,wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for()
    assert order(page)==BASE_IDS,order(page)
    assert card(page,'vehicle_encumbrance').locator('legend').inner_text()=='Есть ли залог, арест или иное обременение автомобиля?'
    assert card(page,'vehicle_encumbrance').locator('label.contract-option').all_inner_texts()==['Нет','Да','Свой вариант']
    for id in BASE_IDS:
        choose_all_options(page,id)
    choose(page,'final_appendix','Нет')
    guides=page.locator('.contract-question:not(.party-question) .contract-guide')
    expect(guides).to_have_count(len(BASE_IDS))
    help=card(page,'vehicle_encumbrance').locator('.contract-guide details')
    help.locator('summary').click()
    expect(help).to_have_attribute('open','')
    expect(help.locator('p').first).to_be_visible()
    help.locator('summary').click()
    choose(page,'vehicle_encumbrance','Да')
    choose_all_options(page,'vehicle_encumbrance_resolution')
    choose(page,'vehicle_encumbrance','Нет')
    expect(card(page,'vehicle_encumbrance_resolution')).to_have_count(0)
    choose(page,'payment','Частичная предоплата')
    choose_all_options(page,'vehicle_balance_due')
    choose(page,'vehicle_balance_due','К указанной дате')
    expect(page.locator('#vehicle_balance_date')).to_be_visible()
    expect(page.locator('#structured_balance_days')).to_have_count(0)
    choose(page,'vehicle_balance_due','При передаче')
    expect(page.locator('#vehicle_balance_date')).to_have_count(0)
    choose(page,'payment','При подписании')
    expect(card(page,'vehicle_balance_due')).to_have_count(0)
    choose(page,'disputes','Стандартная формулировка')
    expect(card(page,'vehicle_dispute_court_mode')).to_have_count(1)
    choose_all_options(page,'vehicle_dispute_court_mode')
    choose(page,'vehicle_dispute_court_mode','Определяется сторонами в договоре')
    expect(page.locator('#vehicle_dispute_court_address')).to_be_visible()
    choose(page,'vehicle_dispute_court_mode','Определяется законом')
    expect(page.locator('#vehicle_dispute_court_address')).to_have_count(0)
    page.locator('.contract-search-select-trigger[aria-label="Единица срока"]').click()
    page.get_by_role('option',name='календарных месяцев',exact=True).click()
    choose(page,'disputes',OMIT)
    expect(card(page,'vehicle_dispute_court_mode')).to_have_count(0)
    choose(page,'final_appendix','Указать условия')
    assert order(page)==BASE_IDS+APPENDIX
    for id in APPENDIX:choose_all_options(page,id)
    choose(page,'final_appendix','Нет')
    for id in APPENDIX:expect(card(page,id)).to_have_count(0)
    choose(page,'final_vehicle_liability','Точная настройка ответственности')
    assert order(page)==BASE_IDS[:12]+LIABILITY+BASE_IDS[12:]
    for id in LIABILITY:choose_all_options(page,id)
    choose(page,'final_vehicle_refusal','Точная настройка')
    assert order(page)==BASE_IDS[:12]+LIABILITY+BASE_IDS[12:13]+REFUSAL+BASE_IDS[13:]
    for id in REFUSAL:choose_all_options(page,id)
    # Business-only VAT choices and field visibility.
    page.locator('#status1').get_by_text('Юридическое лицо',exact=True).click()
    expect(card(page,'tax')).to_have_count(1)
    expect(card(page,'final_vehicle_marital')).to_have_count(0)
    choose_all_options(page,'tax')
    choose(page,'tax','Указать НДС')
    page.locator('#price').fill('1220000')
    page.locator('#vehicle_tax_rate').fill('22')
    page.locator('#vehicle_tax_price_mode').select_option('Включён в указанную стоимость')
    expect(page.locator('#vehicle_tax_amount')).to_have_value('220000.00')
    expect(page.locator('#vehicle_tax_amount')).to_be_disabled()
    expect(page.locator('#vehicle_total_due')).to_have_value('1220000.00')
    page.locator('#vehicle_tax_price_mode').select_option('Начисляется сверх указанной стоимости')
    expect(page.locator('#vehicle_tax_amount')).to_have_value('268400.00')
    expect(page.locator('#vehicle_total_due')).to_have_value('1488400.00')
    page.locator('#vehicle_tax_rate').fill('101')
    expect(page.locator('#vehicle_tax_amount')).to_have_value('')
    page.locator('#vehicle_tax_rate').fill('22')
    choose(page,'tax','НДС не выделяется')
    expect(page.locator('#vehicle_tax_amount')).to_have_count(0)
    choose(page,'tax','Указать НДС')
    expect(page.locator('#vehicle_tax_amount')).to_have_value('268400.00')
    # Check calculated amounts as an actual business contract, not just controls.
    page.locator('#party1').fill('Продавец организация')
    page.locator('#party2').fill('Покупатель Тест')
    choose(page,'transfer','В день подписания')
    choose(page,'acceptance','Самим договором')
    choose(page,'payment','При подписании')
    choose(page,'final_vehicle_liability',OMIT)
    choose(page,'final_vehicle_refusal',OMIT)
    fill_remaining(page)
    pair(page,'vehicle-business',['268400.00','1488400.00','Начисляется сверх указанной стоимости'],['Согласие супруга','Тест собственного условия'])

    page.locator('#status1').get_by_text('Физическое лицо',exact=True).click()
    expect(card(page,'tax')).to_have_count(0)
    expect(page.locator('#vehicle_tax_rate')).to_have_count(0)
    # Transfer periods must only appear for the relevant prepayment option.
    choose(page,'transfer','После внесения аванса')
    page.locator('#vehicle_advance_transfer_days').fill('29')
    page.locator('#vehicle_advance_transfer_unit').select_option('рабочих дней')
    expect(page.locator('#vehicle_advance_transfer_unit')).to_be_visible()
    choose(page,'transfer','После полной предоплаты')
    expect(page.locator('#vehicle_advance_transfer_days')).to_have_count(0)
    page.locator('#vehicle_full_payment_transfer').fill('31')
    page.locator('#vehicle_full_payment_unit').select_option('календарных дней')
    choose(page,'transfer','В день подписания')
    expect(page.locator('#vehicle_full_payment_unit')).to_have_count(0)
    # Detailed case with a known encumbrance, separate assurances, optional
    # spouse consent, installment schedule, specific sanctions and refusal.
    choose(page,'vehicle_encumbrance','Да');page.locator('#encumbrance_list').fill('ТЕСТ ОБРЕМЕНЕНИЕ 771')
    choose(page,'vehicle_encumbrance_resolution','Получить согласие');page.locator('#vehicle_encumbrance_permission').fill('ТЕСТ РАЗРЕШЕНИЕ 781')
    choose(page,'final_vehicle_trailer','Передаётся');page.locator('#final_trailer_description').fill('ТЕСТ ПРИЦЕП 772')
    choose(page,'final_vehicle_marital','Согласие оформлено документом');page.locator('#vehicle_spouse').select_option('супруги');page.locator('#vehicle_consent_document').fill('ТЕСТ СОГЛАСИЕ 773')
    choose(page,'vehicle_seller_assurance','Да')
    choose(page,'vehicle_buyer_assurance',OMIT)
    choose(page,'transfer','В день подписания')
    choose(page,'acceptance','По подробному акту');page.locator('#vehicle_act_place').fill('ТЕСТ МЕСТО 774');page.locator('#vehicle_act_documents').fill('ТЕСТ ДОКУМЕНТ 775')
    choose(page,'payment','В рассрочку')
    page.locator('#installment_rows-0-0').fill('15.01.2027');page.locator('#installment_rows-0-1').fill('850000');page.locator('#installment_rows-0-2').fill('ТЕСТ ГРАФИК 776')
    choose(page,'payment_method','Выбор продавца')
    choose(page,'final_vehicle_liability','Точная настройка ответственности')
    choose(page,'final_vehicle_refusal','Точная настройка')
    choose(page,'final_car_transfer_delay','Пени')
    page.locator('#final_car_transfer_delay_grace').fill('11')
    page.locator('#final_car_transfer_delay_grace_unit').select_option('рабочих дней')
    page.locator('#final_car_transfer_delay_rate').fill('0.3')
    page.locator('#final_car_transfer_delay_cap').fill('17')
    choose(page,'vehicle_hidden_defects','Устранение недостатков');page.locator('#vehicle_defect_days').fill('19');page.locator('#vehicle_defect_unit').select_option('календарных дней')
    choose(page,'final_car_payment_delay','Штраф');page.locator('#final_car_payment_delay_fine').fill('9876')
    choose(page,'vehicle_refusal_payment','Право на отказ от договора');page.locator('#vehicle_refusal_payment_days').fill('23');page.locator('#vehicle_refusal_payment_unit').select_option('рабочих дней')
    choose(page,'vehicle_refusal_transfer','Нет');choose(page,'vehicle_refusal_documents','Нет');choose(page,'vehicle_refusal_defects','Нет')
    choose(page,'vehicle_refusal_other','Да');page.locator('#vehicle_refusal_other_text').fill('ТЕСТ ОСНОВАНИЕ 777')
    choose(page,'disputes','Стандартная формулировка');page.locator('#vehicle_dispute_days').fill('13');page.locator('.contract-search-select-trigger[aria-label="Единица срока"]').click();page.get_by_role('listbox',name='Единица срока').get_by_role('option',name='рабочих дней',exact=True).click();choose(page,'vehicle_dispute_court_mode','Определяется сторонами в договоре');page.locator('#vehicle_dispute_court').fill('ТЕСТ СУД 780');page.locator('#vehicle_dispute_court_address').fill('ТЕСТ АДРЕС СУДА 783')
    choose(page,'final_vehicle_force','Точное описание обстоятельств');page.locator('#vehicle_force_events').fill('ТЕСТ ФОРС МАЖОР 778')
    choose(page,'final_appendix','Указать условия');choose(page,'vehicle_appendix_act','Да');choose(page,'vehicle_appendix_schedule','Да');choose(page,'vehicle_appendix_spouse','Да');choose(page,'vehicle_appendix_other','Да');page.locator('#final_appendix_terms').fill('ТЕСТ ПРИЛОЖЕНИЕ 779')
    choose(page,'vehicle_effective','С определённой даты');page.locator('#vehicle_effective_date').fill('2027-01-14')
    choose(page,'vehicle_copies','Иное распределение');page.locator('#vehicle_copies_distribution').fill('ТЕСТ ЭКЗЕМПЛЯРЫ 782')
    page.locator('#party1').fill('Продавец Тест');page.locator('#party2').fill('Покупатель Тест')
    page.locator('#price').fill('850000');page.locator('#vehicle_model').fill('Тест автомобиль')
    fill_remaining(page)
    page.screenshot(path=str(OUT/'vehicle-detailed.png'),animations='disabled')
    markers=['ТЕСТ РАЗРЕШЕНИЕ 781','ТЕСТ ЭКЗЕМПЛЯРЫ 782','14.01.2027','ТЕСТ ОБРЕМЕНЕНИЕ 771','ТЕСТ ПРИЦЕП 772','ТЕСТ СОГЛАСИЕ 773','ТЕСТ МЕСТО 774','ТЕСТ ДОКУМЕНТ 775','ТЕСТ ГРАФИК 776','ТЕСТ ОСНОВАНИЕ 777','ТЕСТ ФОРС МАЖОР 778','ТЕСТ ПРИЛОЖЕНИЕ 779','ТЕСТ СУД 780','ТЕСТ АДРЕС СУДА 783','Стороны согласовали следующие обстоятельства','После прекращения действия таких обстоятельств','Письменное согласие супруга','11 рабочих дней','23 рабочих дней','19 календарных дней','согласие супруги','9876']
    pair(page,'vehicle-detailed',markers,['Должность:','Ставка НДС','268400.00','Тест собственного условия'])
    choose(page,'vehicle_dispute_court_mode','Определяется законом')
    choose(page,'final_vehicle_force','Общая формулировка')
    choose(page,'vehicle_appendix_other','Нет')
    pair(page,'vehicle-default-court',['законодательством Российской Федерации','После прекращения действия таких обстоятельств'],['ТЕСТ СУД 780','ТЕСТ АДРЕС СУДА 783','ТЕСТ ФОРС МАЖОР 778','ТЕСТ ПРИЛОЖЕНИЕ 779'])
    # Turning a parent off must remove every branch field and all previous
    # branch text from preview, DOCX, PDF and standalone attachment controls.
    choose(page,'vehicle_encumbrance','Нет');expect(page.locator('#encumbrance_list')).to_have_count(0)
    expect(card(page,'vehicle_encumbrance_resolution')).to_have_count(0)
    choose(page,'vehicle_effective','С подписания');choose(page,'vehicle_copies','Три экземпляра')
    choose(page,'final_vehicle_trailer','Не передаётся');choose(page,'final_vehicle_marital',OMIT)
    choose(page,'payment','При подписании');expect(page.locator('#installment_rows')).to_have_count(0)
    choose(page,'acceptance','Самим договором');expect(page.locator('#vehicle_act_place')).to_have_count(0)
    choose(page,'final_vehicle_liability',OMIT);choose(page,'final_vehicle_refusal',OMIT)
    for id in LIABILITY+REFUSAL:expect(card(page,id)).to_have_count(0)
    choose(page,'final_vehicle_force',OMIT);choose(page,'disputes',OMIT);choose(page,'final_appendix','Нет')
    expect(page.get_by_role('button',name='Приложение — График платежей — Word')).to_have_count(0)
    expect(page.get_by_role('button',name='Приложение — проект акта приёма-передачи — Word')).to_have_count(0)
    pair(page,'vehicle-simple',['свободен от залога','Продавец Тест','Покупатель Тест'],markers+['Должность:','Тест собственного условия'])
    choose(page,'payment','Частичная предоплата')
    choose(page,'vehicle_balance_due','К указанной дате')
    page.locator('#structured_advance_amount').fill('100000')
    page.locator('#structured_advance_date').fill('2026-12-28')
    page.locator('#structured_balance_amount').fill('750000')
    page.locator('#vehicle_balance_date').fill('2027-02-18')
    pair(page,'vehicle-balance',['750000','18.02.2027','100000'],['ТЕСТ РАЗРЕШЕНИЕ 781','ТЕСТ ЭКЗЕМПЛЯРЫ 782','Как выбрать ответ','Что означает ваш выбор'])
    assert not errors,errors
    # Previous unselected/unknown answers must not become stronger guarantees
    # automatically. Preserve the original draft and entered factual values.
    legacy=browser.new_page()
    draft_key='dogovor-online-draft-kuplya-prodazha-avto:user:anonymous'
    old={'values':{'status1':'Физическое лицо','status2':'Физическое лицо','party1':'ТЕСТ СТАРЫЙ ЧЕРНОВИК','vin':'STOREDVIN123'},'answers':{'vehicle_encumbrance':'Не известны','vehicle_capacity':'Подтверждают','mileage':'Указать'},'custom':{}}
    legacy.goto(URL,wait_until='domcontentloaded')
    legacy.get_by_text('Черновик сохраняется автоматически').wait_for()
    legacy.evaluate('(data)=>localStorage.setItem(data.key,JSON.stringify(data.value))',{'key':draft_key,'value':old})
    legacy.reload(wait_until='domcontentloaded')
    legacy.get_by_text('Черновик сохраняется автоматически').wait_for()
    expect(legacy.locator('#party1')).to_have_value('ТЕСТ СТАРЫЙ ЧЕРНОВИК')
    expect(legacy.locator('#vin')).to_have_value('STOREDVIN123')
    assert card(legacy,'vehicle_encumbrance').locator('input:checked').count()==0
    assert legacy.evaluate('(k)=>JSON.parse(localStorage.getItem(k))',draft_key+'-legacy-v1')==old
    print('PASS vehicle: '+str(len(BASE_IDS))+' initial questions + tax and 15 conditional groups; '+str(sum(map(len,EXPECTED.values())))+' answer positions; both export formats, branch removal, legacy draft safety',flush=True)
    browser.close()
