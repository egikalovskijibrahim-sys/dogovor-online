'use client';
import InnLookup from '@/components/InnLookup';
import DocumentExtras from '@/components/DocumentExtras';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {Download,FileText,Search,Trash2,Eye,CalendarDays,FolderOpen,ChartNoAxesCombined,Calculator,Users,Share2,UserRound,Plus,ClipboardCheck} from 'lucide-react';
import type {DocumentContent} from '@/lib/templates';
import {currentUser} from '@/lib/cloud';
import {localDataKey} from '@/lib/local-data';
type Saved={id:string;slug:string;title:string;updatedAt:string;content:DocumentContent;status?:'draft'|'ready';draft?:{values:Record<string,string>;answers:Record<string,string>;custom:Record<string,string>}};
type Tracking={signed:boolean;executed:boolean;until:string;deadline:string;note:string};
type Contact={id:string;name:string;values:Record<string,string>};
type Page='documents'|'analytics'|'dates'|'contacts'|'calculations';
type Filter='all'|'expiring'|'expired'|'unsigned'|'unexecuted'|'draft';
const KEY='dogovor-online-documents-v1',TRACKING_KEY='dogovor-online-tracking-v1',CONTACTS_KEY='dogovor-online-counterparties-v1';
const controls=[['all','Все'],['expiring','Скоро истекают'],['expired','Срок истёк'],['unsigned','Не подписаны'],['unexecuted','Нет исполнения'],['draft','Черновики']] as const;
const pageTitles:Record<Page,string>={documents:'Мои документы',analytics:'Аналитика',dates:'Учёт сроков',contacts:'Контрагенты',calculations:'Расчёты'};
const contactFields=[['party','Наименование / ФИО'],['inn','ИНН'],['kpp','КПП'],['ogrn','ОГРН / ОГРНИП'],['representative','Представитель'],['authority','Основание полномочий'],['address','Адрес'],['passport','Паспортные данные'],['passport_issuer','Кем выдан паспорт'],['passport_date','Дата выдачи паспорта'],['citizenship','Гражданство'],['identity_document','Документ иностранного гражданина'],['residence_basis','Основание пребывания'],['bank','Банк'],['bik','БИК'],['account','Расчётный счёт'],['requisites','Другие реквизиты']];
const localDate=(date:Date)=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
const isDate=(x?:string)=>!!x&&/^\d{4}-\d{2}-\d{2}$/.test(x);
function dateLabel(v:string){return isDate(v)?v.split('-').reverse().join('.'):v;}
function moneyInput(v:string){const s=v.trim().replace(/\s/g,'').replace(',','.');return /^\d+(?:\.\d{1,2})?$/.test(s)&&Number.isFinite(Number(s))?Number(s):null;}
function fmtMoney(v:number){return v.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₽';}
function trackingFor(doc:Saved,tracking:Record<string,Tracking>):Tracking{
 if(tracking[doc.id])return tracking[doc.id];
 const v=doc.draft?.values||{},a=doc.draft?.answers||{};
 const until=a.final_validity==='До указанной даты'&&isDate(v.final_valid_until)?v.final_valid_until:'';
 return {signed:false,executed:false,until,deadline:'',note:''};
}
function matches(doc:Saved,t:Tracking,filter:Filter,today:string,soon:string){
 switch(filter){
  case 'expiring':return !!t.until&&t.until>=today&&t.until<=soon;
  case 'expired':return !!t.until&&t.until<today;
  case 'unsigned':return doc.status!=='draft'&&!t.signed;
  case 'unexecuted':return doc.status!=='draft'&&t.signed&&!t.executed;
  case 'draft':return doc.status==='draft';
  default:return true;
 }
}
export default function DocumentCabinet(){
 const [docs,setDocs]=useState<Saved[]>([]),[tracking,setTracking]=useState<Record<string,Tracking>>({}),[contacts,setContacts]=useState<Contact[]>([]);\n const [storageKeys,setStorageKeys]=useState<{docs:string;tracking:string;contacts:string}|null>(null);
 const [ready,setReady]=useState(false),[query,setQuery]=useState(''),[filter,setFilter]=useState<Filter>('all'),[page,setPage]=useState<Page>('documents'),[active,setActive]=useState<Saved|null>(null);
 const [selectedTracking,setSelectedTracking]=useState<Saved|null>(null),[trackDraft,setTrackDraft]=useState<Tracking|null>(null),[contactDraft,setContactDraft]=useState<Contact|null>(null);
 const [busy,setBusy]=useState<string|null>(null),[message,setMessage]=useState(''),[horizon,setHorizon]=useState('30');
 const [calcAmount,setCalcAmount]=useState(''),[calcRate,setCalcRate]=useState(''),[calcMode,setCalcMode]=useState<'advance'|'vat-add'|'vat-included'>('advance');
 useEffect(()=>{let alive=true;void currentUser().then(u=>{if(!alive)return;const keys={docs:localDataKey(KEY,u?.id),tracking:localDataKey(TRACKING_KEY,u?.id),contacts:localDataKey(CONTACTS_KEY,u?.id)};setStorageKeys(keys);try{const raw=localStorage.getItem(keys.docs);if(raw){const parsed=JSON.parse(raw);if(Array.isArray(parsed))setDocs(parsed);}}catch{}try{const parsed=JSON.parse(localStorage.getItem(keys.tracking)||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))setTracking(parsed);}catch{}try{const parsed=JSON.parse(localStorage.getItem(keys.contacts)||'[]');if(Array.isArray(parsed))setContacts(parsed);}catch{}setReady(true);}).catch(()=>{if(alive){setStorageKeys({docs:localDataKey(KEY,null),tracking:localDataKey(TRACKING_KEY,null),contacts:localDataKey(CONTACTS_KEY,null)});setReady(true);}});return()=>{alive=false;};},[]);
 useEffect(()=>{if(ready&&storageKeys)try{localStorage.setItem(storageKeys.docs,JSON.stringify(docs));localStorage.setItem(storageKeys.tracking,JSON.stringify(tracking));localStorage.setItem(storageKeys.contacts,JSON.stringify(contacts));}catch{setMessage('Не удалось сохранить изменения на этом устройстве. Проверьте доступ браузера к хранилищу.');}},[docs,tracking,contacts,ready,storageKeys]);
 useEffect(()=>{if(!active&&!selectedTracking&&!contactDraft)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){setActive(null);setSelectedTracking(null);setTrackDraft(null);setContactDraft(null);}};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[active,selectedTracking,contactDraft]);
 const today=localDate(new Date()),limit=new Date();limit.setDate(limit.getDate()+Number(horizon));const soon=localDate(limit);
 const filtered=useMemo(()=>docs.filter(d=>{const t=trackingFor(d,tracking);const contents=[d.title,d.slug,d.updatedAt,dateLabel(d.updatedAt.slice(0,10)),d.content?.meta,d.content?.intro,d.content?.sections?.map(s=>s.title+' '+s.text).join(' '),d.content?.signatures?.map(s=>s.name+' '+s.requisites).join(' '),Object.values(d.draft?.values||{}).join(' '),t.note,t.until,t.deadline].join(' ').toLowerCase();return matches(d,t,filter,today,soon)&&contents.includes(query.trim().toLowerCase());}).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)),[docs,query,tracking,filter,today,soon]);
 const counts=controls.map(([id])=>docs.filter(d=>matches(d,trackingFor(d,tracking),id,today,soon)).length);
 const signed=docs.filter(d=>d.status!=='draft'&&trackingFor(d,tracking).signed).length,executed=docs.filter(d=>d.status!=='draft'&&trackingFor(d,tracking).executed).length;
 const dates=docs.flatMap(d=>{const t=trackingFor(d,tracking);return ([['until','Окончание действия'],['deadline','Срок исполнения']] as const).filter(([key])=>isDate(t[key])).map(([key,label])=>({d,key,label,date:t[key],done:key==='deadline'&&t.executed}));}).sort((a,b)=>a.date.localeCompare(b.date));
 const amount=moneyInput(calcAmount),rate=moneyInput(calcRate);
 const validCalc=amount!==null&&rate!==null&&rate<=100;
 const calcResult=validCalc?(calcMode==='vat-included'?amount*rate/(100+rate):amount*rate/100):null;
 function switchPage(next:Page){setPage(next);setQuery('');setFilter('all');setMessage('');}
 async function download(doc:Saved,type:'pdf'|'docx'){
  setBusy(doc.id+type);setMessage('');
  try{const exp=await import('@/lib/export');await (type==='pdf'?exp.exportPdf(doc.content,doc.slug):exp.exportDocx(doc.content,doc.slug));}
  catch{setMessage('Не удалось сформировать файл. Попробуйте ещё раз.');}
  finally{setBusy(null);}
 }
 function remove(id:string){if(!window.confirm('Удалить сохранённый документ?'))return;setDocs(p=>p.filter(d=>d.id!==id));setTracking(p=>{const next={...p};delete next[id];return next;});if(active?.id===id)setActive(null);}
 function openTracking(doc:Saved){setSelectedTracking(doc);setTrackDraft({...trackingFor(doc,tracking)});}
 function saveTracking(){if(!selectedTracking||!trackDraft)return;setTracking(p=>({...p,[selectedTracking.id]:{...trackDraft,executed:trackDraft.signed&&trackDraft.executed}}));setSelectedTracking(null);setTrackDraft(null);setMessage('Статус и сроки сохранены.');}
 function saveContact(){if(!contactDraft||!contactDraft.name.trim())return;const final={...contactDraft,name:contactDraft.name.trim(),values:{...contactDraft.values,party:contactDraft.name.trim()}};setContacts(p=>[...p.filter(c=>c.id!==final.id),final].sort((a,b)=>a.name.localeCompare(b.name,'ru')));setContactDraft(null);setMessage('Карточка контрагента сохранена.');}
 function empty(title:string,description:string,link=true){return <div className="cabinet-empty"><FileText size={34}/><h2>{title}</h2><p>{description}</p>{link&&<Link className="button button-red" href="/templates/">Перейти к шаблонам</Link>}</div>;}
 return <div className="cabinet">
  <div className="cabinet-head"><div><span className="kicker">ЛИЧНЫЙ КАБИНЕТ</span><h1>{pageTitles[page]}</h1><p>Документы, сроки и контрагенты в одном месте.</p></div><div className="cabinet-count"><FolderOpen size={20}/><strong>{docs.length}</strong><span>документов</span></div></div>
  <div className="cabinet-local-note">Данные хранятся в этом браузере. Статусы и сроки отмечаете вы; отметка о подписании не является электронной подписью. <Link href="/account/">Облачный кабинет</Link></div>
  <div className="cabinet-layout">
   <nav className="cabinet-navigation" aria-label="Разделы личного кабинета">
    {([['documents',FileText],['analytics',ChartNoAxesCombined],['dates',CalendarDays],['contacts',Users],['calculations',Calculator]] as const).map(([id,I])=><button key={id} type="button" aria-current={page===id?'page':undefined} className={page===id?'current':''} onClick={()=>switchPage(id)}><I size={19}/>{pageTitles[id]}</button>)}
    <Link href="/account/#employees"><UserRound size={19}/> Сотрудники</Link><Link href="/account/#approval"><Share2 size={19}/> Согласование</Link>
   </nav>
   <section className="cabinet-workspace" aria-label={pageTitles[page]}>
    {message&&<p role="status" className="cabinet-message">{message}</p>}
    {!ready?<div className="cabinet-empty">Загружаем кабинет…</div>:<>
    {page==='documents'&&<>
     <div className="cabinet-toolbar"><label className="cabinet-search"><Search size={18}/><input aria-label="Поиск по документам" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск по названию, стороне, дате, сумме…"/></label><Link className="button button-red" href="/templates/"><Plus size={17}/> Новый документ</Link></div>
     <div className="cabinet-filters" aria-label="Фильтры документов">{controls.map(([id,label],i)=><button key={id} type="button" className={filter===id?'current':''} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}<span>{counts[i]}</span></button>)}</div>
     {filtered.length===0?empty(docs.length?'Ничего не найдено':'Пока нет сохранённых документов',docs.length?'Измените фильтр или поисковый запрос.':'Создайте договор в каталоге и сохраните его.',!docs.length):<div className="cabinet-list">{filtered.map(doc=>{const t=trackingFor(doc,tracking);return <article className="cabinet-doc" key={doc.id}>
      <div className="cabinet-doc-icon"><FileText size={23}/></div><div className="cabinet-doc-main"><h2>{doc.title}</h2><div className="cabinet-status-row"><span className={doc.status==='draft'?'cabinet-tag warn':t.signed?'cabinet-tag good':'cabinet-tag'}>{doc.status==='draft'?'Черновик':t.signed?'Подписан':'Не подписан'}</span>{t.executed&&<span className="cabinet-tag good">Исполнен</span>}{t.until&&<span className={'cabinet-tag '+(t.until<today?'warn':'')}>До {dateLabel(t.until)}</span>}</div><p><CalendarDays size={14}/> {new Date(doc.updatedAt).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})}</p></div>
      <div className="cabinet-doc-actions">{doc.draft&&<Link href={'/templates/'+doc.slug+'/?document='+encodeURIComponent(doc.id)}>Редактировать</Link>}<button type="button" onClick={()=>openTracking(doc)}><ClipboardCheck size={16}/> Статус и сроки</button><button type="button" onClick={()=>setActive(doc)}><Eye size={16}/> Просмотр</button><button type="button" disabled={doc.status==='draft'||busy===doc.id+'docx'} onClick={()=>download(doc,'docx')}><Download size={16}/> Word</button><button type="button" disabled={doc.status==='draft'||busy===doc.id+'pdf'} onClick={()=>download(doc,'pdf')}><Download size={16}/> PDF</button><button type="button" className="danger" aria-label="Удалить документ" onClick={()=>remove(doc.id)}><Trash2 size={16}/></button></div>
     </article>})}</div>}
    </>}
    {page==='analytics'&&<section className="cabinet-section"><h2>Сводка по вашим документам</h2><p className="muted">Данные рассчитываются по документам и отмеченным вами статусам в этом браузере.</p>
     <div className="cabinet-stat-grid">{[['Всего документов',docs.length],['Черновики',counts[5]],['Подписано',signed],['Исполнено',executed],['Скоро истекают',counts[1]],['Срок истёк',counts[2]]].map(([label,count])=><div key={String(label)}><strong>{count}</strong><span>{label}</span></div>)}</div>
     <h3>Распределение по видам документов</h3>{!docs.length?<p className="muted">Сохраните документ, чтобы увидеть статистику.</p>:Object.entries(docs.reduce<Record<string,number>>((res,d)=>{const name=d.content?.title?.replace(/ №.*$/,'')||d.slug;res[name]=(res[name]||0)+1;return res;},{})).sort((a,b)=>b[1]-a[1]).map(([name,count])=><div className="cabinet-bar" key={name}><div><span>{name}</span><b>{count}</b></div><div className="cabinet-bar-track"><span style={{width:100*count/docs.length+'%'}}/></div></div>)}
    </section>}
    {page==='dates'&&<section className="cabinet-section"><div className="cabinet-section-heading"><div><h2>Календарь обязательств</h2><p className="muted">Укажите даты в карточке документа, чтобы контролировать приближение сроков.</p></div><label>Предупреждать за <select aria-label="Период предупреждения" value={horizon} onChange={e=>setHorizon(e.target.value)}><option value="7">7 дней</option><option value="14">14 дней</option><option value="30">30 дней</option><option value="60">60 дней</option></select></label></div>
     {!dates.length?empty('Сроки пока не заданы','Откройте «Мои документы» и выберите «Статус и сроки».',false):<div className="cabinet-list">{dates.map(({d,key,label,date,done})=><article className="cabinet-date-row" key={d.id+key}><CalendarDays size={20}/><div><strong>{d.title}</strong><p>{label} · {dateLabel(date)}</p></div><span className={'cabinet-tag '+(done?'good':date<today?'warn':date<=soon?'warn':'')}>{done?'Исполнено':date<today?'Срок прошёл':date<=soon?'Скоро':'Предстоит'}</span><button className="quiet-btn" onClick={()=>openTracking(d)}>Изменить</button></article>)}</div>}
     <button className="button outline" onClick={()=>switchPage('documents')}>К списку документов</button></section>}
    {page==='contacts'&&<section className="cabinet-section"><div className="cabinet-toolbar"><label className="cabinet-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск по имени или ИНН"/></label><button className="button button-red" onClick={()=>setContactDraft({id:crypto.randomUUID(),name:'',values:{status:'Юридическое лицо'}})}><Plus size={17}/> Добавить</button></div>
     {!contacts.length?empty('Нет контрагентов','Создайте карточку или сохраните реквизиты стороны в конструкторе.',false):<div className="cabinet-list">{contacts.filter(c=>(c.name+' '+(c.values?.inn||'')).toLowerCase().includes(query.toLowerCase())).map(c=><article className="cabinet-date-row" key={c.id}><Users size={20}/><div><strong>{c.name}</strong><p>{c.values?.status||'Контрагент'} · ИНН {c.values?.inn||'не указан'}</p></div><button className="quiet-btn" onClick={()=>setContactDraft({...c,values:{...c.values}})}>Изменить</button><button className="quiet-btn danger" aria-label={'Удалить '+c.name} onClick={()=>{if(window.confirm('Удалить карточку контрагента?'))setContacts(p=>p.filter(x=>x.id!==c.id));}}><Trash2 size={16}/></button></article>)}</div>}
    </section>}
    {page==='calculations'&&<section className="cabinet-section"><h2>Калькулятор суммы договора</h2><p className="muted">Введите свои значения. Калькулятор выполняет арифметические расчёты и не определяет применимую ставку налога.</p><div className="cabinet-calculator"><label>Вид расчёта<select value={calcMode} onChange={e=>setCalcMode(e.target.value as typeof calcMode)}><option value="advance">Аванс и остаток</option><option value="vat-add">Добавить НДС к сумме</option><option value="vat-included">Выделить НДС из суммы</option></select></label><label>Сумма, ₽<input inputMode="decimal" value={calcAmount} onChange={e=>setCalcAmount(e.target.value)} placeholder="100 000"/></label><label>{calcMode==='advance'?'Аванс, %':'Введённая ставка НДС, %'}<input inputMode="decimal" value={calcRate} onChange={e=>setCalcRate(e.target.value)} placeholder="20"/></label>
     {calcResult!==null&&amount!==null?<div className="cabinet-calc-result"><div><span>{calcMode==='advance'?'Размер аванса':'Сумма НДС'}</span><strong>{fmtMoney(calcResult)}</strong></div><div><span>{calcMode==='advance'?'Остаток к оплате':calcMode==='vat-add'?'Сумма с НДС':'Сумма без НДС'}</span><strong>{fmtMoney(calcMode==='vat-add'?amount+Math.round(calcResult*100)/100:amount-Math.round(calcResult*100)/100)}</strong></div></div>:<p className="muted">Введите неотрицательную сумму и процент от 0 до 100.</p>}</div>
    </section>}
    </>}
   </section>
  </div>
  {selectedTracking&&trackDraft&&<div className="cabinet-modal" role="dialog" aria-modal="true" aria-label="Статус и сроки"><div className="cabinet-modal-card cabinet-edit-modal"><div className="cabinet-modal-head"><h2>Статус и сроки</h2><button onClick={()=>{setSelectedTracking(null);setTrackDraft(null);}}>Закрыть</button></div><div className="cabinet-edit-body"><strong>{selectedTracking.title}</strong><label className="cabinet-check"><input type="checkbox" checked={trackDraft.signed} disabled={selectedTracking.status==='draft'} onChange={e=>setTrackDraft({...trackDraft,signed:e.target.checked,executed:e.target.checked&&trackDraft.executed})}/> Договор подписан</label><label className="cabinet-check"><input type="checkbox" checked={trackDraft.executed} disabled={!trackDraft.signed||selectedTracking.status==='draft'} onChange={e=>setTrackDraft({...trackDraft,executed:e.target.checked})}/> Обязательства исполнены</label><label>Окончание действия<input type="date" value={trackDraft.until} onChange={e=>setTrackDraft({...trackDraft,until:e.target.value})}/></label><label>Срок исполнения<input type="date" value={trackDraft.deadline} onChange={e=>setTrackDraft({...trackDraft,deadline:e.target.value})}/></label><label>Примечание<textarea value={trackDraft.note} onChange={e=>setTrackDraft({...trackDraft,note:e.target.value})}/></label><button className="button button-red" onClick={saveTracking}>Сохранить статус и сроки</button></div></div></div>}
  {contactDraft&&<div className="cabinet-modal" role="dialog" aria-modal="true" aria-label="Карточка контрагента"><div className="cabinet-modal-card cabinet-edit-modal"><div className="cabinet-modal-head"><h2>Карточка контрагента</h2><button onClick={()=>setContactDraft(null)}>Закрыть</button></div><div className="cabinet-edit-body"><label>Статус<select value={contactDraft.values.status||''} onChange={e=>setContactDraft({...contactDraft,values:{...contactDraft.values,status:e.target.value}})}><option value="">Выберите статус</option>{['Юридическое лицо','Индивидуальный предприниматель','Физическое лицо','Самозанятый','Иностранный гражданин'].map(v=><option key={v}>{v}</option>)}</select></label><InnLookup initialInn={contactDraft.values.inn||''} onApply={fields=>setContactDraft(p=>p?{...p,name:fields.party,values:{...p.values,...fields}}:p)}/>{contactFields.map(([id,label])=><label key={id}>{label}<input value={id==='party'?contactDraft.name:contactDraft.values[id]||''} onChange={e=>setContactDraft(id==='party'?{...contactDraft,name:e.target.value}:{...contactDraft,values:{...contactDraft.values,[id]:e.target.value}})}/></label>)}<button className="button button-red" disabled={!contactDraft.name.trim()} onClick={saveContact}>Сохранить карточку</button></div></div></div>}
  {active&&<div className="cabinet-modal" role="dialog" aria-modal="true" aria-label="Просмотр документа" onMouseDown={e=>{if(e.target===e.currentTarget)setActive(null);}}><div className="cabinet-modal-card"><div className="cabinet-modal-head"><h2>{active.title}</h2><button type="button" onClick={()=>setActive(null)}>Закрыть</button></div><div className="cabinet-document"><h2>{active.content.title}</h2><p>{active.content.meta}</p><p>{active.content.intro}</p>{active.content.sections.map((s,i)=><section key={i}><h3>{i+1}. {s.title}</h3><p>{s.text}</p></section>)}<DocumentExtras content={active.content}/><h3>Реквизиты и подписи сторон</h3>{active.content.signatures.map((s,i)=><p key={i}><strong>{s.label}</strong><br/>{s.name}<br/>{s.requisites}</p>)}</div></div></div>}
 </div>;
}
