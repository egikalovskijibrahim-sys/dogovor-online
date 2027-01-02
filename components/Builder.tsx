'use client';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import Link from 'next/link';
import CounterpartyBook from '@/components/CounterpartyBook';
import InnLookup from '@/components/InnLookup';
import {ArrowRight,Check,Download,FileText,LockKeyhole,RotateCcw,AlertCircle,Eye,LoaderCircle,ChevronDown} from 'lucide-react';
import {basics,partyFields,catalogTemplates as templates,type Field,type Template,type Values,type Clause,type DocumentContent} from '@/lib/templates';
import {fieldRef,choiceRef,activeEditorChoices,type EditorChoice} from '@/lib/service-editor';
import {contractModel} from '@/lib/contract-models';
import {paymentTimingWarning} from '@/lib/functional-scenarios';
import {questionContext,editorQuestionTitle,editorOptionLabel,exampleClause} from '@/lib/question-editor-copy';
import {vehicleTaxTotals} from '@/lib/vehicle-calculations';
import {loanBasis as resolveLoanBasis,loanRateId,loanInterestTotals,loanRateWords} from '@/lib/loan-calculations';
import {readRows,validTable,documentTable,rowAmount} from '@/lib/document-tables';
import DocumentExtras from '@/components/DocumentExtras';
import {generatedAttachments} from '@/lib/generated-attachments';
import {currentUser,readSession} from '@/lib/cloud';
import {localDataKey,localDocumentEntries,isLegacyCloudDocument,replaceLocalDocumentEntries} from '@/lib/local-data';
import {partyRoster,isCooperation,canExpandParties} from '@/lib/party-roster';
import {primaryPartyStatuses,partyQuestionOrder,statusOptionText} from '@/lib/party-journeys';
type Choice=EditorChoice;
const OMIT='Не включать условие';
const CUSTOM='Свой вариант';
const tokenPattern=/\[\[(field|choice):([\w-]+)\]\]/g;
const fieldPattern=/\[\[field:([\w-]+)\]\]/g;
const choicePattern=/\[\[choice:([\w-]+)\]\]/g;
const dateText=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split('-').reverse().join('.'):v;
const uniqueFields=(fs:Field[])=>Array.from(new Map(fs.map(f=>[f.id,f])).values());
const blank=(v?:string)=>!v?.trim();
const fieldDone=(field:Field,value?:string)=>{
 if(field.table)return validTable(value,field.table);
 if(blank(value))return false;
 if(field.type==='select'&&field.options&&!field.options.includes(value!))return false;
 if(field.numeric){const raw=value!.replace(/\s/g,'').replace(',','.').replace(field.id==='rate'?/%$/:/$^/,'');if(!/^\d+(?:\.\d+)?$/.test(raw))return false;const n=Number(raw);return Number.isFinite(n)&&n>=(field.numeric.min??0)&&n<=(field.numeric.max??Number.MAX_SAFE_INTEGER)&&(!field.numeric.integer||Number.isInteger(n));}
 return true;
};
const optionList=(q:Choice)=>Array.from(new Set([...(q.omit&&q.omitFirst?[OMIT]:[]),...q.options,...(q.omit&&!q.omitFirst?[OMIT]:[]),...(q.custom!==false?[CUSTOM]:[])]));
const done=(q:Choice,answers:Values,custom:Values)=>optionList(q).includes(answers[q.id])&&(answers[q.id]!==CUSTOM||!blank(custom[q.id]));
const statuses=['Физическое лицо','Индивидуальный предприниматель','Юридическое лицо'];
const isMoneyLoan=(t:Template)=>['zaim','procentny-zaim','besprocentny-zaim'].includes(t.slug);
function partyStatusField(t:Template,side:number,label:string,selected?:string,multiple=false):Field {
 let options=[...statuses];
 if(['dogovor-hraneniya','hranenie','dogovor-hraneniya-platnogo'].includes(t.slug))options=['Юридическое лицо','Индивидуальный предприниматель','Физическое лицо'];
 else if(isMoneyLoan(t)&&side===1)options=[...statuses,'Учредитель организации'];
 else if(t.slug==='franshiza')options=['Индивидуальный предприниматель','Юридическое лицо'];
 else if(['obuchenie','repetitorstvo'].includes(t.slug)&&side===2)options=[...statuses,'Самозанятый'];
 else if(t.slug==='razdel-imushchestva')options=['Физическое лицо'];
 else if(/трудов/i.test(t.title)&&side===2)options=['Физическое лицо','Иностранный гражданин'];
 else if(t.slug==='dogovor-arendy-kvartiry')options=label.startsWith('Наниматель ')?['Физическое лицо','Иностранный гражданин']:[...statuses,side===1?'Самозанятый':'Иностранный гражданин'];
 else if(side===2&&(t.category==='Услуги и работы'||t.category==='Интеллектуальные права'||/услуг|работ|подряд/i.test(t.title)))options=[...statuses,'Самозанятый','Иностранный гражданин'];
 return {id:'status'+side,label:'Статус: '+label,type:'select',options:multiple&&t.slug==='dogovor-arendy-kvartiry'&&side>=2?options:primaryPartyStatuses(t,side,options,selected),required:true};
}
function partyDetailFields(t:Template,side:number,status:string):Field[]{
 const original=partyFields(t).filter(f=>f.id.endsWith(String(side))&&f.id!=='party'+side&&f.id!=='requisites'+side);
 const isCompany=status==='Юридическое лицо';
 const isIP=status==='Индивидуальный предприниматель';
 const f=(id:string,label:string,placeholder:string,required=false):Field=>({id:id+side,label,placeholder,type:'text',required});
 const details:Field[]=[];
 const vehicleSale=['kuplya-prodazha-avto','darenie-avtomobilya'].includes(t.slug);
 if(!status)return [];
 if(status==='Иной правовой статус')return [f('other_status','Правовой статус участника','Укажите вид субъекта или статус',true),f('other_authority','Основание действий и полномочия','Наименование документа, должность или полномочия',true),f('address','Адрес участника','Полный адрес')];
 if(isCompany)details.push(f('representative','Представитель организации','ФИО представителя',true),f('authority','Основание полномочий','Устав или доверенность',true));
 if(isCompany||isIP){
  if(isCompany&&!original.some(x=>x.id==='kpp'+side))details.push(f('kpp','КПП','9 цифр'));
  if(!original.some(x=>x.id==='inn'+side))details.push(f('inn','ИНН','10 или 12 цифр',vehicleSale));
  if(!original.some(x=>x.id==='ogrn'+side))details.push(f('ogrn',isIP?'ОГРНИП':'ОГРН','Регистрационный номер',vehicleSale));
 }
 if(status==='Самозанятый'&&t.slug==='dogovor-arendy-kvartiry'&&!original.some(x=>x.id==='inn'+side))details.push(f('inn','ИНН','12 цифр'));
 if(status==='Иностранный гражданин'){details.push(f('citizenship','Гражданство','Государство',true),f('identity_document','Документ, удостоверяющий личность','Вид, номер и кем выдан',true),f('residence_basis','Основание пребывания или работы (если применимо)','Сведения о документе'));}
 if(!isCompany&&!(status==='Иностранный гражданин'&&t.slug==='dogovor-arendy-kvartiry')){
  if(vehicleSale)details.push(f('passport','Серия и номер паспорта','Серия и номер',true),f('passport_issuer','Кем выдан паспорт','Орган выдачи',true),{id:'passport_date'+side,label:'Дата выдачи паспорта',type:'date',required:true});
  else details.push(f('passport','Паспортные данные','Серия, номер, дата и кем выдан',isMoneyLoan(t)));
  if(status==='Учредитель организации')details.push(f('founder_company','Организация, участником которой является займодавец','Наименование и ИНН организации',true));
 }
 if(!original.some(x=>x.id==='address'+side))details.push(f('address',isCompany?'Адрес организации':'Адрес регистрации','Полный адрес',vehicleSale));
 return uniqueFields([...details,...original.filter(x=>!['inn','ogrn','bank','bik','account'].some(k=>x.id===k+side)||isCompany||isIP||(status==='Самозанятый'&&x.id==='inn'+side)||kBank(x.id))]);
}
function kBank(id:string){return /^(bank|bik|account)/.test(id);}
const partyDescription=(status:string,name:string,rep:string,auth:string)=>status==='Юридическое лицо'?name+' в лице '+rep+', действующего на основании '+auth:status==='Индивидуальный предприниматель'?'Индивидуальный предприниматель '+name:status==='Учредитель организации'?name+' (учредитель организации)':status==='Самозанятый'?name+' (самозанятый)':status==='Иностранный гражданин'?name+' (иностранный гражданин)':name;

