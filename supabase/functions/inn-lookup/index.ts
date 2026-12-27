// @ts-nocheck -- Deno Edge Function, independent from Next.js
const allowedOrigin=Deno.env.get('DOGOVOR_SITE_ORIGIN')||'https://egikalovskijibrahim-sys.github.io';
const cors=(req:Request)=>({'Access-Control-Allow-Origin':req.headers.get('origin')===allowedOrigin?allowedOrigin:'null','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type','Vary':'Origin','Content-Type':'application/json','Cache-Control':'no-store'});
function validInn(s:string){const a=[...s].map(Number);const calc=(w:number[])=>w.reduce((n,v,i)=>n+v*a[i],0)%11%10;return /^\d{10}$/.test(s)?a[9]===calc([2,4,10,3,5,9,4,6,8]):/^\d{12}$/.test(s)&&a[10]===calc([7,2,4,10,3,5,9,4,6,8])&&a[11]===calc([3,7,2,4,10,3,5,9,4,6,8]);}
Deno.serve(async(req:Request)=>{
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors(req)});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors(req)});
 if(req.method!=='POST')return reply({error:'Требуется POST.'},405);
 if(req.headers.get('origin')&&req.headers.get('origin')!==allowedOrigin)return reply({error:'Недопустимый источник.'},403);
 const authorization=req.headers.get('Authorization')||'';
 if(!authorization.startsWith('Bearer '))return reply({error:'Сначала войдите в аккаунт.'},401);
 try{
  const base=Deno.env.get('SUPABASE_URL')!;
  const anon=Deno.env.get('SUPABASE_ANON_KEY')!;
  const u=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,Authorization:authorization},signal:AbortSignal.timeout(8000)});
  if(!u.ok)return reply({error:'Сначала войдите в аккаунт.'},401);
  const user=await u.json();
  if(!user.id||!user.email_confirmed_at)return reply({error:'Подтвердите email.'},403);
  const body=await req.json().catch(()=>null),inn=typeof body?.inn==='string'?body.inn.trim():'';
  if(!validInn(inn))return reply({error:'Некорректный ИНН.'},400);
  const token=Deno.env.get('DADATA_API_KEY');
  if(!token)return reply({error:'Внешний справочник пока не подключён. Введите реквизиты вручную либо выберите сохранённую карточку.'},503);
  const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!service)return reply({error:'Справочник временно недоступен.'},503);
  const quota=await fetch(base+'/rest/v1/rpc/consume_inn_lookup_quota',{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify({p_user:user.id}),signal:AbortSignal.timeout(8000)});
  if(!quota.ok)return reply({error:'Справочник временно недоступен.'},503);
  if(await quota.json()!==true)return reply({error:'Дневной лимит поиска исчерпан. Заполните реквизиты вручную.'},429);
  const response=await fetch('https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party',{method:'POST',headers:{Authorization:'Token '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({query:inn,branch_type:'MAIN',count:5}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)return reply({error:'Внешний справочник временно недоступен.'},503);
  const raw=await response.json();
  const matches=(Array.isArray(raw.suggestions)?raw.suggestions:[]).filter((s:any)=>s?.data?.inn===inn&&['LEGAL','INDIVIDUAL'].includes(s.data.type)).map((s:any)=>{
   const d=s.data;return {inn:d.inn,party:d.name?.full_with_opf||s.value||'',kpp:d.kpp||'',ogrn:d.ogrn||'',address:d.address?.unrestricted_value||d.address?.value||'',representative:d.management?.name?[d.management.post,d.management.name].filter(Boolean).join(' '):'',status:d.type==='LEGAL'?'Юридическое лицо':'Индивидуальный предприниматель',registryStatus:d.state?.status||''};
  }).filter((s:any)=>s.party);
  return reply({matches,source:'DaData'});
 }catch{return reply({error:'Не удалось выполнить поиск. Введите данные вручную или повторите позже.'},503);}
});
