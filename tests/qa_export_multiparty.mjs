import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolveObjectURL} from 'node:buffer';
const folder=process.env.EXPORT_DIR||'/tmp/dogovor-export-multiparty';
mkdirSync(folder,{recursive:true});
let saved;
globalThis.document={body:{appendChild(){}},createElement(){return {click(){const filename=this.download;const blob=resolveObjectURL(this.href);saved=blob.arrayBuffer().then(bytes=>writeFileSync(folder+'/'+filename,Buffer.from(bytes)));},remove(){}};}};
globalThis.fetch=async url=>new Response(readFileSync('public/fonts/'+url.split('/').pop()),{status:200});
const {exportDocx,exportPdf}=await import('../lib/export.ts');
const {partyRoster}=await import('../lib/party-roster.ts');
const t={slug:'partnerstvo',parties:['Участник 1','Участник 2']};
for(const count of [3,4,6,10]){
 const roster=partyRoster(t,{party_count:String(count)});
 if(roster.length!==count||roster.at(-1).side!==count)throw new Error('Incorrect roster');
 const content={title:'Тест многостороннего документа',meta:'г. Казань 28.12.2026',metaLeft:'28.12.2026',metaRight:'г. Казань',intro:'Участники согласовали условия.',sections:[{title:'Вклады',text:roster.map(({side})=>'Уникальный вклад участника '+side+'.').join('\n')}],signatures:roster.map(({side,label})=>({label,name:'Уникальное имя '+side,requisites:'Адрес: специальный адрес '+side+'\nПаспорт: специальный документ '+side}))};
 const name='parties-'+count;await exportDocx(content,name);await saved;await exportPdf(content,folder+'/'+name);
}
console.log('Four pairs with 3, 4, 6 and 10 signatures generated');
