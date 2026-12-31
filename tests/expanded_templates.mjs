// Independent structural and branch audit. Does not establish legal equivalence.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const tmp=mkdtempSync(join(tmpdir(),'dogovor-expanded-'));
const ids=(s,kind)=>[...s.matchAll(new RegExp('\\[\\['+kind+':([\\w-]+)\\]\\]','g'))].map(m=>m[1]);
try{
 for(const name of readdirSync('lib').filter(n=>n.endsWith('.ts'))){
  writeFileSync(join(tmp,name),readFileSync('lib/'+name,'utf8').replace(/from '\.\/([\w-]+)'/g,"from './$1.ts'"));
 }
 const load=name=>import(pathToFileURL(join(tmp,name+'.ts')).href);
 const {templates,originalTemplates,catalogTemplates,legacyTemplateRoutes}=await load('templates');
 const {expansionEntries,expandedTemplates,families}=await load('expanded-templates');
 const {contractKind,contractModel}=await load('contract-models');
 const {activeEditorChoices}=await load('service-editor');
 const {questionContext,exampleClause}=await load('question-editor-copy');
 const {matchesCatalogQuery,normalizeCatalogText}=await load('catalog-search');
 const {primaryPartyStatuses}=await load('party-journeys');
 const {generatedAttachments}=await load('generated-attachments');
 assert.equal(originalTemplates.length,110);
 assert.equal(expandedTemplates.length,300);
 assert.equal(templates.length,817);
 assert.equal(new Set(templates.map(t=>t.slug)).size,817);
 assert.equal(catalogTemplates.length,810);
 assert.equal(new Set(catalogTemplates.map(t=>normalizeCatalogText(t.title))).size,810);
 assert.equal(Object.keys(legacyTemplateRoutes).length,7);
 for(const [legacy,canonical] of Object.entries(legacyTemplateRoutes)){
  const previous=templates.find(t=>t.slug===legacy),active=catalogTemplates.find(t=>t.slug===canonical);
  assert(previous&&active,legacy+' route lost');
  assert.equal(normalizeCatalogText(previous.title),normalizeCatalogText(active.title));
  assert(!catalogTemplates.some(t=>t.slug===legacy),legacy+' shown twice');
 }
 const storageMatches=q=>catalogTemplates.filter(t=>matchesCatalogQuery(t,q)).map(t=>t.slug).sort();
 assert.deepEqual(storageMatches('хранение'),storageMatches('хранения'));
 assert(storageMatches('хранение').length>=30);
 for(let id=401;id<=407;id++){
  const t=catalogTemplates.find(t=>t.slug==='reference-'+id);assert(t);
  const model=contractModel(t),allText=model.sections.map(s=>s.text).join('\n');
  assert.equal(new Set(model.fields.map(f=>f.id)).size,model.fields.length,t.slug);
  assert(model.fields.filter(f=>f.id.startsWith('special_')).length>=4,t.slug);
  for(const field of model.fields.filter(f=>f.id.startsWith('special_')))assert(ids(allText,'field').includes(field.id),t.slug+' missing '+field.id);
 }
 console.log('PASS: 810 unique public templates, seven legacy routes and seven new replacement models.');
 for(const t of templates){
  const model=contractModel(t),base=new Set(model.fields.map(f=>f.id));
  const declared=new Set([...base,...model.choices.flatMap(q=>Object.values(q.details||{}).flat().map(f=>f.id))]);
  for(const section of model.sections)for(const id of ids(section.text,'field'))assert(declared.has(id),t.slug+' undeclared field '+id);
  for(const q of model.choices)for(const branch of q.texts)for(const id of ids(branch,'field'))assert(declared.has(id),t.slug+' undeclared choice field '+id);
 }
 console.log('PASS: all 817 models reference only declared fields.');
 assert.equal(new Set(expandedTemplates.map(t=>t.title)).size,300);
 const oldTitles=new Set(originalTemplates.map(t=>t.title));
 assert(!expandedTemplates.some(t=>oldTitles.has(t.title)), "Repeated title from original catalog");
 assert.equal(new Set(expansionEntries.map(e=>e.field1+'|'+e.field2+'|'+e.focus)).size,300);
 const familyCounts={};let branches=0,questions=0,scenarios=0,advanced=0,annexTests=0;
 for(const [i,t] of expandedTemplates.entries()){
  const e=expansionEntries[i],model=contractModel(t),byId=new Map(model.choices.map(q=>[q.id,q]));
  assert.equal(contractKind(t),e.kind);
  familyCounts[e.kind]=(familyCounts[e.kind]||0)+1;
  assert(matchesCatalogQuery(t,e.topic));
  assert.equal(t.title,families[e.kind].prefix+' '+e.topic);
  assert.equal(byId.size,model.choices.length);
  const fieldIds=new Set(model.fields.map(f=>f.id));
  assert.equal(fieldIds.size,model.fields.length);
  const allText=model.sections.map(s=>s.text).join('\n');
  assert.equal(new Set(ids(allText,'choice')).size,byId.size);
  for(const id of ids(allText,'choice'))assert(byId.has(id),t.slug+'/'+id);
  for(const id of ids(allText,'field'))assert(fieldIds.has(id),t.slug+'/'+id);
  for(const id of fieldIds)assert(ids(allText,'field').includes(id),t.slug+' unused '+id);
  assert(model.fields.some(f=>f.label===e.field1));
  assert(model.fields.some(f=>f.label===e.field2));
  assert(model.choices.some(q=>q.title.includes(e.focus.toLowerCase())));
  const base=Object.fromEntries(model.choices.map(q=>[q.id,q.options[0]]));
  const basics=Object.fromEntries(model.choices.filter(q=>!q.advanced).map(q=>[q.id,q.options[0]]));
  assert(activeEditorChoices(model.choices,basics,{},true).every(q=>!q.advanced),t.slug+' old draft exposed optional questions');
  assert(activeEditorChoices(model.choices,basics,{},false).some(q=>q.advanced),t.slug+' extended settings missing');
  assert(model.choices.filter(q=>q.advanced).length>=3,t.slug+' missing specialist settings');
  for(const q of model.choices){
   questions++;if(q.advanced){advanced++;assert(q.omit,t.slug+q.id);}
   assert(questionContext(q,t.slug).length>=65,t.slug+'/'+q.id);
   assert.equal(q.options.length,q.texts.length);
   assert.equal(new Set(q.options).size,q.options.length);
   for(const [j,option] of q.options.entries()){
    branches++;
    const detail=q.details?.[option]||[];
    const declared=new Set([...fieldIds,...detail.map(f=>f.id)]);
    for(const id of ids(q.texts[j],'field'))assert(declared.has(id),t.slug+'/'+id);
    for(const f of detail)assert(ids(q.texts[j],'field').includes(f.id),t.slug+' unused '+f.id);
    assert(!exampleClause(q,option,model.fields).includes('[[field:'));
    const answers={...base,[q.id]:option};
    for(const standard of [true,false]){
     const active=activeEditorChoices(model.choices,answers,{},standard);
     assert(active.find(a=>a.id===q.id)?.options.includes(option),t.slug+'/'+option);
     const set=new Set([...fieldIds]);
     for(const activeQ of active)for(const f of activeQ.details?.[answers[activeQ.id]]||[]){
      assert(!set.has(f.id),t.slug+' duplicate active field '+f.id);set.add(f.id);
     }
     const activeById=new Map(active.map(q=>[q.id,q]));
     const document=allText.replace(/\[\[choice:([\w-]+)\]\]/g,(_,id)=>{const c=activeById.get(id);return c?.texts[c.options.indexOf(answers[id])]||'';}).replace(/\[\[field:([\w-]+)\]\]/g,(_,id)=>{assert(set.has(id));return 'TEST-'+id;});
     assert(!document.includes('[['),t.slug);
     scenarios++;
    }
   }
  }
  if(byId.has('exp_adv_acceptance_annex')){
   const selected={...basics,exp_adv_acceptance_annex:'Сформировать проект акта'};
   const values={status1:'Физическое лицо',status2:'Физическое лицо',subject:'Контрольный предмет',date:'30.12.2026',party1:'Тест 1',party2:'Тест 2'};
   const actFor=(answers,standard)=>generatedAttachments(t,answers,activeEditorChoices(model.choices,answers,values,standard),values,id=>values[id]||'',id=>Object.hasOwn(values,id));
   for(const standard of [true,false]){
    const acts=actFor(selected,standard);
    assert.equal(acts.filter(a=>a.id==='expanded-handover').length,1,t.slug+' annex absent');
    assert(acts[0].lines.some(l=>l.includes('Контрольный предмет')),t.slug+' annex subject missing');
    assert(acts[0].lines.some(l=>l.includes('не подтверждает')),t.slug+' missing draft qualification');
    const stale={...selected,exp_acceptance:'Иной согласованный документ'};
    assert(!activeEditorChoices(model.choices,stale,values,standard).some(q=>q.id==='exp_adv_acceptance_annex'),t.slug+' stale question visible');
    assert(!actFor(stale,standard).some(a=>a.id==='expanded-handover'),t.slug+' stale annex exported');
    assert(!actFor({...selected,exp_adv_acceptance_annex:'Не включать условие'},standard).some(a=>a.id==='expanded-handover'),t.slug+' omitted annex exported');
    annexTests++;
   }
  }
  const final=byId.get('final_exp_additional');assert(final.omit&&final.custom);
  if(e.kind==='supply')assert(!primaryPartyStatuses(t,1,['Физическое лицо','Индивидуальный предприниматель','Юридическое лицо']).includes('Физическое лицо'));
  if(e.kind==='cargo')assert(!primaryPartyStatuses(t,2,['Физическое лицо','Индивидуальный предприниматель','Юридическое лицо']).includes('Физическое лицо'));
  if(e.kind==='gift')assert(!byId.has('exp_payment')&&!fieldIds.has('exp_price'));
  if(e.kind==='license')assert(fieldIds.has('exp_scope')&&fieldIds.has('exp_territory')&&fieldIds.has('exp_term'));
  if(e.kind==='act')assert(!byId.has('exp_payment'));
 }
 assert.equal(Object.keys(familyCounts).length,16);
 console.log('PASS: 300 additional templates, 16 families, '+questions+' questions, '+branches+' answer branches, '+scenarios+' scenario projections.');
 console.log('PASS: '+advanced+' optional specialist questions; '+annexTests+' active/stale annex checks.');
 console.log(familyCounts);
}finally{rmSync(tmp,{recursive:true,force:true});}
