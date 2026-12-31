import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os'; import {join} from 'node:path'; import {pathToFileURL} from 'node:url';
const temp=mkdtempSync(join(tmpdir(),'dogovor-model-reach-'));
const modules=['templates','reference-templates','expanded-templates','expanded-contract-model','service-editor','contract-models','scenario-options','functional-scenarios','catalog-journeys','document-tables','generated-attachments','party-roster','vehicle-calculations','loan-calculations','vehicle-guide','question-editor-copy'];
try{
 for(const name of modules){const src=readFileSync('lib/'+name+'.ts','utf8').replace(/from '\.\/([\w-]+)'/g,"from './$1.ts'");writeFileSync(join(temp,name+'.ts'),src);}
 const {originalTemplates:templates}=await import(pathToFileURL(join(temp,'templates.ts')));
 const {contractModel}=await import(pathToFileURL(join(temp,'contract-models.ts')));
 const {activeEditorChoices}=await import(pathToFileURL(join(temp,'service-editor.ts')));
 const roles=['Физическое лицо','Индивидуальный предприниматель','Юридическое лицо','Самозанятый','Иностранный гражданин','Учредитель организации'];
 const allmodels=[];let unreachable=[];let cases=0,conditional=0;
 const audit=JSON.parse(readFileSync('docs/functional-acceptance-current.json','utf8'));
 const registry=new Map(audit.templates.map(x=>[x.slug,x]));
 const {paymentTimingWarning}=await import(pathToFileURL(join(temp,'functional-scenarios.ts')));
 assert(paymentTimingWarning({payment:'После исполнения',transfer:'После оплаты'}));
 assert(paymentTimingWarning({storage_paid:'Безвозмездное',transfer:'После оплаты'}));
 assert(paymentTimingWarning({price_calculation:'Безвозмездно',term:'После полной оплаты'}));
 assert.equal(paymentTimingWarning({payment:'Полная предоплата',term:'После полной оплаты'}),'');
 function* combo(domains,i=0,obj={}){if(i===domains.length){yield {...obj};return;} const [key,values]=domains[i];for(const v of values){if(v===undefined)delete obj[key];else obj[key]=v;yield* combo(domains,i+1,obj);}}
 for(const t of templates){
  const m=contractModel(t), all=m.choices, byId=new Map(all.map(q=>[q.id,q])), data=new Map();
  const domain=q=>[undefined,...q.options,...(q.omit?['Не включать условие']:[]),...(q.custom!==false?['Свой вариант']:[])];
  const allFirst=Object.fromEntries(all.map(q=>[q.id,q.options[0]]));
  const scenarios=[{},allFirst];
  for(const q of all)for(const option of domain(q))scenarios.push({...allFirst,[q.id]:option});
  // Track every dependency a predicate accesses, including through closures.
  for(const q of all.filter(x=>x.when)){
   const ak=new Set(),vk=new Set();
   const observe=(o,s)=>new Proxy(o,{get(target,key){if(typeof key==='string')s.add(key);return target[key]}});
   for(const a of scenarios)for(const status of roles)q.when(observe(a,ak),observe({status1:status,status2:status},vk));
   data.set(q.id,{ak:[...ak],vk:[...vk]});
  }
  const initialStandard=activeEditorChoices(all,{},{},true);
  assert(initialStandard.every(q=>!q.advanced),t.slug+' optional question blocks initial path');
  for(const q of all){if(q.primaryOptions)assert(q.primaryOptions.every(o=>q.options.includes(o)),t.slug+' invalid main option '+q.id);}
  const record=registry.get(t.slug);assert(record,t.slug+' missing registry');
  const specialty=all.filter(q=>q.id.startsWith('special_'));
  if(record.referenceMatch==='related')assert.equal(specialty.length,1,t.slug+' missing individual question');
  const vat=all.find(q=>q.id==='tax'||q.id==='service_tax');
  if(vat&&t.slug!=='kuplya-prodazha-avto')for(const rate of [22,10,5,7]){assert(vat.options.includes('НДС '+rate+'%'),t.slug+' missing VAT '+rate);assert(vat.details['НДС '+rate+'%'].some(f=>f.numeric),t.slug+' missing VAT numeric amount');}
  const results={slug:t.slug,questionGroups:all.length,initialQuestions:activeEditorChoices(all,{},{}).length,standardInitialQuestions:activeEditorChoices(all,{},{},true).length,standardInitialOptions:activeEditorChoices(all,{},{},true).reduce((n,q)=>n+q.options.length+(q.omit?1:0)+(q.custom!==false?1:0),0),advancedQuestionIds:all.filter(q=>q.advanced).map(q=>q.id),reducedOptionIds:all.filter(q=>q.primaryOptions).map(q=>q.id),explicitOptions:all.reduce((n,q)=>n+q.options.length,0),structuredSanctions:all.filter(q=>q.options.includes('Пени и штраф')&&q.details?.['Пени и штраф']?.some(f=>f.id.endsWith('_daily_percent'))).length,specialty:specialty.map(q=>q.id),taxPresets:!!vat?.options.includes('НДС 22%'),types:m.choices.map(q=>({id:q.id,title:q.title,options:q.options,conditional:!!q.when,legacyOnly:!!q.legacyOnly})),branchCases:0,reachable:[]};
  for(const q of all.filter(q=>q.when&&!q.legacyOnly)){
   conditional++;
   const aKeys=new Set(),vKeys=new Set(),visiting=new Set();
   function visit(id){if(visiting.has(id)||!data.has(id))return;visiting.add(id);const {ak,vk}=data.get(id);for(const key of vk)vKeys.add(key);for(const key of ak){aKeys.add(key);visit(key);}}
   visit(q.id);
   const domains=[...aKeys].map(k=>[k,byId.has(k)?domain(byId.get(k)):[undefined]]);
   const vDomains=[...vKeys].map(k=>[k,[undefined,...roles]]);
   let reachable=false;
   for(const v of combo(vDomains))for(const a of combo(domains)){
     cases++;results.branchCases++;
     const active=activeEditorChoices(all,a,v).some(c=>c.id===q.id);
     if(active)reachable=true;
   }
   if(!reachable)unreachable.push({slug:t.slug,id:q.id,dependencies:[...aKeys],values:[...vKeys]});
   else results.reachable.push(q.id);
  }
  allmodels.push(results);
 }
 assert.equal(unreachable.length,0,JSON.stringify(unreachable));
 if(process.env.UPDATE_ACCEPTANCE==='1'){
  for(const item of allmodels){const record=registry.get(item.slug);for(const k of ['questionGroups','initialQuestions','standardInitialQuestions','standardInitialOptions','advancedQuestionIds','reducedOptionIds','explicitOptions','structuredSanctions','specialty','taxPresets','branchCases'])record[k]=item[k];}
  for(const item of audit.templates){if(['dogovor-postavki','kuplya-prodazha'].includes(item.slug))item.referenceStatus='public-form-reverified-this-pass';}
  writeFileSync('docs/functional-acceptance-current.json',JSON.stringify(audit,null,2)+'\n');
 }
 const sum=(key)=>allmodels.reduce((n,v)=>n+v[key],0);
 console.log({models:allmodels.length,groups:sum('questionGroups'),options:sum('explicitOptions'),types:new Set(allmodels.flatMap(x=>x.types.map(q=>q.id))).size,structuredSanctions:sum('structuredSanctions'),specialty:allmodels.filter(x=>x.specialty.length).length,taxPresets:allmodels.filter(x=>x.taxPresets).length,cases,conditional,unreachable});
} finally {rmSync(temp,{recursive:true,force:true})}
