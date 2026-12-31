// Audit real model transitions, projected clauses, roles and the standard/extended paths.
// Every supported explicit answer must have a reachable witness without preselecting that answer.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const tmp=mkdtempSync(join(tmpdir(),'dogovor-option-audit-'));
const modules=['templates','reference-templates','expanded-templates','expanded-contract-model','service-editor','contract-models','scenario-options','functional-scenarios','catalog-journeys','document-tables','generated-attachments','party-roster','vehicle-calculations','loan-calculations','vehicle-guide','question-editor-copy','party-journeys'];
const OMIT='Не включать условие', CUSTOM='Свой вариант';
const statuses=['Физическое лицо','Индивидуальный предприниматель','Юридическое лицо'];
// The six stored but deliberately unavailable answers have specialist replacements.
const knownBlocked=new Set([
 'franshiza/final_license_object/Программное обеспечение',
 'franshiza/final_license_object/Произведение',
 'franshiza/final_license_object/Средство индивидуализации',
 'franshiza/final_license_object/Другой объект',
 'franshiza/rights_price/Без отдельной платы',
 'subarenda-pomeshcheniya/final_rent_ownership/Право собственности'
]);
const domain=q=>q?[undefined,...q.options,...(q.omit?[OMIT]:[]),...(q.custom!==false?[CUSTOM]:[])]:[undefined];
const allowed=(q,a)=>q.options.includes(a)||(a===OMIT&&q.omit)||(a===CUSTOM&&q.custom!==false);
const tokenIds=s=>Array.from(s.matchAll(/\[\[field:([\w-]+)\]\]/g),m=>m[1]);
function* combinations(domains,i=0,obj={}){
 if(i===domains.length){yield {...obj};return;}
 const [key,variants]=domains[i];
 for(const value of variants){if(value===undefined)delete obj[key];else obj[key]=value;yield* combinations(domains,i+1,obj);}
}
try{
 for(const name of modules)writeFileSync(join(tmp,name+'.ts'),readFileSync('lib/'+name+'.ts','utf8').replace(/from '\.\/([\w-]+)'/g,"from './$1.ts'"));
 const {originalTemplates:templates}=await import(pathToFileURL(join(tmp,'templates.ts')));
 const {contractModel}=await import(pathToFileURL(join(tmp,'contract-models.ts')));
 const {activeEditorChoices}=await import(pathToFileURL(join(tmp,'service-editor.ts')));
 const {primaryPartyStatuses}=await import(pathToFileURL(join(tmp,'party-journeys.ts')));
 const {editorOptionLabel}=await import(pathToFileURL(join(tmp,'question-editor-copy.ts')));
 const observed=JSON.parse(readFileSync('docs/catalog-workflow-comparison.json','utf8'));
 const records=new Map(observed.templates.map(r=>[r.slug,r]));
 assert.equal(records.size,templates.length);
 let scenarios=0,projections=0,roles=0,options=0,available=0,standardAvailable=0,legacy=0,blocked=0,transitions=0,invalidContexts=0,boundedContexts=0;
 const failures=[],unreachable=[],excluded=[];
 for(const t of templates){
  const model=contractModel(t),all=model.choices,byId=new Map(all.map(q=>[q.id,q])),fs=new Set(model.fields.map(f=>f.id));
  const record=records.get(t.slug);assert(record,t.slug+' not mapped');
  const first=Object.fromEntries(all.map(q=>[q.id,q.options[0]]));
  const variants=[{},first,...all.flatMap(q=>domain(q).map(a=>({...first,[q.id]:a})))];
  const roleSets=[1,2].map(side=>{
   let fallback=[...statuses];
   if(t.slug==='razdel-imushchestva')fallback=['Физическое лицо'];
   else if(/трудов/i.test(t.title)&&side===2)fallback=['Физическое лицо','Иностранный гражданин'];
   else if(side===2&&(t.category==='Услуги и работы'||t.category==='Интеллектуальные права'||/услуг|работ|подряд/i.test(t.title)))fallback=[...statuses,'Самозанятый','Иностранный гражданин'];
   return primaryPartyStatuses(t,side,fallback);
  });
  const valScenarios=[{},...Array.from(combinations([['status1',roleSets[0]],['status2',roleSets[1]]]))];roles+=valScenarios.length;
  const deps=new Map();
  for(const q of all.filter(q=>q.when||q.standardWhen||q.optionWhen||q.projectOption)){
   const ak=new Set(),vk=new Set();
   const observe=(o,s)=>new Proxy(o,{get(target,key){if(typeof key==='string')s.add(key);return target[key]}});
   for(const a of variants)for(const v of valScenarios){
    const A=observe(a,ak),V=observe(v,vk);
    q.when?.(A,V);q.standardWhen?.(A,V);
    for(const o of q.options){q.optionWhen?.(o,A,V);q.projectOption?.(o,A);}
   }
   deps.set(q.id,{ak,vk});
  }
  const checked=new Set();
  const check=(a,v,standard)=>{
   const result=activeEditorChoices(all,a,v,standard),live=Object.fromEntries(result.filter(q=>allowed(q,a[q.id])).map(q=>[q.id,a[q.id]])),context=t.slug+' '+(standard?'standard':'extended')+' '+JSON.stringify(a)+' '+JSON.stringify(v);
   const ids=new Set(result.map(q=>q.id));
   assert.equal(ids.size,result.length,context+' duplicate choice');
   const expect=all.filter(q=>{
    const retained=!!a[q.id]&&a[q.id]!==OMIT;
    return (!q.legacyOnly||retained)&&(!standard||!q.advanced||retained)&&(!q.when||q.when(live,v))&&(!standard||!q.standardWhen||retained||q.standardWhen(live,v));
   });
   if(expect.map(q=>q.id).join()!==result.map(q=>q.id).join()){if(failures.length<25)failures.push(context+' question reachability '+expect.filter(q=>!ids.has(q.id)).map(q=>q.id));invalidContexts++;}
   for(const q of result){
    const src=byId.get(q.id);
    const expected=src.options.filter(o=>(!standard||!src.primaryOptions||src.primaryOptions.includes(o)||a[q.id]===o)&&(!src.optionWhen||src.optionWhen(o,live,v)));
    if(expected.join()!==q.options.join()){if(failures.length<25)failures.push(context+' unstable options '+q.id+' expected '+expected.join('|')+' actual '+q.options.join('|'));invalidContexts++;}
    const signature=q.id+'\0'+q.options.join('\0')+'\0'+q.texts.join('\0')+'\0'+JSON.stringify(q.details);
    if(checked.has(signature))continue;
    checked.add(signature);projections++;
    assert.equal(q.options.length,q.texts.length,context+' text alignment '+q.id);
    assert.equal(new Set(q.options.map(o=>editorOptionLabel(q,o,t.slug))).size,q.options.length,context+' duplicate visible labels '+q.id);
    for(let i=0;i<q.options.length;i++){
     const o=q.options[i],details=q.details?.[o]||[],fields=new Set([...fs,...details.map(f=>f.id)]);
     assert.equal(new Set(details.map(f=>f.id)).size,details.length,context+' duplicate detail '+q.id+'/'+o);
     for(const id of tokenIds(q.texts[i]))assert(fields.has(id),context+' missing projected field '+q.id+'/'+o+'/'+id);
     for(const f of details)assert(tokenIds(q.texts[i]).includes(f.id),context+' orphan projected field '+q.id+'/'+o+'/'+f.id);
    }
   }
   scenarios++;
   return result;
  };
  for(const v of valScenarios){check({},v,true);check({},v,false);check(first,v,true);check(first,v,false);}
  for(const q of all){
   const A=new Set(),V=new Set(),visited=new Set();
   function visit(id){if(visited.has(id)||!deps.has(id))return;visited.add(id);const d=deps.get(id);for(const k of d.vk)V.add(k);for(const k of d.ak){if(k!==q.id)A.add(k);visit(k);}}
   visit(q.id);
   const aDomains=[...A].map(k=>[k,domain(byId.get(k))]);
   const vDomains=[...V].map(k=>[k,[undefined,...(k==='status1'?roleSets[0]:k==='status2'?roleSets[1]:[])]]);
   const combinationsCount=[...aDomains,...vDomains].reduce((n,[,v])=>n*v.length,1);
   // Keep exhaustive predicate combination checks bounded. On unusually
   // broad projections, also exercise every single dependency setting.
   if(combinationsCount>30000)boundedContexts++;
   const contexts=combinationsCount<=30000?combinations([...aDomains,...vDomains]):(function*(){yield {};for(const [k,vs] of [...aDomains,...vDomains])for(const val of vs)yield {[k]:val};})();
   const found=new Set(),foundStandard=new Set();
   for(const c of contexts){
    const a=Object.fromEntries(Object.entries(c).filter(([k])=>A.has(k))),v=Object.fromEntries(Object.entries(c).filter(([k])=>V.has(k)));
    const ext=check(a,v,false),basic=check(a,v,true);
    const active=ext.find(x=>x.id===q.id),activeBasic=basic.find(x=>x.id===q.id);
    for(const o of q.options){
     if(!foundStandard.has(o)&&activeBasic?.options.includes(o)){
      const afterBasic=check({...a,[q.id]:o},v,true).find(x=>x.id===q.id);
      assert(afterBasic?.options.includes(o),t.slug+' standard option loses itself '+q.id+'/'+o);
      foundStandard.add(o);transitions++;
     }
     if(found.has(o)||!active?.options.includes(o))continue;
     const after=check({...a,[q.id]:o},v,false).find(x=>x.id===q.id);
     if(!after?.options.includes(o)){if(failures.length<25)failures.push(t.slug+' option loses itself '+q.id+'/'+o+' '+JSON.stringify(c));invalidContexts++;}
     else found.add(o);
     transitions++;
    }
    if(q.legacyOnly)break;
   }
   options+=q.options.length;standardAvailable+=foundStandard.size;
   for(const o of q.options){
    if(found.has(o)){available++;continue;}
    if(q.legacyOnly){legacy++;continue;}
    if(knownBlocked.has(t.slug+'/'+q.id+'/'+o)&&q.optionWhen&&!q.optionWhen(o,{},{})){excluded.push({slug:t.slug,id:q.id,option:o});blocked++;continue;}
    unreachable.push({slug:t.slug,id:q.id,option:o});
   }
  }
 }
 // Both saved answers may exist in a legacy draft. The effective options
 // must not admit both incompatible choices simultaneously in either mode.
 const fr=contractModel(templates.find(t=>t.slug==='franshiza'));
 const conflicting={franchise_entry:'Без отдельного вступительного платежа',rights_price:'Без отдельных роялти'};
 for(const standard of [true,false]){
  const current=activeEditorChoices(fr.choices,conflicting,{},standard);
  assert.equal(current.filter(q=>q.id in conflicting&&q.options.includes(conflicting[q.id])).length,1);
  assert(!current.find(q=>q.id==='rights_price').options.includes('Без отдельной платы'));
 }
 assert.equal(blocked,knownBlocked.size,'Specialist replacement registry changed');
 assert.equal(boundedContexts,0,'Audit encountered a predicate dependency product beyond its exhaustive bound');
 console.log(JSON.stringify({templates:templates.length,roles,options,available,standardAvailable,legacy,blocked,scenarios,projections,transitions,invalidContexts,boundedContexts,unreachable,excluded,failures},null,2));
 assert.equal(invalidContexts,0,'Unstable conditional contexts');
 assert.equal(unreachable.length,0,'Unreachable answer options');
}finally{rmSync(tmp,{recursive:true,force:true});}
