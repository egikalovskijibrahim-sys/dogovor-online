'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {Cloud,LogIn,LogOut,UserPlus,Users,RefreshCw,Copy,Share2,FileText,ShieldCheck,Download,Eye,MessageSquare} from 'lucide-react';
import DocumentExtras from '@/components/DocumentExtras';
import {acceptEmployeeInvite,manageEmployee,revokeEmployeeInvite,deleteDocument,cloudConfigured,currentUser,signIn,signOut,signUp,resendConfirmation,EMAIL_RESEND_DELAY_SECONDS,emailRetryAfterSeconds,isProjectEmailLimit,consumeAuthRedirect,requestPasswordReset,finishPasswordReset,type AuthRedirect,type RecoverySession,ensureWorkspace,listWorkspaces,saveDocument,createShare,createEmployeeInvite,listEmployeeInvites,listCounterparties,saveCounterparty,listWorkspaceMembers,listDocuments,listReviews,type CloudDocument,type CloudCounterparty,type Member,type Workspace,type EditorState,type Review,type EmployeeRole} from '@/lib/cloud';
import type {DocumentContent} from '@/lib/templates';
import {localDataKey,localDocumentEntries,replaceLocalDocumentEntries} from '@/lib/local-data';
import {PROJECT_MAIL_COOLDOWN_KEY,readProjectMailDeadline,rememberProjectMailDeadline} from '@/lib/mail-cooldown';
type LocalDoc={id:string;slug:string;title:string;updatedAt:string;content:DocumentContent;status?:'draft'|'ready';draft?:EditorState;cloudId?:string};
const DOCS='dogovor-online-documents-v1',CONTACTS='dogovor-online-counterparties-v1',WORKSPACE='dogovor-cloud-workspace-v1',INVITE='dogovor-pending-invite-v1';
const roles={owner:'Владелец',admin:'Администратор',editor:'Редактор',viewer:'Только просмотр'} as const;
const statusLabels={draft:'Черновик',in_review:'На согласовании',approved:'Согласован',archived:'Архив'} as const;
const readList=(key:string,userId?:string|null):any[]=>{try{const a=JSON.parse(localStorage.getItem(localDataKey(key,userId))||'[]');return key===DOCS?localDocumentEntries(a):Array.isArray(a)?a:[];}catch{return [];}};
const siteLink=(path:string)=>window.location.origin+(window.location.pathname.startsWith('/dogovor-online')?'/dogovor-online':'')+path;
function formatDate(d:string){return new Date(d).toLocaleString('ru-RU');}
export default function AccountPanel(){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[fullName,setFullName]=useState(''),[readPolicies,setReadPolicies]=useState(false);
 const [recovery,setRecovery]=useState<RecoverySession|null>(null);
 const [mailCooldowns,setMailCooldowns]=useState<Map<string,number>>(()=>new Map()),[mailNow,setMailNow]=useState(0);
 const mailAddress=email.trim().toLowerCase(),mailDeadline=Math.max(mailCooldowns.get(mailAddress)||0,mailCooldowns.get("*")||0);
 const mailSeconds=Math.max(0,Math.ceil((mailDeadline-mailNow)/1000));
 const mailWait=mailSeconds>=60?Math.floor(mailSeconds/60)+' мин. '+mailSeconds%60+' сек.':mailSeconds+' сек.';
 useEffect(()=>{
  if(!mailDeadline)return;
  const tick=()=>{const now=Date.now();setMailNow(now);if(now>=mailDeadline)window.clearInterval(timer);};
  const timer=window.setInterval(tick,1000);tick();
  return()=>window.clearInterval(timer);
 },[mailDeadline]);
 useEffect(()=>{
  const restore=()=>{
   const now=Date.now(),saved=readProjectMailDeadline(now);
   setMailNow(now);
   if(saved)setMailCooldowns(old=>saved>(old.get("*")||0)?new Map(old).set("*",saved):old);
  };
  restore();
  const sync=(event:StorageEvent)=>{if(event.key===PROJECT_MAIL_COOLDOWN_KEY||event.key===null)restore();};
  window.addEventListener('storage',sync);
  return()=>window.removeEventListener('storage',sync);
 },[]);
 function startMailCooldown(address:string,seconds:number){
  const now=Date.now(),candidate=now+seconds*1000;
  const deadline=address==="*"?rememberProjectMailDeadline(candidate,now):candidate;
  setMailNow(now);
  setMailCooldowns(old=>new Map(old).set(address,Math.max(old.get(address)||0,deadline)));
 }
 async function sendMail<T>(action:()=>Promise<T>):Promise<T>{
  const now=Date.now(),saved=readProjectMailDeadline(now);
  // Recheck storage at action time in case another tab just hit the project limit.
  if(saved){setMailNow(now);setMailCooldowns(old=>saved>(old.get("*")||0)?new Map(old).set("*",saved):old);}
  if(Math.max(mailDeadline,saved)>now)throw new Error('Дождитесь окончания таймера повторной отправки.');
  try{
   const result=await action();startMailCooldown(mailAddress,EMAIL_RESEND_DELAY_SECONDS);return result;
  }catch(e){
   const retryAfter=emailRetryAfterSeconds(e);
   if(retryAfter!==undefined)startMailCooldown(isProjectEmailLimit(e)?"*":mailAddress,retryAfter);
   throw e;
  }
 }
 const redirect=useRef<Promise<AuthRedirect>|null>(null);
 const [user,setUser]=useState<any>(null),[workspace,setWorkspace]=useState<Workspace|null>(null),[workspaces,setWorkspaces]=useState<Workspace[]>([]),[invites,setInvites]=useState<any[]>([]),[members,setMembers]=useState<Member[]>([]),[cloudContacts,setCloudContacts]=useState<CloudCounterparty[]>([]),[cloudDocs,setCloudDocs]=useState<CloudDocument[]>([]);
 const [docs,setDocs]=useState<LocalDoc[]>([]),[inviteEmail,setInviteEmail]=useState(''),[inviteRole,setInviteRole]=useState<'admin'|'editor'|'viewer'>('editor');
 const [inviteToken,setInviteToken]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[checkDelayed,setCheckDelayed]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[link,setLink]=useState('');
 const [authMode,setAuthMode]=useState<'login'|'signup'|'recover'>('login'),[active,setActive]=useState<CloudDocument|null>(null),[reviews,setReviews]=useState<Review[]>([]);
 const [reviewState,setReviewState]=useState<'idle'|'loading'|'ready'|'error'>('idle'),[reviewError,setReviewError]=useState(''),[showDocument,setShowDocument]=useState(true);
 const reviewPanel=useRef<HTMLElement>(null);
 useEffect(()=>{if(active){reviewPanel.current?.scrollIntoView({block:'start',behavior:'auto'});reviewPanel.current?.focus({preventScroll:true});}},[active,showDocument]);
 const role=members.find(m=>m.user_id===user?.id)?.role??(workspace?.owner_id===user?.id?'owner':undefined);
 const admin=role==='owner'||role==='admin',canEdit=admin||role==='editor';
 const canManage=(m:Member)=>m.user_id!==user?.id&&m.role!=='owner'&&(role==='owner'||(role==='admin'&&m.role!=='admin'));
 const allowedRoles:EmployeeRole[]=role==='owner'?['admin','editor','viewer']:['editor','viewer'];
 function clearWorkspace(){setWorkspace(null);setMembers([]);setInvites([]);setCloudContacts([]);setCloudDocs([]);setActive(null);setReviews([]);setReviewState('idle');setReviewError('');setLink('');}
 async function loadWorkspace(w:Workspace,u:any){
  clearWorkspace();
  const [m,contacts,documents]=await Promise.all([listWorkspaceMembers(w.id),listCounterparties(w.id),listDocuments(w.id)]);
  setWorkspace(w);setMembers(m);setCloudContacts(contacts);setCloudDocs(documents);localStorage.setItem(WORKSPACE+':'+u.id,w.id);
  const r=m.find(x=>x.user_id===u.id)?.role;
  setInvites(r==='admin'||r==='owner'?await listEmployeeInvites(w.id):[]);
 }
 async function loadAccount(preferWorkspaceId?:string){
  const u=await currentUser();setUser(u);setDocs(readList(DOCS,u?.id));
  if(!u){clearWorkspace();setWorkspaces([]);return;}
  let list=await listWorkspaces();
  const pending=sessionStorage.getItem(INVITE);
  if(!list.length&&!pending){const id=await ensureWorkspace();list=await listWorkspaces();if(!list.some(w=>w.id===id))throw new Error('Не удалось загрузить созданный кабинет.');}
  setWorkspaces(list);
  const w=list.find(x=>x.id===preferWorkspaceId)||list.find(x=>x.id===localStorage.getItem(WORKSPACE+':'+u.id))||list[0];
  if(w)await loadWorkspace(w,u);else clearWorkspace();
 }
 useEffect(()=>{
  let current=true;
  async function initialise(){
   const incoming=new URLSearchParams(window.location.search).get('invite');if(incoming)sessionStorage.setItem(INVITE,incoming);
   const saved=sessionStorage.getItem(INVITE);if(saved)setInviteToken(saved);
   if(cloudConfigured){
    let result:AuthRedirect=false;
    try{redirect.current??=consumeAuthRedirect();result=await redirect.current;}catch(e:any){if(current)setError(e.message);}
    if(!current)return;
    if(result&&result.kind==='recovery'){setRecovery(result);setEmail(result.email);setDocs(readList(DOCS,null));return;}
    await loadAccount();if(result&&current)setMessage('Email подтверждён. Вы вошли в облачный кабинет.');
   }else setDocs(readList(DOCS,null));
  }
  const timeout=window.setTimeout(()=>{if(current){setLoading(false);setCheckDelayed(true);}},12000);
  initialise().catch(e=>{if(current)setError(e.message);}).finally(()=>{window.clearTimeout(timeout);if(current){setLoading(false);setCheckDelayed(false);}});
  return()=>{current=false;window.clearTimeout(timeout);};
 },[]);
 useEffect(()=>{
  const storage=(e:StorageEvent)=>{if(e.key===null||e.key===localDataKey(DOCS,user?.id))setDocs(readList(DOCS,user?.id));};
  window.addEventListener('storage',storage);return()=>window.removeEventListener('storage',storage);
 },[user?.id]);
 async function run(action:()=>Promise<void>){setBusy(true);setError('');setMessage('');try{await action();}catch(e:any){setError(e?.message||'Не удалось выполнить действие.');}finally{setBusy(false);}}
 function changeMode(mode:'login'|'signup'|'recover'){setAuthMode(mode);setPassword('');setConfirmation('');setReadPolicies(false);setError('');setMessage('');}
 async function auth(){await run(async()=>{
  if(authMode==='recover'){await sendMail(()=>requestPasswordReset(email));setMessage('Если аккаунт существует и отправка доступна, на указанный email придёт ссылка для восстановления пароля. Проверьте также папку «Спам».');return;}
  if(authMode==='signup'){
   if(!readPolicies)throw new Error('Ознакомьтесь с условиями и политикой обработки данных.');
   if(password!==confirmation)throw new Error('Пароли не совпадают.');
   if(!fullName.trim())throw new Error('Укажите имя.');
   const res=await sendMail(()=>signUp(email,password,fullName));setPassword('');setConfirmation('');setReadPolicies(false);
   if(!res?.access_token){setMessage('Проверьте почту и папку «Спам». Для входа подтвердите email по ссылке из письма, затем войдите с паролем.');setAuthMode('login');return;}
  }else{
   const session=await signIn(email,password);setPassword('');
   if(session?.user?.id){
    setUser(session.user);setDocs(readList(DOCS,session.user.id));setWorkspaces([]);clearWorkspace();
    setMessage('Вход выполнен. Загружаем данные кабинета…');
    await loadAccount();setMessage('Вы вошли в облачный кабинет.');
    return;
   }
  }
  await loadAccount();setMessage('Вы вошли в облачный кабинет.');
 });}
 async function resetPassword(){await run(async()=>{
  if(!recovery)throw new Error('Запросите новую ссылку для восстановления.');
  if(password!==confirmation)throw new Error('Пароли не совпадают.');
  await finishPasswordReset(recovery,password);redirect.current=null;setRecovery(null);setPassword('');setConfirmation('');setAuthMode('login');setUser(null);setWorkspaces([]);clearWorkspace();
  setMessage('Пароль изменён. Войдите с новым паролем.');
 });}
 async function cancelRecovery(){await run(async()=>{redirect.current=null;setRecovery(null);setPassword('');setConfirmation('');setAuthMode('login');await loadAccount();});}
 async function resend(){await run(async()=>{await sendMail(()=>resendConfirmation(email));setMessage('Если email ещё не подтверждён и отправка доступна, придёт новое письмо. Если вы уже подтверждали email — войдите с паролем.');});}
 async function logout(){await run(async()=>{await signOut();setUser(null);setDocs(readList(DOCS,null));setWorkspaces([]);clearWorkspace();setMessage('Вы вышли из аккаунта. Локальные документы остались в этом браузере.');});}
 async function selectWorkspace(id:string){await run(async()=>{const w=workspaces.find(x=>x.id===id);if(w)await loadWorkspace(w,user);});}
 async function upload(local:LocalDoc,existing:CloudDocument[]){
  if(!workspace||!canEdit)throw new Error('Нет прав на сохранение в этом кабинете.');
  const found=existing.find(d=>d.client_id===local.id);
  if(found&&found.client_updated_at&&Date.parse(found.client_updated_at)>=Date.parse(local.updatedAt))return found;
  if(found&&found.status!=='draft')throw new Error('Документ «'+local.title+'» уже на согласовании или согласован. Создайте новую версию в конструкторе.');
  return saveDocument(workspace.id,{template_slug:local.slug,title:local.title,content:local.content,clientId:local.id,clientUpdatedAt:local.updatedAt,editorState:local.draft,localStatus:local.status,previous:found});
 }
 async function syncDocs(){await run(async()=>{
  if(!workspace||!canEdit)throw new Error('Нет прав на сохранение.');
  if(!window.confirm('Загрузить локальные документы в кабинет «'+workspace.name+'»? Их смогут видеть сотрудники этого кабинета.'))return;
  const local:LocalDoc[]=readList(DOCS,user?.id),existing=await listDocuments(workspace.id);let uploaded=0,skipped=0;
  for(const d of local){try{const saved=await upload(d,existing);const idx=existing.findIndex(x=>x.id===saved.id);if(idx>=0)existing[idx]=saved;else existing.push(saved);uploaded++;}catch(e){skipped++;}}
  setDocs(local);setCloudDocs(await listDocuments(workspace.id));setMessage('Документы в облаке: '+uploaded+'.'+(skipped?' Не загружено: '+skipped+' (проверьте права или состояние согласования).':''));
 });}
 async function syncContacts(){await run(async()=>{if(!workspace||!canEdit)throw new Error('Нет прав на сохранение.');if(!window.confirm('Загрузить локальные карточки в кабинет «'+workspace.name+'»?'))return;for(const c of readList(CONTACTS,user?.id))await saveCounterparty(workspace.id,{name:c.name,inn:c.values?.inn||'',details:c.values||{}});setCloudContacts(await listCounterparties(workspace.id));setMessage('Карточки загружены в облако.');});}
 async function copyUrl(url:string,msg:string){setLink(url);try{await navigator.clipboard.writeText(url);setMessage(msg+' Ссылка скопирована.');}catch{setMessage(msg+' Скопируйте ссылку ниже.');}}
 async function changeEmployee(m:Member,next:EmployeeRole|null){if(!workspace||!canManage(m))return;if(!window.confirm(next?'Изменить права сотрудника на «'+roles[next]+'»?':'Отозвать доступ сотрудника к этому кабинету? Его аккаунт и документы останутся.'))return;await run(async()=>{await manageEmployee(workspace.id,m.user_id,next);setLink('');setMembers(await listWorkspaceMembers(workspace.id));setInvites(await listEmployeeInvites(workspace.id));setMessage(next?'Роль сотрудника изменена.':'Доступ сотрудника отозван.');});}
 async function revokeInvite(id:string){if(!workspace||!admin||!window.confirm('Отозвать приглашение? Ссылка перестанет действовать.'))return;await run(async()=>{await revokeEmployeeInvite(workspace.id,id);setLink('');setInvites(await listEmployeeInvites(workspace.id));setMessage('Приглашение отозвано.');});}
 async function invite(){await run(async()=>{if(!workspace||!admin)throw new Error('Недостаточно прав.');const token=await createEmployeeInvite(workspace.id,inviteEmail,allowedRoles.includes(inviteRole)?inviteRole:'editor');setInviteEmail('');await copyUrl(siteLink('/account/?invite='+encodeURIComponent(token)),'Приглашение создано. Отправьте его сотруднику.');setInvites(await listEmployeeInvites(workspace.id));});}
 async function accept(){await run(async()=>{const joined=await acceptEmployeeInvite(inviteToken);setInviteToken('');sessionStorage.removeItem(INVITE);const u=new URL(window.location.href);u.searchParams.delete('invite');window.history.replaceState({},'',u.toString());await loadAccount(joined);setMessage('Приглашение принято. Кабинет доступен.');});}
 async function share(doc:CloudDocument,mode:'fields'|'full'){await run(async()=>{if(!workspace||!canEdit)throw new Error('Недостаточно прав.');const permissions=mode==='full'?'Получатель сможет просмотреть документ, предложить изменения текста разделов и оставить комментарий.':'Получатель сможет просмотреть документ, оставить замечания или согласовать его, но не редактировать текст.';if(!window.confirm('Создать ссылку на содержимое «'+doc.title+'»? '+permissions))return;const token=await createShare(doc.id,mode);await copyUrl(siteLink('/share/?token='+encodeURIComponent(token)),'Ссылка согласования создана.');setCloudDocs(await listDocuments(workspace.id));});}
 async function removeCloudDocument(doc:CloudDocument){if(!admin||!workspace||!window.confirm('Удалить облачную копию документа «'+doc.title+'»? Локальная копия, если она есть, останется.'))return;await run(async()=>{await deleteDocument(doc.id);if(active?.id===doc.id){setActive(null);setReviews([]);}setCloudDocs(await listDocuments(workspace.id));setLink('');setMessage('Облачная копия удалена.');});}
 async function preview(doc:CloudDocument,withDocument=true){await run(async()=>{
  setActive(doc);setShowDocument(withDocument);setReviews([]);setReviewError('');setReviewState('loading');
  try{setReviews(await listReviews(doc.id));setReviewState('ready');}
  catch(e:unknown){setReviewError(e instanceof Error?e.message:'Не удалось получить историю согласования.');setReviewState('error');}
 });}
 async function download(doc:CloudDocument,type:'pdf'|'docx'){await run(async()=>{const x=await import('@/lib/export');await(type==='pdf'?x.exportPdf(doc.content,doc.template_slug):x.exportDocx(doc.content,doc.template_slug));});}
 function importDraft(doc:CloudDocument){if(!doc.editor_state)return;if(!window.confirm('Сохранить отдельную локальную копию этого договора для редактирования в конструкторе?'))return;try{const localId=crypto.randomUUID();const local:LocalDoc={id:localId,slug:doc.template_slug,title:doc.title,updatedAt:new Date().toISOString(),content:doc.content,draft:doc.editor_state,status:doc.local_status||'draft'};const key=localDataKey(DOCS,user?.id),raw=JSON.parse(localStorage.getItem(key)||'[]');localStorage.setItem(key,JSON.stringify(replaceLocalDocumentEntries(raw,[local,...readList(DOCS,user?.id)])));window.location.href=siteLink('/templates/'+encodeURIComponent(doc.template_slug)+'/?document='+encodeURIComponent(localId));}catch{setError('Не удалось сохранить локальную копию. Проверьте хранилище браузера.');}}
 function importContact(c:CloudCounterparty){const local=readList(CONTACTS,user?.id);if(local.some(x=>x.name===c.name)&&!window.confirm('Заменить локальную карточку с этим названием?'))return;localStorage.setItem(localDataKey(CONTACTS,user?.id),JSON.stringify([{id:crypto.randomUUID(),name:c.name,values:c.details},...local.filter(x=>x.name!==c.name)]));setMessage('Карточка сохранена на этом устройстве.');}
 return <div className="account-panel">
  <div className="account-heading"><span className="kicker">ОБЛАЧНЫЙ КАБИНЕТ</span><h1>Аккаунт и сотрудники</h1><p>Вход, документы и совместная работа.</p></div>
  {!cloudConfigured&&<div className="cloud-setup-warning"><Cloud size={20}/><div><strong>Облачная часть пока не подключена</strong><p>Пока доступны локальные документы и карточки контрагентов.</p><Link href="/cabinet/">Мои документы</Link></div></div>}
  {loading&&cloudConfigured&&<section className="account-card"><p>Проверяем подключение к кабинету…</p><p className="muted">Это может занять несколько секунд.</p></section>}
  {!loading&&checkDelayed&&cloudConfigured&&<section className="account-card"><h2>Не удалось быстро подключиться</h2><p className="muted">Проверка кабинета занимает больше обычного. Проверьте интернет и попробуйте ещё раз. Ваши локальные документы не затронуты.</p><button type="button" className="button button-red" onClick={()=>window.location.reload()}><RefreshCw size={17}/> Повторить подключение</button></section>}
  {cloudConfigured&&!loading&&recovery&&<form className="account-card" onSubmit={e=>{e.preventDefault();void resetPassword();}}>
   <h2>Новый пароль</h2><p className="muted">Восстановление аккаунта {recovery.email}. После изменения нужно войти заново.</p>
   <label>Новый пароль<input required type="password" autoComplete="new-password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Не менее 8 символов"/></label>
   <label>Повторите новый пароль<input required type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
   {confirmation&&password!==confirmation&&<p className="account-error" role="status">Пароли не совпадают.</p>}
   <button type="submit" className="button button-red" disabled={busy||password.length<8||password!==confirmation}>Сохранить новый пароль</button>
   <button type="button" className="quiet-btn" disabled={busy} onClick={cancelRecovery}>Отмена</button>
  </form>}
  {cloudConfigured&&!loading&&!checkDelayed&&!user&&!recovery&&<form className="account-card" onSubmit={e=>{e.preventDefault();void auth();}}>
   <div className="account-tabs"><button type="button" disabled={busy} className={authMode==='login'?'active':''} onClick={()=>changeMode('login')}>Войти</button><button type="button" disabled={busy} className={authMode==='signup'?'active':''} onClick={()=>changeMode('signup')}>Регистрация</button></div>
   {inviteToken&&<p>Войдите с email, на который получено приглашение, или зарегистрируйте аккаунт.</p>}
   {authMode==='recover'&&<><h2>Восстановление пароля</h2><p className="muted">Введите адрес аккаунта, чтобы получить ссылку для нового пароля.</p></>}
   {authMode==='signup'&&<label>Ваше имя<input required autoComplete="name" value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Имя и фамилия"/></label>}
   <label>{authMode==='login'?'Логин или email':'Email'}<input required type={authMode==='login'?'text':'email'} autoComplete={authMode==='login'?'username':'email'} value={email} onChange={e=>setEmail(e.target.value)} placeholder={authMode==='login'?'user или name@example.com':'name@example.com'}/></label>
   {authMode!=='recover'&&<label>Пароль<input required type="password" autoComplete={authMode==='login'?'current-password':'new-password'} minLength={authMode==='signup'?8:undefined} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Не менее 8 символов"/></label>}
   {authMode==='signup'&&<><label>Повторите пароль<input type="password" required autoComplete="new-password" minLength={8} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
    {confirmation&&password!==confirmation&&<p className="account-error" role="status">Пароли не совпадают.</p>}
    <label className="account-consent"><input type="checkbox" required checked={readPolicies} onChange={e=>setReadPolicies(e.target.checked)}/><span>Я ознакомился с <Link href="/terms/" target="_blank">условиями использования</Link> и <Link href="/privacy/" target="_blank">политикой обработки персональных данных</Link>.</span></label>
   </>}
   <button type="submit" className="button button-red" disabled={busy||!email.trim()||(authMode!=='login'&&mailSeconds>0)||(authMode!=='recover'&&!password)||(authMode==='signup'&&(!fullName.trim()||password.length<8||password!==confirmation||!readPolicies))}>{authMode==='recover'?<RefreshCw size={17}/>:authMode==='login'?<LogIn size={17}/>:<UserPlus size={17}/>} {authMode==='recover'?'Отправить ссылку':authMode==='login'?'Войти':'Создать аккаунт'}</button>
   {authMode==='login'&&<div><button type="button" className="quiet-btn" disabled={busy} onClick={()=>changeMode('recover')}>Забыли пароль?</button><button type="button" className="quiet-btn" disabled={busy||mailSeconds>0||!email.trim()||email.trim().toLowerCase()==='user'} onClick={resend}><RefreshCw size={16}/> {mailSeconds>0?'Отправить повторно через '+mailWait:'Отправить письмо подтверждения повторно'}</button></div>}
   {mailSeconds>0&&<p className="muted">{(mailCooldowns.get("*")||0)>mailNow?'Общий лимит почты временно исчерпан. ':''}Следующий запрос письма можно повторить не раньше чем через {mailWait}. Проверьте также папку «Спам».</p>}
   {authMode==='recover'&&<button type="button" className="quiet-btn" disabled={busy} onClick={()=>changeMode('login')}>Вернуться ко входу</button>}
  </form>}
  {cloudConfigured&&!loading&&!checkDelayed&&!user&&!recovery&&<section className="account-card"><h2>Без регистрации</h2><p>Вы можете заполнить и скачать договор в Word или PDF без аккаунта. Черновики останутся в этом браузере; облако и совместное согласование требуют входа.</p><Link className="button outline" href="/templates/">Создать договор без регистрации</Link></section>}
  {cloudConfigured&&!loading&&!checkDelayed&&user&&!recovery&&<>
   <section className="account-card account-user"><div><strong>{user.user_metadata?.full_name||user.email}</strong><p>{user.email}</p><small>{workspace?.name||'Рабочий кабинет'}{role?' · '+roles[role]:''}</small></div><div><button className="quiet-btn" onClick={()=>run(async()=>{await loadAccount();setMessage('Данные обновлены.');})} disabled={busy}><RefreshCw size={16}/> Обновить</button> <button className="quiet-btn" onClick={logout} disabled={busy}><LogOut size={16}/> Выйти</button></div></section>
   {workspaces.length>1&&<section className="account-card"><label>Рабочий кабинет<select aria-label="Рабочий кабинет" disabled={busy} value={workspace?.id||''} onChange={e=>selectWorkspace(e.target.value)}>{workspaces.map(w=><option key={w.id} value={w.id}>{w.name}{w.owner_id===user.id?' (личный)':''}</option>)}</select></label></section>}
   {inviteToken&&<section className="account-card invite-accept"><h2>Приглашение в рабочий кабинет</h2><p>Примите приглашение, если вы вошли с указанным в нём email.</p><button className="button button-red" disabled={busy} onClick={accept}>Принять приглашение</button></section>}
   {workspace&&<>
   <section className="account-card" id="employees"><div className="account-section-title"><div><Users size={20}/><h2>Сотрудники</h2></div><span>Роли доступа</span></div>{admin&&<><p className="muted">Отправьте ссылку сотруднику вручную. Она действует 7 дней; сотрудник должен войти с подтверждённым email. Владелец управляет всеми ролями, администратор — редакторами и наблюдателями.</p><div className="invite-form"><input type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="email сотрудника" aria-label="Email сотрудника"/><select aria-label="Роль сотрудника" value={inviteRole} onChange={e=>setInviteRole(e.target.value as typeof inviteRole)}>{allowedRoles.map(r=><option key={r} value={r}>{roles[r]}</option>)}</select><button className="button button-red" disabled={busy||!inviteEmail} onClick={invite}>Пригласить</button></div></>}
    {members.length>0&&<div className="member-list">{members.map(m=><div key={m.user_id}><span>{m.profiles?.full_name||m.profiles?.email||m.user_id}</span><div className="employee-actions">{canManage(m)?<><select aria-label={'Роль '+(m.profiles?.full_name||m.profiles?.email||m.user_id)} value={m.role} disabled={busy} onChange={e=>void changeEmployee(m,e.target.value as EmployeeRole)}>{allowedRoles.map(r=><option key={r} value={r}>{roles[r]}</option>)}</select><button type="button" className="quiet-btn danger" disabled={busy} onClick={()=>void changeEmployee(m,null)}>Отозвать доступ</button></>:<small>{roles[m.role]}</small>}</div></div>)}</div>}{invites.length>0&&<div className="invite-list">{invites.map(i=><div key={i.id}><span>{i.email}</span><div className="employee-actions"><small>{roles[i.role as keyof typeof roles]||i.role} · {i.accepted_at?'принято':i.revoked_at?'отозвано':Date.parse(i.expires_at)<Date.now()?'истекло':'ожидает'}</small>{!i.accepted_at&&!i.revoked_at&&Date.parse(i.expires_at)>Date.now()&&(role==='owner'||i.role!=='admin')&&<button className="quiet-btn danger" type="button" disabled={busy} onClick={()=>void revokeInvite(i.id)}>Отозвать</button>}</div></div>)}</div>}
   </section>
   <section className="account-card"><div className="account-section-title"><div><Users size={20}/><h2>Контрагенты</h2></div><span>{cloudContacts.length} в облаке</span></div>{canEdit&&<button className="button outline" disabled={busy} onClick={syncContacts}><RefreshCw size={17}/> Загрузить локальные карточки</button>}{cloudContacts.length>0&&<div className="cloud-doc-list">{cloudContacts.map(c=><div key={c.id}><span>{c.name} · ИНН {c.inn||'не указан'}</span><button type="button" onClick={()=>importContact(c)}>Сохранить на устройстве</button></div>)}</div>}</section>
   <section className="account-card" id="approval"><div className="account-section-title"><div><FileText size={20}/><h2>Документы в облаке</h2></div><span>{cloudDocs.length}</span></div>
    {canEdit&&<><p className="muted">Загрузите сохранённые в этом браузере договоры. После входа с другого устройства они будут доступны здесь.</p><button className="button outline" disabled={busy||!docs.length} onClick={syncDocs}><RefreshCw size={17}/> Синхронизировать локальные документы ({docs.length})</button></>}
    {!cloudDocs.length&&<p className="muted">В этом кабинете пока нет документов.</p>}
    <div className="cloud-doc-list">{cloudDocs.map(d=><div key={d.id}><div><strong>{d.title}</strong><p className="muted">{statusLabels[d.status]} · версия {d.version} · {formatDate(d.updated_at)}</p></div><div className="cloud-doc-actions"><button type="button" disabled={busy} onClick={()=>preview(d)}><Eye size={15}/> Просмотр</button>{(d.status!=='draft'||d.version>1)&&<button type="button" disabled={busy} onClick={()=>preview(d,false)}><MessageSquare size={15}/> История согласования</button>}<button type="button" disabled={busy||d.local_status!=='ready'} onClick={()=>download(d,'docx')}><Download size={15}/> Word</button><button type="button" disabled={busy||d.local_status!=='ready'} onClick={()=>download(d,'pdf')}><Download size={15}/> PDF</button>{canEdit&&d.editor_state&&<button type="button" disabled={busy} onClick={()=>importDraft(d)}>Редактировать копию</button>}{canEdit&&d.local_status==='ready'&&<><button type="button" disabled={busy} onClick={()=>share(d,'full')}><Share2 size={15}/> Согласование с правками</button><button type="button" disabled={busy} onClick={()=>share(d,'fields')}><Share2 size={15}/> Согласование без правок</button></>}{admin&&<button type="button" className="danger" disabled={busy} onClick={()=>void removeCloudDocument(d)}>Удалить из облака</button>}</div></div>)}</div>
   </section>
   </>}
  </>}
  {active&&<section className="account-card review-panel" ref={reviewPanel} tabIndex={-1} aria-label="История согласования документа"><div className="account-section-title"><h2>{active.title}</h2><button className="quiet-btn" onClick={()=>setActive(null)}>Закрыть</button></div><h3>История согласования</h3>
   <div className="review-history" aria-live="polite">
    {reviewState==='loading'&&<p role="status">Загружаем ответы…</p>}
    {reviewState==='error'&&<><p className="account-error" role="alert">{reviewError}</p><button className="button outline" disabled={busy} onClick={()=>preview(active,showDocument)}>Повторить загрузку</button></>}
    {reviewState==='ready'&&(reviews.length?reviews.map(r=><article key={r.id}><strong>{r.decision==='approved'?'Согласовано':'Запрошены изменения'}</strong><small>Версия {r.version} · {formatDate(r.created_at)}</small>{r.comment&&<p>{r.comment}</p>}</article>):<p>Ответов пока нет.</p>)}
   </div>
   <button className="button outline" type="button" aria-expanded={showDocument} onClick={()=>setShowDocument(v=>!v)}>{showDocument?'Скрыть текст договора':'Показать текст договора'}</button>
   {showDocument&&<div className="cabinet-document"><h2>{active.content.title}</h2><p>{active.content.meta}</p><p>{active.content.intro}</p>{active.content.sections?.map((s,i)=><section key={i}><h3>{i+1}. {s.title}</h3><p>{s.text}</p></section>)}<DocumentExtras content={{tables:active.content.tables}}/>{active.content.signatures?.map((s,i)=><p key={i}><strong>{s.label}</strong><br/>{s.name}<br/>{s.requisites}</p>)}<DocumentExtras content={{specification:active.content.specification,attachments:active.content.attachments,signatures:active.content.signatures}}/></div>}
  </section>}
  {link&&<section className="account-card"><label>Ссылка для отправки<input readOnly value={link} onFocus={e=>e.target.select()}/></label><button className="button outline" onClick={()=>copyUrl(link,'Готово.')}><Copy size={16}/> Копировать</button></section>}
  {message&&<p className="account-message" role="status"><ShieldCheck size={17}/>{message}</p>}{error&&<p className="account-error" role="alert">{error}</p>}
  <section className="account-card"><h2>Локальные документы</h2><p>Сейчас на этом устройстве сохранено документов: {docs.length}.</p><Link className="button outline" href="/cabinet/">Открыть «Мои документы»</Link></section>
 </div>;
}
