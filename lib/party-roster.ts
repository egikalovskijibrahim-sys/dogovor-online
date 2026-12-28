import type {Template,Values} from './templates';

export const cooperationSlugs=['partnerstvo','dogovor-sovmestnoy-deyatelnosti','dogovor-sotrudnichestva'];
export const isCooperation=(t:Template)=>cooperationSlugs.includes(t.slug);
export const canExpandParties=(t:Template)=>isCooperation(t)||t.slug==='dogovor-arendy-kvartiry';
/** Keep existing party1/party2 IDs for all saved drafts. Only active
 * participants enter the introduction, attachments and signature blocks. */
export function partyRoster(t:Template,values:Values){
 const count=Number(values.party_count);
 const size=isCooperation(t)&&Number.isInteger(count)&&count>=2&&count<=10?count:
  t.slug==='dogovor-arendy-kvartiry'&&count===3?3:2;
 return Array.from({length:size},(_,i)=>({
  side:i+1,
  label:isCooperation(t)&&i>=2?'Участник '+(i+1):
   t.slug==='dogovor-arendy-kvartiry'&&size===3&&i>=1?'Наниматель '+i:t.parties[i]
 }));
}
