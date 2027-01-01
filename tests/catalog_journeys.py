"""Check representative independently authored journeys and their exported clauses.
Not a claim of full legal or external branch equivalence. Uses synthetic data."""
import os, json, zipfile
from pathlib import Path
import fitz
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'catalog-journeys'
OUT.mkdir(parents=True,exist_ok=True)
def card(page,id):return page.locator('#choice_'+id)
def choose(page,id,option):
    c=card(page,id)
    expect(c).to_be_visible()
    c.locator('label.contract-option').filter(has=page.locator('input[value='+json.dumps(option,ensure_ascii=False)+']')).click()
def order(page,ids):
    actual=page.locator('.contract-paper .contract-question:not(.party-question)').evaluate_all("(els)=>els.map(el=>el.id.replace(/^choice_/,''))")
    assert len(actual)==len(set(actual)),actual
    assert all(x in actual for x in ids), (ids,actual)
    assert [actual.index(x) for x in ids]==sorted(actual.index(x) for x in ids), (ids,actual)
def complete(page):
    for side in (1,2):
        group=page.locator('#status'+str(side))
        if not group.locator('input:checked').count():group.locator('label.contract-option').first.click()
        page.locator('#party'+str(side)).fill('Тестовая сторона '+str(side))
    for _ in range(100):
        unanswered=page.locator('.contract-question:not(.party-question):not(.answered)')
        if not unanswered.count():break
        c=unanswered.first
        omit=c.locator('label.contract-option').filter(has=page.locator('input[value="Не включать условие"]'))
        (omit if omit.count() else c.locator('label.contract-option').first).click()
    else:raise AssertionError('Unresolved conditions')
    for f in page.locator('.contract-paper .contract-field input, .contract-paper .contract-field textarea, .contract-paper .contract-field select, .contract-paper .contract-table-editor input').all():
        if not f.is_visible() or not f.is_enabled() or f.input_value():continue
        if f.evaluate('(el)=>el.tagName')=='SELECT':f.select_option(index=1)
        elif f.get_attribute('inputmode') in ('decimal','numeric'):f.fill('2')
        elif f.get_attribute('type')=='date':f.fill('2026-12-29')
        else:f.fill('Согласованные контрольные сведения')
    expect(page.locator('.contract-progress-top b')).to_have_text('100%')
