"""Specialist legal-services workflow: all 63 primary answers, dependent
fields, hidden-field exclusion, act generation, and three real export pairs.
This is a functional audit, not legal certification."""
import json, os, zipfile
from pathlib import Path
import fitz
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'legal-services'
OUT.mkdir(parents=True,exist_ok=True)
CUSTOM='Свой вариант'
OPTIONS={
 'opening_legal_task':['Подготовка документов','Представление интересов в суде','Участие в переговорах','Другие юридические услуги'],
 'opening_legal_credentials':['Высшее юридическое образование','Статус адвоката','Дополнительное подтверждение не требуется'],
 'legal_authority':['Нет','Да, нотариальная','Да, в простой письменной форме'],
 'third':['С привлечением третьих лиц','С согласия заказчика','Исполнитель лично'],
 'term':['Даты начала и окончания','После частичной предоплаты','После полной предоплаты','После подписания договора',CUSTOM],
 'price_calculation':['В рублях','В долларах США — фиксированный рублёвый эквивалент','В долларах США — курс на дату платежа',CUSTOM],
 'payment':['При приёмке услуг','Частичный аванс','Полная предварительная оплата','После оказания услуг',CUSTOM],
 'payment_method':['Наличными','Перевод на банковскую карту','Платёжным поручением','По выставленному счёту','Перевод на банковский счёт','Способ выбирает заказчик','Способ выбирает исполнитель',CUSTOM],
 'final_delay_performer':['Отдельное условие не включается','Фиксированный штраф','Пени за каждый день просрочки'],
 'final_quality_remedy':['Отдельное условие не включается','Устранить недостатки','Повторно оказать услуги','Вернуть оплату','Способ восстановления выбирает заказчик'],
 'final_delay_customer':['Отдельное условие не включается','Пени за каждый день просрочки','Фиксированный штраф'],
 'contract_force':['Общая оговорка','Отдельное условие не включается','Перечислить конкретные обстоятельства'],
 'contract_end':['Отдельное условие не включается','По предусмотренным законом основаниям','Уточнить основания и сроки'],
 'disputes':['По установленным законом правилам','Суд согласован сторонами'],
 'contract_notice':['Личное вручение','Почтовое отправление','Курьерская доставка','По электронной почте','Любой из перечисленных способов',CUSTOM],
 'final_validity':['До исполнения всех обязательств','До установленной даты','В течение согласованного периода'],
}
def period(id):return [id+'_days',id+'_unit']
AUTH=['legal_authority_date','legal_authority_scope','legal_authority_duration']
FIELDS={
 ('opening_legal_task','Подготовка документов'):['opening_legal_docs'],
 ('opening_legal_task','Представление интересов в суде'):['legal_court_instance','opening_legal_court'],
 ('opening_legal_task','Участие в переговорах'):['opening_legal_talks'],
 ('opening_legal_task','Другие юридические услуги'):['opening_legal_other'],
 ('legal_authority','Да, нотариальная'):AUTH,
 ('legal_authority','Да, в простой письменной форме'):AUTH,
 ('term','Даты начала и окончания'):['legal_start_date','legal_end_date'],
 ('term','После частичной предоплаты'):period('legal_term'),
 ('term','После полной предоплаты'):period('legal_term'),
 ('term','После подписания договора'):period('legal_term'),
 ('price_calculation','В рублях'):['legal_price_rub'],
 ('price_calculation','В долларах США — фиксированный рублёвый эквивалент'):['legal_price_usd','legal_price_words','legal_price_rub'],
 ('price_calculation','В долларах США — курс на дату платежа'):['legal_price_usd','legal_price_words'],
 ('payment','Частичный аванс'):['structured_advance_amount','structured_balance_amount',*period('legal_payment_balance')],
 ('payment','После оказания услуг'):period('legal_payment_after'),
 ('final_delay_performer','Фиксированный штраф'):[*period('final_delay_performer_grace'),'final_delay_performer_fine'],
 ('final_delay_performer','Пени за каждый день просрочки'):[*period('final_delay_performer_grace'),'final_delay_performer_percent','final_delay_performer_cap'],
 ('final_quality_remedy','Устранить недостатки'):period('legal_fix'),
 ('final_quality_remedy','Вернуть оплату'):period('legal_refund'),
 ('final_quality_remedy','Способ восстановления выбирает заказчик'):[*period('legal_remedy_select'),*period('legal_fix'),*period('legal_refund')],
 ('final_delay_customer','Пени за каждый день просрочки'):[*period('final_delay_customer_grace'),'final_delay_customer_percent','final_delay_customer_cap'],
 ('final_delay_customer','Фиксированный штраф'):[*period('final_delay_customer_grace'),'final_delay_customer_fine'],
 ('contract_force','Перечислить конкретные обстоятельства'):['legal_force_events'],
 ('contract_end','Уточнить основания и сроки'):[*period('legal_end_pay'),*period('legal_end_info'),*period('legal_end_service')],
 ('disputes','По установленным законом правилам'):period('legal_claim'),
 ('disputes','Суд согласован сторонами'):[*period('legal_claim'),'legal_court_name','legal_court_address'],
 ('contract_notice','По электронной почте'):period('legal_originals'),
 ('contract_notice','Любой из перечисленных способов'):period('legal_originals'),
 ('final_validity','До установленной даты'):['legal_valid_until'],
 ('final_validity','В течение согласованного периода'):['legal_valid_from','legal_valid_to'],
}
assert sum(map(len,OPTIONS.values()))==63
def card(p,id):return p.locator('#choice_'+id)
def pick(p,id,option):
    card(p,id).locator('label.contract-option').filter(has=p.locator('input[value='+json.dumps(option,ensure_ascii=False)+']')).click()
