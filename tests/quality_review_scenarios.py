"""Targeted second-pass QA of conditional terms, preview and both export formats.
All names, amounts and data are synthetic; no legal-completeness claim."""
import json, os, re, zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
import fitz
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'quality-review-scenarios'
OUT.mkdir(parents=True,exist_ok=True)
OMIT='Не включать условие'

def card(page,id):return page.locator('#choice_'+id)
def select(page,id,value):
    q=card(page,id)
    q.locator('label.contract-option').filter(has=page.locator('input[value='+json.dumps(value,ensure_ascii=False)+']')).click()
    expect(q.locator('input[value='+json.dumps(value,ensure_ascii=False)+']')).to_be_checked()
def fill(page,id,value):page.locator('#'+id).fill(value)
def complete(page):
    for _ in range(100):
        q=page.locator('.contract-question:not(.party-question):not(.answered)').first
        if not q.count():break
        omit=q.locator('label.contract-option').filter(has=page.locator('input[value='+json.dumps(OMIT,ensure_ascii=False)+']'))
        if omit.count():omit.click()
        else:q.locator('label.contract-option').first.click()
    else:raise AssertionError('unresolved choices')
    for field in page.locator('.contract-paper .contract-field input,.contract-paper .contract-field textarea,.contract-paper .contract-field select,.contract-paper .contract-table-editor input').all():
        if not field.is_visible() or not field.is_enabled() or field.input_value():continue
        if field.evaluate('(el)=>el.tagName')=='SELECT':field.select_option(index=1)
        elif field.get_attribute('inputmode') in ('decimal','numeric'):field.fill('2')
        elif field.get_attribute('type')=='date':field.fill('2026-12-28')
        else:field.fill('Данные испытания '+str(field.get_attribute('id')))
    expect(page.locator('.contract-progress-top b')).to_have_text('100%')
def normalized(s):return ' '.join(s.split())
def pair(page,slug,required,forbidden=(),numbered=False,signatures=None):
    complete(page)
    page.get_by_role('button',name='Предпросмотр').click()
    final=page.locator('.contract-final');expect(final).to_be_visible()
    preview=normalized(final.inner_text())
    if numbered:assert re.search(r'\b1\.1\.\s',preview),slug
    for ext,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with page.expect_download(timeout=30000) as e:
            page.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
        path=OUT/(slug+'.'+ext);e.value.save_as(path)
        assert path.stat().st_size>1000
        if ext=='docx':
            with zipfile.ZipFile(path) as z:
                assert z.testzip() is None
                xml=z.read('word/document.xml');assert b'Times New Roman' in xml
                content=normalized(' '.join(ET.fromstring(xml).itertext()))
        else:
            with fitz.open(path) as pdf:
                # The footer is not contract content. A clause may continue
                # at the top of the next page; retain every body word but
                # remove only the exact standalone page-number footer.
                content=normalized(' '.join(
                    block[4] for index,p in enumerate(pdf,1) for block in p.get_text('blocks')
                    if not (block[1]>p.rect.height-16*72/25.4 and
                            block[4].strip()==f'{index} / {len(pdf)}')))
        for marker in required:
            assert marker in preview and marker in content,(slug,ext,marker)
        for marker in forbidden:
            assert marker not in preview and marker not in content,(slug,ext,marker)
        if signatures is not None:assert content.count('Подпись:')==signatures,(slug,ext,content.count('Подпись:'))
        assert '[[field:' not in content and '[[choice:' not in content
    page.get_by_role('button',name='Редактировать',exact=True).click()
