"""Loan-specific QA of conditional terms, preview and both export formats.
All names, amounts and data are synthetic; no legal-completeness claim."""
import json, os, re, zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
import fitz
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'loan-scenarios'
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
                content=normalized(' '.join(p.get_text() for p in pdf))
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


def row(page,id,data):
    for j,value in enumerate(data):fill(page,id+'-0-'+str(j),value)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=new(browser,'zaim')
    assert page.locator('#status1 .party-status-label').all_inner_texts()==['Физическое лицо','Индивидуальный предприниматель','Юридическое лицо','Учредитель организации']
    page.locator('#status1 label.contract-option').filter(has=page.locator('input[value="Учредитель организации"]')).click()
    page.locator('#status2 label.contract-option').filter(has=page.locator('input[value="Юридическое лицо"]')).click()
    fill(page,'founder_company1','Испытательная организация')
    fill(page,'price','60000')
    transfer=card(page,'loan_transfer')
    assert transfer.locator('label.contract-option').filter(has=page.locator('input[value="Частями по графику"]')).is_visible()
    select(page,'loan_transfer','Частями по графику')
    expect(page.locator('#loan_issue_rows')).to_be_visible()
    expect(card(page,'final_loan_disbursement')).to_have_count(0)
    assert transfer.locator('label.contract-option').filter(has=page.locator('input[value="Частями по графику"]')).is_visible()
    select(page,'loan_transfer','Наличными')
    expect(page.locator('#loan_issue_rows')).to_have_count(0)
    select(page,'final_loan_disbursement','К определённой дате')
    fill(page,'loan_issue_date','2026-12-28')
    select(page,'loan_transfer_place','Указать адрес')
    fill(page,'loan_issue_place','Контрольный адрес выдачи')
    select(page,'loan_issue_receipt','Подготовить расписку')
    select(page,'adapt_interest','Годовая ставка')
    fill(page,'annual_rate','17')
    select(page,'adapt_interest','Дневная ставка')
    assert page.locator('#annual_rate').count()==0
    fill(page,'daily_rate','0.05')
    select(page,'adapt_loan_repayment','Ежемесячно')
    fill(page,'loan_monthly_amount','15000')
    select(page,'adapt_loan_repayment','Еженедельно')
    assert page.locator('#loan_monthly_amount').count()==0
    fill(page,'loan_weekly_start','2027-01-04')
    fill(page,'loan_weekly_amount','12000')
    fill(page,'loan_weekly_end','2027-02-01')
    select(page,'loan_final_installment','Отдельная сумма последнего платежа')
    fill(page,'loan_last_amount','12000')
    select(page,'payment_method','Наличными')
    select(page,'loan_return_place','Указать адрес')
    fill(page,'loan_repayment_place','Контрольный адрес возврата')
    select(page,'loan_return_receipt','Подготовить расписку')
    select(page,'loan_purpose','Целевой заём')
    fill(page,'loan_use','Контрольная цель')
    select(page,'loan_collateral','Залог имущества')
    fill(page,'loan_pledge_property','Контрольное оборудование')
    fill(page,'loan_pledge_terms','Контрольное оформление залога')
    select(page,'final_loan_return_delay','Пени и штраф')
    fill(page,'final_loan_return_delay_combined','Контрольная неустойка')
    pair(page,'zaim-daily-weekly',[
        'Дневная ставка','еженедельными платежами','Контрольный адрес выдачи','Контрольный адрес возврата','Контрольная цель',
        'Контрольное оборудование','Контрольная неустойка','проект расписки заёмщика','проект расписки займодавца','Испытательная организация'
    ],['по годовой ставке 17%','ежемесячными платежами'],numbered=True)
    select(page,'loan_transfer','Банковский перевод')
    select(page,'payment_method','Безналичный перевод')
    select(page,'loan_collateral','Без обеспечения')
    select(page,'loan_purpose','Без отдельной цели')
    select(page,'adapt_interest','Беспроцентный заём')
    select(page,'adapt_loan_repayment','В конкретную дату')
    fill(page,'repayment_date','2027-02-01')
    for field in ['loan_issue_place','loan_repayment_place','daily_rate','loan_pledge_property','loan_use','loan_weekly_amount']:
        assert page.locator('#'+field).count()==0
    pair(page,'zaim-branch-removal',['без согласованного целевого назначения','Проценты за пользование займом не предусмотрены'],['Контрольное оборудование','Контрольный адрес выдачи','Контрольный адрес возврата','Контрольная цель','проект расписки заёмщика','проект расписки займодавца','Дневная ставка'],numbered=True)
    assert not errors,errors
    page.close()
    page,errors=new(browser,'procentny-zaim')
    fill(page,'price','60000');fill(page,'rate','10 %');fill(page,'interest_order','Порядок начисления контрольный')
    select(page,'loan_transfer','Банковский перевод')
    select(page,'final_loan_disbursement','По графику выдачи')
    row(page,'loan_issue_rows',['28.12.2026','60000','Контрольная выдача'])
    select(page,'loan_interest_basis','Годовая')
    select(page,'loan_interest_calculation','Согласовать особый расчёт')
    fill(page,'loan_interest_formula','Контрольная формула')
    select(page,'adapt_loan_repayment','Табличный график')
    row(page,'loan_return_rows',['01.02.2027','60000','Контрольный возврат'])
    pair(page,'procentny-zaim-schedules',['График выдачи займа','График возврата займа','Контрольная выдача','Контрольный возврат','Контрольная формула','Порядок начисления контрольный'],numbered=True)
    assert not errors,errors
    page.close()
    # The exact screenshot scenario: choosing an annual rate immediately
    # renders a structured legal calculation (not another mandatory question).
    page,errors=new(browser,'zaim',advanced=False)
    select(page,'payment_method','Наличными')
    assert card(page,'loan_return_place').count()==0
    assert card(page,'loan_return_receipt').count()==0
    page.get_by_role('button',name='Доп. настройки',exact=True).click()
    expect(card(page,'loan_return_place')).to_be_visible()
    select(page,'loan_return_place','Указать адрес')
    fill(page,'loan_repayment_place','Сохранённый адрес')
    page.get_by_role('button',name='Доп. настройки',exact=True).click()
    expect(page.locator('#loan_repayment_place')).to_have_value('Сохранённый адрес')
    select(page,'payment_method','Безналичный перевод')
    expect(card(page,'loan_return_place')).to_have_count(0)
    assert card(page,'final_loan_early').count()==0
    fill(page,'price','100000')
    select(page,'loan_transfer','Банковский перевод')
    select(page,'final_loan_disbursement','К определённой дате')
    fill(page,'loan_issue_date','2026-12-28')
    select(page,'adapt_interest','Месячная ставка')
    fill(page,'monthly_rate','3')
    fill(page,'repayment_date','2027-01-27')
    expect(page.locator('#loan_calc_total')).to_have_value('103000.00')
    select(page,'adapt_interest','Дневная ставка')
    fill(page,'daily_rate','0.05')
    expect(page.locator('#loan_calc_total')).to_have_value('101500.00')
    select(page,'adapt_interest','Годовая ставка с базой 365 дней')
    fill(page,'annual_rate','35')
    expect(card(page,'loan_interest_calculation')).to_have_count(0)
    expect(page.locator('#loan_rate_words')).to_have_value('тридцать пять')
    expect(page.locator('#repayment_date')).to_be_visible()
    fill(page,'repayment_date','2026-12-27')
    expect(page.locator('#loan_calc_total')).to_have_value('')
    expect(page.locator('.loan-calculation-note.invalid')).to_be_visible()
    fill(page,'repayment_date','2027-01-27')
    expect(page.locator('#loan_calc_days')).to_have_value('30')
    expect(page.locator('#loan_calc_interest')).to_have_value('2876.71')
    expect(page.locator('#loan_calc_total')).to_have_value('102876.71')
    expect(page.locator('#loan_calc_total')).to_be_disabled()
    expect(card(page,'adapt_interest').locator('.contract-clause-number').nth(2)).to_have_text('2.2.1. ')
    fill(page,'price','200000')
    expect(page.locator('#loan_calc_interest')).to_have_value('5753.42')
    fill(page,'price','100000')
    select(page,'adapt_loan_repayment','Еженедельно')
    expect(page.locator('#loan_calc_total')).to_have_count(0)
    select(page,'adapt_loan_repayment','В конкретную дату')
    expect(page.locator('#loan_calc_total')).to_have_value('102876.71')
    for width in (1440,390,320):
        page.set_viewport_size({'width':width,'height':900})
        card(page,'adapt_interest').scroll_into_view_if_needed()
        assert page.locator('.contract-paper').evaluate('(el)=>el.scrollWidth<=el.clientWidth+3')
        card(page,'adapt_interest').screenshot(path=str(OUT/('annual-calculation-'+str(width)+'.png')))
    page.set_viewport_size({'width':1440,'height':900})
    # Standard options and conditional content in the closing sections.
    def options(id):return card(page,id).locator('input[type=radio]').evaluate_all('(els)=>els.map(el=>el.value)')
    assert options('contract_end')==[OMIT,'Подробная настройка займа','По установленному законом порядку','Свой вариант']
    assert options('disputes')==['По общим правилам','Согласованная подсудность','Свой вариант']
    assert options('contract_force')==[OMIT,'Общая оговорка о форс-мажоре','Согласованный перечень событий','Свой вариант']
    assert options('final_appendix')==['Да','Нет']
    select(page,'contract_end','Подробная настройка займа')
    fill(page,'loan_end_notice_days','15');fill(page,'loan_end_missed_payments','3');fill(page,'loan_end_issue_delay','7')
    select(page,'disputes','Согласованная подсудность')
    fill(page,'loan_claim_days','12')
    page.locator('#loan_claim_unit').select_option('рабочих дней')
    fill(page,'final_jurisdiction','Проверочный суд')
    fill(page,'loan_court_address','Проверочный адрес суда')
    select(page,'contract_force','Согласованный перечень событий')
    fill(page,'loan_force_events','Проверочное чрезвычайное обстоятельство')
    select(page,'final_appendix','Да')
    for id in ('loan_appendix_issue','loan_appendix_return'):
        assert options(id)==['Да','Нет','Свой вариант']
        select(page,id,'Да')
    row(page,'loan_appendix_issue_rows',['28.12.2026','100000','Проверочное приложение выдачи'])
    row(page,'loan_appendix_return_rows',['27.01.2027','100000','Проверочное приложение возврата'])
    pair(page,'zaim-annual-365',['тридцать пять','2.2.1. Проценты','Количество календарных дней пользования займом: 30','2876.71 руб.','102876.71 руб.','28.12.2026','27.01.2027','12 рабочих дней','Проверочный суд','Проверочный адрес суда','Проверочное чрезвычайное обстоятельство','Проверочное приложение выдачи','Проверочное приложение возврата','График выдачи займа','График возврата займа'],['рассчитываются автоматически','Как определяется сумма начисленных процентов'],numbered=True)
    select(page,'contract_end',OMIT)
    select(page,'disputes','По общим правилам')
    page.locator('#loan_claim_unit').select_option('месяцев');fill(page,'loan_claim_days','2')
    expect(page.locator('#final_jurisdiction')).to_have_count(0)
    select(page,'contract_force','Общая оговорка о форс-мажоре')
    expect(page.locator('#loan_force_events')).to_have_count(0)
    select(page,'final_appendix','Нет')
    expect(card(page,'loan_appendix_issue')).to_have_count(0)
    expect(card(page,'loan_appendix_return')).to_have_count(0)
    pair(page,'zaim-closing-exclusions',['2 месяцев','После устранения препятствия'],['Проверочный суд','Проверочный адрес суда','Проверочное чрезвычайное обстоятельство','Проверочное приложение выдачи','Проверочное приложение возврата','График выдачи займа','График возврата займа'],numbered=True)
    assert not errors,errors
    page.close()

    page,errors=new(browser,'procentny-zaim')
    fill(page,'price','36600');fill(page,'rate','10 %')
    select(page,'loan_transfer','Банковский перевод')
    select(page,'final_loan_disbursement','К определённой дате')
    fill(page,'loan_issue_date','2027-12-30')
    select(page,'loan_interest_basis','Годовая')
    fill(page,'repayment_date','2028-01-02')
    select(page,'adapt_loan_repayment','В конкретную дату')
    expect(page.locator('#loan_calc_days')).to_have_value('3')
    expect(page.locator('#loan_calc_interest')).to_have_value('30.03')
    expect(page.locator('#loan_calc_total')).to_have_value('36630.03')
    pair(page,'procentny-annual-actual',['365 или 366 дней','30.03 руб.','36630.03 руб.','30.12.2027','02.01.2028'],['рассчитываются автоматически'],numbered=True)
    assert not errors,errors
    page.close()

    page,errors=new(browser,'besprocentny-zaim',advanced=False)
    fill(page,'price','2000')
    select(page,'loan_transfer','Банковский перевод')
    select(page,'final_loan_disbursement','К определённой дате');fill(page,'loan_issue_date','2026-12-28')
    select(page,'adapt_loan_repayment','В конкретную дату');fill(page,'repayment_date','2027-01-31')
    select(page,'loan_collateral','Без обеспечения')
    select(page,'loan_purpose','Без отдельной цели')
    assert page.locator('#choice_adapt_interest,#choice_loan_interest_basis,#choice_final_interest_frequency,#choice_loan_interest_calculation').count()==0
    pair(page,'besprocentny-zaim',['Заём предоставляется без процентов','31.01.2027','без согласованного целевого назначения'],numbered=True)
    assert not errors,errors
    page.close()
    browser.close()
print('PASS money loans: 7 export pairs, closing options and exclusions, 365-day calculation, calendar-year calculation with leap year, automatic recalculation, responsive layout, conditional removal, receipts and schedules')