def field_ids(p,id):
    return card(p,id).locator('.contract-result .contract-field input, .contract-result .contract-field textarea, .contract-result .contract-field select').evaluate_all('(els)=>els.map(e=>e.id)')
def fill(p):
    for f in p.locator('.contract-paper .contract-field input, .contract-paper .contract-field select, .contract-paper .contract-field textarea').all():
        if not f.is_visible() or not f.is_enabled() or f.input_value():continue
        if f.evaluate('(el)=>el.tagName')=='SELECT':f.select_option(index=1)
        elif f.get_attribute('type')=='date':f.fill('2027-01-15')
        elif f.get_attribute('inputmode') in ('decimal','numeric'):f.fill('100' if f.get_attribute('inputmode')=='decimal' else '5')
        else:f.fill('Проверочные данные '+str(f.get_attribute('id')))
def preview_export(p,name,present,absent=()):
    fill(p)
    expect(p.locator('.contract-progress-top b')).to_have_text('100%')
    p.get_by_role('button',name='Предпросмотр').click()
    final=p.locator('.contract-final');expect(final).to_be_visible()
    preview=' '.join(final.inner_text().split())
    for marker in ['Форма акта сдачи и приёмки юридических услуг'.lower(),*present]:assert marker.lower() in preview.lower(),(name,marker,preview[:2000])
    for marker in absent:assert marker not in preview,(name,marker)
    for ext,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with p.expect_download(timeout=30000) as event:p.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
        path=OUT/(name+'.'+ext);event.value.save_as(path)
        assert path.stat().st_size>1000
        if ext=='pdf':
            with fitz.open(path) as doc:body=' '.join(' '.join(pg.get_text() for pg in doc).split())
        else:
            from xml.etree import ElementTree as ET
            with zipfile.ZipFile(path) as z:body=' '.join(' '.join(ET.fromstring(z.read('word/document.xml')).itertext()).split())
        for marker in present:assert marker.lower() in body.lower(),(name,ext,marker)
        for marker in absent:assert marker not in body,(name,ext,marker)
        assert '[[field:' not in body and '[[choice:' not in body
    p.get_by_role('button',name='Редактировать',exact=True).click()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    p=browser.new_page(viewport={'width':1440,'height':950},accept_downloads=True)
    errors=[];p.on('pageerror',lambda err:errors.append(str(err)))
    p.goto(BASE+'/templates/yuridicheskie-uslugi/',wait_until='domcontentloaded')
    p.get_by_text('Черновик сохраняется автоматически').wait_for()
    assert p.locator('.contract-question:not(.party-question)').evaluate_all("(els)=>els.map(e=>e.id.replace('choice_',''))")==list(OPTIONS)
    for id,options in OPTIONS.items():
        assert card(p,id).locator('input[type=radio]').evaluate_all('(els)=>els.map(e=>e.value)')==options,(id,options)
        expect(card(p,id).locator('input[type=radio]').first).to_be_checked()
        for option in options:
            pick(p,id,option)
            if option==CUSTOM:
                expect(card(p,id).locator('textarea.contract-custom')).to_be_visible()
                card(p,id).locator('textarea.contract-custom').fill('Тестовая индивидуальная формулировка')
            else:
                assert field_ids(p,id)==FIELDS.get((id,option),[]),(id,option,field_ids(p,id))
        pick(p,id,options[0])
    for id in ['legal_place',*period('legal_accept'),*period('legal_silence')]:expect(p.locator('#'+id)).to_be_visible()
    p.locator('#party1').fill('Тест Заказчик');p.locator('#party2').fill('Тест Исполнитель')
    p.locator('#opening_legal_docs').fill('Подготовить проект искового заявления')
    p.locator('#legal_price_rub').fill('50000')
    preview_export(p,'legal-basic',['Подготовить проект искового заявления','50000'],['Нотариальные расходы'])
    # Conditional questions visible only in extended settings remain optional
    # for a non-professional provider. The contract remains ready to export.
    expect(card(p,'tax')).to_have_count(0)
    p.get_by_role('button',name='Доп. настройки',exact=True).click()
    expect(card(p,'tax')).to_be_visible()
    expect(card(p,'tax').get_by_text('Необязательная настройка. Можно не выбирать ответ.',exact=True)).to_be_visible()
    expect(p.locator('.contract-progress-top b')).to_have_text('100%')
    p.get_by_role('button',name='Доп. настройки',exact=True).click()
    expect(card(p,'tax')).to_have_count(0)
    # Choosing the professional role makes the tax question available.
    p.locator('#status2').get_by_text('Юридическое лицо',exact=True).click()
    expect(card(p,'tax')).to_be_visible()
    p.locator('#status2').get_by_text('Физическое лицо',exact=True).click()
    expect(card(p,'tax')).to_have_count(0)

    # Every specialised input must be tied to the current answer, not a
    # previously visited branch. Test court to negotiation and back.
    pick(p,'opening_legal_task','Представление интересов в суде');p.locator('#legal_court_instance').fill('Скрытая инстанция')
    pick(p,'opening_legal_task','Участие в переговорах');expect(p.locator('#legal_court_instance')).to_have_count(0)
    p.locator('#opening_legal_talks').fill('Согласование условий поставки')
    pick(p,'opening_legal_credentials','Статус адвоката')
    pick(p,'legal_authority','Да, нотариальная');p.locator('#legal_authority_scope').fill('Участие в согласовании условий')
    pick(p,'term','После частичной предоплаты')
    pick(p,'payment','Частичный аванс');p.locator('#structured_advance_amount').fill('20000');p.locator('#structured_balance_amount').fill('30000')
    pick(p,'payment_method','По выставленному счёту')
    pick(p,'final_delay_performer','Фиксированный штраф');p.locator('#final_delay_performer_fine').fill('4000')
    pick(p,'final_quality_remedy','Способ восстановления выбирает заказчик')
    pick(p,'final_delay_customer','Пени за каждый день просрочки')
    pick(p,'contract_force','Перечислить конкретные обстоятельства');p.locator('#legal_force_events').fill('Чрезвычайное наводнение')
    pick(p,'contract_end','Уточнить основания и сроки')
    pick(p,'disputes','Суд согласован сторонами');p.locator('#legal_court_name').fill('Согласованный районный суд')
    pick(p,'contract_notice','По электронной почте')
    pick(p,'final_validity','До установленной даты')
    preview_export(p,'legal-extended',['Согласование условий поставки','Нотариальные расходы','4000','Чрезвычайное наводнение','Согласованный районный суд'],['Скрытая инстанция','Подготовить проект искового заявления'])
    pick(p,'price_calculation','В долларах США — курс на дату платежа')
    expect(p.locator('#structured_advance_amount')).to_have_count(0)
    expect(p.locator('#structured_balance_amount')).to_have_count(0)
    p.locator('#legal_price_usd').fill('1000');p.locator('#legal_price_words').fill('одна тысяча')
    p.locator('#legal_advance_usd').fill('400');p.locator('#legal_balance_usd').fill('600')
    pick(p,'legal_authority','Нет');expect(p.locator('#legal_authority_scope')).to_have_count(0)
    pick(p,'contract_notice',CUSTOM);card(p,'contract_notice').locator('textarea.contract-custom').fill('Передача через согласованный кабинет.')
    preview_export(p,'legal-usd-custom',['1000','400','600','Передача через согласованный кабинет'],['20000','30000','Нотариальные расходы','Скрытая инстанция'])
    p.get_by_role('button',name='Сохранить документ',exact=True).click()
    expect(p.get_by_text('Документ сохранён в «Мои документы».')).to_be_visible()
    document_id=p.evaluate("""() => { for(let i=0;i<localStorage.length;i++){ try{const v=JSON.parse(localStorage.getItem(localStorage.key(i))||'null'); if(v?.documentId&&v?.values?.legal_advance_usd==='400'&&v?.values?.legal_balance_usd==='600') return v.documentId;}catch{} } return null; }""")
    assert document_id,'saved legal-services document id not found'
    p.goto(p.url.split('?')[0]+'?document='+document_id,wait_until='domcontentloaded')
    p.get_by_text('Черновик сохраняется автоматически').wait_for()
    expect(p.locator('#legal_advance_usd')).to_have_value('400')
    expect(card(p,'contract_notice').locator('textarea.contract-custom')).to_have_value('Передача через согласованный кабинет.')
    assert not errors,errors
    print('PASS legal services: 16 ordered groups, 63 answers, branch-specific fields, 3 PDF/DOCX pairs and saved-document reopen')
    browser.close()
