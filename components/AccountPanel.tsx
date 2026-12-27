'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {Cloud,LogIn,LogOut,UserPlus,Users,RefreshCw,Copy,Share2,FileText,ShieldCheck} from 'lucide-react';
import {acceptEmployeeInvite,cloudConfigured,currentUser,signIn,signOut,signUp,ensureWorkspace,listWorkspaces,saveDocument,createShare,createEmployeeInvite,listEmployeeInvites,listCounterparties,saveCounterparty,listWorkspaceMembers} from '@/lib/cloud';
type LocalDoc={id:string;slug:string;title:string;updatedAt:string;content:any;cloudId?:string};
const DOCS='dogovor-online-documents-v1';
export default function AccountPanel(){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[fullName,setFullName]=useState('');
 const [user,setUser]=useState<any>(null),[workspace,setWorkspace]=useState<any>(null),[invites,setInvites]=useState<any[]>([]),[members,setMembers]=useState<any[]>([]),[cloudContacts,setCloudContacts]=useState<any[]>([]);
 const [docs,setDocs]=useState<LocalDoc[]>([]),[inviteEmail,setInviteEmail]=useState(''),[inviteRole,setInviteRole]=useState<'admin'|'editor'|'viewer'>('editor');
 const [inviteToken,setInviteToken]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [authMode,setAuthMode]=useState<'login'|'signup'>('login');
 async function loadAccount(){
  const u=await currentUser();setUser(u);
  if(!u)return;
  const list=await listWorkspaces();let w=list[0];
  if(!w){const id=await ensureWorkspace();w={id,name:'Мой кабинет'};}
  setWorkspace(w);
  try{const pending=await listEmployeeInvites(w.id);setInvites(pending);}catch{setInvites([]);}try{setCloudContacts(await listCounterparties(w.id));}catch{setCloudContacts([]);}try{setMembers(await listWorkspaceMembers(w.id));}catch{setMembers([]);}
  try{const raw=localStorage.getItem(DOCS);setDocs(raw?JSON.parse(raw):[]);}catch{setDocs([]);}
 }
 useEffect(()=>{const token=new URLSearchParams(window.location.search).get('invite');if(token)setInviteToken(token);if(cloudConfigured)loadAccount().catch(e=>setError(e.message));else{try{const raw=localStorage.getItem(DOCS);if(raw)setDocs(JSON.parse(raw));}catch{}}},[]);
 async function run(action:()=>Promise<void>){setBusy(true);setError('');setMessage('');try{await action();}catch(e:any){setError(e?.message||'Не удалось выполнить действие.');}finally{setBusy(false);}}
 async function auth(){await run(async()=>{if(authMode==='signup'){const res=await signUp(email,password,fullName);if(!res?.access_token){setMessage('Регистрация отправлена. Подтвердите email по письму, затем войдите.');return;}}else await signIn(email,password);await loadAccount();setMessage('Вы вошли в облачный кабинет.');});}
 async function logout(){await run(async()=>{await signOut();setUser(null);setWorkspace(null);setInvites([]);setMessage('Вы вышли из аккаунта.');});}
 async function syncDocs(){await run(async()=>{if(!workspace)throw new Error('Рабочий кабинет не найден.');const raw=localStorage.getItem(DOCS),local:LocalDoc[]=raw?JSON.parse(raw):[];const updated=[...local];for(let i=0;i<updated.length;i++){if(!updated[i].cloudId){const result=await saveDocument(workspace.id,{template_slug:updated[i].slug,title:updated[i].title,content:updated[i].content});const row=Array.isArray(result)?result[0]:result;updated[i]={...updated[i],cloudId:row?.id};}}localStorage.setItem(DOCS,JSON.stringify(updated));setDocs(updated);setMessage('Документы синхронизированы с облачным кабинетом.');});}
 async function syncContacts(){await run(async()=>{if(!workspace)throw new Error('Рабочий кабинет не найден.');const raw=localStorage.getItem('dogovor-online-counterparties-v1'),local=raw?JSON.parse(raw):[];for(const c of Array.isArray(local)?local:[])await saveCounterparty(workspace.id,{name:c.name,inn:c.values?.inn||'',details:c.values||{}});setCloudContacts(await listCounterparties(workspace.id));setMessage('Карточки контрагентов синхронизированы с облаком.');});}
 async function invite(){await run(async()=>{if(!workspace)throw new Error('Рабочий кабинет не найден.');const token=await createEmployeeInvite(workspace.id,inviteEmail,inviteRole);const prefix=window.location.pathname.startsWith('/dogovor-online')?'/dogovor-online':'';const url=window.location.origin+prefix+'/account/?invite='+token;await navigator.clipboard.writeText(url);setInviteEmail('');setInvites(await listEmployeeInvites(workspace.id));setMessage('Ссылка-приглашение скопирована. Отправьте её сотруднику; он должен зарегистрироваться с указанным email.');});}
 async function accept(){await run(async()=>{await acceptEmployeeInvite(inviteToken);setInviteToken('');const u=new URL(window.location.href);u.searchParams.delete('invite');window.history.replaceState({},'',u.toString());await loadAccount();setMessage('Приглашение принято. Кабинет доступен.');});}
 async function share(doc:LocalDoc){await run(async()=>{if(!workspace)throw new Error('Рабочий кабинет не найден.');let cloudId=doc.cloudId;if(!cloudId){const result=await saveDocument(workspace.id,{template_slug:doc.slug,title:doc.title,content:doc.content});const row=Array.isArray(result)?result[0]:result;cloudId=row?.id;if(!cloudId)throw new Error('Не удалось сохранить документ в облако.');const next=docs.map(d=>d.id===doc.id?{...d,cloudId}:d);setDocs(next);localStorage.setItem(DOCS,JSON.stringify(next));}const token=await createShare(cloudId,'full');const prefix=window.location.pathname.startsWith('/dogovor-online')?'/dogovor-online':'';const url=window.location.origin+prefix+'/share/?token='+token;await navigator.clipboard.writeText(url);setMessage('Ссылка для согласования скопирована. Контрагент сможет открыть документ и предложить изменения.');});}
 return <div className="account-panel">
  <div className="account-heading"><span className="kicker">ОБЛАЧНЫЙ КАБИНЕТ</span><h1>Аккаунт и сотрудники</h1><p>Вход, синхронизация документов и совместная работа.</p></div>
  {!cloudConfigured&&<div className="cloud-setup-warning"><Cloud size={20}/><div><strong>Облачная часть пока не подключена</strong><p>Добавьте в GitHub Actions secrets переменные NEXT_PUBLIC_SUPABASE_URL и NEXT_PUBLIC_SUPABASE_ANON_KEY, а затем выполните SQL из файла <code>supabase/schema.sql</code> в Supabase SQL Editor. Пока доступны локальные документы и карточки контрагентов.</p></div></div>}
  {cloudConfigured&&!user?<section className="account-card"><div className="account-tabs"><button className={authMode==='login'?'active':''} onClick={()=>setAuthMode('login')}>Войти</button><button className={authMode==='signup'?'active':''} onClick={()=>setAuthMode('signup')}>Регистрация</button></div>
   {authMode==='signup'&&<label>Ваше имя<input value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="Имя и фамилия"/></label>}
   <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label>
   <label>Пароль<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Не менее 8 символов"/></label>
   <button className="button button-red" disabled={busy||!email||!password||(authMode==='signup'&&!fullName)} onClick={auth}>{authMode==='login'?<LogIn size={17}/>:<UserPlus size={17}/>} {authMode==='login'?'Войти':'Создать аккаунт'}</button>
  </section>:null}
  {cloudConfigured&&user&&<><section className="account-card account-user"><div><strong>{user.user_metadata?.full_name||user.email}</strong><p>{user.email}</p><small>{workspace?.name||'Рабочий кабинет'}</small></div><button className="quiet-btn" onClick={logout} disabled={busy}><LogOut size={16}/> Выйти</button></section>
   {inviteToken&&<section className="account-card invite-accept"><h2>Приглашение в рабочий кабинет</h2><p>Если вы вошли с email, на который оформлено приглашение, примите его.</p><button className="button button-red" disabled={busy} onClick={accept}>Принять приглашение</button></section>}
   <section className="account-card"><div className="account-section-title"><div><Users size={20}/><h2>Сотрудники</h2></div><span>Роли доступа</span></div><p className="muted">Добавьте сотрудника по email. Ссылка действует 7 дней; приглашённый должен создать аккаунт с этим email.</p><div className="invite-form"><input type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="email сотрудника"/><select value={inviteRole} onChange={e=>setInviteRole(e.target.value as any)}><option value="admin">Администратор</option><option value="editor">Редактор</option><option value="viewer">Только просмотр</option></select><button className="button button-red" disabled={busy||!inviteEmail} onClick={invite}>Пригласить</button></div>
    {members.length>0&&<div className="member-list">{members.map(m=><div key={m.user_id}><span>{m.profiles?.full_name||m.profiles?.email||m.user_id}</span><small>{m.role}</small></div>)}</div>}{invites.length>0&&<div className="invite-list">{invites.map(i=><div key={i.id}><span>{i.email}</span><small>{i.role} · {i.accepted_at?'принято':'ожидает'}</small></div>)}</div>}
   </section>
   <section className="account-card"><div className="account-section-title"><div><Users size={20}/><h2>Контрагенты</h2></div><span>{cloudContacts.length} в облаке</span></div><p className="muted">Перенесите сохранённые реквизиты из браузера в защищённую базу кабинета.</p><button className="button outline" disabled={busy} onClick={syncContacts}><RefreshCw size={17}/> Синхронизировать карточки</button>{cloudContacts.length>0&&<div className="invite-list">{cloudContacts.map(c=><div key={c.id}><span>{c.name}</span><small>{c.inn||'ИНН не указан'}</small></div>)}</div>}</section>
   <section className="account-card"><div className="account-section-title"><div><FileText size={20}/><h2>Мои документы</h2></div><span>{docs.length} локально</span></div><p className="muted">Перенесите документы, созданные в этом браузере, в облачный кабинет. После этого можно создавать ссылки на согласование.</p><button className="button outline" disabled={busy||!docs.length} onClick={syncDocs}><RefreshCw size={17}/> Синхронизировать {docs.length} документов</button>
    <div className="cloud-doc-list">{docs.map(d=><div key={d.id}><span>{d.title}</span><button type="button" disabled={busy} onClick={()=>share(d)}><Share2 size={15}/> Ссылка на согласование</button></div>)}</div>
   </section>
  </>}
  {!cloudConfigured&&docs.length>0&&<section className="account-card"><h2>Локальные документы</h2><p className="muted">Сейчас на этом устройстве сохранено документов: {docs.length}.</p><Link className="button outline" href="/cabinet/">Открыть «Мои документы»</Link></section>}
  {message&&<p className="account-message"><ShieldCheck size={17}/>{message}</p>}{error&&<p className="account-error" role="alert">{error}</p>}
 </div>;
}
