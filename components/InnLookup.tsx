'use client';
import {useState,useId,useRef} from 'react';
import Link from 'next/link';
import {lookupInn,readSession,cloudConfigured} from '@/lib/cloud';
import {normalizeInn,validInn,innFields,type InnMatch} from '@/lib/inn';
import {localDataKey} from '@/lib/local-data';

type Props={initialInn?:string;onApply:(fields:Record<string,string>)=>void;allowedStatuses?:string[];contactStorageKey?:string};
function savedMatches(inn:string,storageKey:string):InnMatch[]{
 try{
  const contacts=JSON.parse(localStorage.getItem(storageKey)||'[]');
  if(!Array.isArray(contacts))return [];
  return contacts.flatMap(c=>{const v=c?.values||{};if(normalizeInn(String(v.inn||''))!==inn||!['Юридическое лицо','Индивидуальный предприниматель'].includes(v.status))return [];return [{inn,party:String(v.party||c.name||''),kpp:v.kpp,ogrn:v.ogrn,address:v.address,representative:v.representative,status:v.status}];}).filter(c=>c.party);
 }catch{return [];}
}
export default function InnLookup({initialInn='',onApply,allowedStatuses=['Юридическое лицо','Индивидуальный предприниматель'],contactStorageKey=localDataKey('dogovor-online-counterparties-v1',null)}:Props){
 const id=useId(),[input,setInput]=useState(initialInn),[items,setItems]=useState<InnMatch[]>([]),[source,setSource]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[needsLogin,setNeedsLogin]=useState(false);
 const request=useRef(0);
 async function search(){
  const serial=++request.current,inn=normalizeInn(input);
  setItems([]);setSource('');setMessage('');setNeedsLogin(false);
  if(!validInn(inn)){setMessage('Проверьте ИНН: 10 или 12 цифр и корректная контрольная сумма.');return;}
  const local=savedMatches(inn,contactStorageKey).filter(x=>allowedStatuses.includes(x.status));
  const showLocal=()=>{if(local.length){setItems(local);setSource('Сохранённые карточки на устройстве');}};
  if(!cloudConfigured||!readSession()){showLocal();setNeedsLogin(cloudConfigured);setMessage(cloudConfigured?'Войдите в аккаунт для поиска в реестре.':'Внешний справочник недоступен.');return;}
  setBusy(true);
  try{
   const result=await lookupInn(inn);
   if(serial!==request.current)return;
   const matches=(Array.isArray(result.matches)?result.matches:[]).filter(x=>x.inn===inn&&x.party&&allowedStatuses.includes(x.status));
   if(matches.length){setItems(matches);setSource('DaData · данные реестра');}else{showLocal();setMessage('В реестре не найден подходящий контрагент. Проверьте ИНН или заполните вручную.');}
  }catch(e:any){if(serial===request.current){showLocal();setMessage(e?.message||'Справочник недоступен.');}}
  finally{if(serial===request.current)setBusy(false);}
 }
 return <div className="inn-lookup">
  <label htmlFor={id}>Поиск организации или ИП по ИНН</label>
  <div className="inn-input-row"><input id={id} value={input} inputMode="numeric" maxLength={16} placeholder="10 или 12 цифр" disabled={busy} onChange={e=>{setInput(e.target.value);setItems([]);setMessage('');setSource('');}}/><button className="button outline button-small" type="button" disabled={busy||!input.trim()} onClick={()=>void search()}>{busy?'Поиск…':'Найти по ИНН'}</button></div>
  {message&&<p className="muted" role="status">{message} {needsLogin&&<Link href="/account/">Войти</Link>}</p>}
  {source&&items.length>0&&<div className="inn-results"><p className="muted">{source}. Проверьте реквизиты перед использованием.</p>{items.map((item,i)=><div key={item.inn+'-'+i}><strong>{item.party}</strong><small>ИНН {item.inn}{item.kpp?' · КПП '+item.kpp:''}{item.address?' · '+item.address:''}{item.registryStatus&&item.registryStatus!=='ACTIVE'?' · проверьте статус организации':''}</small><button type="button" className="button outline button-small" onClick={()=>{onApply(innFields(item));setItems([]);setMessage('Реквизиты подставлены. Проверьте и дополните поля.');}}>Подставить реквизиты</button></div>)}</div>}
  <small>При поиске в реестре ИНН передаётся в DaData. Можно заполнить вручную или проверить сведения на <a href="https://egrul.nalog.ru/" target="_blank" rel="noreferrer">сайте ФНС</a>.</small>
 </div>;
}