def normalized(s):return ' '.join(s.split())
def exports(page,slug,markers,absent=()):
    complete(page)
    page.get_by_role('button',name='Предпросмотр').click()
    final=page.locator('.contract-final')
    expect(final).to_be_visible()
    outputs=[normalized(final.inner_text())]
    for ext,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
        with page.expect_download(timeout=30000) as event:
            page.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
        path=OUT/(slug+'.'+ext);event.value.save_as(path)
        if ext=='docx':
            with zipfile.ZipFile(path) as z:
                import xml.etree.ElementTree as ET
                outputs.append(normalized(' '.join(ET.fromstring(z.read('word/document.xml')).itertext())))
        else:
            with fitz.open(path) as pdf:outputs.append(normalized(' '.join(p.get_text() for p in pdf)))
    for body in outputs:
        for text in markers:assert text in body,(slug,text,body)
        for text in absent:assert text not in body,(slug,text)
        assert '[[field:' not in body and '[[choice:' not in body and 'Как выбрать ответ' not in body
    page.get_by_role('button',name='Редактировать',exact=True).click()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    cases={
      'dogovor-postavki':'supply_goods_kind specific_condition payment tax payment_method term delivery supply_delivery_organizer supply_unload supply_transfer_doc supply_warranty final_supply_delivery_delay final_supply_remedy final_supply_pay_delay contract_force contract_end disputes contract_notice final_validity',
      'postavka':'supply_goods_kind specific_condition payment tax payment_method term delivery supply_delivery_organizer supply_unload supply_transfer_doc supply_warranty final_supply_delivery_delay final_supply_remedy',
      'dogovor-postavki-oborudovaniya':'supply_cadence payment tax payment_method term delivery supply_delivery_organizer supply_unload supply_transfer_doc specific_condition supply_warranty',
      'okazanie-uslug':'service_frequency third service_start service_price_kind final_service_guarantee service_confidential final_service_ip acceptance catalog_service_delay_provider final_service_defect_remedy force final_service_exit disputes service_termination service_validity',
      'dogovor-konsultacii':'third term price_calculation final_result_warranty final_fee_confidential final_delay_performer final_quality_remedy contract_force contract_end disputes contract_notice final_validity',
      'dogovor-razrabotki-sayta':'catalog_digital_object final_task_spec term catalog_digital_author service_delivery_form rights price_calculation third final_change_task final_author_warranty final_delay_performer contract_force contract_end disputes contract_notice final_validity',
      'dogovor-dizayna':'catalog_digital_object final_task_spec term service_delivery_form rights price_calculation third final_change_task final_author_warranty final_delay_performer',
      'podryad':'adapt_digital_stages catalog_work_permit third opening_work_materials term price_calculation acceptance work_warranty final_fee_confidential work_result_rights final_delay_performer final_quality_remedy work_retention contract_force contract_end disputes',
      'dogovor-arendy-kvartiry':'final_rent_ownership term housing_extension housing_residents final_housing_guests pets housing_smoking housing_meters maintenance rent_interval utilities housing_internet deposit payment_method housing_inventory final_housing_initial adapt_rent_return',
      'arenda':'journey_rent_asset_type term transfer transfer_docs specific_condition contract_force final_validity final_appendix premises_owner premises_identity premises_duration premises_extension premises_payment premises_deposit premises_vat premises_utilities premises_meters premises_internet premises_agent premises_equipment premises_repairs premises_use premises_late_transfer premises_late_payment premises_damage premises_late_return premises_termination premises_notices premises_disputes',
      'subarenda-pomeshcheniya':'term transfer transfer_docs specific_condition contract_force final_validity final_appendix premises_owner premises_identity premises_duration premises_extension premises_payment premises_deposit premises_vat premises_utilities premises_meters premises_internet premises_agent premises_equipment premises_repairs premises_use premises_sublease_consent premises_late_transfer premises_late_payment premises_damage premises_late_return premises_termination premises_notices premises_disputes',
      'dogovor-perevozki-gruza':'final_cargo_carrier final_cargo_subcontract catalog_cargo_retention final_cargo_route_stops catalog_cargo_preparation cargo_loading cargo_unloading cargo_accept cargo_insurance final_cargo_refusal payment catalog_cargo_wrong_info catalog_cargo_vehicle_failure final_cargo_wait final_cargo_loss',
      'prodazha-garazha':'sale_rights catalog_sale_credit catalog_sale_deposit payment payment_method final_property_expenses catalog_sale_broker final_property_registration transfer catalog_sale_items',
      'dogovor-zaloga':'opening_pledge_kind catalog_pledge_basis term pledge_possession final_pledge_substitute final_pledge_scope final_pledge_other_rights final_pledge_disposal catalog_pledge_later pledge_insurance final_pledge_risk catalog_pledge_current_repair catalog_pledge_major_repair final_pledge_enforcement',
      'trudovoy':'final_job_duties final_job_qualification final_job_type probation employment_term employment_worktime adapt_work_place final_job_rest final_wage_type final_wage_index catalog_job_special_conditions work_bonus employment_payment_method employment_pay_days final_job_guarantees final_job_work_product employment_discipline employment_liability employment_confidential catalog_job_employer_duties',
      'dogovor-sublicenzii':'catalog_sublicense_owner final_license_object license_type catalog_license_territory term catalog_license_delivery rights_price license_report sublicense final_license_control review_license_registration review_license_warranty',
      'nda':'final_nda_basis catalog_nda_categories final_nda_channel final_nda_receipt final_nda_medium catalog_nda_owner nda_return',
      'darenie-avtomobilya':'catalog_gift_value final_gift_relation vehicle_encumbrance transfer final_property_expenses catalog_gift_cancel',
    }
    specialist_cases={'dogovor-uborki-pomeshcheniya': 'cleaning_object adapt_digital_stages cleaning_worklist specific_condition cleaning_chemicals price_calculation payment cleaning_access special_cleaning_check cleaning_valuables cleaning_before', 'franshiza': 'final_license_object franchise_activity catalog_license_territory franchise_exclusive franchise_entry rights_price specific_condition review_license_registration final_license_control franchise_noncompete final_validity contract_end contract_force disputes contract_notice', 'obuchenie': 'education_student education_format education_program education_schedule education_fee education_cancel education_provider_cancel education_refund education_materials education_result final_execution', 'arenda-spectehniki': 'machine_operator machine_type machine_location machine_delivery machine_breakdown rent_interval machine_idle machine_payment deposit machine_insurance penalty machine_sublease contract_end', 'arenda-transporta-ekipazh': 'machine_type catalog_vehicle_rent_mode rent_interval machine_payment crew_operating_cost vehicle_insurance machine_breakdown crew_traffic_fines crew_cargo_risk penalty contract_end machine_sublease final_execution', 'repetitorstvo': 'education_student education_format education_program education_schedule education_fee education_cancel education_provider_cancel education_refund education_materials education_result special_tutor_homework final_execution', 'akt-sverki': 'reconciliation_scope reconciliation_period reconciliation_opening reconciliation_operations review_balance_basis act_claims reconciliation_penalty final_balance_settle final_act_sign', 'kliningovye-uslugi': 'cleaning_object adapt_digital_stages cleaning_worklist specific_condition cleaning_chemicals price_calculation payment cleaning_access special_cleaning_check cleaning_valuables cleaning_before', 'mena': 'exchange_object_1 exchange_object_2 difference transfer transfer_docs final_property_title final_exchange_condition exchange_hidden_defects final_exchange_third_rights penalty exchange_eviction final_property_expenses'}
    cases.update(specialist_cases)
    for slug,seq in cases.items():
        page=browser.new_page(viewport={'width':1440,'height':960},accept_downloads=True)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        if slug=='franshiza':
            page.add_init_script("""(() => {
                const key='dogovor-online-draft-franshiza:user:anonymous';
                if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({
                    values:{},custom:{},answers:{
                        franchise_entry:'Без отдельного вступительного платежа',
                        rights_price:'Без отдельных роялти'
                    }
                }));
            })()""")
        page.goto(BASE+'/templates/'+slug+'/',wait_until='domcontentloaded')
        page.get_by_text('Черновик сохраняется автоматически').wait_for()
        # Conditional elements in a route must appear before their successors.
        # Activate applicable parent choices for the explicitly tested path.
        if slug=='dogovor-sublicenzii':
            seq='catalog_sublicense_owner final_license_object license_type catalog_license_territory term catalog_license_delivery rights_price license_report sublicense final_license_control review_license_registration review_license_warranty'
        if slug in ('arenda','subarenda-pomeshcheniya'):
            expect(card(page,'premises_owner')).to_be_visible()
            complete(page)
            choose(page,'premises_identity','Достаточно адреса, площади и номера')
            if slug=='subarenda-pomeshcheniya':
                choose(page,'premises_sublease_consent','Согласие собственника получено')
        order(page,seq.split())
        if slug in specialist_cases:
            actual=page.locator('.contract-paper .contract-question:not(.party-question)').evaluate_all("(els)=>els.map(el=>el.id.replace(/^choice_/,''))")
            assert actual==seq.split(),(slug,actual,seq)
        if slug=='franshiza':
            for side in (1,2):
                assert page.locator('#status'+str(side)+' input').evaluate_all('(els)=>els.map(el=>el.value)')==['Юридическое лицо','Индивидуальный предприниматель']
            # A contradictory stored draft must leave an unresolved question,
            # not admit both no-payment answers.
            expect(page.locator('#choice_franchise_entry.answered, #choice_rights_price.answered')).to_have_count(1)
            choose(page,'franchise_entry','Без отдельного вступительного платежа')
            expect(card(page,'rights_price').locator('input[value="Без отдельных роялти"]')).to_have_count(0)
            choose(page,'franchise_entry','Разовая оплата')
            page.locator('#franchise_entry_amount').fill('123456')
            choose(page,'final_license_control','Установить дополнительные меры')
            order(page,'final_license_control franchise_quality_audit franchise_confidential_controls franchise_noncompete'.split())
            choose(page,'franchise_quality_audit','Плановые и внеплановые проверки')
            page.locator('#franchise_audit_terms').fill('Контрольные проверки франшизы')
            choose(page,'final_license_control','Применяются требования закона')
            expect(card(page,'franchise_quality_audit')).to_have_count(0)
            exports(page,slug,['123456','Вступительное вознаграждение'],['Контрольные проверки франшизы'])
        elif slug in ('obuchenie','repetitorstvo'):
            choose(page,'education_format','Онлайн с живым преподавателем')
            page.locator('#education_live_platform').fill('Контрольная учебная платформа')
            choose(page,'education_format','Очно')
            expect(page.locator('#education_live_platform')).to_have_count(0)
            page.locator('#education_place').fill('Контрольное учебное помещение')
            choose(page,'education_fee','Оплата каждого занятия')
            page.locator('#education_class_price').fill('1250')
            choose(page,'education_provider_cancel','Возврат и договорная неустойка')
            page.locator('#education_cancel_penalty').fill('680')
            exports(page,slug,['Контрольное учебное помещение','1250','680'],['Контрольная учебная платформа'])
        elif slug in ('dogovor-uborki-pomeshcheniya','kliningovye-uslugi'):
            choose(page,'price_calculation','Ставка за квадратный метр')
            page.locator('#cleaning_m2_rate').fill('725')
            choose(page,'cleaning_access','Ключи передаются по акту')
            page.locator('#cleaning_key_act').fill('Контрольный перечень ключей')
            choose(page,'cleaning_access','Пропуск по списку')
            expect(page.locator('#cleaning_key_act')).to_have_count(0)
            page.locator('#cleaning_access_list').fill('Контрольный список доступа')
            exports(page,slug,['725','Контрольный список доступа'],['Контрольный перечень ключей'])
        elif slug=='arenda-spectehniki':
            choose(page,'machine_operator','Машинист арендодателя')
            choose(page,'machine_idle','По отдельной сниженной ставке')
            page.locator('#machine_idle_rate').fill('1350')
            choose(page,'machine_location','На согласованном объекте')
            page.locator('#machine_site').fill('Контрольный объект эксплуатации')
            exports(page,slug,['1350','Контрольный объект эксплуатации','квалифицированным машинистом'])
        elif slug=='arenda-transporta-ekipazh':
            choose(page,'catalog_vehicle_rent_mode','По отдельным заявкам')
            page.locator('#crew_requests').fill('Контрольные заявки на транспорт')
            choose(page,'machine_breakdown','Предоставить замену в срок')
            page.locator('#machine_replace_due').fill('Контрольный срок замены')
            exports(page,slug,['Контрольные заявки на транспорт','Контрольный срок замены'])
        elif slug=='akt-sverki':
            choose(page,'review_balance_basis','Долг перед второй стороной')
            page.locator('#closing_balance').fill('4250')
            choose(page,'act_claims','Выявлены конкретные расхождения')
            page.locator('#recon_differences').fill('Контрольное расхождение расчёта')
            exports(page,slug,['4250','Контрольное расхождение расчёта'])
        elif slug=='mena':
            choose(page,'difference','Доплату вносит первая сторона')
            page.locator('#exchange_diff1').fill('55123')
            choose(page,'difference','Доплату вносит вторая сторона')
            expect(page.locator('#exchange_diff1')).to_have_count(0)
            page.locator('#exchange_diff2').fill('64123')
            choose(page,'final_exchange_third_rights','Раскрыты в перечне')
            page.locator('#exchange_encumbrance_list').fill('Контрольное обременение вещи')
            exports(page,slug,['64123','Контрольное обременение вещи'],['55123'])
        elif slug=='dogovor-postavki':
            choose(page,'supply_goods_kind','Ассортимент в спецификации')
            expect(card(page,'supply_list').locator('input[value="В основных полях"]')).to_have_count(0)
            choose(page,'supply_goods_kind','Готовые изделия')
            choose(page,'delivery','По адресу покупателя')
            page.locator('#catalog_supply_buyer_address').fill('Контрольный адрес покупателя')
            choose(page,'supply_delivery_organizer','Поставщик')
            choose(page,'payment','Оплата по заявкам и приложению')
            page.locator('#journey_supply_pay_schedule').fill('Контрольный график по заявкам')
            exports(page,slug,['Контрольный адрес покупателя','организует поставщик','Контрольный график по заявкам'])
        elif slug=='okazanie-uslug':
            choose(page,'service_price_kind','Фиксированная цена')
            order(page,'service_price_kind payment service_payment_method final_service_expenses final_service_guarantee catalog_service_delay_provider final_service_defect_remedy catalog_service_delay_customer'.split())
            choose(page,'catalog_service_delay_provider','Разовый штраф')
            page.locator('#catalog_service_delay_provider_fixed_amount').fill('1750')
            page.locator('#catalog_service_delay_provider_sum').fill('Контрольная причина просрочки')
            choose(page,'final_service_defect_remedy','Возврат уплаченных средств')
            exports(page,slug,['1750','Контрольная причина просрочки','возвращает средства'])
            choose(page,'service_price_kind','Безвозмездно')
            expect(card(page,'catalog_service_delay_customer')).to_have_count(0)
            expect(card(page,'payment')).to_have_count(0)
        elif slug=='dogovor-razrabotki-sayta':
            choose(page,'catalog_digital_object','Веб-сайт')
            choose(page,'catalog_digital_author','Исполнитель организует создание')
            exports(page,slug,['Вид результата','веб-сайт','привлечённые авторы'])
        elif slug=='arenda':
            expect(card(page,'final_rent_ownership')).to_have_count(0)
            expect(card(page,'final_rent_extension')).to_have_count(0)
            expect(card(page,'final_rent_internet')).to_have_count(0)
            expect(card(page,'catalog_rent_broker')).to_have_count(0)
            choose(page,'premises_agent','Да (50% от арендной платы)')
            page.locator('#premises_agent_terms').fill('Согласованная проверочная комиссия')
            choose(page,'premises_internet','Арендатор')
            exports(page,slug,['Согласованная проверочная комиссия','Услуги интернет-провайдера оплачивает арендатор'])
        elif slug=='podryad':
            choose(page,'catalog_work_permit','Необходимое разрешение имеется')
            page.locator('#catalog_work_permit_number').fill('Согласованное проверочное разрешение')
            choose(page,'journey_work_change','Согласованный лимит и процедура')
            page.locator('#journey_work_change_limit').fill('Контрольный лимит дополнительных работ')
            choose(page,'journey_work_change','Отдельное письменное согласование')
            expect(page.locator('#journey_work_change_limit')).to_have_count(0)
            choose(page,'journey_work_change','Согласованный лимит и процедура')
            expect(page.locator('#journey_work_change_limit')).to_have_value('Контрольный лимит дополнительных работ')
            exports(page,slug,['Согласованное проверочное разрешение','Контрольный лимит дополнительных работ'])
        elif slug=='dogovor-perevozki-gruza':
            choose(page,'final_cargo_subcontract','Разрешено с ответственностью перевозчика')
            choose(page,'catalog_cargo_wrong_info','Возмещение обоснованных убытков')
            choose(page,'journey_cargo_fee','По расстоянию или фактическому объёму')
            page.locator('#journey_cargo_tariff').fill('Контрольный тариф за тонну')
            exports(page,slug,['сохраняя ответственность','недостоверные сведения','Контрольный тариф за тонну'])
        elif slug=='prodazha-garazha':
            choose(page,'catalog_sale_credit','Кредитные средства')
            page.locator('#catalog_sale_credit_details').fill('Контрольное кредитное условие')
            exports(page,slug,['Контрольное кредитное условие'])
        elif slug=='subarenda-pomeshcheniya':
            expect(card(page,'final_rent_ownership')).to_have_count(0)
            expect(card(page,'catalog_subrent_consent')).to_have_count(0)
            expect(card(page,'premises_sublease_consent')).to_have_count(1)
            expect(card(page,'premises_disputes')).to_have_count(1)
        elif slug=='dogovor-sublicenzii':
            choose(page,'catalog_license_territory','Иная согласованная территория')
            page.locator('#territory').fill('Скрытая прежняя территория')
            choose(page,'catalog_license_territory','На территории Российской Федерации')
            expect(page.locator('#territory')).to_have_count(0)
            exports(page,slug,['на территории Российской Федерации'],['Скрытая прежняя территория'])
        elif slug=='dogovor-zaloga':
            choose(page,'catalog_pledge_basis','Возникнет в будущем')
            page.locator('#catalog_pledge_future').fill('Контрольное будущее обязательство')
            choose(page,'catalog_pledge_later','Ограничен условиями соглашения')
            exports(page,slug,['Контрольное будущее обязательство','ограничение последующего залога'])
        assert not errors,errors
        page.set_viewport_size({'width':390,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),slug
        page.close()
        print('PASS catalog workflow',slug,flush=True)
    browser.close()
print('PASS: 27 representative ordered journeys and 18 actual Word/PDF pairs',flush=True)
