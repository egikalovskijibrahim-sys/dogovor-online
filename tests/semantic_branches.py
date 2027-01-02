"""Regression checks for newly observed functional decisions (not legal certification)."""
import os, json, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import fitz
from xml.etree import ElementTree as ET
BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'semantic-branches'
OUT.mkdir(parents=True,exist_ok=True)
FEE='dogovor-ekspertizy dogovor-soprovozhdeniya dogovor-fotosyomki dogovor-videosemki fotograf-uslugi videosemka veterinarnye-uslugi organizaciya-meropriyatiya perevod-dokumentov tehnicheskaya-podderzhka dogovor-vedeniya-socsetey smm-uslugi seo-uslugi marketingovye-uslugi dogovor-sozdaniya-logotipa razrabotka-mobilnogo-prilozheniya remont-tehniki landshaftnye-raboty izgotovlenie-mebeli'.split()
OTHER={
 'dogovor-arendy-instrumenta': 'semantic_rent_period',
 'dogovor-arendy-motocikla':'semantic_rent_period',
 'dogovor-predvaritelnoy-kupli-prodazhi':'semantic_prelim_object',
 'tovarny-znak':'assignment_materials',
 'dostavka-tovarov':'semantic_cargo_price_mode',
 'arenda-reklamnogo-mesta':'rent_interval',
 'repetitorstvo':'education_format',
 'pretenziya-vozvrat-deneg':'semantic_claim_consumer',
 'dogovor-sovmestnoy-deyatelnosti':'semantic_coop_goal',
}
def card(page,id):return page.locator('#choice_'+id)
def option(page,id,value):return card(page,id).locator('label.contract-option').filter(has=page.locator('input[value='+json.dumps(value,ensure_ascii=False)+']'))
def choose(page,id,value):
    expect(card(page,id)).to_be_visible()
    option(page,id,value).click()
def visible(page,id):expect(card(page,id)).to_be_visible()
def missing(page,id):expect(card(page,id)).to_have_count(0)
def complete(page):
    for side in (1,2):
        status=page.locator('#status'+str(side))
        if not status.locator('input:checked').count():status.locator('label.contract-option').first.click()
        page.locator('#party'+str(side)).fill('Тестовая сторона '+str(side))
    for _ in range(100):
        pending=page.locator('.contract-question:not(.party-question):not(.answered)')
        if not pending.count():break
        choice=pending.first
        omit=choice.locator('label.contract-option').filter(has=page.locator('input[value="Не включать условие"]'))
        (omit if omit.count() else choice.locator('label.contract-option').first).click()
    else:raise AssertionError('Unresolved conditions')
    for f in page.locator('.contract-paper .contract-field input, .contract-paper .contract-field textarea, .contract-paper .contract-field select, .contract-paper .contract-table-editor input').all():
        if not f.is_visible() or not f.is_enabled() or f.input_value():continue
        if f.evaluate('(el)=>el.tagName')=='SELECT':f.select_option(index=1)
        elif f.get_attribute('inputmode') in ('decimal','numeric'):f.fill('2')
        elif f.get_attribute('type')=='date':f.fill('2027-01-15')
        else:f.fill('Контрольные сведения')
    expect(page.locator('.contract-progress-top b')).to_have_text('100%')
