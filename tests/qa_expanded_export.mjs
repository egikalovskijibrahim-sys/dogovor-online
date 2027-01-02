// Independent export stress test for the 300 expanded templates.
// Exercises alternative answers, omitted and custom clauses, and actual Word/PDF
// generators outside the browser. Does not replace browser or legal validation.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {resolveObjectURL} from 'node:buffer';
const folder=process.env.EXPORT_DIR||'/tmp/dogovor-expanded-export';
const round=Number(process.env.QA_ROUND||1);
assert([1,2].includes(round));
mkdirSync(folder,{recursive:true});
let saved;
globalThis.document={body:{appendChild(){}},createElement(){return {click(){const filename=this.download;const blob=resolveObjectURL(this.href);saved=blob.arrayBuffer().then(bytes=>writeFileSync(join(folder,filename),Buffer.from(bytes)));},remove(){}};}};
globalThis.fetch=async url=>new Response(readFileSync('public/fonts/'+url.split('/').pop()),{status:200});
const {exportDocx,exportPdf}=await import('../lib/export.ts');
const tmp=mkdtempSync(join(tmpdir(),'dogovor-expanded-export-'));
const mark=(index,num)=>'Данные '+String(index+1).padStart(3,'0')+'А'+String(num+1).padStart(2,'0');
try{
 for(const name of readdirSync('lib').filter(n=>n.endsWith('.ts'))){
  writeFileSync(join(tmp,name),readFileSync('lib/'+name,'utf8').replace(/from '\.\/([\w-]+)'/g,"from './$1.ts'"));
 }
 const load=name=>import(pathToFileURL(join(tmp,name+'.ts')).href);
 const {expandedTemplates,expansionEntries}=await load('expanded-templates');
 const {contractModel}=await load('contract-models');
 const {activeEditorChoices}=await load('service-editor');
 const {generatedAttachments}=await load('generated-attachments');
 const manifest={};let fieldCount=0;
 for(const [index,t] of expandedTemplates.entries()){
  const model=contractModel(t),kind=expansionEntries[index].kind;
  const answers=Object.fromEntries(model.choices.map((q,i)=>[q.id,q.options[round===1?q.options.length-1:(index+i)%q.options.length]]));
  if(round===1&&answers.exp_acceptance)answers.exp_acceptance='Двусторонний акт';
  answers.final_exp_additional=round===1?'Свой вариант':'Не включать условие';
  const customText='Стороны согласовали контрольное дополнительное условие.';
  const active=activeEditorChoices(model.choices,answers,{},round===2);
  // Store data for every variant, including stale fields from previous answers.
  const all=new Map(model.fields.map(f=>[f.id,f]));
  for(const q of model.choices)for(const details of Object.values(q.details||{}))for(const f of details)all.set(f.id,f);
  const values=Object.fromEntries([...all].map(([id,f],i)=>[id,f.type==='date'?'01.01.2027':mark(index,i)]));
  const chosen=new Map(model.fields.map(f=>[f.id,f]));
  for(const q of active)for(const f of q.details?.[answers[q.id]]||[])chosen.set(f.id,f);
  const byId=new Map(active.map(q=>[q.id,q]));
  const field=(id)=>{assert(chosen.has(id),t.slug+' inactive field '+id);return values[id];};
  const materialize=s=>s.replace(/\[\[(field|choice):([\w-]+)\]\]/g,(_,type,id)=>{
   if(type==='field')return field(id);
   const q=byId.get(id);if(!q)return '';
   const ans=answers[id];
   if(ans==='Не включать условие'){assert(q.omit);return '';}
   if(ans==='Свой вариант'){assert(q.custom);return customText;}
   const n=q.options.indexOf(ans);assert(n>=0,t.slug+' missing option '+id);
   return q.texts[n].replace(/\[\[field:([\w-]+)\]\]/g,(_,k)=>field(k));
  }).trim();
  const isForm=['act','amendment','termination'].includes(kind);
  const sections=[];
  for(const s of model.sections){
   const rows=s.text.split('\n').map(materialize).filter(Boolean);
   if(rows.length)sections.push({title:s.title,text:rows.map((r,i)=>isForm?r:(sections.length+1)+'.'+(i+1)+'. '+r).join('\n')});
  }
  const full=sections.map(s=>s.text).join('\n');
  assert(!full.includes('[['),t.slug);
  assert.equal(full.includes(customText),round===1,t.slug);
  const used=[...chosen].map(([id])=>values[id]);
  const stale=[...all].filter(([id,f])=>!chosen.has(id)&&f.type!=='date').map(([id])=>values[id]);
  for(const value of used)assert(full.includes(value),t.slug+' lost '+value);
  for(const value of stale)assert(!full.includes(value),t.slug+' stale '+value);
  Object.assign(values,{party1:'Участник 1',party2:'Участник 2',date:'30.12.2026',number:String(index+1)});
  const attachments=generatedAttachments(t,answers,active,values,id=>values[id]||'________________',id=>chosen.has(id));
  const annex=active.some(q=>q.id==='exp_adv_acceptance_annex')&&answers.exp_adv_acceptance_annex==='Сформировать проект акта';
  assert.equal(attachments.some(a=>a.id==='expanded-handover'),annex,t.slug);
  const content={attachments,title:t.title+' № '+(index+1),meta:'г. Казань     30.12.2026',metaLeft:'30.12.2026',metaRight:'г. Казань',intro:'Участник 1 и Участник 2 согласовали следующие условия:',sections,signatures:t.parties.map((label,i)=>({label,name:'Участник '+(i+1),requisites:'Адрес: тестовый адрес\nРеквизиты: тестовые данные'}))};
  await exportDocx(content,t.slug);await saved;
  await exportPdf(content,join(folder,t.slug));
  manifest[t.slug]={used,stale,annex,custom:round===1?customText:null};
  fieldCount+=used.length;
  if((index+1)%50===0)console.log('Generated',index+1,'of',expandedTemplates.length,'pairs, round',round);
 }
 writeFileSync(join(folder,'manifest.json'),JSON.stringify(manifest));
 console.log('PASS: 300 Word/PDF pairs, '+fieldCount+' active field markers; variant round '+round);
}finally{rmSync(tmp,{recursive:true,force:true});}
