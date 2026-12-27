'use client';
import DocumentExtras from '@/components/DocumentExtras';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {Download,FileText,Search,Trash2,Eye,CalendarDays,FolderOpen} from 'lucide-react';
import type {DocumentContent} from '@/lib/templates';
type Saved={id:string;slug:string;title:string;updatedAt:string;content:DocumentContent;status?:'draft'|'ready';draft?:{values:Record<string,string>;answers:Record<string,string>;custom:Record<string,string>}};
const KEY='dogovor-online-documents-v1';
export default function DocumentCabinet(){
 const [docs,setDocs]=useState<Saved[]>([]);
 const [ready,setReady]=useState(false);
 const [query,setQuery]=useState('');
 const [active,setActive]=useState<Saved|null>(null);
 const [busy,setBusy]=useState<string|null>(null);
 useEffect(()=>{try{const raw=localStorage.getItem(KEY);if(raw){const parsed=JSON.parse(raw);if(Array.isArray(parsed))setDocs(parsed);}}catch{}setReady(true);},[]);
 useEffect(()=>{if(ready)try{localStorage.setItem(KEY,JSON.stringify(docs));}catch{}},[docs,ready]);
 const filtered=useMemo(()=>docs.filter(d=>(d.title+' '+d.slug).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)),[docs,query]);
 async function download(doc:Saved,type:'pdf'|'docx'){
  setBusy(doc.id+type);
  try{const exp=await import('@/lib/export');await (type==='pdf'?exp.exportPdf(doc.content,doc.slug):exp.exportDocx(doc.content,doc.slug));}
  finally{setBusy(null);}
 }
 function remove(id:string){if(!window.confirm('Удалить сохранённый документ?'))return;setDocs(p=>p.filter(d=>d.id!==id));if(active?.id===id)setActive(null);}
 return <div className="cabinet">
  <div className="cabinet-head"><div><span className="kicker">ЛИЧНЫЕ ДОКУМЕНТЫ</span><h1>Мои документы</h1><p>Сохранённые на этом устройстве документы и черновики.</p></div><div className="cabinet-count"><FolderOpen size={20}/><strong>{docs.length}</strong><span>документов</span></div></div>
  <div className="cabinet-local-note">Данные хранятся в локальном браузере. Для синхронизации между устройствами и общего доступа потребуется подключить серверный аккаунт.</div>
  <label className="cabinet-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск по документам"/></label>
  {!ready?<div className="cabinet-empty">Загружаем документы…</div>:filtered.length===0?<div className="cabinet-empty"><FileText size={34}/><h2>{docs.length?'Ничего не найдено':'Пока нет сохранённых документов'}</h2><p>{docs.length?'Измените поисковый запрос.':'Создайте договор в каталоге и сохраните его или скачайте готовый файл.'}</p><Link className="button button-red" href="/templates/">Перейти к шаблонам</Link></div>:<div className="cabinet-list">{filtered.map(doc=><article className="cabinet-doc" key={doc.id}>
   <div className="cabinet-doc-icon"><FileText size={23}/></div><div className="cabinet-doc-main"><h2>{doc.title}</h2>{doc.status==='draft'&&<small>Черновик</small>}<p><CalendarDays size={14}/> {new Date(doc.updatedAt).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})}</p></div>
   <div className="cabinet-doc-actions">{doc.draft&&<Link href={'/templates/'+doc.slug+'/?document='+encodeURIComponent(doc.id)}>Редактировать</Link>}<button type="button" onClick={()=>setActive(doc)}><Eye size={16}/> Просмотр</button><button type="button" disabled={doc.status==='draft'||busy===doc.id+'docx'} onClick={()=>download(doc,'docx')}><Download size={16}/> Word</button><button type="button" disabled={doc.status==='draft'||busy===doc.id+'pdf'} onClick={()=>download(doc,'pdf')}><Download size={16}/> PDF</button><button type="button" className="danger" aria-label="Удалить документ" onClick={()=>remove(doc.id)}><Trash2 size={16}/></button></div>
  </article>)}</div>}
  {active&&<div className="cabinet-modal" role="dialog" aria-modal="true" aria-label="Просмотр документа" onMouseDown={e=>{if(e.target===e.currentTarget)setActive(null);}}><div className="cabinet-modal-card"><div className="cabinet-modal-head"><h2>{active.title}</h2><button type="button" onClick={()=>setActive(null)}>Закрыть</button></div><div className="cabinet-document"><h2>{active.content.title}</h2><p>{active.content.meta}</p><p>{active.content.intro}</p>{active.content.sections.map((s,i)=><section key={i}><h3>{i+1}. {s.title}</h3><p>{s.text}</p></section>)}<DocumentExtras content={active.content}/><h3>Реквизиты и подписи сторон</h3>{active.content.signatures.map((s,i)=><p key={i}><strong>{s.label}</strong><br/>{s.name}<br/>{s.requisites}</p>)}</div></div></div>}
 </div>;
}