def exported(page,slug,check,absent=()):
    complete(page)
    page.get_by_role('button',name='Предпросмотр').click()
    bodies=[' '.join(page.locator('.contract-final').inner_text().split())]
    for extension,name in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with page.expect_download(timeout=30000) as event:
            page.locator('.contract-download').get_by_role('button',name=name,exact=True).click()
        path=OUT/(slug+'.'+extension);event.value.save_as(path)
        if extension=='docx':
            with zipfile.ZipFile(path) as z:bodies.append(' '.join(' '.join(ET.fromstring(z.read('word/document.xml')).itertext()).split()))
        else:
            with fitz.open(path) as pdf:bodies.append(' '.join(' '.join(p.get_text() for p in pdf).split()))
    for body in bodies:
        for marker in check:assert marker in body,(slug,marker)
        for marker in absent:assert marker not in body,(slug,marker)
        assert '[[field:' not in body and '[[choice:' not in body
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    for slug in [*FEE,*OTHER,'okazanie-uslug','mena']:
        page=browser.new_page(viewport={'width':1440,'height':960},accept_downloads=True)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(BASE+'/templates/'+slug+'/',wait_until='domcontentloaded')
        page.get_by_text('Черновик сохраняется автоматически').wait_for()
        if slug in FEE or slug=='okazanie-uslug':
            base=slug=='okazanie-uslug'
            price='service_price_kind' if base else 'price_calculation'
            method='service_payment_method' if base else 'payment_method'
            visible(page,'payment');visible(page,method)
            choose(page,price,'Фиксированная цена' if base else 'Фиксированная сумма')
            if base:page.get_by_role('button',name='Доп. настройки',exact=True).click()
            choose(page,method,'Платёжным поручением')
            page.locator('#semantic_payment_order').fill('Проверочный номер поручения 87654')
            choose(page,price,'Безвозмездно')
            missing(page,'payment');missing(page,method)
            expect(page.locator('#semantic_payment_order')).to_have_count(0)
            choose(page,price,'Фиксированная цена' if base else 'Фиксированная сумма')
            visible(page,method);expect(page.locator('#semantic_payment_order')).to_have_value('Проверочный номер поручения 87654')
            if slug in ('dogovor-ekspertizy','dogovor-vedeniya-socsetey','dogovor-fotosyomki','okazanie-uslug'):
                choose(page,price,'Безвозмездно')
                exported(page,slug,[],['Проверочный номер поручения 87654'])
        elif slug in ('dogovor-arendy-instrumenta','dogovor-arendy-motocikla'):
            visible(page,'semantic_rent_period')
            choose(page,'semantic_rent_period','На часы')
            expect(option(page,'rent_interval','После каждого месяца')).to_have_count(0)
            choose(page,'semantic_rent_period','На длительный срок')
            choose(page,'rent_interval','После каждого месяца')
            page.locator('#semantic_rent_month_post').fill('Расчёт в третий рабочий день')
            choose(page,'deposit','Возврат обеспечения после аренды')
            page.locator('#semantic_rent_return_deposit').fill('12345')
            if slug=='dogovor-arendy-instrumenta':exported(page,slug,['Расчёт в третий рабочий день','12345'])
        elif slug=='dogovor-predvaritelnoy-kupli-prodazhi':
            choose(page,'semantic_prelim_object','Недвижимость');visible(page,'semantic_prelim_extract')
            choose(page,'semantic_prelim_extract','Указать выписку и данные объекта')
            page.locator('#semantic_prelim_extract_terms').fill('Контрольная выписка 42424')
            choose(page,'semantic_prelim_object','Движимое имущество')
            missing(page,'semantic_prelim_extract');missing(page,'final_preliminary_registration')
            exported(page,slug,[],['Контрольная выписка 42424'])
        elif slug=='tovarny-znak':
            choose(page,'assignment_materials','Электронный комплект')
            expect(page.locator('#semantic_mark_electronic')).to_be_visible()
            page.locator('#semantic_mark_electronic').fill('Электронный комплект файла КОНТРОЛЬ')
            exported(page,slug,['Электронный комплект файла КОНТРОЛЬ'])
        elif slug=='dostavka-tovarov':
            choose(page,'semantic_cargo_price_mode','По продолжительности перевозки')
            expect(page.locator('#price')).to_have_count(0)
            page.locator('#semantic_cargo_rate_time').fill('Согласованный тариф за час')
            exported(page,slug,['Согласованный тариф за час'])
        elif slug=='arenda':
            choose(page,'premises_owner','Нет')
            page.locator('#premises_owner_basis').fill('Доверенность № 77-2027')
            choose(page,'premises_duration','Более одного года')
            choose(page,'premises_extension','Предусмотрено (автоматическая индексация стоимости)')
            page.locator('#premises_indexation').fill('Индексация один раз в год по согласованному индексу')
            choose(page,'premises_vat','Нет (указать основание освобождения от НДС)')
            page.locator('#premises_vat_basis').fill('Освобождение согласно применимому налоговому режиму')
            choose(page,'premises_utilities','Арендатор (только счётчики)')
            page.locator('#premises_meter_terms').fill('Показания до 25 числа каждого месяца')
            choose(page,'premises_meters','Передаёт арендатор')
            page.locator('#premises_meter_tenant').fill('Передача через личный кабинет до 25 числа')
            choose(page,'premises_internet','Арендатор')
            choose(page,'premises_agent','Да (произвольная сумма)')
            page.locator('#premises_agent_custom').fill('Комиссия 15000 рублей агенту')
            choose(page,'premises_equipment','С мебелью и оборудованием')
            page.locator('#premises_inventory').fill('Столы, стулья, кондиционер; состояние исправное')
            choose(page,'premises_repairs','Иное распределение')
            page.locator('#premises_repair_terms').fill('Текущий ремонт арендатор, аварийные системы арендодатель')
            choose(page,'premises_use','Дополнительные ограничения')
            page.locator('#premises_use_limits').fill('Вывеска по согласованию, доступ с 08:00 до 22:00')
            choose(page,'premises_late_transfer','Процент за каждый день просрочки')
            page.locator('#premises_transfer_penalty').fill('0,1 процента от месячной платы')
            choose(page,'premises_late_payment','Процент за каждый день просрочки')
            page.locator('#premises_payment_penalty').fill('0,05 процента от задолженности')
            choose(page,'premises_damage','Возмещение убытков и выплата штрафа')
            page.locator('#premises_damage_terms').fill('Штраф 5000 рублей при подтверждённом нарушении')
            choose(page,'premises_late_return','Процент за каждый день просрочки')
            page.locator('#premises_return_penalty').fill('Двойная дневная ставка за период просрочки')
            choose(page,'premises_termination','Подробно описываются в договоре')
            page.locator('#premises_termination_terms').fill('Существенное нарушение после письменного уведомления')
            choose(page,'premises_notices','Электронная почта')
            choose(page,'premises_disputes','10 календарных дней')
            page.locator('#premises_notice_emails').fill('rent@example.test и owner@example.test')
            choose(page,'premises_payment','Предварительная оплата за месяц')
            page.locator('#premises_rent_amount').fill('80000')
            page.locator('#premises_rent_due').fill('До 5 числа каждого месяца')
            choose(page,'premises_deposit','Предусмотрен: возвращается арендатору после аренды')
            page.locator('#deposit_sum').fill('50000')
            page.locator('#deposit_rules').fill('Возврат в течение 10 дней после акта возврата')
            exported(page,slug,['Доверенность № 77-2027','государственную регистрацию','Индексация один раз в год','Освобождение согласно применимому налоговому режиму','Показания до 25 числа','Комиссия 15000 рублей','80000 руб.','50000 руб.','Столы, стулья, кондиционер','Вывеска по согласованию','0,1 процента от месячной платы','0,05 процента от задолженности','Существенное нарушение после письменного уведомления','10 календарных дней'])
        elif slug=='subarenda-pomeshcheniya':
            choose(page,'premises_sublease_consent','Согласие собственника получено')
            page.locator('#premises_sublease_document').fill('Согласие собственника № 15 от 10.01.2027')
            exported(page,slug,['Согласие собственника № 15 от 10.01.2027'])
        elif slug=='arenda-reklamnogo-mesta':
            choose(page,'rent_interval','После окончания размещения')
            expect(page.locator('#semantic_ad_pay_end')).to_be_visible()
        elif slug=='repetitorstvo':
            choose(page,'education_format','Очно');visible(page,'semantic_tutor_lesson_place')
            expect(option(page,'semantic_tutor_lesson_place','Ссылка и платформа')).to_have_count(0)
            choose(page,'semantic_tutor_lesson_place','Адрес занятий')
            page.locator('#semantic_tutor_place').fill('Контрольный адрес очного занятия')
            choose(page,'education_format','Онлайн с живым преподавателем')
            expect(page.locator('#semantic_tutor_place')).to_have_count(0)
            choose(page,'semantic_tutor_lesson_place','Ссылка и платформа')
            page.locator('#semantic_tutor_platform').fill('Контрольная платформа занятий')
            exported(page,slug,['Контрольная платформа занятий'],['Контрольный адрес очного занятия'])
        elif slug=='pretenziya-vozvrat-deneg':
            choose(page,'semantic_claim_consumer','Для личных нужд')
            choose(page,'semantic_claim_term','Указать конкретную дату')
            expect(page.locator('#semantic_claim_deadline')).to_be_visible()
        elif slug=='dogovor-sovmestnoy-deyatelnosti':
            choose(page,'semantic_coop_goal','Создание и коммерциализация цифрового результата')
            choose(page,'semantic_coop_losses','Убытки в непокрытой части')
            choose(page,'semantic_coop_limit','Лимит в денежной сумме')
            page.locator('#semantic_coop_limit_money').fill('Контрольный согласованный предел')
            exported(page,slug,['Контрольный согласованный предел'])
        elif slug=='mena':
            choose(page,'exchange_object_1','Автомобиль')
            visible(page,'exchange_1_vehicle_kit');missing(page,'exchange_2_vehicle_kit')
            choose(page,'exchange_1_vehicle_kit','Указать комплект и документы')
            page.locator('#exchange_1_kit_terms').fill('Контрольные ключи автомобиля')
            choose(page,'exchange_object_1','Животное')
            visible(page,'exchange_1_animal_docs');missing(page,'exchange_1_vehicle_kit')
            choose(page,'exchange_object_2','Машина или оборудование')
            visible(page,'exchange_2_warranty');missing(page,'exchange_2_animal_docs')
            choose(page,'difference','Доплату вносит первая сторона')
            visible(page,'exchange_difference_method');visible(page,'exchange_difference_timing')
            choose(page,'exchange_difference_method','Безналичный перевод')
            page.locator('#exchange_difference_account').fill('Контрольный получатель доплаты')
            choose(page,'difference','Без доплаты')
            missing(page,'exchange_difference_timing');missing(page,'exchange_difference_method')
            choose(page,'transfer','Одновременная передача по акту')
            exported(page,slug,['проект двустороннего акта передачи'],['Контрольные ключи автомобиля','Контрольный получатель доплаты'])
        assert not errors,(slug,errors)
        print('PASS',slug,flush=True)
        page.close()
    browser.close()
print('PASS: 28 related forms + general services and exchange',flush=True)
