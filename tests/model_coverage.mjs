// No runtime dependency beyond Node 22+: import a temporary copy with explicit
// TypeScript extensions so the coverage test exercises the same model as Next.
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const temp=mkdtempSync(join(tmpdir(),'contract-model-'));
try {
 for(const name of ['templates','reference-templates','expanded-templates','expanded-contract-model','service-editor','contract-models','scenario-options','functional-scenarios','catalog-journeys','document-tables','generated-attachments','party-roster','party-journeys','vehicle-calculations','loan-calculations','vehicle-guide','question-editor-copy']){
  const code=readFileSync('lib/'+name+'.ts','utf8').replace(/from '\.\/([\w-]+)'/g,"from './$1.ts'");
  writeFileSync(join(temp,name+'.ts'),code);
 }
 const {activeEditorChoices}=await import(pathToFileURL(join(temp,'service-editor.ts')).href);
 const nested=[{id:'root',options:['on','off']},{id:'child',options:['on','off'],when:a=>a.root==='on'},{id:'grandchild',options:['yes'],when:a=>a.child==='on'}];
 assert.deepEqual(activeEditorChoices(nested,{root:'off',child:'on',grandchild:'yes'},{}).map(q=>q.id),['root']);
 assert.deepEqual(activeEditorChoices(nested,{root:'on',child:'on',grandchild:'yes'},{}).map(q=>q.id),['root','child','grandchild']);
 const optionConditional=[{id:'fee',options:['paid','free'],texts:['','']},{id:'transfer',options:['on-payment','on-date'],texts:['PAYMENT CLAUSE','DATE CLAUSE'],details:{'on-payment':[{id:'paid_field'}],'on-date':[{id:'date_field'}]},optionWhen:(o,a)=>o!=='on-payment'||a.fee!=='free'},{id:'child',options:['yes'],texts:[''],when:a=>a.transfer==='on-payment'}];
 const free=activeEditorChoices(optionConditional,{fee:'free',transfer:'on-payment',child:'yes'});
 assert.deepEqual(free.map(q=>q.id),['fee','transfer']);
 assert.deepEqual(free[1].options,['on-date']);
 assert.deepEqual(free[1].texts,['DATE CLAUSE']);
 assert.equal(free[1].details['on-payment'],undefined);
 assert.equal(activeEditorChoices(optionConditional,{fee:'paid',transfer:'on-payment'}).length,3);
 const {originalTemplates:templates}=await import(pathToFileURL(join(temp,'templates.ts')).href);
 const {primaryPartyStatuses,statusOptionText}=await import(pathToFileURL(join(temp,'party-journeys.ts')).href);
 const premisesStatuses=['Физическое лицо','Самозанятый','Юридическое лицо','Индивидуальный предприниматель'];
 for(const slug of ['arenda','arenda-ofisa','subarenda-pomeshcheniya']){
  const template=templates.find(t=>t.slug===slug);assert(template,slug+' template exists');
  assert.deepEqual(primaryPartyStatuses(template,1,[]),premisesStatuses,slug+' landlord statuses');
  assert.deepEqual(primaryPartyStatuses(template,2,[]),premisesStatuses,slug+' tenant statuses');
  assert.equal(statusOptionText(template,1,'Самозанятый'),'Самозанятый гражданин',slug+' self-employed label');
 }
 const {contractModel}=await import(pathToFileURL(join(temp,'contract-models.ts')).href);
 const {questionContext,editorQuestionTitle,editorOptionLabel,exampleClause,additionalEditorOptions}=await import(pathToFileURL(join(temp,'question-editor-copy.ts')).href);
 const {vehicleTaxTotals,VAT_INCLUDED,VAT_ON_TOP}=await import(pathToFileURL(join(temp,'vehicle-calculations.ts')).href);
 const tax=(price,rate,mode)=>vehicleTaxTotals({price,vehicle_tax_rate:rate,vehicle_tax_price_mode:mode});
 assert.deepEqual(tax('1220000','22',VAT_INCLUDED),{vehicle_tax_amount:'220000.00',vehicle_total_due:'1220000.00'});
 assert.deepEqual(tax('1220000','22',VAT_ON_TOP),{vehicle_tax_amount:'268400.00',vehicle_total_due:'1488400.00'});
 assert.deepEqual(tax('10,01','20',VAT_ON_TOP),{vehicle_tax_amount:'2.00',vehicle_total_due:'12.01'});
 assert.deepEqual(tax('1234','0',VAT_INCLUDED),{vehicle_tax_amount:'0.00',vehicle_total_due:'1234.00'});
 for(const [price,rate,mode] of [['','22',VAT_INCLUDED],['1000','101',VAT_ON_TOP],['1000','22',''],['-3','22',VAT_INCLUDED]])assert.deepEqual(tax(price,rate,mode),{vehicle_tax_amount:'',vehicle_total_due:''});

 const {ANNUAL_365,ANNUAL_ACTUAL,BASIS_365,BASIS_ACTUAL,loanInterestTotals,loanRateWords}=await import(pathToFileURL(join(temp,'loan-calculations.ts')).href);
 const fixed=(price,rate,start,end,basis='365')=>loanInterestTotals({price,loan_issue_date:start,repayment_date:end},rate,basis);
 assert.deepEqual(fixed('100000','35','2026-12-28','2027-01-27'),{loan_calc_days:'30',loan_calc_interest:'2876.71',loan_calc_total:'102876.71'});
 assert.deepEqual(fixed('36600','10 %','2027-12-30','2028-01-02','actual'),{loan_calc_days:'3',loan_calc_interest:'30.03',loan_calc_total:'36630.03'});
 assert.deepEqual(fixed('10000','5,25','2028-02-28','2028-03-01'),{loan_calc_days:'2',loan_calc_interest:'2.88',loan_calc_total:'10002.88'});
 assert.deepEqual(fixed('1000','0','2026-12-28','2026-12-28'),{loan_calc_days:'0',loan_calc_interest:'0.00',loan_calc_total:'1000.00'});
 for(const [start,end] of [['2026-12-29','2026-12-28'],['2027-02-30','2027-03-02'],['','2027-03-02']])assert.equal(fixed('1000','10',start,end).loan_calc_total,'');
 assert.deepEqual(fixed('100000','3','2026-12-28','2027-01-27','30'),{loan_calc_days:'30',loan_calc_interest:'3000.00',loan_calc_total:'103000.00'});
 assert.deepEqual(fixed('100000','0.05','2026-12-28','2027-01-07','day'),{loan_calc_days:'10',loan_calc_interest:'500.00',loan_calc_total:'100500.00'});
 const standardModel=contractModel(templates.find(t=>t.slug==='zaim'));
 const standardCash={loan_transfer:'Наличными',payment_method:'Наличными'};
 const standard=activeEditorChoices(standardModel.choices,standardCash,{},true);
 assert(!standard.some(q=>['loan_return_place','loan_return_receipt','final_loan_early'].includes(q.id)));
 assert.deepEqual(standard.find(q=>q.id==='loan_collateral').options,['Без обеспечения','Залог имущества']);
 for(const slug of ['zaim','procentny-zaim','besprocentny-zaim']){
  const model=contractModel(templates.find(t=>t.slug===slug));
  const active=a=>activeEditorChoices(model.choices,a,{},true);
  const q=(id,a={})=>active(a).find(c=>c.id===id);
  assert.equal(q('loan_collateral').omit,false);
  assert.deepEqual(q('disputes').options,['По общим правилам','Согласованная подсудность']);
  assert.equal(q('disputes').omit,false);
  assert.deepEqual(q('disputes').details['По общим правилам'].find(f=>f.id==='loan_claim_unit').options,['календарных дней','рабочих дней','месяцев']);
  assert(q('disputes',{disputes:'Не включать условие'}).omit);
  assert.deepEqual(q('contract_force').options,['Общая оговорка о форс-мажоре','Согласованный перечень событий']);
  assert(q('contract_force',{contract_force:'С уведомлением'}).options.includes('С уведомлением'));
  assert.deepEqual(q('final_appendix').options,['Да','Нет']);
  assert.equal(q('final_appendix').omit,false);assert.equal(q('final_appendix').custom,false);
  assert(!q('loan_appendix_issue'));assert(!q('loan_appendix_return',{final_appendix:'Нет',loan_appendix_return:'Да'}));
  for(const id of ['loan_appendix_issue','loan_appendix_return']){
   assert.deepEqual(q(id,{final_appendix:'Да'}).options,['Да','Нет']);
   assert.equal(q(id,{final_appendix:'Да'}).details['Да'].length,1);
  }
  assert.equal(q('loan_appendix_issue',{final_appendix:'Да',loan_transfer:'Банковский перевод',final_loan_disbursement:'По графику выдачи'}).details['Да'].length,0);
  assert.equal(q('loan_appendix_return',{final_appendix:'Да',adapt_loan_repayment:'Табличный график'}).details['Да'].length,0);
 }

 assert(activeEditorChoices(standardModel.choices,{...standardCash,loan_return_place:'Указать адрес'}, {},true).some(q=>q.id==='loan_return_place'));
 assert(!activeEditorChoices(standardModel.choices,{...standardCash,payment_method:'Безналичный перевод',loan_return_place:'Указать адрес'}, {},true).some(q=>q.id==='loan_return_place'));
 assert.equal(loanRateWords('35'),'тридцать пять');
 assert.equal(loanRateWords('17,5'),'семнадцать целых пять десятых');
 assert.equal(loanRateWords('1,01'),'одна целая одна сотая');
 assert.equal(loanRateWords('0.002'),'ноль целых две тысячных');
 for(const [slug,rateId,annual] of [['zaim','adapt_interest',ANNUAL_365],['procentny-zaim','loan_interest_basis',BASIS_365]]){
  const loanModel=contractModel(templates.find(t=>t.slug===slug));
  const base={[rateId]:annual,loan_transfer:'Банковский перевод',final_loan_disbursement:'К определённой дате'};
  const simple=activeEditorChoices(loanModel.choices,base).find(q=>q.id===rateId);
  assert(simple.details[annual].some(f=>f.id==='loan_calc_total'));
  const alternatives=[{adapt_loan_repayment:'Еженедельно'},{loan_transfer:'Частями по графику'},{final_loan_disbursement:'По графику выдачи'},{adapt_loan_repayment:'До востребования'}];
  for(const alternative of alternatives){
   const selected=activeEditorChoices(loanModel.choices,{...base,...alternative}).find(q=>q.id===rateId);
   assert(!selected.details[annual].some(f=>f.id==='loan_calc_total'));
   assert(!selected.texts[selected.options.indexOf(annual)].includes('[[field:loan_calc_total]]'));
   assert(selected.texts[selected.options.indexOf(annual)].includes('365'));
  }
 }
 console.log('PASS loan interest: exact cents, leap years, rate in words, simple vs scheduled branch');

 assert.equal(templates.length,110);
 const audit=JSON.parse(readFileSync('docs/functional-audit.json','utf8'));
 assert.equal(audit.templates.length,110);
 const auditBySlug=new Map(audit.templates.map(x=>[x.slug,x]));
 const current=JSON.parse(readFileSync('docs/functional-acceptance-current.json','utf8'));
 const currentBySlug=new Map(current.templates.map(x=>[x.slug,x]));
 assert.equal(currentBySlug.size,110);
 assert.equal(auditBySlug.size,110);
 let structuredCount=0, staleCases=0, branchCases=0;
 let options=0, guidance=0; const questionTypes=new Set(), visibleLabels=new Set();
 for(const t of templates){
  const m=contractModel(t), fs=m.fields.map(f=>f.id), qs=m.choices.map(q=>q.id);
  // Verify that a stale hidden parent's saved value cannot expose a child or its fields.
  const all=m.choices; const firstAnswers=Object.fromEntries(all.map(q=>[q.id,q.options[0]]));
  for(const status of ['Физическое лицо','Юридическое лицо','Индивидуальный предприниматель']){
   const values={status1:status,status2:status};
   for(const parent of all)for(const option of [...parent.options,...(parent.omit?['Не включать условие']:[])]){
    const raw={...firstAnswers,[parent.id]:option};
    const active=activeEditorChoices(all,raw,values), live=Object.fromEntries(active.filter(q=>raw[q.id]).map(q=>[q.id,raw[q.id]]));
    const ids=new Set(active.map(q=>q.id));
    assert(active.every(q=>!q.when||q.when(live,values)),t.slug+' stale active branch '+parent.id+' '+option+' '+active.filter(q=>q.when&&!q.when(live,values)).map(q=>q.id).join(','));
    assert.deepEqual(activeEditorChoices(all,live,values).map(q=>q.id),active.map(q=>q.id),t.slug+' branch stabilization');
    if(all.some(q=>!q.legacyOnly&&q.when&&q.when(raw,values)&&!ids.has(q.id)))staleCases++;
    branchCases++;
   }
  }
  for(const q of all.filter(q=>q.options.includes('Пени и штраф')&&q.details?.['Пени и штраф']?.some(f=>f.id.endsWith('_daily_percent')))){
   for(const opt of ['Пени за просрочку','Разовый штраф','Пени и штраф']){
    const details=q.details[opt]; assert(details.some(f=>f.numeric),t.slug+' penalty numeric field missing');
    assert(details.filter(f=>f.numeric).every(f=>f.required));
   }
   structuredCount++;
  }

  if(t.slug==='kuplya-prodazha'){
   assert(m.sections[0].text.startsWith('[[choice:sale_object_category]]'));
   for(const id of ['sale_packaging','sale_warranty','sale_rights'])assert(m.sections[0].text.includes('[[choice:'+id+']]'));
  }
  const text=m.sections.map(s=>s.text).join('\n');
  const a=auditBySlug.get(t.slug);assert(a&&a.reference.startsWith('https://dogovor.ru/'));
  const entry=currentBySlug.get(t.slug);assert(entry && entry.reference===a.reference);
  assert.equal(entry.questionGroups,m.choices.length,t.slug+' current questions');
  assert.equal(entry.explicitOptions,m.choices.reduce((n,q)=>n+q.options.length,0),t.slug+' current options');
  assert.equal(entry.initialQuestions,activeEditorChoices(m.choices,{},{}).length,t.slug+' initial questions');
  assert.equal(new Set(fs).size,fs.length,t.slug+' field IDs');
  assert.equal(new Set(qs).size,qs.length,t.slug+' choice IDs');
  for(const f of fs)assert(text.includes('[[field:'+f+']]'),t.slug+' unplaced field '+f);
  for(const [,kind,id] of text.matchAll(/\[\[(field|choice):([\w-]+)\]\]/g))assert((kind==='field'?fs:qs).includes(id),t.slug+': '+id);
  for(const q of m.choices){
   assert(text.includes('[[choice:'+q.id+']]'),t.slug+' unplaced question');
   assert.equal(q.texts.length,q.options.length,t.slug+' option count');
   const context=questionContext(q,t.slug);assert(context.length>=65&&context.length<=230,t.slug+' incomplete guidance '+q.id+' '+context);
   assert(!context.includes('[['),t.slug+' raw template in guidance');
   assert(editorQuestionTitle(q,t.slug).length>4,t.slug+' missing visible title '+q.id);
   const labels=q.options.map(o=>editorOptionLabel(q,o,t.slug));
   assert.equal(new Set(labels).size,labels.length,t.slug+' duplicate visible choice labels '+q.id);
   for(const label of labels)visibleLabels.add(label);
   const extra=additionalEditorOptions(q,t.slug);assert(extra.every(o=>q.options.includes(o))&&extra.length<q.options.length,t.slug+' inaccessible option '+q.id);
   questionTypes.add(q.id);guidance++;

   for(let i=0;i<q.options.length;i++){
    const fields=q.details?.[q.options[i]]||[];
    const example=exampleClause(q,q.options[i],m.fields);
    assert(example&& !example.includes('[['),t.slug+' invalid preview '+q.id+' '+q.options[i]);

    const active=new Set([...fs,...fields.map(f=>f.id)]);
    for(const [,id] of q.texts[i].matchAll(/\[\[field:([\w-]+)\]\]/g))assert(active.has(id),t.slug+' inactive branch field '+id);
    for(const f of fields)assert(q.texts[i].includes('[[field:'+f.id+']]'),t.slug+' missing branch field '+f.id);
    options++;
   }
  }
 }
 assert(structuredCount>0);console.log('Conditional branch checks: '+branchCases+'; stale branch cases in sampled catalogue: '+staleCases+'; structured sanctions: '+structuredCount);
 // Counts reflect the dedicated, de-duplicated premises rental journeys.
 assert.equal(questionTypes.size,652);assert.equal(guidance,3427);
 console.log('Question context: '+guidance+' groups, '+questionTypes.size+' distinct types; all explicit option previews and display labels valid');
 const supplyNew=contractModel(templates.find(t=>t.slug==='dogovor-postavki'));
 assert.deepEqual(activeEditorChoices(supplyNew.choices,{supply_goods_kind:'Ассортимент в спецификации'},{},true).find(q=>q.id==='supply_list').options,['Таблица нескольких позиций']);
 const subrent=contractModel(templates.find(t=>t.slug==='subarenda-pomeshcheniya'));
 const subrentQuestions=activeEditorChoices(subrent.choices,{},{},false);
 assert(!subrentQuestions.some(q=>q.id==='final_rent_ownership'));
 assert.deepEqual(subrentQuestions.find(q=>q.id==='premises_owner').options,['Да','Нет']);
 for(const slug of ['licenzionny-dogovor','dogovor-sublicenzii','franshiza']){
  const license=contractModel(templates.find(t=>t.slug===slug));
  assert(!license.fields.some(f=>f.id==='territory'));
  const territory=license.choices.find(q=>q.id==='catalog_license_territory');
  assert.equal(territory.details['На территории Российской Федерации'].length,0);
  assert(territory.details['Иная согласованная территория'].some(f=>f.id==='territory'));
 }
 const workScenario=contractModel(templates.find(t=>t.slug==='podryad'));
 const workRights=activeEditorChoices(workScenario.choices,{},{},true).find(q=>q.id==='work_result_rights');
 assert(workRights.details['Исключительное право передаётся заказчику'].length===3);
 assert(workRights.details['Предоставляется право использования'].length===3);
 assert(activeEditorChoices(workScenario.choices,{},{},true).some(q=>q.id==='work_retention'));
 const cooperation=contractModel(templates.find(t=>t.slug==='partnerstvo'));
 assert(!activeEditorChoices(cooperation.choices,{final_validity:'Бессрочно'},{},true).some(q=>q.id==='coop_renewal'));
 assert(activeEditorChoices(cooperation.choices,{final_validity:'До указанной даты'},{},true).some(q=>q.id==='coop_renewal'));
 const qualityReview=JSON.parse(readFileSync('docs/quality-review.json','utf8'));
 assert.equal(qualityReview.templates.length,110);
 let commonClosing=0;
 for(const t of templates){
  const m=contractModel(t),qs=new Map(m.choices.map(q=>[q.id,q]));
  const auditItem=qualityReview.templates.find(x=>x.slug===t.slug);assert(auditItem);
  assert.equal(currentBySlug.get(t.slug).questionGroups,m.choices.length);
  const refs=m.sections.map(s=>s.text).join('\n');
  for(const q of m.choices.filter(q=>q.id.startsWith('review_'))){
   assert.equal(refs.split('[[choice:'+q.id+']]').length,2,t.slug+' repeated/missing review choice '+q.id);
   assert(q.options.length&&q.texts.length===q.options.length);
  }
  if(t.slug==='kuplya-prodazha-avto')continue;
  if(qs.has('disputes')){
   commonClosing++;
   const court=qs.get('review_court'),d=qs.get('disputes');
   assert(court?.when,'missing court dependency '+t.slug);
   assert(court.when({disputes:'Претензионный порядок с точным сроком'}));
   assert(!court.when({disputes:'Не включать условие'}));
   assert(!court.when({disputes:'Согласованная подсудность'}));
   assert(!court.when({disputes:'Свой вариант'}));
   assert(d.details['Претензионный порядок с точным сроком'].some(f=>f.id==='review_claim_count'&&f.numeric?.integer));
   assert(court.details['По соглашению сторон'].some(f=>f.id==='review_court_address'));
   const force=qs.get('contract_force')||qs.get('force');
   assert(force.options.includes('Указать срок уведомления'));
   assert(force.texts[force.options.indexOf('Указать срок уведомления')].split('\n').length===2);
   assert(qs.get('final_appendix').details['Перечень с номерами и назначением'].some(f=>f.table));
  }
  if(qs.has('final_execution')){
   const copy=qs.get('review_copies');
   assert(copy?.when({final_execution:'Бумажные экземпляры'}));
   assert(!copy.when({final_execution:'Электронный обмен'})&&!copy.when({}));
   assert(copy.details['Указать количество и получателей'].some(f=>f.numeric?.min===2));
  }
 }
 assert.equal(commonClosing,93);
 const model=slug=>contractModel(templates.find(t=>t.slug===slug));
 const car=model('kuplya-prodazha-avto');
 const {generatedAttachments}=await import(pathToFileURL(join(temp,'generated-attachments.ts')).href);
 const testVehicle=templates.find(t=>t.slug==='kuplya-prodazha-avto');
 const av={party1:'Продавец',party2:'Покупатель',date:'28.12.2026',vehicle_model:'Тест автомобиль',vehicle_act_notes:'Скрытая комплектность'};
 const act=generatedAttachments(testVehicle,{acceptance:'По акту'},car.choices,av,id=>av[id]||'________________',id=>car.fields.some(f=>f.id===id))[0];
 assert(act.lines.some(l=>l.includes('Фактический пробег')));
 assert(!act.lines.some(l=>/принятых работ|Скрытая комплектность|оказанные услуги/i.test(l)));
 assert(act.lines.includes('Продавец: __________________')&&act.lines.includes('Покупатель: __________________'));
 const svc=templates.find(t=>t.slug==='okazanie-uslug');
 const sa=generatedAttachments(svc,{final_attachment_mode:'Проект акта оказанных услуг'},model('okazanie-uslug').choices,av,id=>av[id]||'________________',id=>false)[0];
 assert(sa.lines.some(l=>l.includes('оказанные услуги'))&&!sa.lines.some(l=>/пробег|VIN|ПТС/.test(l)));
 assert(!generatedAttachments(svc,{final_appendix:'Перечень с номерами и назначением',final_attachment_mode:'Перечень приложений'},model('okazanie-uslug').choices,av,id=>av[id]||'________________',id=>id==='review_annex_rows').some(a=>a.id==='attachment-index'));
 const {contractKind}=await import(pathToFileURL(join(temp,'contract-models.ts')).href);
 for(const template of templates){
   const kind=contractKind(template),m=model(template.slug);
   const q=m.choices.find(q=>q.id==='final_attachment_mode');
   if(!q||!q.options.includes('Проект акта передачи')&&!q.options.includes('Проект акта оказанных услуг'))continue;
   const option=q.options.includes('Проект акта оказанных услуг')?'Проект акта оказанных услуг':'Проект акта передачи';
   const annex=generatedAttachments(template,{final_attachment_mode:option},m.choices,av,id=>av[id]||'________________',()=>false).find(a=>a.id==='handover-act');
   assert(annex,template.slug+' lacks requested act');
   const body=annex.lines.join(' ');
   if(['work','service','serviceBase','digital','education','cargo','assignment'].includes(kind)){
     assert(!/Фактически переданное имущество|Состояние имущества и замечания/.test(body),template.slug+' includes irrelevant physical-property fields');
     if(kind==='cargo')assert.match(body,/Фактически выполненная перевозка/);
     else if(kind==='assignment')assert.match(body,/Фактически переданные документы и материалы/);
     else assert.match(body,/Фактически выполненные работы или оказанные услуги/);
   }
 }
 const standaloneAct=templates.find(t=>t.slug==='akt-uslug');
 assert(!generatedAttachments(standaloneAct,{transfer_docs:'По акту'},model('akt-uslug').choices,av,id=>av[id]||'________________',()=>false).some(a=>a.id==='handover-act'));


 assert(['vin','pts','sts','body_number','vehicle_color','vehicle_power'].every(id=>car.fields.some(f=>f.id===id)));
 assert(!model('dareniye').choices.some(q=>q.id==='payment'));
 assert(!model('trudovoy').choices.some(q=>q.id==='penalty'));
 assert(!model('akt-sverki').choices.some(q=>q.id==='payment'));
 assert(!model('besprocentny-zaim').choices.some(q=>q.id==='adapt_interest'||q.id==='final_interest_frequency'));
 const active=(m,id,a={},v={})=>{const q=m.choices.find(q=>q.id===id);return !!q&&(!q.when||q.when(a,v));};
 for(const slug of ['zaim','procentny-zaim','besprocentny-zaim']){
  const m=model(slug),byChoice=new Map(m.choices.map(q=>[q.id,q]));
  assert(!activeEditorChoices(m.choices,{},{}).some(q=>['penalty','delay_terms'].includes(q.id)));
  assert.deepEqual(m.choices.slice(0,4).map(c=>c.id),['loan_transfer','final_loan_disbursement','loan_transfer_place','loan_issue_receipt']);
  assert.deepEqual(byChoice.get('loan_transfer').options.slice(0,2),['Наличными','Банковский перевод']);
  assert.deepEqual(byChoice.get('adapt_loan_repayment').options.slice(0,4),['В конкретную дату','Ежемесячно','Еженедельно','Табличный график']);
  assert(byChoice.get('loan_collateral').options.includes('Залог имущества'));
  assert(active(m,'loan_issue_receipt',{loan_transfer:'Наличными'})&&!active(m,'loan_issue_receipt',{loan_transfer:'Банковский перевод'}));
  assert(active(m,'loan_return_receipt',{payment_method:'Наличными'})&&!active(m,'loan_return_receipt',{payment_method:'Безналичный перевод'}));
  assert(active(m,'loan_final_installment',{adapt_loan_repayment:'Еженедельно'})&&!active(m,'loan_final_installment',{adapt_loan_repayment:'В конкретную дату'}));
  assert(!active(m,'term',{adapt_loan_repayment:'В конкретную дату'}));
  const template=templates.find(t=>t.slug===slug);
  const docs=generatedAttachments(template,{loan_issue_receipt:'Подготовить расписку',loan_return_receipt:'Подготовить расписку'},m.choices,av,id=>av[id]||'________________',()=>false);
  assert(docs.find(a=>a.id==='loan-issue-receipt').lines.at(-1).startsWith('Заёмщик'));
  assert(docs.find(a=>a.id==='loan-return-receipt').lines.at(-1).startsWith('Займодавец'));
 }
 assert(model('zaim').choices.find(q=>q.id==='adapt_interest').options.includes('Дневная ставка'));
 assert(!active(model('zaim'),'final_interest_frequency',{adapt_interest:'Беспроцентный заём'}));

 // Vehicle sale now has a dedicated ordered schema, not the generic sale extensions.
 const baseVehicleIds=['mileage','vehicle_condition','vehicle_encumbrance','final_vehicle_trailer','final_vehicle_marital','vehicle_seller_assurance','vehicle_buyer_assurance','transfer','acceptance','payment','payment_method','final_vehicle_liability','final_vehicle_refusal','disputes','final_vehicle_force','vehicle_effective','vehicle_copies','final_appendix'];
 assert.deepEqual(car.choices.filter(q=>!q.when||q.when({}, {status1:'Физическое лицо'})).map(q=>q.id),baseVehicleIds);
 const getCar=id=>car.choices.find(q=>q.id===id);
 assert.deepEqual(getCar('vehicle_encumbrance').options,['Нет','Да']);
 assert(getCar('vehicle_encumbrance').details['Да'].some(f=>f.id==='encumbrance_list'));
 assert(getCar('vehicle_condition').omit&&getCar('vehicle_condition').options.includes('Имеются'));
 assert(getCar('vehicle_condition').details['Исправен, с описанием состояния'].some(f=>f.id==='vehicle_condition_description'));
 assert(getCar('transfer').options.includes('После полной оплаты')&&getCar('transfer').options.includes('После полной предоплаты'));
 assert.equal(getCar('acceptance').custom,false);
 for(const id of ['final_car_transfer_delay','vehicle_hidden_defects','final_car_payment_delay']){
  assert(!active(car,id));assert(active(car,id,{final_vehicle_liability:'Точная настройка ответственности'}));
 }
 for(const id of ['vehicle_refusal_payment','vehicle_refusal_transfer','vehicle_refusal_documents','vehicle_refusal_defects','vehicle_refusal_other']){
  assert(!active(car,id));assert(active(car,id,{final_vehicle_refusal:'Точная настройка'}));
 }
 assert(!active(car,'tax',{}, {status1:'Физическое лицо'}));
 assert(active(car,'tax',{}, {status1:'Юридическое лицо'}));
 assert(active(car,'tax',{}, {status1:'Индивидуальный предприниматель'}));
 assert(car.choices.every(q=>q.guide?.summary&&q.guide?.explanation),'Missing original guide');
 assert(active(car,'vehicle_encumbrance_resolution',{vehicle_encumbrance:'Да'}));
 assert(!active(car,'vehicle_encumbrance_resolution',{vehicle_encumbrance:'Нет'}));
 assert(active(car,'vehicle_balance_due',{payment:'Частичная предоплата'}));
 assert(!active(car,'vehicle_balance_due',{payment:'При подписании'}));
 assert(getCar('vehicle_balance_due').details['К указанной дате'].some(f=>f.id==='vehicle_balance_date'));
 assert(getCar('payment').details['В рассрочку'].some(f=>f.id==='installment_rows'&&f.table));
 assert(active(car,'vehicle_dispute_court_mode',{disputes:'Стандартная формулировка'}));
 assert(!active(car,'vehicle_dispute_court_mode',{disputes:'Не включать условие'}));
 assert(getCar('vehicle_dispute_court_mode').details['Определяется сторонами в договоре'].some(f=>f.id==='vehicle_dispute_court_address'));
 assert(getCar('disputes').details['Стандартная формулировка'].find(f=>f.id==='vehicle_dispute_unit').options.includes('календарных месяцев'));
 assert(!getCar('disputes').details['Стандартная формулировка'].some(f=>f.id==='vehicle_dispute_court'));
 assert(getCar('final_vehicle_force').texts.filter(Boolean).every(t=>t.split('\n').length===2));
 for(const id of ['vehicle_appendix_act','vehicle_appendix_schedule','vehicle_appendix_spouse','vehicle_appendix_other']){
  assert(active(car,id,{final_appendix:'Указать условия'}));assert(!active(car,id,{final_appendix:'Нет'}));
 }
 const extraAnnexes=generatedAttachments(testVehicle,{final_appendix:'Указать условия',vehicle_appendix_act:'Да',vehicle_appendix_schedule:'Да'},car.choices,av,id=>av[id]||'________________',id=>car.fields.some(f=>f.id===id));
 assert.deepEqual(extraAnnexes.map(a=>a.id),['handover-act','vehicle-payment-draft']);
 assert.deepEqual(generatedAttachments(testVehicle,{final_appendix:'Нет',vehicle_appendix_act:'Да',vehicle_appendix_schedule:'Да'},car.choices,av,id=>av[id]||'________________',id=>car.fields.some(f=>f.id===id)),[]);

 assert(!car.choices.some(q=>['vehicle_capacity','vehicle_voluntary','vehicle_title_basis','registration','transfer_docs'].includes(q.id)));
 for(const slug of ['partnerstvo','dogovor-sovmestnoy-deyatelnosti','dogovor-sotrudnichestva']){
  const coop=model(slug),get=id=>coop.choices.find(q=>q.id===id);
  assert(get('final_coop_distribution').options.includes('Раз в месяц'));
  assert(get('final_coop_meeting').options.includes('Регулярные дистанционные встречи'));
  assert(get('final_coop_new_member').options.includes('Только с согласия всех'));
  for(const id of ['territory','marketing','authority','protocol','confidentiality','publicity','warranties','incomplete','continuity'])
   assert(get('final_coop_'+id)?.omit,slug+' missing optional cooperation setting '+id);
 }
 const service=model('okazanie-uslug');
 assert(!active(service,'payment',{service_price_kind:'Безвозмездно'}));
 assert(active(service,'payment',{service_price_kind:'Фиксированная цена'}));
 assert(service.choices.find(q=>q.id==='service_payment_method').options.includes('СБП'));
 const storage=model('dogovor-hraneniya');
 const coreStorage=['final_storage_object','final_storage_place','transfer_docs','term','storage_start','final_storage_use','final_storage_value','final_storage_third','final_storage_unclaimed','final_storage_loading','storage_access','storage_continued_fee','final_storage_calc','storage_costs','final_storage_extra_cost','final_storage_payment','storage_payment_event','final_storage_method','final_storage_insurance','storage_damaged_refusal','final_storage_loss','storage_post_expiry','final_storage_return_delay','storage_conditions_delay','final_storage_pay_delay','disputes','contract_force','contract_notice','storage_effective'];
 for(const slug of ['dogovor-hraneniya','hranenie','dogovor-hraneniya-platnogo']){
  const m=model(slug),std=a=>activeEditorChoices(m.choices,a,{},true),byId=(id,a={})=>std(a).find(q=>q.id===id);
  assert.deepEqual(std({}).map(q=>q.id),coreStorage,slug+' initial sequence');
  assert.deepEqual(byId('final_storage_object').options,['Товар или продукция','Личные вещи','Транспорт','Скоропортящиеся товары','Перечень в описи']);
  assert.deepEqual(byId('storage_access').options,['Посещения не согласованы','После уведомления','Без предварительной заявки']);
  assert.equal(byId('final_storage_third').omit,false);
  assert.equal(byId('final_storage_unclaimed').options.length,4);
  assert.equal(byId('final_storage_calc').options.length,slug==='dogovor-hraneniya-platnogo'?5:6);
  assert(!byId('storage_paid'));
  if(slug!=='dogovor-hraneniya-platnogo'){
   const a={final_storage_calc:'Безвозмездное хранение',storage_start:'От аванса',final_storage_payment:'Предоплата и доплата'};
   for(const id of ['storage_continued_fee','final_storage_payment','storage_payment_event','final_storage_method','final_storage_pay_delay','tax'])assert(!byId(id,a),id);
   assert.deepEqual(byId('storage_start',a).options,['От фактического приёма']);
   assert(byId('final_storage_extra_cost',a).details['Согласовать возмещение'].some(f=>f.id==='storage_extra_free_cap'));
  }
 }

 for(const slug of ['dogovor-hraneniya','hranenie','dogovor-hraneniya-platnogo']){
  const m=model(slug),q=m.choices.find(c=>c.id==='final_storage_object');
  assert(q.details['Транспорт'].some(f=>f.id==='storage_vehicle_vin'));
  assert(q.details['Скоропортящиеся товары'].some(f=>f.id==='storage_food_expiry'&&f.type==='date'));
  assert(q.details['Перечень в описи'].some(f=>f.table));
  assert(active(m,'storage_start',{storage_paid:'Платное хранение'})&&!active(m,'storage_start',{storage_paid:'Безвозмездное'}));
  assert(active(m,'storage_continued_fee',{storage_paid:'Платное хранение'})&&!active(m,'storage_continued_fee',{storage_paid:'Безвозмездное'}));
 }

 for(const id of ['final_storage_calc','final_storage_payment','final_storage_method']){
  assert(!active(storage,id,{storage_paid:'Безвозмездное'}));
  assert(active(storage,id,{storage_paid:'Платное хранение'}));
 }
 assert(active(car,'final_vehicle_marital',{}, {status1:'Физическое лицо'}));
 assert(!active(car,'final_vehicle_marital',{}, {status1:'Юридическое лицо'}));

 // Full-catalog follow-up: payment alternatives are available while considering
 // price, become inactive for gratuitous service, and retain their data for a
 // later paid choice. Test the professional tax branch independently.
 for(const slug of ['dogovor-konsultacii','dogovor-konsultacionnyh-uslug','buhgalterskie-uslugi','dogovor-razrabotki-sayta','dogovor-dizayna','reklamnye-uslugi','dogovor-podpiski-servis','podryad','dogovor-montazha','dogovor-remonta-pomeshcheniya','remont-kvartiry','dogovor-stroitelstva']){
  const m=model(slug),std=(a={},v={})=>activeEditorChoices(m.choices,a,v,true);
  for(const id of ['payment','payment_method','final_delay_customer']){
   assert(std().some(c=>c.id===id),slug+' initial paid decision '+id);
   assert(!std({price_calculation:'Безвозмездно',[id]:m.choices.find(c=>c.id===id).options[0]}).some(c=>c.id===id),slug+' gratuitous exclusion '+id);
  }
 }
 for(const slug of ['okazanie-uslug','yuridicheskie-uslugi']){
  const m=model(slug),id=slug==='okazanie-uslug'?'service_tax':'tax';
  assert(!activeEditorChoices(m.choices,{},{status2:'Физическое лицо'},true).some(c=>c.id===id));
  assert(activeEditorChoices(m.choices,{},{status2:'Юридическое лицо'},true).some(c=>c.id===id),slug+' professional tax decision');
 }
 const checkCatalog=(slug,id,label,field)=>{
  const m=model(slug),c=m.choices.find(c=>c.id===id);
  assert(c&&c.options.includes(label),slug+' missing reviewed answer '+id);
  assert(c.details[label].some(f=>f.id===field),slug+' missing concrete field '+field);
  assert(c.texts[c.options.indexOf(label)].includes('[[field:'+field+']]'),slug+' missing document value '+field);
 };
 checkCatalog('dogovor-postavki','payment','Оплата по заявкам и приложению','journey_supply_pay_schedule');
 checkCatalog('podryad','journey_work_change','Согласованный лимит и процедура','journey_work_change_limit');
 checkCatalog('dogovor-montazha','journey_site_access','Распределить обязанности отдельно','journey_site_access_terms');
 checkCatalog('tehnicheskaya-podderzhka','journey_support_requests','По согласованным уровням обслуживания','journey_support_sla');
 checkCatalog('dogovor-perevozki-gruza','journey_cargo_fee','По расстоянию или фактическому объёму','journey_cargo_tariff');
 checkCatalog('arenda-oborudovaniya','journey_rent_total_loss','Отдельный порядок фиксации и расчёта','journey_rent_loss_terms');
 checkCatalog('bezvozmezdnoe-polzovanie','journey_free_insurance','Страхует получатель','journey_free_user_insurance');
 checkCatalog('agentskiy-dogovor','journey_agent_customer_returns','Распределить операции','journey_agent_receipts');
 checkCatalog('dogovor-komissii','final_agency_price','Доля согласованной выручки','journey_commission_rate');
 checkCatalog('razdel-imushchestva','journey_settlement_mortgage','Ипотека сохраняется','journey_settlement_mortgage_terms');
 checkCatalog('raspiska-dolga','receipt_purpose','Аванс по договору','journey_receipt_advance_basis');
 checkCatalog('akt-priema-peredachi','journey_handover_tax','Отразить ставку и сумму','journey_handover_vat_rate');
 const actNew=model('akt-uslug');
 const actBranch=a=>activeEditorChoices(actNew.choices,a,{},true);
 assert(actBranch({act_claims:'Замечания по отдельной части услуг'}).some(c=>c.id==='review_act_remedy'));
 assert(!actBranch({act_claims:'Без замечаний',review_act_remedy:'Указать порядок'}).some(c=>c.id==='review_act_remedy'));
 const registry=JSON.parse(readFileSync('docs/catalog-workflow-comparison.json','utf8'));
 assert.equal(registry.templates.length,110);
 assert.equal(new Set(registry.templates.map(x=>x.reference)).size,81);
 assert(registry.templates.every(x=>x.fullCatalogObservation?.initialRadioGroups>0));
 for(const t of templates){
  const row=registry.templates.find(x=>x.slug===t.slug),m=contractModel(t);
  const active=new Set(activeEditorChoices(m.choices,{},{},true).map(c=>c.id));
  const order=[...new Set(m.sections.flatMap(s=>Array.from(s.text.matchAll(/\[\[choice:([\w-]+)\]\]/g),r=>r[1])))].filter(id=>active.has(id));
  // Commercial premises rental is an intentionally redesigned, customer-reviewed journey.
  // Keep the observed reference order in the comparison registry; validate this
  // bespoke route against its own reviewed order instead of overwriting that evidence.
  const reviewedOrderOverrides={
   arenda:['journey_rent_asset_type','term','premises_owner','premises_identity','premises_duration','premises_extension','premises_payment','premises_deposit','premises_vat','premises_utilities','premises_meters','premises_internet','premises_agent','premises_equipment','premises_repairs','premises_use','premises_late_transfer','premises_late_payment','premises_damage','premises_late_return','premises_termination','premises_notices','premises_disputes']
  };
  assert.deepEqual(reviewedOrderOverrides[t.slug]??row.standardInitialOrder,order,t.slug+' catalog audit sequence');
 }
 console.log('PASS full-catalog mapping and newly reviewed branches: all 110 routes, 81 observed reference forms.');
 for(const t of templates){const m=contractModel(t);assert(new Set(m.choices.map(q=>q.id)).size===m.choices.length);assert(m.choices.some(q=>q.id.startsWith('final_')),t.slug+' final audit scenario');}

 console.log('PASS:',templates.length,'models,',options,'option branches; field/choice references and domain exclusions.');
} finally {rmSync(temp,{recursive:true,force:true});}

await import("./expanded_templates.mjs");
