// Direct synthetic model/export test for the seven replacement documents.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {resolveObjectURL} from 'node:buffer';
const folder=process.env.EXPORT_DIR||'/tmp/dogovor-replacement-export';
mkdirSync(folder,{recursive:true});
let saved;
globalThis.document={body:{appendChild(){}},createElement(){return {click(){const filename=this.download;const blob=resolveObjectURL(this.href);saved=blob.arrayBuffer().then(bytes=>writeFileSync(join(folder,filename),Buffer.from(bytes)));},remove(){}};}};
globalThis.fetch=async url=>new Response(readFileSync('public/fonts/'+url.split('/').pop()),{status:200});
const {exportDocx,exportPdf}=await import('../lib/export.ts');
const tmp=mkdtempSync(join(tmpdir(),'dogovor-replacements-'));
try{
 for(const name of readdirSync('lib').filter(n=>n.endsWith('.ts'))){
  writeFileSync(join(tmp,name),readFileSync('lib/'+name,'utf8').replace(/from '\.\/([\w-]+)'/g,"from './$1.ts'"));
 }
 const load=name=>import(pathToFileURL(join(tmp,name+'.ts')).href);
 const {catalogTemplates}=await load('templates');
 const {contractModel,contractKind}=await load('contract-models');
 const {activeEditorChoices}=await load('service-editor');
 for(const i of [92,138,401,402,403,404,405,406,407]){
  const t=catalogTemplates.find(t=>t.slug==='reference-'+String(i).padStart(3,'0'));assert(t);
  const model=contractModel(t),kind=contractKind(t);
  const answers=Object.fromEntries(model.choices.map(q=>[q.id,q.options[0]]));
  const fields=new Map(model.fields.map(f=>[f.id,f]));
  for(const q of model.choices)for(const details of Object.values(q.details||{}))for(const f of details)fields.set(f.id,f);
  const values=Object.fromEntries([...fields].map(([id,f],j)=>[id,f.type==='date'?'31.12.2026':'Данные '+String(i)+'А'+String(j).padStart(3,'0')]));
  const active=activeEditorChoices(model.choices,answers,values,true);
  for(const q of active)for(const details of Object.values(q.details||{}))for(const f of details)if(!fields.has(f.id)){
   fields.set(f.id,f);values[f.id]=f.type==='date'?'31.12.2026':'Данные '+String(i)+'Б'+String(fields.size).padStart(3,'0');
  }
  const byId=new Map(active.map(q=>[q.id,q]));
  const field=id=>{assert(Object.hasOwn(values,id),t.slug+' missing '+id);return values[id];};
  const materialize=s=>s.replace(/\[\[(field|choice):([\w-]+)\]\]/g,(_,type,id)=>{
   if(type==='field')return field(id);
   const q=byId.get(id);if(!q)return '';
   const option=q.options.indexOf(answers[id]);assert(option>=0,t.slug+' '+id);
   return q.texts[option].replace(/\[\[field:([\w-]+)\]\]/g,(_,k)=>field(k));
  }).trim();
  const sections=[];let specification;
  for(const s of model.sections){
   if(s.title.includes('Спецификация товара')){
    specification={goods:field(fields.has('assortment')?'assortment':'goods_name'),quantity:fields.has('quantity')?field('quantity'):field('goods_quantity')+' '+field('goods_unit'),unitPrice:field('unit_price')+' руб.',total:field('price')+' руб.',quality:field(fields.has('quality')?'quality':'goods_quality'),term:materialize('[[choice:term]]')};
    continue;
   }
   const rows=s.text.split('\n').map(materialize).filter(Boolean);
   if(rows.length)sections.push({title:s.title,text:rows.map((r,j)=>['Приложения и акты','Претензии и расторжение','Доверенности и расписки'].includes(t.category)?r:(sections.length+1)+'.'+(j+1)+'. '+r).join('\n')});
  }
  const full=sections.map(s=>s.text).join('\n');assert(!full.includes('[['),t.slug);
  for(const f of model.fields.filter(f=>f.id.startsWith('special_')))assert(full.includes(values[f.id]),t.slug+' lost '+f.id);
  const content={title:t.title,meta:'г. Казань     31.12.2026',intro:'Участник 1 и Участник 2 согласовали следующие условия:',sections,...(specification?{specification}:{}),signatures:t.parties.map((label,j)=>({label,name:'Участник '+(j+1),requisites:'Адрес: тестовый адрес'}))};
  await exportDocx(content,t.slug);await saved;
  await exportPdf(content,join(folder,t.slug));
  console.log('PASS: model/export '+t.slug);
 }
}finally{rmSync(tmp,{recursive:true,force:true});}
