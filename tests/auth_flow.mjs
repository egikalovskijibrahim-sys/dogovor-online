// Client auth regression with synthetic credentials, mocked fetch, no network.
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_SUPABASE_URL='https://auth-qa.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='qa-public';
const path='/dogovor-online/account/';
const location={pathname:path,origin:'https://example.invalid',search:'',hash:''};
const values=new Map();
const sessionStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
globalThis.window={location,sessionStorage,history:{replaceState(){location.hash='';}}};
let expectRequest;
globalThis.fetch=async (url,options)=>{assert.ok(expectRequest,'Unexpected network request');return expectRequest(new URL(url),options);};
const ok=(value)=>new Response(JSON.stringify(value),{status:200,'headers':{'content-type':'application/json'}});
const user={id:'qa-user',email:'qa@example.invalid'};
const {requestPasswordReset,consumeAuthRedirect,finishPasswordReset,readSession,signUp,signIn,resendConfirmation,emailRetryAfterSeconds,isProjectEmailLimit,EMAIL_RESEND_DELAY_SECONDS}=await import('../lib/cloud.ts');
expectRequest=(url,opts)=>{assert.equal(url.pathname,'/auth/v1/recover');assert.equal(url.searchParams.get('redirect_to'),'https://example.invalid'+path);assert.deepEqual(JSON.parse(opts.body),{email:user.email});assert.equal(opts.method,'POST');return ok({});};
await requestPasswordReset(' '+user.email+' ');
await assert.rejects(requestPasswordReset('invalid'),/корректный email/);
expectRequest=(url,opts)=>{assert.equal(url.pathname,'/auth/v1/signup');return new Response(JSON.stringify({error_code:'email_address_not_authorized',msg:'Email address not authorized'}),{status:403});};
await assert.rejects(signUp(user.email,'synthetic-pass','QA'),/Почтовый сервис/);
assert.equal(readSession(),null);
for(const [message,headers,expected] of [
 ['For security purposes, you can only request this after 29 seconds.',{},29],
 ['Rate limit exceeded',{'Retry-After':'120'},120],
 ['Rate limit exceeded',{},EMAIL_RESEND_DELAY_SECONDS],
]){
 expectRequest=(url,opts)=>{assert.equal(url.pathname,'/auth/v1/resend');assert.deepEqual(JSON.parse(opts.body),{type:'signup',email:user.email});return new Response(JSON.stringify({error_code:'over_email_send_rate_limit',msg:message}),{status:429,headers});};
 await assert.rejects(resendConfirmation(user.email),error=>emailRetryAfterSeconds(error)===expected&&/таймера/.test(error.message));
}
expectRequest=()=>new Response(JSON.stringify({error_code:'over_email_send_rate_limit',msg:'email rate limit exceeded'}),{status:429});
await assert.rejects(resendConfirmation(user.email),error=>isProjectEmailLimit(error)&&emailRetryAfterSeconds(error)===3600&&/Общий лимит/.test(error.message));
location.hash='#type=recovery&access_token=test-recovery-access&refresh_token=test-recovery-refresh';
expectRequest=(url,opts)=>{assert.equal(url.pathname,'/auth/v1/user');assert.equal(opts.headers.get('Authorization'),'Bearer test-recovery-access');return ok(user);};
const recovery=await consumeAuthRedirect();
assert.equal(recovery.kind,'recovery');
assert.equal(recovery.email,user.email);
assert.equal(location.hash,'');
assert.equal(readSession(),null,'A recovery token must not establish a persisted login');
const calls=[];
expectRequest=(url,opts)=>{calls.push(url.pathname);assert.equal(opts.headers.get('Authorization'),'Bearer test-recovery-access');if(url.pathname.endsWith('/user')){assert.equal(opts.method,'PUT');assert.deepEqual(JSON.parse(opts.body),{password:'new-synthetic-password'});}else{assert.equal(url.searchParams.get('scope'),'local');}return ok(user);};
await assert.rejects(finishPasswordReset(recovery,'short'),/не менее 8/);
await finishPasswordReset(recovery,'new-synthetic-password');
assert.deepEqual(calls,['/auth/v1/user','/auth/v1/logout']);
assert.equal(readSession(),null);
location.hash='#type=signup&access_token=test-signup-access&refresh_token=test-signup-refresh';
expectRequest=(url,opts)=>{assert.equal(opts.headers.get('Authorization'),'Bearer test-signup-access');return ok(user);};
assert.deepEqual(await consumeAuthRedirect(),{kind:'confirmed'});
assert.equal(readSession().user.email,user.email);
location.hash='#error=access_denied&error_description=expired';
await assert.rejects(consumeAuthRedirect(),/истекла/);
assert.equal(location.hash,'');
expectRequest=(url,opts)=>{assert.equal(url.pathname,'/auth/v1/token');assert.equal(url.searchParams.get('grant_type'),'password');return ok({access_token:'test-login',refresh_token:'test-login-refresh',user});};
await signIn(user.email,'new-synthetic-password');
assert.equal(readSession().access_token,'test-login');
console.log('PASS: recovery, guarded session, reset, confirmation, login, SMTP error mapping');