def new(browser,slug,advanced=True):
    page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(BASE+'/templates/'+slug+'/',wait_until='domcontentloaded')
    page.get_by_text('Черновик сохраняется автоматически').wait_for(timeout=15000)
    if advanced and page.get_by_role('button',name='Доп. настройки',exact=True).count():page.get_by_role('button',name='Доп. настройки',exact=True).click()
    for side in (1,2):
        page.locator('#status'+str(side)+' label.contract-option').first.click()
        fill(page,'party'+str(side),'Проверочный участник '+str(side))
    return page,errors

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    for slug in ['dogovor-postavki','okazanie-uslug','dogovor-arendy-kvartiry','zaim']:
        page,errors=new(browser,slug)
        select(page,'disputes','Претензионный порядок с точным сроком')
        expect(card(page,'review_court')).to_be_visible()
        fill(page,'review_claim_count','13');page.locator('#review_claim_unit').select_option('рабочих дней')
        select(page,'review_court','По соглашению сторон')
        fill(page,'review_court_name','Испытательный суд');fill(page,'review_court_address','Испытательный адрес')
        force='force' if slug=='okazanie-uslug' else 'contract_force'
        select(page,force,'Указать срок уведомления')
        fill(page,'review_force_count','3');page.locator('#review_force_unit').select_option('календарных дней');fill(page,'review_force_evidence','Испытательное уведомление')
        if card(page,'final_execution').count():
            select(page,'final_execution','Бумажные экземпляры')
            select(page,'review_copies','Указать количество и получателей')
            fill(page,'review_copy_count','3');fill(page,'review_copy_holders','Испытательные получатели')
        select(page,'final_appendix','Перечень с номерами и назначением')
        select(page,'final_attachment_mode','Перечень приложений')
        required=['13 рабочих дней','Испытательный суд','Испытательный адрес','Испытательное уведомление','3 календарных дней','Перечень приложений']
        if card(page,'review_copies').count():required+=['Испытательные получатели']
        pair(page,slug+'-detail',required,['Наименования, номера и даты документов:'],numbered=True)
        select(page,'disputes','По общим правилам')
        expect(card(page,'review_court')).to_have_count(0)
        select(page,force,OMIT);select(page,'final_appendix',OMIT);select(page,'final_attachment_mode',OMIT)
        if card(page,'final_execution').count():select(page,'final_execution','Электронный обмен');expect(card(page,'review_copies')).to_have_count(0)
        pair(page,slug+'-omit',['компетентным судом'],['Испытательный суд','Испытательный адрес','Испытательное уведомление','Испытательные получатели','13 рабочих дней'],numbered=True)
        if slug=='dogovor-postavki':
            select(page,'supply_list','Таблица нескольких позиций')
            for j,v in enumerate(['Испытательная позиция','2','шт.','150']):fill(page,'supply_rows-0-'+str(j),v)
            pair(page,slug+'-multiple',['Испытательная позиция','Спецификация поставки'],['СПЕЦИФИКАЦИЯ ТОВАРА','Приложение № 1 — Спецификация товара'],numbered=True)
            with fitz.open(OUT/(slug+'-multiple.pdf')) as pdf:
                table_text='\n'.join(p.get_text() for p in pdf)
                assert 'Наименование' in table_text and 'Количество' in table_text and re.search(r'1\nИспытательная\s+позиция',table_text), 'Specification column too narrow'
        assert not errors,errors;page.close();print('PASS closing and omission',slug,flush=True)
    cases=[
      ('dogovor-predvaritelnoy-kupli-prodazhi',[('term','Конкретная дата'),('advance','Задаток'),('review_prelim_seller_docs','Перечень документов')],{'review_prelim_seller_docs_terms':'Испытательный документ продавца'},['обязуются','не передаёт право собственности','Испытательный документ продавца'],None),
      ('dogovor-komissii',[('review_commission_guarantee','С ручательством'),('review_commission_proceeds','Указать срок и расчёт')],{'review_commission_guarantee_terms':'Испытательное ручательство','review_commission_proceeds_terms':'Испытательная выручка'},['Испытательное ручательство','Испытательная выручка','от своего имени за счёт комитента'],None),
      ('dogovor-sublicenzii',[('review_sublicense_consent','Отдельное письменное согласие'),('review_sublicense_limits','В пределах исходной лицензии')],{'review_sublicense_consent_doc':'Испытательное согласие лицензиара','review_sublicense_expiry':'Испытательные пределы лицензии'},['Лицензиат предоставляет сублицензиату','Испытательное согласие лицензиара','Испытательные пределы лицензии'],None),
      ('pretenziya-vozvrat-deneg',[('review_claim_reply','Почтовый адрес'),('review_claim_payment','Указать реквизиты')],{'review_claim_reply_post':'Испытательный ответный адрес','review_claim_payment_terms':'Испытательные реквизиты'},['Испытательный ответный адрес','Испытательные реквизиты','Прошу возвратить денежные средства'],1),
      ('akt-uslug',[('act_claims','С замечаниями'),('review_act_remedy','Указать порядок'),('review_act_volume','Частично')],{'review_act_remedy_terms':'Испытательные замечания','review_act_partial':'Испытанный частичный объём'},['Испытательные замечания','Испытанный частичный объём'],2),
      ('razdel-imushchestva',[('review_settlement_notary','Договориться о подготовке'),('review_settlement_home','Согласовать условия')],{'review_settlement_notary_terms':'Испытательная подготовка','review_settlement_home_terms':'Испытательное пользование жильём'},['нотариальному удостоверению','Испытательная подготовка','Испытательное пользование жильём'],2),
      ('dogovor-rassrochki',[('review_debt_term','До установленной даты'),('review_debt_overdue','Указать порядок')],{'review_debt_end_date':'2027-01-31','review_debt_overdue_terms':'Испытательный порядок просрочки'},['Испытательный порядок просрочки','Полное погашение предусмотрено'],2),
      ('rastorzhenie-dogovora',[('review_termination_survival','Указать условия'),('review_termination_sign','На бумаге')],{'review_termination_survival_terms':'Испытательные сохраняющиеся условия'},['Испытательные сохраняющиеся условия'],2),
    ]
    for slug,choices,fields,required,signatures in cases:
        page,errors=new(browser,slug)
        for id,value in choices:select(page,id,value)
        for id,value in fields.items():fill(page,id,value)
        pair(page,slug,required,signatures=signatures)
        if slug=='akt-uslug':
            select(page,'act_claims','Без замечаний');expect(card(page,'review_act_remedy')).to_have_count(0)
            pair(page,slug+'-no-remarks',['Испытанный частичный объём'],['Испытательные замечания'],signatures=2)
        assert not errors,errors;page.close();print('PASS specialized conditions',slug,flush=True)
    browser.close()
print('PASS second-pass review: 18 DOCX/PDF pairs, 12 template routes, conditional removal and form signatures',flush=True)
