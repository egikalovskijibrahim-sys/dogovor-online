"""Acceptance QA of newly implemented concrete scenarios and advisory checks.
All names, amounts and data are synthetic; no legal-completeness claim."""
import json, os, re, zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
import fitz
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'closure-scenarios'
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
                # Page numbers are outside the contract body and must not split a clause.
                content=normalized(' '.join(re.sub(r'(?m)^\s*\d+\s*/\s*\d+\s*$', '', p.get_text()) for p in pdf))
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
    page,errors=new(browser,'kuplya-prodazha')
    select(page,'sale_object_category','Оборудование')
    fill(page,'sale_machine_specs','Проверочная модель станка')
    fill(page,'sale_goods_count','3')
    fill(page,'sale_goods_unit','шт.')
    select(page,'sale_packaging','Оборотная тара возвращается')
    fill(page,'sale_pack_days','1')
    page.locator('#sale_pack_unit').select_option('календарных дней')
    fill(page,'sale_pack_terms','Проверочная тара')
    select(page,'sale_detailed_liability','Отдельные условия')
    select(page,'sale_seller_delay','Разовый штраф')
    fill(page,'sale_seller_delay_fixed_amount','1250')
    fill(page,'sale_seller_delay_sum','Проверочная причина штрафа')
    select(page,'tax','НДС 22%')
    fill(page,'preset_vat_sum','2200')
    page.locator('#preset_vat_mode').select_option('в составе согласованной цены')
    select(page,'transfer','После оплаты')
    select(page,'payment','После исполнения')
    expect(page.locator('.contract-timing-warning')).to_be_visible()
    select(page,'payment','Полная предоплата')
    expect(page.locator('.contract-timing-warning')).to_have_count(0)
    pair(page,'sale-detailed',['Проверочная модель станка','Проверочная тара','1 календарного дня','Проверочная причина штрафа','22%; сумма налога 2200'],['Проверьте порядок расчётов'])
    select(page,'sale_detailed_liability','По общим правилам')
    expect(card(page,'sale_seller_delay')).to_have_count(0)
    pair(page,'sale-ordinary',['Проверочная модель станка'],['Проверочная причина штрафа'])
    assert not errors,errors;page.close()

    page,errors=new(browser,'dogovor-postavki')
    select(page,'supply_goods_kind','Пищевая продукция')
    fill(page,'supply_food_condition','Проверочное условие температуры и срока')
    select(page,'term','После полной оплаты')
    fill(page,'supply_full_days','2')
    page.locator('#supply_full_unit').select_option('рабочих дней')
    select(page,'payment','Полная предоплата')
    select(page,'tax','НДС 10%')
    fill(page,'preset_vat_sum','1000')
    page.locator('#preset_vat_mode').select_option('сверх согласованной цены')
    select(page,'supply_warranty','Без дополнительной гарантии')
    select(page,'final_supply_remedy','Соразмерное снижение цены')
    select(page,'final_supply_delivery_delay','Уменьшение цены за задержку')
    fill(page,'supply_reduce_rate','1')
    fill(page,'supply_reduce_limit','10')
    pair(page,'supply-variants',['Проверочное условие температуры и срока','2 рабочих дней','10%; сумма налога 1000','соразмерном снижении цены'],['Условие прежнего черновика'])
    assert not errors,errors;page.close()

    page,errors=new(browser,'tehnicheskaya-podderzhka')
    select(page,'price_calculation','Фиксированная сумма')
    select(page,'term','После полной оплаты')
    fill(page,'final_task_days','Проверочный скрытый срок')
    select(page,'price_calculation','Безвозмездно')
    expect(card(page,'tax')).to_have_count(0)
    expect(card(page,'term').locator('input[value="После полной оплаты"]')).to_have_count(0)
    expect(page.locator('#final_task_days')).to_have_count(0)
    select(page,'term','Конкретная дата')
    select(page,'price_calculation','Фиксированная сумма')
    expect(card(page,'tax')).to_be_visible()
    select(page,'special_support_priority','Единый срок реакции')
    fill(page,'support_single_sla','Проверочный регламент реакции')
    pair(page,'technical-service',['Проверочный регламент реакции','Фактически выполненные работы или оказанные услуги'],['Проверочный скрытый срок','Фактически переданное имущество','Состояние имущества и замечания'])
    select(page,'special_support_priority','Не включать условие')
    pair(page,'technical-service-omitted',['Фактически выполненные работы или оказанные услуги'],['Проверочный регламент реакции','Фактически переданное имущество','Состояние имущества и замечания'])
    assert not errors,errors;page.close()

    page,errors=new(browser,'dogovor-hraneniya')
    select(page,'storage_paid','Платное хранение')
    select(page,'transfer','После оплаты')
    fill(page,'transfer_after','Проверочный скрытый срок')
    select(page,'storage_paid','Безвозмездное')
    expect(card(page,'tax')).to_have_count(0)
    expect(card(page,'transfer').locator('input[value="После оплаты"]')).to_have_count(0)
    expect(page.locator('#transfer_after')).to_have_count(0)
    select(page,'transfer','В день подписания')
    select(page,'storage_paid','Платное хранение')
    expect(card(page,'tax')).to_be_visible()
    select(page,'tax','НДС 5%')
    fill(page,'preset_vat_sum','500')
    page.locator('#preset_vat_mode').select_option('в составе согласованной цены')
    pair(page,'storage-tax',['5%; сумма налога 500'],['Проверочный скрытый срок'])
    select(page,'storage_paid','Безвозмездное')
    pair(page,'storage-free',[],['5%; сумма налога 500'])
    assert not errors,errors;page.close()

    for slug in ['dareniye','darenie-avtomobilya','bezvozmezdnoe-polzovanie','polzovanie-avtomobilem']:
        page,errors=new(browser,slug)
        expect(card(page,'transfer').locator('input[value="После оплаты"]')).to_have_count(0)
        assert not errors,errors;page.close()
    browser.close()
print('PASS: concrete sale, supply, technical support, storage, gratuitous transfer, advisory timing, 7 DOCX/PDF pairs',flush=True)
