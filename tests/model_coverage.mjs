// No runtime dependency beyond Node 22+: import a temporary copy with explicit
// TypeScript extensions so the coverage test exercises the same model as Next.
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const temp=mkdtempSync(join(tmpdir(),'contract-model-'));
try {
 for(const name of ['templates','service-editor','contract-models','scenario-options','document-tables']){
  const code=readFileSync('lib/'+name+'.ts','utf8').replace(/from '\.\/(templates|service-editor|contract-models|scenario-options|document-tables)'/g,"from './$1.ts'");
  writeFileSync(join(temp,name+'.ts'),code);
 }
 const {templates}=await import(pathToFileURL(join(temp,'templates.ts')).href);
 const {contractModel}=await import(pathToFileURL(join(temp,'contract-models.ts')).href);
 assert.equal(templates.length,110);
 let options=0;
 for(const t of templates){
  const m=contractModel(t), fs=m.fields.map(f=>f.id), qs=m.choices.map(q=>q.id);
  const text=m.sections.map(s=>s.text).join('\n');
  assert.equal(new Set(fs).size,fs.length,t.slug+' field IDs');
  assert.equal(new Set(qs).size,qs.length,t.slug+' choice IDs');
  for(const f of fs)assert(text.includes('[[field:'+f+']]'),t.slug+' unplaced field '+f);
  for(const [,kind,id] of text.matchAll(/\[\[(field|choice):([\w-]+)\]\]/g))assert((kind==='field'?fs:qs).includes(id),t.slug+': '+id);
  for(const q of m.choices){
   assert(text.includes('[[choice:'+q.id+']]'),t.slug+' unplaced question');
   assert.equal(q.texts.length,q.options.length,t.slug+' option count');
   for(let i=0;i<q.options.length;i++){
    const fields=q.details?.[q.options[i]]||[];
    const active=new Set([...fs,...fields.map(f=>f.id)]);
    for(const [,id] of q.texts[i].matchAll(/\[\[field:([\w-]+)\]\]/g))assert(active.has(id),t.slug+' inactive branch field '+id);
    for(const f of fields)assert(q.texts[i].includes('[[field:'+f.id+']]'),t.slug+' missing branch field '+f.id);
    options++;
   }
  }
 }
 const model=slug=>contractModel(templates.find(t=>t.slug===slug));
 const car=model('kuplya-prodazha-avto');
 assert(['vin','pts','sts','body_number','vehicle_color','vehicle_power'].every(id=>car.fields.some(f=>f.id===id)));
 assert(!model('dareniye').choices.some(q=>q.id==='payment'));
 assert(!model('trudovoy').choices.some(q=>q.id==='penalty'));
 assert(!model('akt-sverki').choices.some(q=>q.id==='payment'));
 assert(!model('besprocentny-zaim').choices.some(q=>q.id==='adapt_interest'));
 console.log('PASS:',templates.length,'models,',options,'option branches; field/choice references and domain exclusions.');
} finally {rmSync(temp,{recursive:true,force:true});}
