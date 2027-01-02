"""Independent checks of observed opening decisions, role ordering and conditional fields.
These assertions concern the local implementation, not complete third-party equivalence."""
import json, os
from playwright.sync_api import sync_playwright, expect
BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
F='Физическое лицо'; L='Юридическое лицо'; I='Индивидуальный предприниматель'; S='Самозанятый'; X='Иностранный гражданин'; U='Учредитель организации'; O='Иной правовой статус'
profiles={
 'zaim':([F,L,I,U],[F,L,I],[1,2]),
 'procentny-zaim':([F,L,I,U],[F,L,I],[1,2]),
 'besprocentny-zaim':([F,L,I,U],[F,L,I],[1,2]),
 'kuplya-prodazha-avto':([F,L,I],[F,L,I],[1,2]),
 'dogovor-postavki':([L,I,F],[L,I,F],[1,2]),
 'podryad':([F,L,I],[F,S,X,I,L],[1,2]),
 'remont-kvartiry':([F,L,I],[F,S,X,I,L],[1,2]),
 'dogovor-montazha':([L,I,F,X],[L,I,F,S,X],[1,2]),
 'dogovor-remonta-pomeshcheniya':([L,I,F,X],[L,I,S,X],[1,2]),
 'dogovor-konsultacii':([F,I,L],[F,I,S,L],[1,2]),
 'yuridicheskie-uslugi':([F,I,L],[F,I,S,L],[1,2]),
 'okazanie-uslug':([F,I,L],[F,I,S,L,X],[1,2]),
 'obuchenie':([F,I,L],[F,I,S,L],[2,1]),
 'prokat':([S,I,L],[F,I,L],[2,1]),
 'dogovor-perevozki-gruza':([F,I,L],[I,L],[2,1]),
 'bezvozmezdnoe-polzovanie':([L,I,F,X],[L,I,F,X],[2,1]),
 'arenda-garazha':([F,L,I],[F,X,L,I],[1,2]),
 'arenda-sklada':([F,S,L,I],[F,S,L,I],[1,2]),
 'arenda-avtomobilya':([F,L,I],[F,L,I,X],[1,2]),
 'franshiza':([L,I],[L,I],[1,2]),
 'trudovoy':([L,I,F],[F,X],[1,2]),
 'avtorskiy-zakaz':([L,I,F,X],[I,F,X],[1,2]),
 'nda':([F,I,L,X],[F,I,L,X],[1,2]),
 'dogovor-zaloga':([F,I,L],[F,I,L],[1,2]),
 'dogovor-rassrochki':([F,I,L],[F,I,L],[1,2]),
 'remont-avtomobilya':([F,I,L],[F,S,I,L],[1,2]),
 'remont-tehniki':([F,L,I],[F,S,I,L],[1,2]),
 'dopolnitelnoe-soglashenie':([L,I,F,S,O],[L,I,F,S,O],[1,2]),
 'rastorzhenie-dogovora':([L,I,F,S,O],[L,I,F,S,O],[1,2]),
}
prefixes={
 'dogovor-postavki':'supply_goods_kind specific_condition payment tax payment_method term delivery',
 'postavka':'supply_goods_kind specific_condition payment tax payment_method term delivery',
 'podryad':'adapt_digital_stages catalog_work_permit third opening_work_materials term price_calculation',
 'remont-kvartiry':'adapt_digital_stages catalog_work_permit third opening_work_materials term price_calculation',
 'dogovor-montazha':'opening_build_object opening_build_scope',
 'dogovor-remonta-pomeshcheniya':'opening_repair_object opening_repair_scope',
 'dogovor-konsultacii':'third term price_calculation',
 'dogovor-konsultacionnyh-uslug':'third term price_calculation',
 'yuridicheskie-uslugi':'opening_legal_task opening_legal_credentials legal_authority third term price_calculation payment payment_method final_delay_performer final_quality_remedy final_delay_customer contract_force contract_end disputes contract_notice final_validity',
 'prokat':'opening_rental_asset opening_rental_title',
 'arenda-parkinga':'opening_parking_type opening_parking_limits',
 'arenda-zemelnogo-uchastka':'opening_land_scope final_rent_ownership term',
 'naym-zhilya':'opening_housing_kind final_rent_ownership term',
 'arenda-oborudovaniya':'opening_equipment_format final_rent_ownership opening_equipment_period',
 'trudovoy':'opening_job_position final_job_duties final_job_qualification',
 'okazanie-uslug':'service_frequency third service_start service_price_kind payment service_payment_method final_service_expenses',
 'nda':'final_nda_basis catalog_nda_categories final_nda_channel',
 'agentskiy-dogovor':'final_agency_frequency opening_agent_instructions agency_name',
 'dogovor-porucheniya':'final_agency_frequency catalog_mandate_authority opening_mandate_area',
 'dogovor-komissii':'opening_commission_subject opening_commission_channel term',
 'raspiska-dolga':'receipt_purpose opening_receipt_basis payment_method',
 
 'dogovor-zaloga':'opening_pledge_kind catalog_pledge_basis term pledge_possession final_pledge_substitute final_pledge_scope final_pledge_other_rights',
 'dogovor-rassrochki':'opening_debt_origin opening_debt_past_charges review_debt_term installment_table final_debt_interest payment_method final_debt_allocation review_debt_overdue',
 'remont-avtomobilya':'opening_auto_repair_kind third opening_auto_repair_site opening_auto_repair_transfer term opening_work_materials',
 'remont-tehniki':'adapt_digital_stages third opening_work_materials term',
 'partnerstvo':'semantic_coop_goal final_coop_contributions coop_decisions final_coop_authority final_coop_territory coop_profit final_coop_cost_limit final_coop_marketing final_coop_admin final_coop_distribution opening_coop_governance',
}
required_choices={
 'subarenda-pomeshcheniya':[
  'term','transfer','transfer_docs','specific_condition','contract_force','final_validity','final_appendix',
  'premises_owner','premises_identity','premises_duration','premises_extension','premises_payment',
  'premises_deposit','premises_vat','premises_utilities','premises_meters','premises_internet',
  'premises_agent','premises_equipment','premises_repairs','premises_use','premises_sublease_consent',
  'premises_late_transfer','premises_late_payment','premises_damage','premises_late_return',
  'premises_termination','premises_notices','premises_disputes'
 ]
}
def card(p,id):return p.locator('#choice_'+id)
def pick(p,id,value):
    card(p,id).locator('label.contract-option').filter(has=p.locator('input[value='+json.dumps(value,ensure_ascii=False)+']')).click()
