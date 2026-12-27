export type InnMatch={inn:string;party:string;kpp?:string;ogrn?:string;address?:string;representative?:string;status:string;registryStatus?:string};
export function normalizeInn(value:string){return value.replace(/\s/g,'');}
export function validInn(value:string){
 const s=normalizeInn(value),a=[...s].map(Number);
 const calc=(w:number[])=>w.reduce((n,v,i)=>n+v*a[i],0)%11%10;
 return /^\d{10}$/.test(s)?a[9]===calc([2,4,10,3,5,9,4,6,8]):/^\d{12}$/.test(s)&&a[10]===calc([7,2,4,10,3,5,9,4,6,8])&&a[11]===calc([3,7,2,4,10,3,5,9,4,6,8]);
}
export function innFields(match:InnMatch):Record<string,string>{
 const fields:Record<string,string>={inn:match.inn,party:match.party,status:match.status};
 for(const k of ['kpp','ogrn','address','representative'] as const){if(match[k])fields[k]=match[k]!;}
 return fields;
}
