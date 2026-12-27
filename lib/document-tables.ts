import type {Field} from './templates';

export type TableColumn={label:string; numeric?:boolean};
export type TableConfig={title:string;columns:TableColumn[];calculate?:{quantity:number;price:number}};
export type DocumentTable={id:string;title:string;headers:string[];rows:string[][];total?:string};
export const tableField=(id:string,title:string,columns:TableColumn[],calculate?:TableConfig['calculate']):Field=>({id,label:title,type:'table',required:true,table:{title,columns,calculate}});
export function readRows(value:string|undefined,config:TableConfig):string[][]{
 try{const v=JSON.parse(value||'[]');if(Array.isArray(v)&&v.length)return v.slice(0,25).map(row=>config.columns.map((_,i)=>String(Array.isArray(row)?row[i]??'':'').slice(0,200)));}catch{}
 return [config.columns.map(()=> '')];
}
const decimal=(v:string)=>{const x=v.replace(/\s/g,'').replace(',','.');return /^\d+(\.\d+)?$/.test(x)?Number(x):NaN;};
export function rowAmount(row:string[],config:TableConfig):number|null{
 if(!config.calculate)return null;
 const q=decimal(row[config.calculate.quantity]),p=decimal(row[config.calculate.price]);return Number.isFinite(q)&&Number.isFinite(p)&&q>0&&p>=0&&Number.isFinite(q*p)?Math.round(q*p*100)/100:null;
}
export function validTable(value:string|undefined,config:TableConfig):boolean{
 return readRows(value,config).every(row=>row.every((v,i)=>config.columns[i].numeric?Number.isFinite(decimal(v))&&decimal(v)>=0:!!v.trim())&&(!config.calculate||rowAmount(row,config)!==null));
}
export function documentTable(field:Field,value:string|undefined):DocumentTable{
 const config=field.table!;const rows=readRows(value,config);
 const amounts=rows.map(row=>rowAmount(row,config));
 return {id:field.id,title:config.title,headers:['№',...config.columns.map(c=>c.label),...(config.calculate?['Сумма, ₽']:[])],
 rows:rows.map((row,i)=>[String(i+1),...row.map(x=>x.trim()||'________'),...(config.calculate?[amounts[i]===null?'________':amounts[i]!.toFixed(2)]:[])]),
 ...(config.calculate?{total:amounts.every(x=>x!==null)?amounts.reduce<number>((sum,x)=>sum+(x||0),0).toFixed(2):'________'}:{})};
}
