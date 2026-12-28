'use client';
import DocumentExtras from '@/components/DocumentExtras';
import {useEffect,useRef,useState} from 'react';
import {CheckCircle2,AlertCircle,LoaderCircle,Send} from 'lucide-react';
import {getSharedDocument,submitSharedReview,acquireSharedDocumentLock,releaseSharedDocumentLock} from '@/lib/cloud';
type Shared={id:string;title:string;template_slug:string;content:any;status:string;version:number;mode:'fields'|'full';expires_at:string};
export default function ShareReview(){
 const [token,setToken]=useState(''),[doc,setDoc]=useState<Shared|null>(null),[busy,setBusy]=useState(false),[locked,setLocked]=useState(false),[original,setOriginal]=useState<any>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[comment,setComment]=useState('');
 const sending=useRef(false);
 const [submitError,setSubmitError]=useState('');
 useEffect(()=>{if(!token||!locked)return;const timer=window.setInterval(()=>acquireSharedDocumentLock(token).then(setLocked).catch(()=>setLocked(false)),5*60*1000);return ()=>window.clearInterval(timer);},[token,locked]);
 useEffect(()=>()=>{if(token&&locked)void releaseSharedDocumentLock(token).catch(()=>{});},[token,locked]);
 useEffect(()=>{const t=new URLSearchParams(window.location.search).get('token')||'';setToken(t);if(t)getSharedDocument(t).then(async d=>{setDoc(d);setOriginal(JSON.parse(JSON.stringify(d.content)));const acquired=await acquireSharedDocumentLock(t);setLocked(acquired);if(!acquired)setError('Документ сейчас редактирует другая сторона. Попробуйте открыть ссылку позже.');}).catch(e=>setError(e.message));else setError('В ссылке отсутствует токен согласования.');},[]);
 function editSection(index:number,value:string){setDoc(d=>d?{...d,content:{...d.content,sections:d.content.sections.map((s:any,i:number)=>i===index?{...s,text:value}:s)}}:d);}
 async function submit(decision:'changes_requested'|'approved'){
  if(!doc||!token||!locked||sending.current||message)return;
  sending.current=true;setBusy(true);setSubmitError('');setError('');
  try{
   const result=await submitSharedReview(token,doc.content,decision,comment,doc.version);
   if(result?.document_id!==doc.id||result?.version!==doc.version+1||result?.decision!==decision)throw new Error('Не получено подтверждение сохранения от сервера.');
   setLocked(false);setDoc(d=>d?{...d,version:result.version,status:decision==='approved'?'approved':'in_review'}:d);
   setMessage(decision==='approved'?'Документ согласован. Ответ и комментарий сохранены в кабинете владельца.':'Замечания отправлены владельцу документа.');
  }catch(e:unknown){
   const detail=e instanceof Error?e.message:'Не удалось отправить ответ.';
   const lockExpired=/being edited|edit session expired/i.test(detail);
   if(lockExpired)setLocked(false);
   setSubmitError((lockExpired?'Срок редактирования истёк или документ занят. Откройте ссылку заново.':detail)+' Проверьте статус документа в кабинете владельца перед повторной отправкой.');
  }finally{sending.current=false;setBusy(false);}
 }
 return <div className="share-review">
  <span className="kicker">СОГЛАСОВАНИЕ ДОКУМЕНТА</span><h1>{doc?.title||'Документ по ссылке'}</h1>
  {error&&<div className="share-alert error"><AlertCircle size={18}/>{error}</div>}
  {!doc&&!error&&<div className="share-loading"><LoaderCircle className="spin"/> Загружаем документ…</div>}
  {doc&&<>{!locked&&!message&&<div className="share-alert error">Документ доступен для просмотра, но редактирование временно заблокировано.</div>}<div className="share-meta"><span>Версия {doc.version}</span><span>{doc.mode==='full'?'Согласование с правками':'Согласование без правок текста'}</span><span>Действует до {new Date(doc.expires_at).toLocaleDateString('ru-RU')}</span></div>
   <div className="share-warning"><AlertCircle size={18}/><p>Проверьте содержание и реквизиты. {doc.mode==='full'?'Можно изменить текст разделов и оставить замечания.':'Текст доступен только для просмотра; замечания можно указать в комментарии.'} Отправка ответа сохранит новую версию документа в кабинете владельца.</p></div>
   <div className="share-paper"><h2>{doc.content.title||doc.title}</h2><p>{doc.content.meta}</p><p>{doc.content.intro}</p>{(doc.content.sections||[]).map((section:any,i:number)=><section key={i}><h3>{i+1}. {section.title}</h3>{doc.mode==='full'?<textarea value={section.text||''} disabled={busy||!locked} className={doc.content.sections[i].text!==original?.sections?.[i]?.text?'changed':''} onChange={e=>editSection(i,e.target.value)} rows={Math.max(3,Math.min(8,Math.ceil((section.text||'').length/100)))}/>:<p>{section.text}</p>}</section>)}<DocumentExtras content={{tables:doc.content.tables}}/><h3>{doc.content.signatureHeading||"Реквизиты и подписи"}</h3>{(doc.content.signatures||[]).map((sig:any,i:number)=><p key={i}><strong>{sig.label}</strong><br/>{sig.name}<br/>{sig.requisites}</p>)}<DocumentExtras content={{specification:doc.content.specification,attachments:doc.content.attachments,signatures:doc.content.signatures}}/></div>
   <label className="share-comment">Комментарий или перечень замечаний<textarea value={comment} disabled={busy||!locked} maxLength={4000} onChange={e=>setComment(e.target.value)} rows={3} placeholder="Напишите, что нужно исправить, или оставьте комментарий"/></label>
   <div className="share-actions" aria-busy={busy}><button type="button" className="button outline" disabled={busy||!locked||!!message} onClick={()=>submit('changes_requested')}><Send size={17}/> {doc.mode==='full'?'Предложить изменения':'Отправить замечания'}</button><button type="button" className="button button-red" disabled={busy||!locked||!!message} onClick={()=>submit('approved')}><CheckCircle2 size={17}/> Согласовать содержание</button></div>
   <div aria-live="polite" aria-atomic="true">
    {busy&&<div className="share-loading"><LoaderCircle size={18} className="spin"/> Отправляем ответ. Дождитесь подтверждения…</div>}
    {submitError&&<div className="share-alert error" role="alert"><AlertCircle size={18}/>{submitError}</div>}
    {message&&<div className="share-alert success"><CheckCircle2 size={18}/>{message}</div>}
   </div>
  </>}
 </div>;
}
