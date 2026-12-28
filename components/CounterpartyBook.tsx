'use client';
import {useEffect,useState} from 'react';
import {localDataKey} from '@/lib/local-data';
import {listWorkspaces,listCounterparties,readSession,type CloudCounterparty} from '@/lib/cloud';
type Values=Record<string,string>;
type Contact={id:string;name:string;values:Values};
type Props={values:Values;onChange:(id:string,value:string)=>void;roster:{side:number;label:string;activeFields:string[]}[];userId:string|null};
const fields=(side:number)=>['status','party','representative','authority','passport','passport_issuer','passport_date','citizenship','identity_document','residence_basis','requisites','inn','kpp','ogrn','address','bank','bik','account'].map(key=>key+side);
export default function CounterpartyBook({values,onChange,roster,userId}:Props){
 const key=localDataKey('dogovor-online-counterparties-v1',userId);
 const [contacts,setContacts]=useState<Contact[]>([]);
 const [ready,setReady]=useState(false);
 const [cloudContacts,setCloudContacts]=useState<CloudCounterparty[]>([]),[workspaceName,setWorkspaceName]=useState(''),[cloudMessage,setCloudMessage]=useState('');
 useEffect(()=>{try{const raw=localStorage.getItem(key);if(raw){const parsed=JSON.parse(raw);if(Array.isArray(parsed))setContacts(parsed);}}catch{}setReady(true);},[key]);
 useEffect(()=>{if(ready)try{localStorage.setItem(key,JSON.stringify(contacts));}catch{}},[contacts,ready,key]);
 useEffect(()=>{let alive=true;setCloudContacts([]);setWorkspaceName('');setCloudMessage('');if(!userId||!readSession())return;void(async()=>{try{const workspaces=await listWorkspaces();const selectedId=localStorage.getItem('dogovor-cloud-workspace-v1:'+userId);const workspace=workspaces.find(w=>w.id===selectedId)||workspaces[0];if(!workspace||!alive)return;const data=await listCounterparties(workspace.id);if(alive){setCloudContacts(data);setWorkspaceName(workspace.name);}}catch{if(alive)setCloudMessage('Не удалось загрузить облачные карточки. Локальные карточки доступны.');}})();return()=>{alive=false;};},[userId]);
 function save(side:number){
  const active=roster.find(x=>x.side===side)?.activeFields||[],keys=fields(side).filter(key=>active.includes(key)),data:Values={};
  keys.forEach(key=>{const target=key.slice(0,-String(side).length);data[target]=values[key]||'';});
  const name=(values['party'+side]||'').trim();if(!name)return;
  const existing=contacts.find(c=>c.name.toLowerCase()===name.toLowerCase());
  if(existing){setContacts(p=>p.map(c=>c.id===existing.id?{...c,values:data}:c));return;}
  setContacts(p=>[...p,{id:Date.now().toString(36),name,values:data}]);
 }
 function apply(id:string,side:number){
  const remote=id.startsWith('cloud:')?cloudContacts.find(c=>c.id===id.slice(6)):undefined;
  const contact:{values:Values}|undefined=remote?{values:{...remote.details,party:remote.name,...(remote.inn?{inn:remote.inn}:{})}}:contacts.find(c=>c.id===id);if(!contact)return;
  fields(side).forEach(key=>{const target=key.slice(0,-String(side).length);onChange(key,contact.values[target]||'');});
 }
 return <section className="counterparty-book">
  <div className="counterparty-book-head"><div><strong>Карточки контрагентов</strong><p>Выбирайте локальные карточки или карточки облачного кабинета. Новые реквизиты сохраняются в этом браузере.</p></div><span>{workspaceName?'Локально и облако':'Локально'}</span></div>
  {cloudMessage&&<p role="status" className="muted">{cloudMessage}</p>}
  {roster.map(({side,label})=><div className="counterparty-row" key={side}>
   <label htmlFor={'counterparty-'+side}>{label}</label>
   <select id={'counterparty-'+side} defaultValue="" onChange={e=>apply(e.target.value,side)}>
    <option value="">Выбрать сохранённого контрагента</option>
    {contacts.length>0&&<optgroup label="На этом устройстве">{contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>}
    {cloudContacts.length>0&&<optgroup label={'Облачный кабинет: '+workspaceName}>{cloudContacts.map(c=><option key={c.id} value={'cloud:'+c.id}>{c.name}</option>)}</optgroup>}
   </select>
   <button type="button" onClick={()=>save(side)} disabled={!(values['party'+side]||'').trim()}>Сохранить текущие реквизиты</button>
  </div>)}
  {contacts.length>0&&<div className="counterparty-list">{contacts.map(c=><div key={c.id}><span>{c.name}</span><button type="button" aria-label={'Удалить '+c.name} onClick={()=>setContacts(p=>p.filter(x=>x.id!==c.id))}>Удалить</button></div>)}</div>}
 </section>;
}
