'use client';
import {useEffect,useState} from 'react';
type Values=Record<string,string>;
type Contact={id:string;name:string;values:Values};
type Props={values:Values;onChange:(id:string,value:string)=>void};
const fields=(side:1|2)=>['status','party','representative','authority','passport','passport_issuer','passport_date','citizenship','identity_document','residence_basis','requisites','inn','kpp','ogrn','address','bank','bik','account'].map(key=>key+side);
export default function CounterpartyBook({values,onChange}:Props){
 const [contacts,setContacts]=useState<Contact[]>([]);
 const [ready,setReady]=useState(false);
 useEffect(()=>{try{const raw=localStorage.getItem('dogovor-online-counterparties-v1');if(raw){const parsed=JSON.parse(raw);if(Array.isArray(parsed))setContacts(parsed);}}catch{}setReady(true);},[]);
 useEffect(()=>{if(ready)try{localStorage.setItem('dogovor-online-counterparties-v1',JSON.stringify(contacts));}catch{}},[contacts,ready]);
 function save(side:1|2){
  const keys=fields(side),data:Values={};
  keys.forEach(key=>{const target=key.replace(side===1?'1':'2','');data[target]=values[key]||'';});
  const name=(values['party'+side]||'').trim();if(!name)return;
  const existing=contacts.find(c=>c.name.toLowerCase()===name.toLowerCase());
  if(existing){setContacts(p=>p.map(c=>c.id===existing.id?{...c,values:data}:c));return;}
  setContacts(p=>[...p,{id:Date.now().toString(36),name,values:data}]);
 }
 function apply(id:string,side:1|2){
  const contact=contacts.find(c=>c.id===id);if(!contact)return;
  fields(side).forEach(key=>{const target=key.replace(side===1?'1':'2','');if(Object.prototype.hasOwnProperty.call(contact.values,target))onChange(key,contact.values[target]||'');});
 }
 return <section className="counterparty-book">
  <div className="counterparty-book-head"><div><strong>Карточки контрагентов</strong><p>Сохраните реквизиты в этом браузере и подставляйте их в следующие документы.</p></div><span>Локально</span></div>
  {[1,2].map(side=><div className="counterparty-row" key={side}>
   <label htmlFor={'counterparty-'+side}>Сторона {side}</label>
   <select id={'counterparty-'+side} defaultValue="" onChange={e=>apply(e.target.value,side as 1|2)}>
    <option value="">Выбрать сохранённого контрагента</option>
    {contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
   </select>
   <button type="button" onClick={()=>save(side as 1|2)} disabled={!(values['party'+side]||'').trim()}>Сохранить текущие реквизиты</button>
  </div>)}
  {contacts.length>0&&<div className="counterparty-list">{contacts.map(c=><div key={c.id}><span>{c.name}</span><button type="button" aria-label={'Удалить '+c.name} onClick={()=>setContacts(p=>p.filter(x=>x.id!==c.id))}>Удалить</button></div>)}</div>}
 </section>;
}