def vals(p,id):return card(p,id).locator('input[type=radio]').evaluate_all('(els)=>els.map(e=>e.value)')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    for slug in dict.fromkeys([*profiles,*prefixes]):
        p=browser.new_page(viewport={'width':1440,'height':950})
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(BASE+'/templates/'+slug+'/',wait_until='domcontentloaded')
        p.get_by_text('Черновик сохраняется автоматически').wait_for()
        if slug in profiles:
            a,b,order=profiles[slug]
            actual=p.locator('.party-question').evaluate_all("(els)=>els.map(e=>Number(e.id.replace('status','')))")
            assert actual==order,(slug,actual,order)
            for side,expected in [(1,a),(2,b)]:
                actual=p.locator('#status'+str(side)+' input[type=radio]').evaluate_all('(els)=>els.map(e=>e.value)')
                assert actual==expected,(slug,side,actual,expected)
        if slug in prefixes or slug in required_choices:
            got=p.locator('.contract-question:not(.party-question)').evaluate_all("(els)=>els.map(e=>e.id.replace('choice_',''))")
        if slug in prefixes:
            expected=prefixes[slug].split()
            assert got[:len(expected)]==expected,(slug,got,expected)
        if slug in required_choices:
            missing=[qid for qid in required_choices[slug] if qid not in got]
            assert not missing,(slug,'missing required questions',missing,'actual',got)
        if slug=='dogovor-postavki':
            expect(card(p,'supply_list')).to_have_count(0)
            pick(p,'supply_goods_kind','Готовые изделия');expect(card(p,'supply_list')).to_have_count(0)
            pick(p,'supply_goods_kind','Ассортимент в спецификации');expect(card(p,'supply_list')).to_be_visible()
            assert vals(p,'supply_list')==['Таблица нескольких позиций']
        if slug=='okazanie-uslug':
            expect(card(p,'service_end')).to_have_count(0)
            pick(p,'service_start','Даты начала и завершения')
            expect(p.locator('#service_start_date')).to_be_visible()
            expect(p.locator('#service_end_date')).to_be_visible()
            pick(p,'service_start','В течение действия договора')
            expect(p.locator('#service_start_date')).to_have_count(0);expect(p.locator('#service_end_date')).to_have_count(0)
            pick(p,'service_start','С даты подписания')
            expect(card(p,'service_end')).to_be_visible()
        if slug=='partnerstvo':
            p.locator('#party_count').select_option('3');expect(p.locator('#status3')).to_be_visible()
            pick(p,'semantic_coop_goal','Совместное продвижение услуг')
            pick(p,'coop_decisions','Функции распределены между тремя участниками')
            expect(p.locator('#opening_coop_roles_three')).to_be_visible()
        if slug=='dogovor-montazha':
            pick(p,'opening_build_object','Монтаж');expect(p.locator('#opening_build_install')).to_be_visible()
            pick(p,'opening_build_object','Отделочные работы');expect(p.locator('#opening_build_install')).to_have_count(0)
        if slug=='arenda-parkinga':
            pick(p,'opening_parking_limits','По размеру');expect(p.locator('#opening_parking_size')).to_be_visible()
            pick(p,'opening_parking_limits','Дополнительных ограничений нет');expect(p.locator('#opening_parking_size')).to_have_count(0)
        if slug=='dogovor-zaloga':
            pick(p,'opening_pledge_kind','Недвижимое имущество');expect(p.locator('#opening_pledge_realty')).to_be_visible()
            pick(p,'opening_pledge_kind','Движимое имущество');expect(p.locator('#opening_pledge_realty')).to_have_count(0);expect(p.locator('#opening_pledge_movable')).to_be_visible()
        if slug=='dogovor-rassrochki':
            pick(p,'installment_table','Таблица');expect(p.locator('#installment_detail_rows')).to_be_visible()
            pick(p,'installment_table','Равные ежемесячные суммы');expect(p.locator('#installment_detail_rows')).to_have_count(0);expect(p.locator('#opening_debt_equal')).to_be_visible()
        if slug=='remont-avtomobilya':
            pick(p,'opening_auto_repair_kind','Ремонт двигателя');expect(p.locator('#opening_auto_repair_details_2')).to_be_visible()
            pick(p,'opening_auto_repair_kind','Ремонт коробки передач');expect(p.locator('#opening_auto_repair_details_2')).to_have_count(0);expect(p.locator('#opening_auto_repair_details_3')).to_be_visible()
        if slug=='dopolnitelnoe-soglashenie':
            p.locator('#status1 label.contract-option').filter(has=p.locator('input[value="Иной правовой статус"]')).click()
            expect(p.locator('#other_status1')).to_be_visible();expect(p.locator('#other_authority1')).to_be_visible()
            p.locator('#status1 label.contract-option').filter(has=p.locator('input[value="Физическое лицо"]')).click()
            expect(p.locator('#other_status1')).to_have_count(0)
        if slug=='trudovoy':
            expect(p.locator('#status2 .party-status-label').first).to_have_text('Гражданин России')
        assert not errors,errors
        p.close();print('PASS opening journey',slug,flush=True)
    browser.close()
