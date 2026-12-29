"""Storage-specific QA of the standard journey, conditional fields and both export formats.
All names, amounts and data are synthetic; no legal-completeness claim."""
import json, os, re, zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
import fitz
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'storage-scenarios'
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
        page.locator('#status'+str(side)).get_by_text('Физическое лицо',exact=True).click()
        fill(page,'party'+str(side),'Проверочный участник '+str(side))
    return page,errors


def row(page,id,data):
    for j,value in enumerate(data):fill(page,id+'-0-'+str(j),value)


ORDER=['final_storage_object','final_storage_place','transfer_docs','term','storage_start','final_storage_use','final_storage_value','final_storage_third','final_storage_unclaimed','final_storage_loading','storage_access','storage_continued_fee','final_storage_calc','storage_costs','final_storage_extra_cost','final_storage_payment','storage_payment_event','final_storage_method','final_storage_insurance','storage_damaged_refusal','final_storage_loss','storage_post_expiry','final_storage_return_delay','storage_conditions_delay','final_storage_pay_delay','disputes','contract_force','contract_notice','storage_effective']
def options(page,id):return card(page,id).locator('input[type=radio]').evaluate_all('(els)=>els.map(el=>el.value)')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    for slug in ('dogovor-hraneniya','hranenie','dogovor-hraneniya-platnogo'):
        page,errors=new(browser,slug,advanced=False)
        assert page.locator('.contract-question:not(.party-question)').evaluate_all('(els)=>els.map(el=>el.id.replace("choice_",""))')==ORDER,slug
        for side in (1,2):
            assert page.locator('#status'+str(side)+' .party-status-label').all_inner_texts()==['Юридическое лицо','Индивидуальный предприниматель','Физическое лицо']
        assert options(page,'final_storage_object')==['Товар или продукция','Личные вещи','Транспорт','Скоропортящиеся товары','Перечень в описи','Свой вариант']
        assert options(page,'storage_access')==['Посещения не согласованы','После уведомления','Без предварительной заявки',OMIT,'Свой вариант']
        assert options(page,'final_storage_value')==['Конкретная оценка','Оценка не согласуется','Свой вариант']
        assert options(page,'final_storage_third')==['Только с согласием','Допускается с уведомлением','Свой вариант']
        assert options(page,'final_storage_unclaimed')==['Продолжить хранение','Распоряжение после предупреждения','Реализация по согласованной процедуре','Утилизация в разрешённых случаях',OMIT,'Свой вариант']
        assert options(page,'final_storage_calc')==['Фиксированная сумма','За час','За день','За месяц','По тарифам']+([] if slug=='dogovor-hraneniya-platnogo' else ['Безвозмездное хранение'])+['Свой вариант']
        select(page,'final_storage_object','Транспорт');fill(page,'storage_vehicle_vin','VINCONTROL')
        select(page,'final_storage_object','Перечень в описи')
        expect(page.locator('#storage_vehicle_vin')).to_have_count(0)
        row(page,'storage_inventory_table',['Тестовая вещь','1','Сохранная'])
        select(page,'final_storage_place','Закрытый склад')
        select(page,'transfer_docs','Квитанция')
        select(page,'term','Конкретная дата');fill(page,'storage_term_begin','2027-01-01');fill(page,'term_date','2027-02-01')
        select(page,'storage_start','От аванса');fill(page,'storage_start_advance','1000')
        select(page,'final_storage_use','Не разрешено')
        select(page,'final_storage_value','Конкретная оценка');fill(page,'storage_value_amount','35000')
        select(page,'final_storage_third','Допускается с уведомлением')
        select(page,'final_storage_unclaimed','Распоряжение после предупреждения');fill(page,'storage_collect_notice','10 календарных дней')
        select(page,'final_storage_loading','Поклажедатель')
        select(page,'storage_access','После уведомления');fill(page,'storage_visit_notice','2');page.locator('#storage_visit_unit').select_option('часов')
        select(page,'storage_continued_fee','По прежним ставкам')
        select(page,'final_storage_calc','За час');fill(page,'final_storage_hour','200')
        select(page,'storage_costs','Поэтапно');row(page,'storage_expense_table',['02.01.2027','500','Расходы'])
        select(page,'final_storage_extra_cost','Согласовать возмещение');fill(page,'storage_extra_pct','15')
        select(page,'final_storage_payment','Предоплата и доплата');fill(page,'storage_advance_pct','40');fill(page,'storage_advance_due','2027-01-01');fill(page,'storage_balance_due','ПлатёжДатой')
        select(page,'storage_payment_event','Возврат имущества')
        select(page,'final_storage_method','СБП')
        select(page,'final_storage_insurance','Оформляет хранитель');fill(page,'storage_insurance_cost','СтрахованиеТест')
        select(page,'storage_damaged_refusal','Допускается')
        select(page,'final_storage_loss','Компенсация части оценки');fill(page,'storage_damage_pct','40')
        select(page,'storage_post_expiry','По законодательству')
        select(page,'disputes','Согласованная подсудность');fill(page,'final_jurisdiction','Проверочный суд');fill(page,'storage_court_address','Проверочный адрес')
        select(page,'contract_force','Закрепить общую оговорку')
        select(page,'contract_notice','Лично и почтой')
        select(page,'storage_effective','При фактической передаче')
        for width in (1440,390,320):
            page.set_viewport_size({'width':width,'height':900})
            card(page,'storage_access').scroll_into_view_if_needed()
            assert page.locator('.contract-paper').evaluate('(el)=>el.scrollWidth<=el.clientWidth+3')
        page.set_viewport_size({'width':1440,'height':900})
        pair(page,slug+'-paid',['01.01.2027','01.02.2027','35000 руб.','2 часа','200 руб.','15%','40%','СтрахованиеТест','ПлатёжДатой','Проверочный суд','График компенсации расходов','Тестовая вещь'],['VINCONTROL'],numbered=True)
        if slug!='dogovor-hraneniya-platnogo':
            select(page,'final_storage_calc','Безвозмездное хранение')
            for id in ('final_storage_hour','storage_start_advance','storage_advance_pct','storage_extra_pct','storage_balance_due'):
                expect(page.locator('#'+id)).to_have_count(0)
            for id in ('storage_continued_fee','final_storage_payment','storage_payment_event','final_storage_method','final_storage_pay_delay'):
                expect(card(page,id)).to_have_count(0)
            select(page,'storage_start','От фактического приёма');fill(page,'storage_start_doc','Приёмный акт')
            expect(page.locator('#storage_extra_free_cap')).to_be_visible()
            fill(page,'storage_extra_free_cap','700')
            select(page,'final_storage_loss',OMIT)
            select(page,'disputes','По общим правилам')
            select(page,'final_storage_insurance',OMIT)
            pair(page,slug+'-free',['вознаграждение за хранение не устанавливается','700 руб.','Приёмный акт'],['200 руб.','15%','40%','ПлатёжДатой','Проверочный суд','СтрахованиеТест','VINCONTROL'],numbered=True)
        assert not errors,errors
        page.close()
    browser.close()
print('PASS storage: 3 standard routes, ordered questions, 5 export pairs, switching paid/free paths and removing stale fields',flush=True)
