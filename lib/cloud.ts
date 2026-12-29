import type {DocumentContent} from './templates';
export type CloudSession={access_token:string;refresh_token:string;expires_at?:number;expires_in?:number;user?:{id:string;email?:string;user_metadata?:{full_name?:string}}};
export type EditorState={values:Record<string,string>;answers:Record<string,string>;custom:Record<string,string>};
export type CloudDocument={id:string;workspace_id:string;created_by:string;template_slug:string;title:string;content:DocumentContent;status:'draft'|'in_review'|'approved'|'archived';version:number;updated_at:string;created_at:string;editor_state?:EditorState|null;client_id?:string|null;client_updated_at?:string|null;local_status?:'draft'|'ready'};
export type CloudCounterparty={id:string;workspace_id:string;created_by:string;name:string;inn?:string|null;details:Record<string,string>;updated_at:string};
export type Workspace={id:string;name:string;owner_id:string;created_at?:string};
export type Member={user_id:string;role:'owner'|'admin'|'editor'|'viewer';profiles?:{full_name:string;email:string}};
export type Review={id:string;document_id:string;decision:'approved'|'changes_requested';version:number;comment:string;created_at:string};
const SESSION_KEY='dogovor-online-cloud-session-v1';
const base=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').replace(/\/+$/,'');
const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'';
export const cloudConfigured=!!(base&&key);
export function readSession():CloudSession|null{if(typeof window==='undefined')return null;try{const storage=window.sessionStorage;const s=JSON.parse(storage.getItem(SESSION_KEY)||'null');return s?.access_token&&s?.refresh_token?s:null;}catch{return null;}}
function writeSession(s:CloudSession|null){if(typeof window==='undefined')return;try{const storage=window.sessionStorage;if(s)storage.setItem(SESSION_KEY,JSON.stringify({...s,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)}));else storage.removeItem(SESSION_KEY);}catch{/* Storage may be unavailable in restricted or non-browser environments. */}}
class CloudError extends Error{constructor(message:string,readonly status:number,readonly retryAfterSeconds?:number,readonly projectEmailLimit=false){super(message);}}
export const EMAIL_RESEND_DELAY_SECONDS=60;
export function emailRetryAfterSeconds(error:unknown):number|undefined{
 return error instanceof CloudError?error.retryAfterSeconds:undefined;
}
export function isProjectEmailLimit(error:unknown):boolean{
 return error instanceof CloudError&&error.projectEmailLimit;
}
function mailRetryDelay(path:string,response:Response,message:string):number|undefined{
 if(response.status!==429||!/^\/auth\/v1\/(signup|resend|recover)(?:\?|$)/.test(path))return;
 const header=response.headers.get('Retry-After');
 const headerSeconds=header?( /^\d+$/.test(header.trim())?Number(header):Math.ceil((Date.parse(header)-Date.now())/1000)):0;
 const messageSeconds=Number(message.match(/after\s+(\d+)\s+seconds?/i)?.[1]||0);
 const known=Math.max(0,Number.isFinite(headerSeconds)?headerSeconds:0,messageSeconds);
 return known>0?Math.ceil(known):/email rate limit exceeded/i.test(message)?3600:EMAIL_RESEND_DELAY_SECONDS;
}
class CloudTransportError extends Error{}
function friendlyError(msg:string):string{
 if(/invalid login credentials/i.test(msg))return 'Неверный логин или пароль.';
 if(/email not confirmed/i.test(msg))return 'Сначала подтвердите email по письму. Если ссылка не открывается, запросите письмо повторно.';
 if(/email_address_not_authorized|email.*not authorized|sending.*email|email.*sending/i.test(msg))return 'Почтовый сервис пока не может отправить письмо. Обратитесь к администратору сайта или попробуйте позже.';
 if(/over_email_send_rate_limit|rate limit|too many requests|security purposes/i.test(msg))return 'Слишком много запросов. Подождите немного и попробуйте ещё раз.';
 if(/same_password|new password should be different/i.test(msg))return 'Выберите пароль, отличный от предыдущего.';
 if(/weak_password|password.*weak/i.test(msg))return 'Выберите более надёжный пароль.';
 if(/invalid.*refresh|refresh token|jwt expired/i.test(msg))return 'Сессия истекла. Войдите повторно.';
 if(/document is being reviewed|document changed|reviewed document/i.test(msg))return 'Документ изменён или находится на согласовании. Обновите список; создайте отдельный черновик, если нужно внести изменения.';
 if(/share link is invalid/i.test(msg))return 'Ссылка недействительна, уже использована или истекла.';
 if(/invitation is invalid/i.test(msg))return 'Приглашение недействительно или истекло.';
 if(/already a member/i.test(msg))return 'Этот сотрудник уже состоит в кабинете.';
 if(/no longer authorized/i.test(msg))return 'Приглашение отозвано или выдано сотрудником без нужных прав.';
 if(/another email/i.test(msg))return 'Приглашение оформлено на другой email.';
 if(/permission|not allowed|row-level security/i.test(msg))return 'У вашей роли нет доступа к этому действию.';
 return msg.trim();
}
async function request(path:string,options:RequestInit={},token?:string,timeoutMs=12000){
 if(!cloudConfigured)throw new Error('Облачный кабинет пока не подключён.');
 const headers=new Headers(options.headers);headers.set('apikey',key);headers.set('Content-Type','application/json');headers.set('Accept','application/json');
 if(token)headers.set('Authorization','Bearer '+token);
 else if(key.startsWith('eyJ'))headers.set('Authorization','Bearer '+key);
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetch(base+path,{...options,headers,cache:'no-store',signal:options.signal||controller.signal});
  const raw=await response.text();let data:any=null;try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
  if(!response.ok){
   const detail=String(data?.error_code||'')+' '+String(data?.msg||data?.message||data?.error_description||data?.error||('Ошибка сервиса ('+response.status+').'));
   const retryAfter=mailRetryDelay(path,response,detail);
   const projectMailLimit=retryAfter!==undefined&&/email rate limit exceeded/i.test(detail);
   throw new CloudError(projectMailLimit?'Общий лимит отправки писем исчерпан. Попробуйте позже; если письмо не приходит, обратитесь к администратору сайта.':retryAfter?'Сервер ограничил частоту отправки писем. Дождитесь окончания таймера и попробуйте снова.':friendlyError(detail),response.status,retryAfter,projectMailLimit);
  }
  return data;
 }catch(e:any){
  if(e?.name==='AbortError')throw new CloudTransportError('Сервер не ответил за '+(timeoutMs/1000)+' секунд. Проверьте интернет и повторите подключение.');
  if(e instanceof TypeError)throw new CloudTransportError('Не удалось связаться с сервером. Проверьте интернет или попробуйте другую сеть.');
  throw e;
 }finally{clearTimeout(timer);}
}
let refreshing:Promise<CloudSession|null>|null=null;
async function refresh():Promise<CloudSession|null>{
 if(refreshing)return refreshing;
 const action=async()=>{const current=readSession();if(!current)return null;if(current.expires_at&&current.expires_at>Date.now()/1000+60)return current;
  try{const data=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:current.refresh_token})});if(readSession()?.refresh_token!==current.refresh_token)return readSession();writeSession(data);return data as CloudSession;}catch(e){if(e instanceof CloudError&&(e.status===400||e.status===401)){if(readSession()?.refresh_token===current.refresh_token)writeSession(null);return readSession();}throw e;}
 };
 refreshing=(typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('dogovor-cloud-refresh',action):action()).finally(()=>{refreshing=null;});
 return refreshing;
}
async function requireSession(){let s=readSession();if(s&&(!s.expires_at||s.expires_at<Date.now()/1000+60))s=await refresh();if(!s)throw new Error('Сначала войдите в аккаунт.');return s;}
async function authed(path:string,options:RequestInit={}){const s=await requireSession();return request(path,options,s.access_token);}
export async function signIn(email:string,password:string){const data=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:email.trim().toLowerCase()==='user'?'user@dogovor.test':email.trim(),password})});writeSession(data);return data as CloudSession;}
function accountRedirectUrl(){return typeof window!=='undefined'?new URL(window.location.pathname.replace(/\/?$/,'/'),window.location.origin).toString():'';}
function redirectQuery(){const redirect=accountRedirectUrl();return redirect?'?redirect_to='+encodeURIComponent(redirect):'';}
export async function resendConfirmation(email:string){
 const address=email.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))throw new Error('Укажите корректный email.');
 return request('/auth/v1/resend'+redirectQuery(),{method:'POST',body:JSON.stringify({type:'signup',email:address})});
}
export async function signUp(email:string,password:string,fullName:string){
 if(password.length<8)throw new Error('Пароль должен содержать не менее 8 символов.');
 const data=await request('/auth/v1/signup'+redirectQuery(),{method:'POST',body:JSON.stringify({email:email.trim(),password,data:{full_name:fullName.trim()}})});
 if(data?.access_token)writeSession(data);return data;
}
export type RecoverySession={kind:'recovery';accessToken:string;email:string};
export type AuthRedirect=false|{kind:'confirmed'}|RecoverySession;
export async function requestPasswordReset(email:string){
 const address=email.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))throw new Error('Укажите корректный email.');
 await request('/auth/v1/recover'+redirectQuery(),{method:'POST',body:JSON.stringify({email:address})});
}
export async function finishPasswordReset(recovery:RecoverySession,password:string){
 if(!recovery.accessToken||password.length<8)throw new Error('Пароль должен содержать не менее 8 символов.');
 await request('/auth/v1/user',{method:'PUT',body:JSON.stringify({password})},recovery.accessToken);
 // Recovery credentials stay in memory, never in localStorage. Require fresh login.
 writeSession(null);
 try{await request('/auth/v1/logout?scope=local',{method:'POST'},recovery.accessToken);}catch{/* The recovery session is discarded on this device. */}
}
export async function consumeAuthRedirect():Promise<AuthRedirect>{
 if(typeof window==='undefined'||!window.location.hash)return false;
 const params=new URLSearchParams(window.location.hash.slice(1));
 const access=params.get('access_token'),refreshToken=params.get('refresh_token');
 if(params.get('error')||params.get('error_description')){window.history.replaceState({},'',window.location.pathname+window.location.search);throw new Error('Ссылка уже использована или истекла. Запросите новое письмо для подтверждения email или восстановления пароля.');}
 if(!access||!refreshToken)return false;
 window.history.replaceState({},'',window.location.pathname+window.location.search);
 const user=await request('/auth/v1/user',{method:'GET'},access);
 if(!user?.id||!user?.email)throw new Error('Не удалось подтвердить аккаунт. Запросите новое письмо.');
 if(params.get('type')==='recovery')return {kind:'recovery',accessToken:access,email:user.email};
 writeSession({access_token:access,refresh_token:refreshToken,expires_at:Number(params.get('expires_at'))||undefined,expires_in:Number(params.get('expires_in'))||undefined,user});
 return {kind:'confirmed'};
}
export async function signOut(){const s=readSession();writeSession(null);if(s)try{await request('/auth/v1/logout',{method:'POST'},s.access_token);}catch{/* This device is signed out even when offline. */}}
export async function currentUser(){if(!readSession())return null;try{return await authed('/auth/v1/user',{method:'GET'});}catch(e){if(!readSession()||(e instanceof CloudError&&(e.status===401||e.status===403))){writeSession(null);return null;}throw e;}}
export async function rpc<T=any>(name:string,args:Record<string,any>={}):Promise<T>{return authed('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(args)});}
export async function ensureWorkspace(name='Мой кабинет'){return rpc<string>('create_my_workspace',{p_name:name});}
export async function listWorkspaces():Promise<Workspace[]>{return authed('/rest/v1/workspaces?select=id,name,owner_id,created_at&order=created_at.asc');}
export async function listDocuments(workspaceId:string):Promise<CloudDocument[]>{return authed('/rest/v1/documents?select=*&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&order=updated_at.desc');}
export async function saveDocument(workspaceId:string,doc:{template_slug:string;title:string;content:DocumentContent;clientId:string;clientUpdatedAt:string;editorState?:EditorState;localStatus?:'draft'|'ready';previous?:CloudDocument}):Promise<CloudDocument>{
 const s=await requireSession();if(!s.user?.id)throw new Error('Войдите в аккаунт повторно.');
 const payload={title:doc.title,content:doc.content,editor_state:doc.editorState||null,client_updated_at:doc.clientUpdatedAt,local_status:doc.localStatus||'draft'};
 let result:CloudDocument[];
 if(doc.previous){if(doc.previous.workspace_id!==workspaceId||doc.previous.status!=='draft')throw new Error('Документ уже находится на согласовании. Сохраните новую версию отдельным черновиком.');
 result=await authed('/rest/v1/documents?id=eq.'+encodeURIComponent(doc.previous.id)+'&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&updated_at=eq.'+encodeURIComponent(doc.previous.updated_at),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)});
 }else result=await authed('/rest/v1/documents',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({...payload,workspace_id:workspaceId,created_by:s.user.id,template_slug:doc.template_slug,client_id:doc.clientId})});
 if(!result?.[0])throw new Error('Документ не сохранён. Обновите список: возможно, он был изменён на другом устройстве.');return result[0];
}
export async function deleteDocument(id:string){const result=await authed('/rest/v1/documents?id=eq.'+encodeURIComponent(id),{method:'DELETE',headers:{Prefer:'return=representation'}});if(!result?.length)throw new Error('Не удалось удалить документ: проверьте права доступа.');}
export async function listCounterparties(workspaceId:string):Promise<CloudCounterparty[]>{return authed('/rest/v1/counterparties?select=*&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&order=name.asc');}
export async function saveCounterparty(workspaceId:string,c:{name:string;inn?:string;details:Record<string,string>}){const s=await requireSession();return authed('/rest/v1/counterparties?on_conflict=workspace_id,name',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({workspace_id:workspaceId,created_by:s.user?.id,name:c.name,inn:c.inn||null,details:c.details,updated_at:new Date().toISOString()})});}
export async function createShare(documentId:string,mode:'fields'|'full'){return rpc<string>('create_document_share',{p_document_id:documentId,p_mode:mode});}
export async function getSharedDocument(token:string){
 const load=()=>request('/rest/v1/rpc/get_shared_document',{method:'POST',body:JSON.stringify({p_token:token})},undefined,20000);
 const transient=(error:unknown)=>error instanceof CloudTransportError||(error instanceof CloudError&&[502,503,504].includes(error.status));
 // This RPC only reads the shared document. A single retry is safe; do not retry review submission.
 try{return await load();}catch(error){
  if(!transient(error))throw error;
  await new Promise<void>(resolve=>setTimeout(resolve,750));
  try{return await load();}catch(retryError){
   if(!transient(retryError))throw retryError;
   throw new Error('Не удалось загрузить документ после двух попыток. Обновите страницу или попробуйте другую сеть.');
  }
 }
}
export async function submitSharedReview(token:string,content:DocumentContent,decision:'changes_requested'|'approved',comment:string,version:number){return request('/rest/v1/rpc/submit_shared_review',{method:'POST',body:JSON.stringify({p_token:token,p_content:content,p_decision:decision,p_comment:comment,p_expected_version:version})},undefined,30000);}
export async function createEmployeeInvite(workspaceId:string,email:string,role:'admin'|'editor'|'viewer'){return rpc<string>('create_workspace_invite',{p_workspace_id:workspaceId,p_email:email,p_role:role});}
export async function acceptEmployeeInvite(token:string){return rpc<string>('accept_workspace_invite',{p_token:token});}
export async function listEmployeeInvites(workspaceId:string):Promise<any[]>{return authed('/rest/v1/workspace_invitations?select=id,email,role,expires_at,accepted_at,revoked_at&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&order=created_at.desc');}
export async function listWorkspaceMembers(workspaceId:string):Promise<Member[]>{return authed('/rest/v1/workspace_members?select=user_id,role,created_at,profiles!workspace_members_profile_fkey(full_name,email)&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&order=created_at.asc');}
export async function listReviews(documentId:string):Promise<Review[]>{return authed('/rest/v1/document_reviews?select=id,document_id,decision,version,comment,created_at&document_id=eq.'+encodeURIComponent(documentId)+'&order=created_at.desc');}
export async function acquireSharedDocumentLock(token:string){return request('/rest/v1/rpc/acquire_shared_document_lock',{method:'POST',body:JSON.stringify({p_token:token})}) as Promise<boolean>;}
export async function releaseSharedDocumentLock(token:string){return request('/rest/v1/rpc/release_shared_document_lock',{method:'POST',body:JSON.stringify({p_token:token})}) as Promise<boolean>;}

export type EmployeeRole='admin'|'editor'|'viewer';
export async function manageEmployee(workspaceId:string,userId:string,role:EmployeeRole|null){return rpc<void>('manage_workspace_member',{p_workspace_id:workspaceId,p_user_id:userId,p_role:role});}
export async function revokeEmployeeInvite(workspaceId:string,inviteId:string){return rpc<void>('revoke_workspace_invite',{p_workspace_id:workspaceId,p_invite_id:inviteId});}
export async function lookupInn(inn:string):Promise<{matches:import('./inn').InnMatch[];source:string}>{
 return authed('/functions/v1/inn-lookup',{method:'POST',body:JSON.stringify({inn})});
}