function TableField({field,value,error,onChange}:{field:Field;value:string;error:boolean;onChange:(value:string)=>void}){
 const config=field.table!,rows=readRows(value,config);
 const edit=(i:number,j:number,v:string)=>onChange(JSON.stringify(rows.map((r,k)=>k===i?r.map((old,l)=>l===j?v:old):r)));
 const result=documentTable(field,value);
 return <div id={field.id} className={'contract-table-editor '+(error?'invalid':'')} aria-label={field.label}>
  <strong>{config.title}</strong><div className="contract-table-scroll"><table><thead><tr><th>№</th>{config.columns.map((c,i)=><th key={i}>{c.label}</th>)}{config.calculate&&<th>Сумма, ₽</th>}<th aria-label="Действия"/></tr></thead><tbody>{rows.map((row,i)=><tr key={i}><td>{i+1}</td>{row.map((v,j)=><td key={j}><input id={field.id+'-'+i+'-'+j} aria-label={config.columns[j].label+' — строка '+(i+1)} value={v} inputMode={config.columns[j].numeric?'decimal':'text'} placeholder={config.columns[j].label} maxLength={120} onChange={e=>edit(i,j,e.target.value)}/></td>)}{config.calculate&&<td>{rowAmount(row,config)?.toFixed(2)??'—'}</td>}<td><button type="button" className="quiet-btn" aria-label={'Удалить строку '+(i+1)} disabled={rows.length===1} onClick={()=>onChange(JSON.stringify(rows.filter((_,j)=>j!==i)))}>×</button></td></tr>)}</tbody></table></div>
  <div className="contract-table-footer"><button type="button" className="button outline button-small" disabled={rows.length>=25} onClick={()=>onChange(JSON.stringify([...rows,config.columns.map(()=> '')]))}>Добавить строку</button>{config.calculate&&<b>Итого: {result.total==='________'?'—':result.total+' ₽'}</b>}</div>{error&&<small className="field-error">Заполните все ячейки таблицы корректными значениями.</small>}
 </div>;
}
function SearchableSelect({field,value,onChange,disabled=false}:{field:Field;value:string;onChange:(value:string)=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState('');
 const root=useRef<HTMLDivElement>(null),search=useRef<HTMLInputElement>(null);
 const options=field.options||[];
 const filtered=useMemo(()=>options.filter(option=>option.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'))),[options,query]);
 useEffect(()=>{
  if(!open)return;
  const close=(event:MouseEvent)=>{if(root.current&&!root.current.contains(event.target as Node))setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);setQuery('');}};
  document.addEventListener('mousedown',close);document.addEventListener('keydown',escape);search.current?.focus();
  return()=>{document.removeEventListener('mousedown',close);document.removeEventListener('keydown',escape);};
 },[open]);
 const choose=(option:string)=>{onChange(option);setOpen(false);setQuery('');};
 return <div className={'contract-search-select '+(open?'is-open':'')} ref={root}>
  <button type="button" className="contract-search-select-trigger" aria-haspopup="listbox" aria-expanded={open} aria-label={field.label} disabled={disabled} onClick={()=>setOpen(v=>!v)}>
   <span className={value?'':'placeholder'}>{value||'Выбрать: '+field.label}</span><ChevronDown size={16}/>
  </button>
  {open&&<div className="contract-search-select-menu">
   <div className="contract-search-select-search"><input ref={search} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Начните вводить для поиска…" aria-label={'Поиск: '+field.label}/></div>
   <div className="contract-search-select-list" role="listbox" aria-label={field.label}>
    {filtered.length?filtered.map(option=><button type="button" role="option" aria-selected={option===value} className={'contract-search-select-option '+(option===value?'selected':'')} key={option} onClick={()=>choose(option)}><span>{option}</span>{option===value&&<Check size={16}/>}</button>):<p className="contract-search-select-empty">Ничего не найдено</p>}
   </div>
   <div className="contract-search-select-footer">{filtered.length} из {options.length} вариантов</div>
  </div>}
 </div>;
}
function InlineField({field,value,error,onChange,readOnly=false}:{field:Field;value:string;error:boolean;onChange:(value:string)=>void;readOnly?:boolean}){
 if(field.table)return <TableField field={field} value={value} error={error} onChange={onChange}/>;
 const props={id:field.id,'aria-label':field.label,'aria-invalid':error,value,disabled:readOnly,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>onChange(e.target.value)};
 return <span className={'contract-field '+(field.type==='textarea'?'contract-field-long ':'')+(error?'invalid ':'')+(value?'filled':'')}>
  {field.type==='textarea'?<textarea {...props} rows={Math.max(2,Math.min(6,Math.ceil(value.length/65)))} placeholder={field.placeholder||field.label} maxLength={3000}/>:field.type==='select'?(field.options?.length||0)>=8?<SearchableSelect field={field} value={value} onChange={onChange} disabled={readOnly}/>:<select {...props}><option value="">Выбрать: {field.label}</option>{field.options?.map(o=><option key={o}>{o}</option>)}</select>:<input {...props} type={field.type==='date'?'date':'text'} lang={field.type==='date'?'ru-RU':undefined} placeholder={field.placeholder||field.label} inputMode={field.numeric?(field.numeric.integer?'numeric':'decimal'):undefined} maxLength={500} title={value||field.placeholder||field.label} style={field.type==='date'?undefined:{width:Math.min(60,Math.max(8,Math.ceil((value||field.placeholder||field.label).length*1.13)+3))+'ch'}}/>}
  {error&&<span className="field-error">{field.numeric?"Введите корректное число":"Заполните поле"}</span>}
 </span>;
}

export default function Builder({template:t}:{template:Template}){
 const model=useMemo(()=>contractModel(t),[t]);
 const loanDefaults:Values=['zaim','procentny-zaim','besprocentny-zaim'].includes(t.slug)?{loan_claim_unit:'календарных дней'}:{};
 const isLegalServices=t.slug==='yuridicheskie-uslugi';
 const legalDefaults:Values=isLegalServices?{status1:'Физическое лицо',status2:'Физическое лицо',legal_authority_duration:'1 год',legal_term_days:'30',legal_term_unit:'календарных дней',legal_payment_balance_days:'5',legal_payment_balance_unit:'календарных дней',legal_payment_after_days:'5',legal_payment_after_unit:'календарных дней',legal_accept_days:'5',legal_accept_unit:'календарных дней',legal_silence_days:'5',legal_silence_unit:'календарных дней',final_delay_performer_grace_days:'10',final_delay_performer_grace_unit:'календарных дней',final_delay_performer_percent:'0,1',final_delay_performer_cap:'20',final_delay_customer_grace_days:'5',final_delay_customer_grace_unit:'календарных дней',final_delay_customer_percent:'0,5',final_delay_customer_cap:'20',legal_fix_days:'15',legal_fix_unit:'календарных дней',legal_refund_days:'10',legal_refund_unit:'календарных дней',legal_remedy_select_days:'5',legal_remedy_select_unit:'календарных дней',legal_end_pay_days:'30',legal_end_pay_unit:'календарных дней',legal_end_info_days:'10',legal_end_info_unit:'календарных дней',legal_end_service_days:'30',legal_end_service_unit:'календарных дней',legal_claim_days:'10',legal_claim_unit:'рабочих дней',legal_originals_days:'7',legal_originals_unit:'рабочих дней'}:{};
 const defaultValues=():Values=>t.slug==='kuplya-prodazha-avto'?{status1:'Физическое лицо',status2:'Физическое лицо'}:{...loanDefaults,...legalDefaults};
 const defaultAnswers=():Values=>isLegalServices?Object.fromEntries(model.choices.filter(q=>!q.advanced&&q.primaryOptions?.length).map(q=>[q.id,q.primaryOptions![0]])):{};
 const [values,setValues]=useState<Values>(defaultValues),[answers,setAnswers]=useState<Values>(defaultAnswers),[custom,setCustom]=useState<Values>({});
 const [ready,setReady]=useState(false),[errors,setErrors]=useState<string[]>([]),[hints,setHints]=useState(true),[compact,setCompact]=useState(false),[expanded,setExpanded]=useState<string[]>([]),[preview,setPreview]=useState(false),[printPending,setPrintPending]=useState(false),[message,setMessage]=useState(''),[busy,setBusy]=useState<'pdf'|'docx'|null>(null),[reset,setReset]=useState(false),[conditionsOnly,setConditionsOnly]=useState(false);
 const [lightPaper,setLightPaper]=useState(true);
 const [openGuides,setOpenGuides]=useState<string[]>([]);
 useEffect(()=>{try{setLightPaper(localStorage.getItem('dogovor-paper-theme-v1')!=='site');}catch{}},[]);
 function togglePaper(){const next=!lightPaper;setLightPaper(next);try{localStorage.setItem('dogovor-paper-theme-v1',next?'light':'site');}catch{}}
 const savedId=useRef<string|null>(null),paperRef=useRef<HTMLElement>(null);
 const [storageUserId,setStorageUserId]=useState<string|null>(null),[storageReady,setStorageReady]=useState(false);
 const docsKey=localDataKey('dogovor-online-documents-v1',storageUserId);
 const draftKey=localDataKey('dogovor-online-draft-'+t.slug,storageUserId);
 useEffect(()=>{let alive=true;void currentUser().then(u=>{if(alive){setStorageUserId(u?.id||null);setStorageReady(true);}}).catch(()=>{if(alive){const session=readSession();if(session&&!session.user?.id){setMessage('Не удалось подтвердить аккаунт. Обновите страницу или войдите заново.');return;}setStorageUserId(session?.user?.id||null);setStorageReady(true);setMessage('Сервер недоступен. Работа с локальным черновиком.');}});return()=>{alive=false;};},[]);
 const isService=t.slug==='okazanie-uslug';
 const isVehicleSale=t.slug==='kuplya-prodazha-avto';
 const unilateral=['raspiska-dolga','doverennost-predstavitelstvo','pretenziya-kachestvo-uslug','pretenziya-vozvrat-deneg'].includes(t.slug);
 const isForm=['Приложения и акты','Претензии и расторжение','Доверенности и расписки'].includes(t.category);
 const numberedContract=!unilateral&&!isForm;
 const related=useMemo(()=>{const same=templates.filter(x=>x.slug!==t.slug&&x.category===t.category);const preferred=isService?templates.find(x=>x.slug==='akt-uslug'):undefined;return [...(preferred?[preferred]:[]),...same.filter(x=>x.slug!==preferred?.slug)].slice(0,3);},[t,isService]);
 useEffect(()=>{
  if(!storageReady)return;
  try{
   const docId=new URLSearchParams(window.location.search).get('document');
   // A normal visit starts with a fresh constructor. Saved documents are restored only
   // when the user explicitly opens one through ?document=<id>.
   let raw:string|null=null;
   // Recover an older vehicle-sale draft before the autosave effect can replace it.
   // Current-schema drafts still require an explicit document link, as intended.
   const cachedDraftRaw=localStorage.getItem(draftKey);
   if(!docId&&isVehicleSale&&cachedDraftRaw){
    try{const cached=JSON.parse(cachedDraftRaw);if(cached?.vehicleSchemaVersion!==2)raw=cachedDraftRaw;}catch{}
   }
   const saved=JSON.parse(localStorage.getItem(docsKey)||'[]');
   const draftId=raw?JSON.parse(raw)?.documentId:null;
   const cachedDraft=isLegacyCloudDocument(saved,draftId);
   if(cachedDraft&&raw){const backup=draftKey+'-legacy-cloud-cache';if(!localStorage.getItem(backup))localStorage.setItem(backup,raw);raw=null;}
   if(docId){
    const selected=localDocumentEntries<{id:string;slug:string;draft?:{values:Values;answers:Values;custom:Values};cloudId?:string}>(saved).find(d=>d.id===docId&&d.slug===t.slug&&d.draft);
    if(selected)raw=JSON.stringify({...selected.draft,documentId:selected.id});
    else if(isLegacyCloudDocument(saved,docId)){if(raw){const backup=draftKey+'-before-stale-cloud-link';if(!localStorage.getItem(backup))localStorage.setItem(backup,raw);}raw=null;setMessage('Облачный документ нельзя открыть из старого кэша. Откройте облачный кабинет и создайте копию для редактирования.');}
   }
   if(cachedDraft&&!raw)setMessage('Прежний облачный черновик сохранён в резерве и не открыт без проверки доступа. Откройте облачный кабинет.');
   if(!raw){setValues(defaultValues());setAnswers(defaultAnswers());setCustom({});savedId.current=null;}
   if(raw){const d=JSON.parse(raw);
    if(isVehicleSale&&d.vehicleSchemaVersion!==2&&d.answers&&Object.keys(d.answers).length){
     // A previous draft is recoverable; completed saved/cloud document contents are not rewritten.
     const backupKey=draftKey+'-legacy-v1'+(d.documentId?'-'+d.documentId:'');
     if(!localStorage.getItem(backupKey))localStorage.setItem(backupKey,raw);
     const safe=new Set(['mileage','vehicle_condition','final_vehicle_trailer','acceptance','payment_method']);
     d.answers=Object.fromEntries(Object.entries(d.answers).filter(([id,answer])=>safe.has(id)&&!(id==='vehicle_condition'&&answer==='Известных недостатков нет')));
     setMessage('Схема договора автомобиля обновлена. Проверьте заново условия сделки; введённые реквизиты сохранены, прежний черновик резервирован.');
    }
    if(isLegalServices&&d.legalServicesSchemaVersion!==1){
     // The prior generic workflow remains recoverable. Keep entered party
     // details and valid values, but do not apply unrelated old conditions.
     const backup=draftKey+'-legacy-legal-v0'+(d.documentId?'-'+d.documentId:'');
     if(!localStorage.getItem(backup))localStorage.setItem(backup,raw);
     const old=d.answers||{};
     if(Object.keys(old).length){
      const map:Record<string,Record<string,string>>={
       opening_legal_task:{'Составление документов':'Подготовка документов','Судебное представительство':'Представление интересов в суде','Другая юридическая помощь':'Другие юридические услуги'},
       opening_legal_credentials:{'Юридическое образование':'Высшее юридическое образование','Адвокатский статус':'Статус адвоката','Дополнительное подтверждение не согласовано':'Дополнительное подтверждение не требуется'},
       term:{'Две календарные даты':'Даты начала и окончания','После согласованной предоплаты':'После частичной предоплаты','После полной оплаты':'После полной предоплаты','С подписания договора':'После подписания договора'},
       payment:{'В день приёмки':'При приёмке услуг','Частичная предоплата':'Частичный аванс','Полная предоплата':'Полная предварительная оплата','После исполнения':'После оказания услуг'}
      };
      d.answers=Object.fromEntries(model.choices.filter(q=>!q.advanced).flatMap(q=>{
       const a=map[q.id]?.[old[q.id]]||old[q.id];
       return q.primaryOptions?.includes(a)||(a===CUSTOM&&q.primaryCustom)?[[q.id,a]]:[];
      }));
      setMessage('Конструктор юридических услуг обновлён. Реквизиты сохранены, прежняя схема резервирована. Проверьте новые условия перед выгрузкой.');
     }else d.answers=defaultAnswers();
    }
    setValues({...loanDefaults,...legalDefaults,...(d.values||{})});const restored=Object.fromEntries(Object.entries(d.answers||{}).filter(([id,answer])=>{const q=model.choices.find(item=>item.id===id);return !!q&&optionList(q).includes(String(answer));})) as Values;for(const q of model.choices){if(q.id.startsWith('adapt_')&&!restored[q.id]){const existing=d.values?.[q.id.slice(6)];if(existing?.trim())if(q.options.includes(existing))restored[q.id]=existing;}}const restoredCustom={...(d.custom||{})};
    // Preserve previously entered additional-document descriptions and let
    // the user choose the new court mode rather than silently selecting it.
    if(isVehicleSale&&restored.final_appendix==='Указать условия'&&!restored.vehicle_appendix_other&&d.values?.final_appendix_terms?.trim())restored.vehicle_appendix_other='Да';
    if(isVehicleSale&&restored.payment==='Частичная предоплата'&&!restored.vehicle_balance_due&&d.values?.structured_balance_days&&d.values?.structured_balance_event)restored.vehicle_balance_due='В течение срока';
    if(!d.values?.structured_advance_amount&&['Частичная предоплата','Частичный аванс'].includes(restored.payment)&&model.choices.find(q=>q.id==='payment')?.details?.[restored.payment]?.some(f=>f.id==='structured_advance_amount')){
     const legacyAdvance=d.values?.pay_advance||d.values?.service_advance,legacyBalance=d.values?.pay_balance||d.values?.service_payment_when;
     if(legacyAdvance&&legacyBalance){restored.payment=CUSTOM;restoredCustom.payment='Аванс — '+legacyAdvance+'; остаток оплачивается '+legacyBalance+'.';}
    }
    if(d.values?.pay_dates&&!restored.employment_pay_days&&model.choices.some(q=>q.id==='employment_pay_days'))restored.employment_pay_days='По согласованному порядку';
    if(t.slug==='mena'&&!restored.exchange_difference_timing){
     const oldDate=restored.difference==='Доплату вносит первая сторона'?d.values?.exchange_due1:restored.difference==='Доплату вносит вторая сторона'?d.values?.exchange_due2:'';
     if(oldDate){restored.exchange_difference_timing='К согласованной дате';setValues(v=>({...v,exchange_difference_date:oldDate}));}
    }
    setAnswers(restored);setCustom(restoredCustom);savedId.current=d.documentId||null;}
  }
  catch{} finally{setReady(true);}
 },[t.slug,model,storageReady,storageUserId,docsKey,draftKey]);
 useEffect(()=>{if(ready&&storageReady)try{localStorage.setItem(draftKey,JSON.stringify({values,answers,custom,...(isVehicleSale?{vehicleSchemaVersion:2}:{}),...(isLegalServices?{legalServicesSchemaVersion:1}:{}),documentId:savedId.current,savedAt:new Date().toISOString()}));}catch{}},[ready,storageReady,draftKey,values,answers,custom]);
 const extended=values.__extended==='1';
 const hasExtended=model.choices.some(q=>q.advanced||q.primaryOptions);
 const choices=useMemo(()=>activeEditorChoices(model.choices,answers,values,!extended),[model,answers,values,extended]);
 const byChoice=new Map(choices.map(q=>[q.id,q]));
 const timingWarning=paymentTimingWarning(Object.fromEntries(choices.filter(q=>optionList(q).includes(answers[q.id])).map(q=>[q.id,answers[q.id]])));
 const detailsFor=(q:Choice)=>q.details?.[answers[q.id]]||[];
 const choiceDetails=choices.flatMap(q=>detailsFor(q));
 const roster=partyRoster(t,values);
 const partyLabel=(side:number)=>roster[side-1]?.label||'Участник '+side;
 const statusesFields=roster.map(({side,label})=>partyStatusField(t,side,label,values['status'+side],roster.length>2));
 const selectedStatus=(side:number)=>{const f=statusesFields[side-1],value=values['status'+side];return f.options?.includes(value)?value:'';};
 const partyDetails=roster.map(({side})=>partyDetailFields(t,side,selectedStatus(side)));
 const partyNames:Field[]=roster.map(({side,label})=>({...partyFields(t).find(f=>f.id==='party'+side),id:'party'+side,label:label+' — ФИО или наименование',type:'text',placeholder:selectedStatus(side)==='Юридическое лицо'?'Наименование организации':selectedStatus(side)==='Индивидуальный предприниматель'?'ФИО предпринимателя':'ФИО — '+label.toLowerCase(),required:true}));
 const reqFields:Field[]=roster.map(({side,label})=>({...partyFields(t).find(f=>f.id==='requisites'+side),id:'requisites'+side,label:'Реквизиты: '+label,type:'textarea',placeholder:'Дополнительные реквизиты',required:false}));
 const contributions:Field[]=isCooperation(t)?roster.slice(2).map(({side})=>({id:'contribution'+side,label:'Вклад и задачи участника '+side,type:'textarea',placeholder:'Обязанности, ресурсы и сроки',required:true})):[];
 const C=contributions.map(f=>f.label+': '+fieldRef(f.id)+'.').join('\n');
 // Supply specification is a real annex, not a main numbered section.
 // Its fields already appear in the body; build it from structured values
 // instead of parsing the numbered body or duplicating the multi-item table.
 const hasSupplySpecification=model.sections.some(s=>s.title.includes('Спецификация товара'));
 const displaySections=model.sections.filter(s=>!s.title.includes('Спецификация товара')).map((s,i)=>i===0&&C?{...s,text:s.text+'\n'+C}:s).filter(s=>isVehicleSale||s.text.split('\n').some(line=>{const q=line.trim().match(/^\[\[choice:([\w-]+)\]\]$/);return !q&&!!line.trim()||!!q&&byChoice.has(q[1]);}));
 const fields=uniqueFields([...basics,...statusesFields,...partyNames,...reqFields,...partyDetails.flat(),...model.fields,...contributions,...choiceDetails]);
 const byField=new Map(fields.map(f=>[f.id,f]));
 const calculatedFields:Values=isVehicleSale&&answers.tax==='Указать НДС'&&byField.has('vehicle_tax_amount')?vehicleTaxTotals(values):{};
 const effectiveLoanAnswers=Object.fromEntries(choices.filter(q=>optionList(q).includes(answers[q.id])).map(q=>[q.id,answers[q.id]]));
 const loanBasis=isMoneyLoan(t)?resolveLoanBasis(effectiveLoanAnswers):null;
 if(loanBasis&&byField.has('loan_rate_words')){
  const rate=values[loanRateId(effectiveLoanAnswers)];
  calculatedFields.loan_rate_words=loanRateWords(rate);
  if(byField.has('loan_calc_days')){
   if(effectiveLoanAnswers.final_loan_disbursement==='При заключении договора')calculatedFields.loan_issue_date=values.date||'';
   const calcValues={...values,...calculatedFields};
   Object.assign(calculatedFields,loanInterestTotals(calcValues,rate,loanBasis));
  }
 }
 const loanCalcVisible=!!loanBasis&&byField.has('loan_calc_days');
 const loanCalcWarning=loanCalcVisible&&values.price&&values.repayment_date&&(calculatedFields.loan_issue_date||values.loan_issue_date)&&!calculatedFields.loan_calc_total;
 const valueFor=(id:string)=>Object.prototype.hasOwnProperty.call(calculatedFields,id)?calculatedFields[id]:values[id];
 const formatReviewUnit=(id:string,unit:string)=>{
  const periodCount:Record<string,string>={'review_claim_unit':'review_claim_count','loan_claim_unit':'loan_claim_days','storage_visit_unit':'storage_visit_notice','review_force_unit':'review_force_count','structured_balance_unit':'structured_balance_days','advance_percent_unit':'advance_percent_days','invoice_unit':'invoice_days','supply_advance_unit':'supply_advance_days','supply_full_unit':'supply_full_days','sale_advance_unit':'sale_advance_days','sale_pack_unit':'sale_pack_days','coop_renew_unit':'coop_renew_count'};
  const countId=periodCount[id]||(isLegalServices&&id.endsWith('_unit')?id.replace(/_unit$/,'_days'):'');
  const count=countId?Number(valueFor(countId)):NaN;
  if(!Number.isInteger(count)||count<1)return unit;
  if(id==='storage_visit_unit'){const n=count%10,c=count%100;const forms:Record<string,string[]>={'часов':['час','часа','часов'],'календарных дней':['календарный день','календарных дня','календарных дней'],'рабочих дней':['рабочий день','рабочих дня','рабочих дней']};return forms[unit]?.[n===1&&c!==11?0:n>=2&&n<=4&&(c<12||c>14)?1:2]||unit;}
  const singular:Record<string,string>={'календарных дней':'календарного дня','рабочих дней':'рабочего дня','недель':'недели','месяцев':'месяца','часов':'часа'};
  return count%10===1&&count%100!==11?(singular[unit]||unit):unit;
 };
 const fieldVal=(id:string)=>{const f=byField.get(id),v=valueFor(id)?.trim();return !f?'':f.table?'см. таблицу «'+f.table.title+'»':v?dateText(formatReviewUnit(id,v)):f.required?'________________':'';};
 const required=fields.filter(f=>f.required);
 // Questions exposed only by extended settings are advisory until selected.
 // standardWhen can hide an otherwise primary question (for example VAT
 // for a physical-person provider); opening settings must not silently
 // make it mandatory or block an already complete document.
 const standardChoiceIds=extended?new Set(activeEditorChoices(model.choices,answers,values,true).map(q=>q.id)):null;
 const requiredChoices=choices.filter(q=>!!answers[q.id]||(!q.advanced&&(!standardChoiceIds||standardChoiceIds.has(q.id))));
 const unresolved=[...required.filter(f=>!fieldDone(f,valueFor(f.id))).map(f=>f.id),...requiredChoices.filter(q=>!done(q,answers,custom)).map(q=>'choice_'+q.id)];
 const complete=unresolved.length===0;
  useEffect(()=>{if(!printPending||!preview||!complete)return;const afterPrint=()=>{setPrintPending(false);setPreview(false);};window.addEventListener('afterprint',afterPrint,{once:true});const frame=window.requestAnimationFrame(()=>window.print());return()=>{window.cancelAnimationFrame(frame);window.removeEventListener('afterprint',afterPrint);};},[printPending,preview,complete]);
 const completion=Math.round((required.length+requiredChoices.length-unresolved.length)/Math.max(1,required.length+requiredChoices.length)*100);
 const countAnswers=requiredChoices.filter(q=>done(q,answers,custom)).length;
 const canDownloadBlank=statusesFields.every(f=>!!values[f.id]&&f.options?.includes(values[f.id]))&&countAnswers===requiredChoices.length;
 const selectedTemplate=(q:Choice)=>{
  const a=answers[q.id];
  if(a===OMIT)return '';
  if(a===CUSTOM)return custom[q.id]?.trim()||'';
  const i=q.options.indexOf(a);
  if(i<0)return '';
  let result=q.texts[i]||'';
  const detail=detailsFor(q);
  for(const f of detail)if(!result.includes(fieldRef(f.id)))result+='\n'+f.label+': '+fieldRef(f.id)+'.';
  return result;
 };
 const materializeFields=(s:string)=>s.replace(fieldPattern,(_m,id:string)=>fieldVal(id));
 const materialize=(s:string)=>s.replace(tokenPattern,(_m,kind:string,id:string)=>{
  if(kind==='field')return fieldVal(id);
  const q=byChoice.get(id);
  if(!q)return '';
  // User-entered custom clauses are literal; they are never parsed as template tokens.
  if(answers[id]===CUSTOM)return custom[id]?.trim()||'';
  return materializeFields(selectedTemplate(q));
 }).split('\n').map(line=>line.trim().replace(/\.\s*\./g,'.')).filter(Boolean).join('\n');
 // Derive both editor clause numbers and generated text from the same
 // materialized rows. Omitted questions do not occupy a number.
 let printedSection=0;
 const sectionPlans=displaySections.map((s,index)=>{
  const sourceRows=s.text.split('\n').filter(source=>{
   const token=source.trim().match(/^\[\[choice:([\w-]+)\]\]$/);
   return !token||byChoice.has(token[1]);
  }).map(source=>({source,text:materialize(source)}));
  const hasText=sourceRows.some(row=>row.text.trim());
  const number=printedSection+1;
  if(hasText)printedSection++;
  let clause=isVehicleSale&&number===1?1:0;
  const rows=sourceRows.map(row=>{
   const prefixes:string[]=[];
   // Number the actual legal paragraphs, not extra line breaks typed inside
   // a field or a custom clause. The dedicated vehicle layout retains its
   // existing item numbering.
   const pureChoice=row.source.trim().match(/^\[\[choice:([\w-]+)\]\]$/);
   const selectedChoice=pureChoice?byChoice.get(pureChoice[1]):undefined;
   const paragraphs=isVehicleSale?row.text.split('\n').filter(Boolean):numberedContract&&selectedChoice&&answers[selectedChoice.id]!==CUSTOM?selectedTemplate(selectedChoice).split('\n').map(materializeFields).map(x=>x.trim().replace(/\.\s*\./g,'.')).filter(Boolean):[row.text].filter(Boolean);
   const nestedLoan=!!selectedChoice&&['adapt_interest','loan_interest_basis'].includes(selectedChoice.id)&&answers[selectedChoice.id]!==CUSTOM&&detailsFor(selectedChoice).some(f=>f.id==='loan_calc_days');
   const text=paragraphs.map((line,i)=>{
    const prefix=nestedLoan&&i>=2?`${number}.${clause}.${i-1}. `:(isVehicleSale&&!(number===1&&/^1\.1(?:\.\d+)?\.\s/.test(line)))||(!isVehicleSale&&numberedContract)?`${number}.${++clause}. `:'';
    prefixes.push(prefix);
    return prefix+line;
   }).join('\n');
   // The editor shows every section, including unanswered ones. Its stable
   // section number must not jump or collide with later populated sections.
   // The final document separately compresses fully omitted sections.
   const editorPrefixes=prefixes.map(p=>p.replace(/^\d+\./,String(index+1)+'.'));
   return {...row,prefix:editorPrefixes[0]||'',prefixes:editorPrefixes,numberedText:text};
  });
  return {title:s.title,number,hasText,rows,text:rows.map(row=>row.numberedText).filter(Boolean).join('\n')};
 });
 const cleanSections=sectionPlans.filter(s=>s.hasText).map(({title,text})=>({title,text}));
 const vehiclePartyText=(side:1|2)=>{
  const status=values['status'+side]||'';
  const desc=partyDescription(status,fieldVal('party'+side),fieldVal('representative'+side),fieldVal('authority'+side));
  return desc+(status==='Физическое лицо'?', физическое лицо':'')+', далее — «'+t.parties[side-1]+'», '+(side===1?'с одной стороны, и':'с другой стороны,');
 };
 const vehicleIntroEnd='совместно далее — «Стороны», заключили договор купли-продажи автомобиля на следующих условиях:';
 const contractIntroEnd='совместно далее — «Стороны», '+(/^соглашение/i.test(t.title)?'заключили настоящее соглашение':'заключили настоящий договор')+' на следующих условиях:';
 const formIntroEnd='Сведения документа:';
 function generalPartySuffix(side:number,label:string){
  if(isForm)return ' ('+label+').';
  return ', далее — «'+label+'»'+(roster.length===2?(side===1?', с одной стороны, и':', с другой стороны,'):side===roster.length?',':';');
 }
 function generalPartyText(side:number,label:string){
  const status=selectedStatus(side);
  return partyDescription(status,fieldVal('party'+side),fieldVal('representative'+side),fieldVal('authority'+side))
   +(!isForm&&status==='Физическое лицо'?', физическое лицо':'')+generalPartySuffix(side,label);
 }
 const rosterIntro=roster.map(({side,label})=>generalPartyText(side,label)).join(' ')+(isForm?' '+formIntroEnd:' '+contractIntroEnd);
 const secondPartyRequisites=[...partyDetails[1].filter(f=>f.required||!blank(values[f.id])).map(f=>f.label+': '+fieldVal(f.id)),values.requisites2?.trim()].filter(Boolean).join('; ');
 const unilateralHeading=t.slug==='raspiska-dolga'?'Реквизиты и подпись получателя':t.slug==='doverennost-predstavitelstvo'?'Реквизиты и подпись доверителя':'Реквизиты и подпись заявителя';
 const unilateralIntro=t.parties[0]+': '+partyDescription(values.status1||'',fieldVal('party1'),fieldVal('representative1'),fieldVal('authority1'))+'.\n'+t.parties[1]+': '+partyDescription(values.status2||'',fieldVal('party2'),fieldVal('representative2'),fieldVal('authority2'))+(secondPartyRequisites?' — '+secondPartyRequisites:'')+'.\nСведения документа:';
 const content:DocumentContent={
  title:t.title+(values.number?.trim()?' № '+values.number.trim():''),
  meta:'г. '+fieldVal('city')+'     '+fieldVal('date'),
  metaLeft:fieldVal('date'),
  metaRight:'г. '+fieldVal('city'),
  ...(unilateral?{signatureHeading:unilateralHeading}:{}),
  intro:unilateral?unilateralIntro:isVehicleSale?vehiclePartyText(1)+' '+vehiclePartyText(2)+' '+vehicleIntroEnd:rosterIntro,
  sections:cleanSections,
  tables:fields.filter(f=>f.table).map(f=>documentTable(f,values[f.id])),
  ...(hasSupplySpecification&&!byField.has('supply_rows')?{specification:{
   goods:fieldVal(byField.has('assortment')?'assortment':'goods_name'),quantity:byField.has('quantity')?fieldVal('quantity'):[fieldVal('goods_quantity'),fieldVal('goods_unit')].filter(Boolean).join(' '),
   unitPrice:fieldVal('unit_price')+' руб.',total:fieldVal('price')+' руб.',quality:fieldVal(byField.has('quality')?'quality':'goods_quality'),
   term:materialize(choiceRef('term'))
  }}:{}),
  attachments:generatedAttachments(t,answers,choices,values,fieldVal,id=>byField.has(id)),
  signatures:roster.filter(({side})=>!unilateral||side===1).map(({side,label})=>({label,name:fieldVal('party'+side),requisites:[...partyDetails[side-1].filter(f=>f.required||!blank(values[f.id])).map(f=>f.label+': '+fieldVal(f.id)),values['requisites'+side]?.trim()||''].filter(Boolean).join('\n')}))
 };
 function update(id:string,v:string){
  setValues(p=>{
   const next={...p,[id]:v};
   if(id==='supply_rows'&&answers.supply_list==='Таблица нескольких позиций'){const cfg=byField.get(id)?.table;if(cfg){const rows=readRows(v,cfg);const summary=documentTable(byField.get(id)!,v);next.goods_name=rows.map(r=>r[0]).filter(Boolean).join('; ');next.goods_quantity='По спецификации';next.goods_unit='По спецификации';next.unit_price='По позициям';next.price=summary.total==='________'?'':summary.total||'';}}
   if(answers.supply_list!=='Таблица нескольких позиций'&&['dogovor-postavki','postavka','dogovor-postavki-oborudovaniya'].includes(t.slug)&&(id==='goods_quantity'||id==='unit_price')){
    const parse=(s:string)=>/^\d+(?:[.,]\d+)?$/.test(s.trim())?Number(s.trim().replace(',','.')):NaN;
    const quantity=parse(next.goods_quantity||''),unit=parse(next.unit_price||'');
    if(next.goods_quantity?.trim()&&next.unit_price?.trim()&&Number.isFinite(quantity)&&Number.isFinite(unit)&&quantity>0&&unit>=0)next.price=(quantity*unit).toFixed(2);
   }
   return next;
  });
  setErrors(p=>p.filter(x=>x!==id));setMessage('');
 }
 function pick(q:Choice,option:string){
  if(q.id==='supply_list'){
   const keys=['goods_name','goods_quantity','goods_unit','unit_price','price'];
   const multi=option==='Таблица нескольких позиций',wasMulti=answers.supply_list==='Таблица нескольких позиций';
   if(multi!==wasMulti)setValues(prev=>{
    const next={...prev};
    if(multi){for(const key of keys)next['single_'+key]=prev[key]||'';const tf=q.details?.[option]?.find(x=>x.id==='supply_rows');if(tf?.table){const rows=readRows(prev.supply_rows,tf.table),summary=documentTable(tf,prev.supply_rows);next.goods_name=rows.map(r=>r[0]).filter(Boolean).join('; ');next.goods_quantity='По спецификации';next.goods_unit='По спецификации';next.unit_price='По позициям';next.price=summary.total==='________'?'':summary.total||'';}}
    else for(const key of keys)next[key]=prev['single_'+key]||'';
    return next;
   });
  }
  setAnswers(p=>{
   const next={...p,[q.id]:option};
   if(isVehicleSale&&q.id==='disputes'&&option==='Стандартная формулировка'&&!next.vehicle_dispute_court_mode)next.vehicle_dispute_court_mode='Определяется законом';
   if(isVehicleSale&&q.id==='final_appendix'&&option==='Указать условия'){
    if(!next.vehicle_appendix_act)next.vehicle_appendix_act=['По акту','По подробному акту'].includes(p.acceptance)?'Да':'Нет';
    if(!next.vehicle_appendix_schedule)next.vehicle_appendix_schedule=p.payment==='В рассрочку'?'Да':'Нет';
    if(!next.vehicle_appendix_spouse)next.vehicle_appendix_spouse=['Физическое лицо','Индивидуальный предприниматель'].includes(values.status1)&&p.final_vehicle_marital==='Согласие оформлено документом'?'Да':'Нет';
    if(!next.vehicle_appendix_other)next.vehicle_appendix_other=values.final_appendix_terms?.trim()?'Да':'Нет';
   }
   return next;
  });
  setExpanded(p=>p.filter(id=>id!==q.id));
  setErrors(p=>p.filter(x=>x!=='choice_'+q.id));setMessage('');
 }
 function focusIssue(ids=unresolved){
  setPreview(false);setErrors(ids);
  if(conditionsOnly){const conditionIds=ids.filter(x=>x.startsWith('choice_')||x.startsWith('status'));if(conditionIds.length)ids=conditionIds;else setConditionsOnly(false);}
  // Let React mount the editor before locating the first missing field.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   const available=ids.map(id=>document.getElementById(id)).filter((el):el is HTMLElement=>!!el).sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
   const el=available[0];if(el){el.scrollIntoView({behavior:'smooth',block:'center'});if(el.matches('input,textarea,select'))el.focus({preventScroll:true});else el.querySelector<HTMLElement>('input,textarea')?.focus({preventScroll:true});}
  }));
 }
 function review(){
  if(!complete){setMessage('Выберите оставшиеся условия и заполните обязательные поля.');focusIssue();return;}
  setConditionsOnly(false);setPreview(true);setErrors([]);setMessage('');requestAnimationFrame(()=>paperRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));
 }
 function persist(newVersion=false){
  if(!storageReady)throw new Error('Подождите загрузки данных аккаунта.');
  const key=localDataKey('dogovor-online-documents-v1',storageUserId),raw=localStorage.getItem(key);
  const stored=raw?JSON.parse(raw):[];
  const docs=localDocumentEntries<{id:string;slug:string;title:string;updatedAt:string;status?:string;content:DocumentContent;draft?:{values:Values;answers:Values;custom:Values};cloudId?:string}>(stored);
  const id=!newVersion&&savedId.current&&!isLegacyCloudDocument(stored,savedId.current)?savedId.current:typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
  savedId.current=id;
  const draft={values,answers,custom,...(isVehicleSale?{vehicleSchemaVersion:2}:{}),...(isLegalServices?{legalServicesSchemaVersion:1}:{})};
  localStorage.setItem(key,JSON.stringify(replaceLocalDocumentEntries(stored,[{id,slug:t.slug,title:content.title,updatedAt:new Date().toISOString(),status:complete?'ready':'draft',content,draft},...docs.filter(d=>d.id!==id)])));
  localStorage.setItem(localDataKey('dogovor-online-draft-'+t.slug,storageUserId),JSON.stringify({...draft,documentId:id,savedAt:new Date().toISOString()}));
 }
 function save(newVersion=false){
  try{persist(newVersion);setMessage(newVersion?'Новая версия сохранена в «Мои документы».':complete?'Документ сохранён в «Мои документы».':'Черновик сохранён в «Мои документы».');}
  catch{setMessage('Не удалось сохранить документ на этом устройстве.');}
 }
 function editAttachmentChoice(id:string){
  setPreview(false);setExpanded(p=>p.includes(id)?p:[...p,id]);
  requestAnimationFrame(()=>document.getElementById('choice_'+id)?.scrollIntoView({behavior:'smooth',block:'center'}));
 }
 async function downloadTableAnnex(id:string,type:'pdf'|'docx'){
  const table=content.tables?.find(x=>x.id===id);
  if(!table||busy)return;
  if(!complete){review();return;}
  setBusy(type);setMessage('');
  try{
   const exp=await import('@/lib/export');
   const annex:DocumentContent={title:'Приложение — '+table.title,meta:content.meta,intro:'К документу: '+content.title+'.',sections:[],tables:[table],signatures:content.signatures};
   await (type==='pdf'?exp.exportPdf(annex,t.slug+'-'+id):exp.exportDocx(annex,t.slug+'-'+id));
   setMessage('Таблица приложения сформирована.');
  }catch{setMessage('Не удалось сформировать приложение.');}finally{setBusy(null);}
 }
 async function downloadAnnex(id:string,type:'pdf'|'docx'){
  const attachment=content.attachments?.find(a=>a.id===id);
  if(!attachment||busy)return;
  // Annexes are clearly labeled projects and intentionally contain spaces for
  // actual transfer/receipt. Require completion of the parent document.
  if(!complete){review();return;}
  setBusy(type);setMessage('');
  try{
   const exp=await import('@/lib/export');
   const annex:DocumentContent={title:attachment.title,meta:content.meta,intro:attachment.lines[0]||content.title,sections:[{title:'Сведения',text:attachment.lines.slice(1).join('\n')}],signatures:[]};
   await(type==='pdf'?exp.exportPdf(annex,t.slug+'-'+id):exp.exportDocx(annex,t.slug+'-'+id));
   setMessage('Проект приложения сформирован.');
  }catch{setMessage('Не удалось сформировать приложение.');}
  finally{setBusy(null);}
 }
 async function download(type:'pdf'|'docx',blankDoc=false){
  if(blankDoc&&!canDownloadBlank){setMessage('Выберите статусы сторон и все условия, чтобы скачать бланк.');focusIssue(unresolved.filter(id=>id.startsWith('choice_')||id.startsWith('status')));return;}
  if(!blankDoc&&!complete){review();return;}if(busy)return;
  if(type==='pdf'&&!blankDoc&&/Win/i.test(navigator.platform)){setConditionsOnly(false);setPreview(true);setErrors([]);try{persist();setMessage('Выберите «Сохранить как PDF» в окне печати. Документ сохранён в «Мои документы».');}catch{setMessage('Выберите «Сохранить как PDF» в окне печати. Не удалось сохранить документ в кабинете.');}setPrintPending(true);return;}
  setBusy(type);setMessage('');
  try{const exp=await import('@/lib/export');await(type==='pdf'?exp.exportPdf(content,t.slug):exp.exportDocx(content,t.slug+(blankDoc&&!complete?'-blank':'')));if(blankDoc&&!complete){setMessage('Бланк со свободными полями скачан. Заполните его в Word перед использованием.');return;}try{persist();setMessage('Файл сформирован. Документ сохранён в «Мои документы».');}catch{setMessage('Файл сформирован, но не удалось сохранить документ в кабинете.');}}
  catch(e){console.error(e);setMessage('Не удалось сформировать файл. Попробуйте ещё раз.');}
  finally{setBusy(null);}
 }
 const renderedFields=new Set<string>(),renderedChoices=new Set<string>();
 function renderField(id:string,key?:string):ReactNode{
  const f=byField.get(id);if(!f)return null;
  if(conditionsOnly)return <span className="contract-field-placeholder" key={key||id}>{valueFor(id)&&!f.table?fieldVal(id):'['+f.label+']'}</span>;
  if(renderedFields.has(id))return <button type="button" className="contract-field-repeat" key={key||id} title={'Изменить: '+f.label} onClick={()=>{const el=document.getElementById(id);el?.scrollIntoView({behavior:'smooth',block:'center'});el?.focus();}}>{valueFor(id)?fieldVal(id):f.label}</button>;
  renderedFields.add(id);
  return <InlineField key={key||id} field={f} value={valueFor(id)||''} onChange={v=>update(id,v)} readOnly={Object.prototype.hasOwnProperty.call(calculatedFields,id)||(answers.supply_list==='Таблица нескольких позиций'&&['goods_name','goods_quantity','goods_unit','unit_price','price'].includes(id))} error={errors.includes(id)}/>;
 }
 function renderText(s:string,allowChoices=true,clausePrefix='',clausePrefixes:string[]=[]):ReactNode[]{
  const parts:ReactNode[]=[];let last=0,endsWithBlockField=false;
  const pattern=new RegExp(tokenPattern.source,'g');
  for(const m of s.matchAll(pattern)){
   const i=m.index||0;if(i>last)parts.push(<span key={'t'+last}>{s.slice(last,i)}</span>);
   const f=m[1]==='field'?byField.get(m[2]):undefined;
   endsWithBlockField=!conditionsOnly&&!renderedFields.has(m[2])&&!!f&&(f.type==='textarea'||!!f.table);
   parts.push(m[1]==='field'?renderField(m[2],'f'+i):allowChoices?renderChoice(m[2],'q'+i,/^\[\[choice:[\w-]+\]\]$/.test(s.trim())?clausePrefix:'',clausePrefixes):null);
   last=i+m[0].length;
  }
  // A full-width control already ends the visual paragraph. Keep legal punctuation
  // in materialize()/preview/export rather than rendering a lonely dot below it.
  if(last<s.length&&!(endsWithBlockField&&/^\s*[.]\s*$/.test(s.slice(last))))parts.push(<span key={'t'+last}>{s.slice(last)}</span>);
  return parts;
 }
 function renderChoice(id:string,key?:string,clausePrefix='',clausePrefixes:string[]=[]):ReactNode{
  const q=byChoice.get(id);if(!q)return null;
  if(renderedChoices.has(id))return <span key={key||id}>{materialize(choiceRef(id))||(answers[id]===OMIT?'':'________________')}</span>;
  renderedChoices.add(id);
  const a=answers[id],selected=done(q,answers,custom),own=a===CUSTOM;
  const title=editorQuestionTitle(q,t.slug),label=(option:string)=>editorOptionLabel(q,option,t.slug);
  const explanatoryText=q.title==='Неустойка за другие нарушения договора'?q.guide?.summary:(questionContext(q,t.slug)||q.guide?.summary||q.hint);
  const folded=compact&&selected&&!expanded.includes(id);
  const guideOpen=openGuides.includes(id);
  return <div key={key||id} className={'contract-question '+(selected?'answered ':'')+(errors.includes('choice_'+id)?'invalid':'')} id={'choice_'+id}>
   <div className="contract-question-controls">{folded?<div className="contract-folded"><span><b>{title}</b><span>{label(a)}</span></span><button type="button" className="quiet-btn" onClick={()=>setExpanded(p=>[...p,id])}>Изменить</button></div>:<fieldset aria-describedby={hints&&!folded?'help_'+id:undefined}><legend>{title}</legend>
    <div className="contract-options">{optionList(q).map(option=><label className={'contract-option '+(a===option?'selected':'')} key={option}><input type="radio" name={'condition_'+id} value={option} checked={a===option} onChange={()=>pick(q,option)}/><span className="contract-radio"/><span>{label(option)}</span></label>)}</div>
   </fieldset>}
   {own&&clausePrefix&&<span className="contract-custom-number">{clausePrefix.trim()}</span>}{own&&<textarea className="contract-custom" aria-label={'Своё условие: '+q.title} placeholder="Напишите собственную формулировку" value={custom[id]||''} onChange={e=>{setCustom(p=>({...p,[id]:e.target.value}));setErrors(p=>p.filter(x=>x!=='choice_'+id));}} rows={3}/>}
   {(q.advanced||(standardChoiceIds&&!standardChoiceIds.has(q.id)))&&!a&&<small className="contract-omitted">Необязательная настройка. Можно не выбирать ответ.</small>}
   {q.legacyOnly&&<small className="contract-omitted">Это условие сохранено из старого черновика. Сопоставьте его с новыми условиями договора; при необходимости исключите этот пункт.</small>}
   {a===OMIT&&<small className="contract-omitted">Этот пункт не войдёт в документ.</small>}
   {errors.includes('choice_'+id)&&!selected&&<p className="field-error">Выберите ответ или заполните свой вариант.</p>}</div>
   {!folded&&hints&&explanatoryText&&<div className="contract-guide contract-guide-between" id={'help_'+id}>
    <p className="contract-hint"><AlertCircle size={17}/><span>{explanatoryText}</span></p>
    <details open={guideOpen} onToggle={e=>{const open=e.currentTarget.open;setOpenGuides(p=>open?(p.includes(id)?p:[...p,id]):(p.includes(id)?p.filter(x=>x!==id):p));}}><summary>Как выбрать ответ</summary>
     {guideOpen&&<>
     {q.guide?.summary&&q.guide.summary!==explanatoryText&&<p>{q.guide.summary}</p>}
     {q.guide?.explanation&&<p>{q.guide.explanation}</p>}
     {q.hint&&q.hint!==explanatoryText&&<p>{q.hint}</p>}
     <p className="contract-example-label">Формулировки для разных ответов. Поля в квадратных скобках заполняются после выбора.</p>
     <dl>{q.options.map(option=><div key={option}><dt>Вариант «{label(option)}»</dt>
      {q.guide?.options?.[option]&&<dd className="contract-option-explanation">{q.guide.options[option]}</dd>}
      <dd className="contract-example-clause">{exampleClause(q,option,model.fields)}</dd>
     </div>)}</dl>
     {q.omit&&<p>Если условие не нужно, выберите «Не включать условие» — отдельный пункт не появится в документе.</p>}
     {q.custom!==false&&<p>«Свой вариант» позволяет написать собственное согласованное условие.</p>}
     </>}
    </details>
   </div>}
   {a&&a!==OMIT&&!own&&q.options.includes(a)&&selectedTemplate(q)&&<div className="contract-result">{((isVehicleSale||numberedContract)?selectedTemplate(q).split('\n'):[selectedTemplate(q)]).map((line,i)=>{
    const match=clausePrefix.match(/^(\d+)\.(\d+)\.\s*$/);
    const prefix=clausePrefixes[i]??(match?`${match[1]}.${Number(match[2])+i}. `:i===0?clausePrefix:'');
    return <div className="contract-clause-text" key={i}>{prefix&&<span className="contract-clause-number">{prefix}</span>}{renderText(line,false)}</div>;
   })}{loanCalcVisible&&['adapt_interest','loan_interest_basis'].includes(id)&&<p className={loanCalcWarning?'loan-calculation-note invalid':'loan-calculation-note'} role="status">{loanCalcWarning?'Проверьте даты и суммы: дата возврата не может быть раньше даты выдачи; ставка — число до 6 знаков после запятой, сумма — до копеек.':'Количество дней, ставка прописью, сумма процентов и итог рассчитываются автоматически. Измените сумму, ставку или даты для пересчёта.'}</p>}</div>}
  </div>;
 }
 function statusCard(side:number){
  const f=statusesFields[side-1],value=selectedStatus(side);
  const guidance=value==='Иной правовой статус'?'Укажите точное наименование участника, его правовой статус и основание полномочий. Эти сведения будут включены в реквизиты.':value==='Юридическое лицо'?'В текст вводятся наименование организации, ФИО представителя и документ, на основании которого он действует. Остальные сведения указываются в реквизитах.':value==='Индивидуальный предприниматель'?'В договоре указывается полное имя предпринимателя и его статус. Регистрационные сведения и адрес заполняются в разделе реквизитов.':value==='Учредитель организации'?'Укажите ФИО займодавца и сведения об организации, участником которой он является. Уточните, что деньги предоставляются от его собственного имени.':value==='Иностранный гражданин'?'В тексте указываются ФИО и статус участника, а в реквизитах — сведения о гражданстве и документе, удостоверяющем личность.':value==='Самозанятый'?'В текст вносятся ФИО участника и указание на его статус. Реквизиты заполняются отдельно.':value?'Укажите фамилию, имя и отчество участника (при наличии). Паспортные данные и адрес вносятся отдельно в разделе реквизитов.':'Выбранный статус определяет форму вводной части и перечень сведений, необходимых для оформления реквизитов.';
  return <div className={'contract-question party-question '+(value?'answered ':'')+(errors.includes(f.id)?'invalid':'')} id={f.id}>
   <div className="contract-question-controls"><fieldset aria-describedby={hints?'help_'+f.id:undefined}><legend>{t.slug==='trudovoy'&&side===2?'Гражданство работника':'Правовой статус: '+partyLabel(side)}</legend>
    <div className={'contract-options party-status-options'+(f.options?.length===3?' party-status-options-three':'')}>{f.options?.map(option=><label key={option} className={'contract-option '+(value===option?'selected':'')}><input type="radio" checked={value===option} name={f.id} value={option} onChange={()=>update(f.id,option)}/><span className="contract-radio" aria-hidden="true"/><span className="party-status-label">{statusOptionText(t,side,option)}</span></label>)}</div>
   </fieldset>{errors.includes(f.id)&&!value&&<small className="field-error">Выберите статус стороны.</small>}</div>
   {hints&&<div className="contract-guide contract-guide-between" id={'help_'+f.id}><p className="contract-hint"><AlertCircle size={17}/><span>{guidance}</span></p></div>}
  </div>;
 }
 function partyIntro(side:number,showStatus=true){
  const status=selectedStatus(side),label=partyLabel(side);
  return <div className="contract-party" id={'party-section-'+side}>{showStatus&&statusCard(side)}
   {status&&<div className="contract-paragraph contract-party-text">{unilateral?label+': ':''}{status==='Индивидуальный предприниматель'?'Индивидуальный предприниматель ':''}{renderField('party'+side)}
    {status==='Юридическое лицо'&&<> в лице {renderField('representative'+side)}, действующего на основании {renderField('authority'+side)}</>}
    {status==='Самозанятый'?' (самозанятый)':status==='Иностранный гражданин'?' (иностранный гражданин)':status==='Учредитель организации'?' (учредитель организации)':''}
    {status==='Физическое лицо'&&!isForm?', физическое лицо':''}
    {isVehicleSale?<>, далее — «{label}», {side===1?'с одной стороны, и':'с другой стороны,'}</>:unilateral?'.':generalPartySuffix(side,label)}
   </div>}
  </div>;
 }
 function sectionMissing(s:Clause){
  const qids=Array.from(s.text.matchAll(new RegExp(choicePattern.source,'g'))).map(m=>m[1]);
  const fids=Array.from(s.text.matchAll(new RegExp(fieldPattern.source,'g'))).map(m=>m[1]);
  return unresolved.some(id=>fids.includes(id)||qids.includes(id.replace(/^choice_/,''))||qids.some(qid=>byChoice.has(qid)&&detailsFor(byChoice.get(qid)!).some(f=>f.id===id)));
 }
 const canShowPreview=preview&&complete;
 return <div className="contract-workspace">
  <div className="contract-toolbar">
   <div className="contract-toolbar-title"><FileText size={20}/><div><strong>{canShowPreview?'Готовый документ':'Редактирование документа'}</strong><small>{ready?'Черновик сохраняется автоматически':'Загрузка черновика…'}</small></div></div>
   <div className="contract-toolbar-actions">{hasExtended&&<button type="button" className="contract-toggle" aria-pressed={extended} onClick={()=>{setValues(v=>({...v,__extended:extended?'0':'1'}));setPreview(false);}}><span className={'contract-switch '+(extended?'on':'')}/><span>Доп. настройки</span></button>}<button type="button" className="contract-toggle" aria-pressed={lightPaper} title="Светлый лист независимо от темы сайта" onClick={togglePaper}><span className={'contract-switch '+(lightPaper?'on':'')}/><span>Светлый лист</span></button><button type="button" className="contract-toggle" aria-pressed={conditionsOnly} onClick={()=>{setConditionsOnly(v=>!v);setPreview(false);}}><span className={'contract-switch '+(conditionsOnly?'on':'')}/><span>Только условия</span></button><button type="button" className="contract-toggle" aria-pressed={hints} onClick={()=>setHints(v=>!v)}><span className={'contract-switch '+(hints?'on':'')}/><span>Подсказки</span></button><button type="button" className="contract-toggle" aria-pressed={compact} onClick={()=>{setCompact(v=>!v);setExpanded([]);}}><span className={'contract-switch '+(compact?'on':'')}/><span>Свернуть выбранные</span></button><button type="button" className="button outline button-small" onClick={()=>canShowPreview?setPreview(false):review()}>{canShowPreview?'Редактировать':<><Eye size={16}/> Предпросмотр</>}</button></div>
  </div>
  {timingWarning&&<div className="contract-timing-warning" role="status"><AlertCircle size={18}/><span>{timingWarning}</span></div>}
  <div className="contract-layout">
   <article ref={paperRef} className="contract-paper" data-paper-theme={lightPaper?'light':'site'} aria-label={canShowPreview?'Готовый текст договора':'Редактор договора'}>
    {canShowPreview?<div className="contract-final"><h2>{content.title}</h2><div className="contract-meta"><span>{content.metaLeft}</span><span>{content.metaRight}</span></div><p>{content.intro}</p>{content.sections.map((s,i)=><section key={i}><h3>{i+1}. {s.title}</h3>{s.text.split('\n').map((p,j)=><p key={j}>{p}</p>)}</section>)}<DocumentExtras content={{tables:content.tables}}/><h3>{content.signatureHeading||"Реквизиты и подписи"}</h3><div className="contract-signatures">{content.signatures.map((s,i)=><div key={i}><b>{s.label}</b><p>{s.name}</p><p>{s.requisites}</p><p>Подпись: __________________</p></div>)}</div><DocumentExtras content={{specification:content.specification,attachments:content.attachments,signatures:content.signatures}}/></div>:<>
    <div className="contract-doc-title"><h2>{t.title}</h2><span>№ {renderField('number')}</span></div>
    <div className="contract-meta"><span>г. {renderField('city')}</span><span>Дата: {renderField('date')}</span></div>
    <section id="contract-parties" className="contract-section contract-preamble"><h3 className="contract-editor-caption">{isForm?'Участники документа':'Стороны договора'}</h3><details className="contract-contacts"><summary>Загрузить или сохранить контрагента <ChevronDown size={15}/></summary>{storageReady&&<CounterpartyBook key={storageUserId||'anonymous'} values={values} onChange={update} roster={roster.map(r=>({...r,activeFields:['status'+r.side,'party'+r.side,'requisites'+r.side,...partyDetails[r.side-1].map(f=>f.id)]}))} userId={storageUserId}/>}</details>{canExpandParties(t)&&<label className="contract-party-count" htmlFor="party_count">{isCooperation(t)?'Сколько участников заключают соглашение?':'Состав нанимателей'}<select id="party_count" value={String(roster.length)} onChange={e=>update('party_count',e.target.value)}>{isCooperation(t)?<><option value={2}>Два участника</option><option value={3}>Три участника</option><optgroup label="Более трёх участников">{Array.from({length:7},(_,i)=><option key={i+4} value={i+4}>{i+4} {i===0?'участника':'участников'}</option>)}</optgroup></>:<><option value="2">Один наниматель</option><option value="3">Два нанимателя</option></>}</select></label>}{partyQuestionOrder(t)[0]===2&&roster.length===2? <>{partyQuestionOrder(t).map(side=><div key={side}>{statusCard(side)}</div>)}{roster.map(({side})=><div key={side}>{partyIntro(side,false)}</div>)}</>:roster.map(({side})=><div key={side}>{partyIntro(side)}</div>)}<p>{isVehicleSale?vehicleIntroEnd:isForm?formIntroEnd:contractIntroEnd}</p></section>
    {sectionPlans.map((s,i)=><section className="contract-section" id={'contract-section-'+i} key={i}><h3>{i+1}. {s.title}</h3>{s.rows.map(({source,prefix,prefixes},j)=>{const questionOnly=/^\[\[choice:[\w-]+\]\]$/.test(source.trim());return <div className={'contract-paragraph'+(/^\d+\.\d+\./.test(source)||prefix?' contract-numbered-paragraph':'')} key={j}>{prefix&&!questionOnly&&<span className="contract-clause-number">{prefix}</span>}{renderText(source,true,prefix,prefixes)}</div>;})}</section>)}
    <section className="contract-section" id="contract-requisites"><h3>{unilateral?"Реквизиты участников и подпись составителя":"Реквизиты и подписи сторон"}</h3><div className="contract-signatures">{roster.map(({side,label})=><div key={side}><h4>{label}</h4><p>{renderField('party'+side)}</p>{['Юридическое лицо','Индивидуальный предприниматель'].includes(values['status'+side])&&<InnLookup key={'inn-'+side+'-'+(storageUserId||'guest')} contactStorageKey={localDataKey('dogovor-online-counterparties-v1',storageUserId)} initialInn={values['inn'+side]||''} allowedStatuses={[values['status'+side]]} onApply={data=>{Object.entries(data).forEach(([id,v])=>update(id+side,v));}}/>}{partyDetails[side-1].map(f=><div className="contract-requisite" key={f.id}><label htmlFor={f.id}>{f.label}{f.required?' *':''}</label>{renderField(f.id)}</div>)}<div className="contract-requisite"><label htmlFor={'requisites'+side}>Дополнительные реквизиты</label>{renderField('requisites'+side)}</div>{(!unilateral||side===1)&&<p>Подпись: __________________</p>}</div>)}</div></section>
    </>}
   </article>
   <aside className="contract-sidebar">
    <div className="contract-side-card contract-progress" data-unresolved-fields={unresolved.join(',')} data-unresolved-values={JSON.stringify(required.filter(f=>!fieldDone(f,valueFor(f.id))).map(f=>({id:f.id,type:f.type,value:valueFor(f.id)||'',options:f.options||[],numeric:f.numeric||null})))}><div className="contract-progress-top"><strong>Готовность {isForm?'документа':'договора'}</strong><b>{completion}%</b></div><div className="progress-track" role="progressbar" aria-label="Готовность документа" aria-valuemin={0} aria-valuemax={100} aria-valuenow={completion}><div style={{width:completion+'%'}}/></div><p>{countAnswers} из {requiredChoices.length} условий выбрано</p><p>{required.filter(f=>fieldDone(f,valueFor(f.id))).length} из {required.length} обязательных полей</p>
     {!complete?<button type="button" className="button button-red" onClick={()=>focusIssue()}>Продолжить заполнение <ArrowRight size={16}/></button>:<button type="button" className="button button-red" onClick={review}>{canShowPreview?'К началу документа':'Проверить договор'} <Check size={16}/></button>}
    </div>
    <div className="contract-side-card"><strong>Содержание</strong><nav aria-label="Разделы договора" className="contract-outline"><button onClick={()=>{setPreview(false);requestAnimationFrame(()=>document.getElementById('contract-parties')?.scrollIntoView({behavior:'smooth'}));}}><span className={'contract-status-dot '+(roster.every(({side})=>selectedStatus(side)&&values['party'+side]?.trim())?'done':'')}/><span>Стороны договора</span></button>{displaySections.map((s,i)=><button key={i} onClick={()=>{setPreview(false);requestAnimationFrame(()=>document.getElementById('contract-section-'+i)?.scrollIntoView({behavior:'smooth'}));}}><span className={'contract-status-dot '+(!sectionMissing(s)?'done':'')}/><span>{s.title}</span></button>)}<button onClick={()=>{setPreview(false);requestAnimationFrame(()=>document.getElementById('contract-requisites')?.scrollIntoView({behavior:'smooth'}));}}><span className="contract-status-dot"/><span>Реквизиты и подписи</span></button></nav></div>
    <div className="contract-side-card contract-download"><strong>Документ</strong><button className="button outline" type="button" disabled={!!busy} onClick={()=>download('docx')}>{busy==='docx'?<LoaderCircle className="spin" size={17}/>:<Download size={17}/>} Word (DOCX)</button><button className="button outline" type="button" disabled={!!busy} onClick={()=>download('pdf')}>{busy==='pdf'?<LoaderCircle className="spin" size={17}/>:<Download size={17}/>} PDF</button><small>Готовый документ доступен после заполнения обязательных условий и полей.</small><button className="button outline button-small" type="button" onClick={()=>save()}>{complete?'Сохранить документ':'Сохранить черновик'}</button>{savedId.current&&<button className="quiet-btn" type="button" onClick={()=>save(true)}>Сохранить новой версией</button>}{!complete&&<><button className="button outline" type="button" disabled={!!busy} onClick={()=>download('docx',true)}>Word: заполнить на устройстве</button><small>Выберите все условия и статусы сторон; незаполненные реквизиты останутся в бланке.</small></>}<button type="button" className="quiet-btn" onClick={()=>setReset(v=>!v)}><RotateCcw size={15}/> Начать заново</button>{reset&&<div className="contract-reset"><p>Что нужно очистить?</p><button type="button" className="button outline button-small" onClick={()=>{setValues(p=>Object.fromEntries(Object.entries(p).filter(([key])=>/^status\d+$/.test(key)||key==='party_count')));setPreview(false);setErrors([]);savedId.current=null;setReset(false);setMessage('Поля очищены. Выбранные условия сохранены.');}}>Только поля</button><button type="button" className="button button-red button-small" onClick={()=>{setValues(defaultValues());setAnswers(defaultAnswers());setCustom({});setPreview(false);setErrors([]);savedId.current=null;setReset(false);setMessage('');}}>Поля и ответы</button><button type="button" className="button outline button-small" onClick={()=>setReset(false)}>Отмена</button></div>}</div>
    {(isVehicleSale||!!content.attachments?.length||!!content.tables?.length)&&<div className="contract-side-card contract-attachments"><strong>Приложения</strong>
     {isVehicleSale&&!content.attachments?.some(a=>a.id==='handover-act')&&<div className="contract-attachment-item"><span>Акт приёма-передачи автомобиля</span><button type="button" className="quiet-btn" onClick={()=>editAttachmentChoice('acceptance')}>Настроить акт приёма-передачи <ArrowRight size={14}/></button></div>}
     {isVehicleSale&&!content.tables?.some(a=>a.id==='installment_rows')&&<div className="contract-attachment-item"><span>График платежей</span><button type="button" className="quiet-btn" onClick={()=>editAttachmentChoice('payment')}>Настроить график платежей <ArrowRight size={14}/></button></div>}
     {(content.attachments||[]).map(a=><div className="contract-attachment-item" key={a.id}><span>{a.title.replace('Приложение — ','')}</span><div><button className="quiet-btn" disabled={!!busy} type="button" onClick={()=>downloadAnnex(a.id,'docx')} aria-label={a.title+' — Word'}>Word</button><button className="quiet-btn" disabled={!!busy} type="button" onClick={()=>downloadAnnex(a.id,'pdf')} aria-label={a.title+' — PDF'}>PDF</button></div></div>)}
     {(content.tables||[]).map(a=><div className="contract-attachment-item" key={a.id}><span>{a.title}</span><div><button className="quiet-btn" disabled={!!busy} type="button" onClick={()=>downloadTableAnnex(a.id,'docx')} aria-label={'Приложение — '+a.title+' — Word'}>Word</button><button className="quiet-btn" disabled={!!busy} type="button" onClick={()=>downloadTableAnnex(a.id,'pdf')} aria-label={'Приложение — '+a.title+' — PDF'}>PDF</button></div></div>)}
     {isVehicleSale&&!content.attachments?.length&&!content.tables?.length?<small>Добавляются только при выборе соответствующего условия.</small>:<small>Приложения можно скачать отдельно.</small>}</div>}
    <details className="contract-side-card contract-help"><summary>Как заполнить документ <ChevronDown size={15}/></summary><ol><li>Укажите стороны и их реквизиты.</li><li>Выберите варианты условий; заполните появившиеся поля.</li><li>Проверьте текст и скачайте файл.</li></ol></details>
    {related.length>0&&<div className="contract-side-card"><strong>Связанные шаблоны</strong>{related.map(x=><Link key={x.slug} className="contract-related" href={'/templates/'+x.slug+'/'}>{x.title}<ArrowRight size={15}/></Link>)}</div>}
    <div className="contract-privacy"><LockKeyhole size={15}/> Черновик хранится в браузере.</div>
   </aside>
  </div>
  <div className="contract-bottom-bar"><div><b>{complete?'Договор заполнен':'Договор в работе'}</b><small>{completion}% · {unresolved.length?unresolved.length+' осталось':'Можно скачать'}</small></div>{complete?<><button className="button outline" type="button" disabled={!!busy} onClick={()=>download('docx')}>Word</button><button className="button button-red" type="button" disabled={!!busy} onClick={()=>download('pdf')}>PDF <Download size={17}/></button></>:<button className="button button-red" type="button" onClick={()=>focusIssue()}>Далее <ArrowRight size={17}/></button>}</div>
  {message&&<div className="contract-toast" role="status"><span>{message}</span><button aria-label="Закрыть сообщение" onClick={()=>setMessage('')}>×</button></div>}
  <div className="contract-legal"><AlertCircle size={17}/> Перед подписанием проверьте соглашение и его применимость. Шаблон не заменяет индивидуальную юридическую консультацию.</div>
 </div>;
}
