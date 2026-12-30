// Only the project-wide deadline is stored, never email addresses or credentials.
export const PROJECT_MAIL_COOLDOWN_KEY='dogovor-online-project-mail-cooldown-v1';

export function readProjectMailDeadline(now=Date.now()):number{
 try{
  const raw=window.localStorage.getItem(PROJECT_MAIL_COOLDOWN_KEY);
  const deadline=Number(raw);
  return Number.isSafeInteger(deadline)&&deadline>now?deadline:0;
 }catch{return 0;}
}

export function rememberProjectMailDeadline(deadline:number,now=Date.now()):number{
 const previous=readProjectMailDeadline(now);
 const next=Number.isSafeInteger(deadline)&&deadline>now?Math.max(previous,deadline):previous;
 if(next)try{window.localStorage.setItem(PROJECT_MAIL_COOLDOWN_KEY,String(next));}catch{/* In-memory timer still works. */}
 return next;
}
