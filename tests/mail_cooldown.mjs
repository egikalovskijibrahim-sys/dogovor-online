import assert from 'node:assert/strict';
import {PROJECT_MAIL_COOLDOWN_KEY as key,readProjectMailDeadline as read,rememberProjectMailDeadline as remember} from '../lib/mail-cooldown.ts';
const data=new Map(),now=1000000;
globalThis.window={localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}};
assert.equal(read(now),0);
assert.equal(remember(now+3600000,now),now+3600000);
assert.equal(data.get(key),String(now+3600000));
assert.equal(data.size,1);
assert.equal(read(now+1000),now+3600000);
assert.equal(remember(now+60000,now),now+3600000,'must not shorten existing project limit');
assert.equal(read(now+3600000),0,'expires at exact deadline');
for(const invalid of ['not-a-number','Infinity','12.5','-123','9007199254740992']){
 data.set(key,invalid);assert.equal(read(now),0);
}
assert.equal(remember(NaN,now),0);
Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage disabled');}});
assert.equal(read(now),0);
assert.equal(remember(now+3600000,now),now+3600000,'in-memory fallback');
delete globalThis.window;
assert.equal(read(now),0,'safe outside browser');
console.log('PASS: project mail deadline, expiry, monotonic extension, malformed values and unavailable storage');
