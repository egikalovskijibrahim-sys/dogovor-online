export type CloudSession={access_token:string;refresh_token:string;expires_at?:number;user?:{id:string;email?:string}};
export type CloudDocument={id:string;workspace_id:string;created_by:string;template_slug:string;title:string;content:any;status:string;version:number;updated_at:string;created_at:string};
export type CloudCounterparty={id:string;workspace_id:string;created_by:string;name:string;inn?:string|null;details:Record<string,any>;updated_at:string};
const SESSION_KEY='dogovor-online-cloud-session-v1';
export const cloudConfigured=!!(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const base=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').replace(/\/+$/,'');
const anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'';
export function readSession():CloudSession|null{if(typeof window==='undefined')return null;try{const raw=localStorage.getItem(SESSION_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
function writeSession(s:CloudSession|null){if(typeof window==='undefined')return;if(s)localStorage.setItem(SESSION_KEY,JSON.stringify(s));else localStorage.removeItem(SESSION_KEY);}
async function request(path:string,options:RequestInit={},token?:string){
 if(!cloudConfigured)throw new Error('Облачный кабинет пока не подключён: отсутствуют настройки Supabase.');
 const headers=new Headers(options.headers);headers.set('apikey',anon);headers.set('Content-Type','application/json');headers.set('Accept','application/json');if(token)headers.set('Authorization','Bearer '+token);else headers.set('Authorization','Bearer '+anon);
 const response=await fetch(base+path,{...options,headers});
 const raw=await response.text();let data:any=null;try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
 if(!response.ok)throw new Error(data?.msg||data?.message||data?.error_description||data?.hint||'Ошибка облачного сервиса ('+response.status+').');
 return data;
}
export async function signIn(email:string,password:string){const data=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});writeSession(data);return data as CloudSession;}
export async function signUp(email:string,password:string,fullName:string){const redirect=typeof window!=='undefined'?new URL('./',window.location.href).toString():'';const data=await request('/auth/v1/signup'+(redirect?'?redirect_to='+encodeURIComponent(redirect):''),{method:'POST',body:JSON.stringify({email,password,data:{full_name:fullName}})});if(data?.access_token)writeSession(data);return data;}
export async function signOut(){const s=readSession();if(s)try{await request('/auth/v1/logout',{method:'POST'},s.access_token);}finally{writeSession(null);}}
export async function currentUser(){const s=readSession();if(!s?.access_token)return null;try{return await request('/auth/v1/user',{method:'GET'},s.access_token);}catch{writeSession(null);return null;}}
export async function rpc<T=any>(name:string,args:Record<string,any>={}){const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');return await request('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(args)},s.access_token) as T;}
export async function ensureWorkspace(name='Мой кабинет'){return await rpc<string>('create_my_workspace',{p_name:name});}
export async function listWorkspaces(){const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');return await request('/rest/v1/workspaces?select=id,name,owner_id,created_at&order=created_at.asc',{method:'GET'},s.access_token) as any[];}
export async function listDocuments(workspaceId:string){const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');return await request('/rest/v1/documents?select=*&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&order=updated_at.desc',{method:'GET'},s.access_token) as CloudDocument[];}
export async function saveDocument(workspaceId:string,doc:{template_slug:string;title:string;content:any;id?:string}){
 const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');
 const body={workspace_id:workspaceId,created_by:s.user?.id,template_slug:doc.template_slug,title:doc.title,content:doc.content,status:'draft',updated_at:new Date().toISOString()};
 if(doc.id)return await request('/rest/v1/documents?id=eq.'+encodeURIComponent(doc.id),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({title:body.title,content:body.content,status:'draft',updated_at:body.updated_at})},s.access_token);
 return await request('/rest/v1/documents',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(body)},s.access_token);
}
export async function deleteDocument(id:string){const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');return await request('/rest/v1/documents?id=eq.'+encodeURIComponent(id),{method:'DELETE'},s.access_token);}
export async function listCounterparties(workspaceId:string){const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');return await request('/rest/v1/counterparties?select=*&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&order=name.asc',{method:'GET'},s.access_token) as CloudCounterparty[];}
export async function saveCounterparty(workspaceId:string,c:{name:string;inn?:string;details:Record<string,any>}){const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');return await request('/rest/v1/counterparties?on_conflict=workspace_id,name',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({workspace_id:workspaceId,created_by:s.user?.id,name:c.name,inn:c.inn||null,details:c.details,updated_at:new Date().toISOString()})},s.access_token);}
export async function createShare(documentId:string,mode:'fields'|'full'){return await rpc<string>('create_document_share',{p_document_id:documentId,p_mode:mode});}
export async function getSharedDocument(token:string){return await request('/rest/v1/rpc/get_shared_document',{method:'POST',body:JSON.stringify({p_token:token})}) as any;}
export async function submitSharedReview(token:string,content:any,decision:'changes_requested'|'approved',comment=''){return await request('/rest/v1/rpc/submit_shared_review',{method:'POST',body:JSON.stringify({p_token:token,p_content:content,p_decision:decision,p_comment:comment})}) as any;}

export async function createEmployeeInvite(workspaceId:string,email:string,role:'admin'|'editor'|'viewer'){return await rpc<string>('create_workspace_invite',{p_workspace_id:workspaceId,p_email:email,p_role:role});}
export async function acceptEmployeeInvite(token:string){return await rpc<string>('accept_workspace_invite',{p_token:token});}
export async function listEmployeeInvites(workspaceId:string){const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');return await request('/rest/v1/workspace_invitations?select=id,email,role,expires_at,accepted_at&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&order=created_at.desc',{method:'GET'},s.access_token) as any[];}

export async function listWorkspaceMembers(workspaceId:string){const s=readSession();if(!s?.access_token)throw new Error('Сначала войдите в аккаунт.');return await request('/rest/v1/workspace_members?select=user_id,role,created_at,profiles!workspace_members_profile_fkey(full_name,email)&workspace_id=eq.'+encodeURIComponent(workspaceId)+'&order=created_at.asc',{method:'GET'},s.access_token) as any[];}

export async function acquireSharedDocumentLock(token:string){return await request('/rest/v1/rpc/acquire_shared_document_lock',{method:'POST',body:JSON.stringify({p_token:token})}) as boolean;}
export async function releaseSharedDocumentLock(token:string){return await request('/rest/v1/rpc/release_shared_document_lock',{method:'POST',body:JSON.stringify({p_token:token})}) as boolean;}
