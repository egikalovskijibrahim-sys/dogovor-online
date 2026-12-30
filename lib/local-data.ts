export const localDataKey=(base:string,userId:string|null|undefined)=>base+':user:'+(userId||'anonymous');

type StoredDocument={id:string;cloudId?:string};
export function documentEntries<T extends StoredDocument>(raw:unknown):T[]{
 return Array.isArray(raw)?raw.filter((entry):entry is T=>!!entry&&typeof entry==='object'&&typeof entry.id==='string'):[];
}
// Older versions wrote remote documents into localStorage. Treat these entries
// as legacy cache, not independent copies: never render or upload them as local.
export function localDocumentEntries<T extends StoredDocument>(raw:unknown):T[]{
 return documentEntries<T>(raw).filter(entry=>!entry.cloudId);
}
export function replaceLocalDocumentEntries<T extends StoredDocument>(previous:unknown,local:T[]):T[]{
 const legacy=documentEntries<T>(previous).filter(entry=>!!entry.cloudId);
 return [...localDocumentEntries<T>(local),...legacy];
}
export function isLegacyCloudDocument(raw:unknown,id:string|null|undefined):boolean{
 return !!id&&documentEntries(raw).some(entry=>entry.id===id&&!!entry.cloudId);
}
