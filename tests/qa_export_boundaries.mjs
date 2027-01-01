import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolveObjectURL} from 'node:buffer';
const folder=process.env.EXPORT_DIR||'/tmp/dogovor-export-boundaries';
mkdirSync(folder,{recursive:true});
let saved;
globalThis.document={body:{appendChild(){}},createElement(){return {click(){const filename=this.download;const blob=resolveObjectURL(this.href);saved=blob.arrayBuffer().then(bytes=>writeFileSync(folder+'/'+filename,Buffer.from(bytes)));},remove(){}};}};
globalThis.fetch=async url=>new Response(readFileSync('public/fonts/'+url.split('/').pop()),{status:200});
const {exportDocx,exportPdf}=await import('../lib/export.ts');
for(let n=21;n<=38;n++){
 const content={title:'Тест экспорта',meta:'г. Казань 28.12.2026',metaLeft:'28.12.2026',metaRight:'г. Казань',intro:'Тестовая цена: 500₽.', sections:[{title:'Расчёты',text:Array.from({length:n},(_,i)=>`Пункт ${i+1}. Сумма, ₽: 1000.`).join('\n')}],tables:[{id:'test',title:'Расчёт',headers:['Дата / срок','Сумма, ₽','Назначение'],rows:[['28.12.2026','300₽','Проверочное приложение выдачи']]}],signatures:[{label:'Продавец',name:'Тест 1',requisites:'Паспорт: тестовые данные\nАдрес: тестовый адрес\nДополнительная информация для проверки'},{label:'Покупатель',name:'Тест 2',requisites:'Паспорт: тестовые данные\nАдрес: тестовый адрес\nДополнительная информация для проверки'}]};
 const name='boundary-'+n;
 await exportDocx(content,name);await saved;
 await exportPdf(content,folder+'/'+name);
}
console.log('18 export pairs generated with varying page boundaries');
