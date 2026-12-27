'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import CounterpartyBook from '@/components/CounterpartyBook';
import {ArrowLeft,ArrowRight,Check,Download,FileText,LockKeyhole,RotateCcw,AlertCircle,Eye,LoaderCircle} from 'lucide-react';
import {basics,partyFields,termFields,compose,type Field,type Template,type Values,type Clause,type DocumentContent} from '@/lib/templates';
type Choice={id:string;title:string;options:string[];texts:string[]};
const q=(id:string,title:string,options:string[],texts:string[]):Choice=>({id,title,options,texts});
const choicesFor=(t:Template):Choice[]=>{
 const k=(t.slug+' '+t.title+' '+t.category).toLowerCase();
 const list:Choice[]=[];
 const add=(...items:Choice[])=>list.push(...items);
 add(
  q('term','Как определить срок исполнения?',['Конкретная дата','Период','График или этапы','До полного исполнения'],[
   'Срок исполнения определяется согласованной сторонами конкретной датой.',
   'Срок исполнения определяется согласованным периодом с момента наступления предусмотренного договором события.',
   'Исполнение осуществляется по согласованному графику с указанием этапов и сроков.',
   'Договор действует до полного исполнения сторонами принятых обязательств.'
  ]),
  q('payment','Как будет производиться оплата?',['Предоплата','После исполнения','Поэтапно','В рассрочку / по графику','Безвозмездно'],[
   'Оплата производится предварительно до начала исполнения обязательств.',
   'Оплата производится после исполнения обязательств и подтверждения результата.',
   'Оплата производится поэтапно после принятия соответствующих этапов.',
   'Оплата производится частями по согласованному графику.',
   'Обязательства исполняются безвозмездно.'
  ]),
  q('acceptance','Как подтвердить исполнение?',['Подписанием акта','По факту передачи / получения','Если нет замечаний в установленный срок','Отдельный акт не требуется'],[
   'Исполнение подтверждается двусторонним актом, подписанным сторонами.',
   'Исполнение подтверждается фактом передачи и получения результата.',
   'Результат считается принятым при отсутствии мотивированных замечаний в согласованный срок.',
   'Отдельный акт не составляется; исполнение подтверждается документами и фактическими действиями сторон.'
  ]),
  q('third','Можно ли привлекать третьих лиц?',['Да, без дополнительного согласия','Да, с предварительного согласия','Нет, исполнение лично'],[
   'Сторона вправе привлекать третьих лиц, оставаясь ответственной за их действия.',
   'Привлечение третьих лиц допускается с предварительного письменного согласия другой стороны.',
   'Обязательства исполняются стороной лично, без привлечения третьих лиц.'
  ]),
  q('penalty','Как определить ответственность за просрочку?',['Пени','Штраф','По законодательству','Не включать отдельное условие'],[
   'За просрочку начисляются пени в согласованном сторонами размере и порядке.',
   'За нарушение срока уплачивается штраф в согласованном сторонами размере.',
   'Ответственность определяется применимым законодательством.',
   'Отдельное условие о неустойке не включается.'
  ]),
  q('force','Включить условие о форс-мажоре?',['Да','Нет'],[
   'Сторона освобождается от ответственности за нарушение обязательств, вызванное обстоятельствами непреодолимой силы, при условии своевременного уведомления другой стороны.',
   'Отдельное расширенное условие не включается; применяются нормы законодательства.'
  ]),
  q('disputes','Как разрешать споры?',['Переговоры и претензия, затем суд','Переговоры, затем суд','Порядок определяется законом'],[
   'Споры разрешаются путём переговоров и письменной претензии; при недостижении соглашения — в компетентном суде.',
   'Стороны стремятся урегулировать спор путём переговоров; при недостижении соглашения обращаются в компетентный суд.',
   'Порядок разрешения споров определяется законодательством.'
  ])
 );
 if(/аренд|найм|прокат|хранен|пользовани/.test(k)){
  add(
   q('transfer','Как оформить передачу и возврат имущества?',['Двусторонний акт','Акт и фотофиксация состояния','Расписка / подтверждение'],[
    'Передача и возврат оформляются двусторонними актами с описанием состояния и комплектности.',
    'Передача и возврат оформляются актами с приложением фотофиксации состояния имущества.',
    'Передача и возврат подтверждаются распиской или иным письменным документом.'
   ]),
   q('deposit','Предусмотреть обеспечительный платёж?',['Да, возвращаемый после исполнения','Да, засчитывается в оплату','Нет'],[
    'Пользователь вносит обеспечительный платёж, который возвращается после надлежащего исполнения обязательств и возврата имущества.',
    'Внесённая обеспечительная сумма засчитывается в счёт платежей по договору в согласованном сторонами порядке.',
    'Обеспечительный платёж не устанавливается.'
   ]),
   q('utilities','Кто оплачивает содержание и коммунальные расходы?',['Собственник / наймодатель','Пользователь / наниматель','По фактическому потреблению','Не применимо'],[
    'Расходы по содержанию и коммунальным услугам несёт собственник / наймодатель.',
    'Расходы по содержанию и коммунальным услугам несёт пользователь / наниматель.',
    'Коммунальные и эксплуатационные расходы распределяются по фактическому потреблению и подтверждающим документам.',
    'Отдельное распределение коммунальных и эксплуатационных расходов не требуется.'
   ])
  );
 }
 if(/ремонт|строитель|подряд|монтаж|изготовлен|работ|ландшафт/.test(k)){
  add(
   q('materials','Кто предоставляет материалы и оборудование?',['Заказчик','Исполнитель / подрядчик','Обе стороны по перечню'],[
    'Материалы и оборудование предоставляет заказчик по согласованному перечню.',
    'Материалы и оборудование предоставляет исполнитель / подрядчик; их стоимость учитывается в цене.',
    'Материалы и оборудование предоставляются обеими сторонами в соответствии с согласованной спецификацией.'
   ]),
   q('estimate','Как согласовать смету и изменение цены?',['Твёрдая цена по смете','Ориентировочная смета с согласованием','Оплата по фактическим затратам'],[
    'Цена является твёрдой и определяется согласованной сметой; изменение допускается по письменному соглашению сторон.',
    'Смета является ориентировочной; дополнительные расходы предварительно согласуются с заказчиком.',
    'Стоимость определяется по фактически выполненным работам и подтверждённым расходам в согласованных пределах.'
   ]),
   q('defects','Как устранять недостатки результата?',['За счёт исполнителя','С уменьшением цены','Повторное выполнение / замена'],[
    'Недостатки, возникшие по вине исполнителя, устраняются им за свой счёт в согласованный срок.',
    'При наличии недостатков стороны могут согласовать соразмерное уменьшение цены.',
    'При наличии недостатков исполнитель повторно выполняет соответствующую часть работ либо заменяет результат.'
   ])
  );
 }
 if(/постав|купли|продаж|товар|дарени|перевоз|достав|транспорт|груз/.test(k)){
  add(
   q('delivery','Как организовать передачу и доставку?',['Самовывоз','Доставка передающей стороной','Транспортная компания'],[
    'Получатель самостоятельно организует получение предмета договора в согласованном месте.',
    'Передающая сторона организует доставку до согласованного адреса.',
    'Доставка осуществляется привлечённой транспортной организацией.'
   ]),
   q('quality','Как проверяется качество и комплектность?',['При получении','В течение согласованного срока','По отдельной спецификации'],[
    'Количество, комплектность и видимые недостатки проверяются получателем при передаче.',
    'Проверка качества проводится в течение согласованного срока после получения предмета договора.',
    'Требования к качеству и комплектности определяются согласованной спецификацией.'
   ]),
   q('risk','Когда переходят риски случайной утраты или повреждения?',['При передаче получателю','После доставки по адресу','По правилам законодательства'],[
    'Риск случайной утраты или повреждения переходит к получателю в момент фактической передачи.',
    'Риск случайной утраты или повреждения переходит после доставки предмета договора по согласованному адресу и подтверждения получения.',
    'Момент перехода риска определяется применимым законодательством.'
   ])
  );
 }
 if(/услуг|консультац|обучен|фото|видео|дизайн|разработ|сопровожд|уборк|реклам|маркетинг|ветеринар|перевод/.test(k)){
  add(
   q('format','В каком формате будет исполнение?',['Единым результатом','По этапам','Регулярно в течение периода'],[
    'Исполнение осуществляется единым объёмом с передачей согласованного результата.',
    'Исполнение осуществляется поэтапно с согласованием промежуточных результатов.',
    'Исполнение осуществляется регулярно в течение согласованного периода.'
   ]),
   q('revisions','Предусмотреть внесение правок?',['Ограниченное число правок','Правки до согласования результата','Дополнительные правки оплачиваются отдельно'],[
    'В стоимость включено согласованное количество циклов правок.',
    'Исполнитель вносит согласованные правки до подтверждения соответствия результата заданию.',
    'Дополнительные правки, выходящие за пределы задания, согласуются и оплачиваются отдельно.'
   ]),
   q('reporting','Как подтверждать оказание услуг?',['Акт оказанных услуг','Отчёт исполнителя','Автоматически по окончании периода'],[
    'Оказание услуг подтверждается актом, подписанным сторонами.',
    'Исполнитель предоставляет отчёт о выполненных действиях и достигнутых результатах.',
    'Услуги считаются оказанными по окончании согласованного периода при отсутствии мотивированных замечаний.'
   ])
  );
 }
 if(/лиценз|авторск|интеллект|логотип|товарн|франшиз|исключительн|sublicenz/.test(k)){
  add(
   q('rights','Как передаются права на результат?',['Исключительное право передаётся','Предоставляется лицензия','Права остаются у правообладателя'],[
    'Исключительное право на результат передаётся в объёме и порядке, согласованных сторонами.',
    'Правообладатель предоставляет лицензию на использование результата в согласованных пределах.',
    'Исключительные права сохраняются за правообладателем; другой стороне предоставляется только согласованное право использования.'
   ]),
   q('territory','На какую территорию распространяются права?',['Весь мир','Российская Федерация','Территория по соглашению сторон'],[
    'Права предоставляются на территории всех стран мира.',
    'Права предоставляются на территории Российской Федерации.',
    'Территория использования определяется отдельным соглашением сторон.'
   ]),
   q('portfolio','Можно ли использовать результат в портфолио?',['Да, с указанием автора','Только с письменного согласия','Нет'],[
    'Автор вправе включить результат в портфолио с указанием своего авторства, если это не раскрывает конфиденциальные сведения.',
    'Использование результата в портфолио допускается только с предварительного письменного согласия заказчика.',
    'Использование результата в портфолио не допускается.'
   ])
  );
 }
 if(/за[её]м|займ|рассроч|уступк|залог|финанс/.test(k)){
  add(
   q('repayment','Как вернуть денежные средства?',['Единовременно','По графику платежей','Досрочно по уведомлению'],[
    'Возврат денежных средств производится единовременно в установленную договором дату.',
    'Возврат денежных средств производится частями в соответствии с согласованным графиком платежей.',
    'Досрочный возврат допускается при предварительном уведомлении другой стороны.'
   ]),
   q('interest','Как определить проценты и дополнительные платежи?',['По ставке, указанной в договоре','Без начисления процентов','По отдельному графику'],[
    'Проценты начисляются по ставке и в порядке, согласованных сторонами в договоре.',
    'Проценты за пользование денежными средствами не начисляются.',
    'Порядок начисления и уплаты процентов определяется отдельным графиком, являющимся частью договора.'
   ])
  );
 }
 if(/трудов|работник|дистанцион|ученичес/.test(k)){
  add(
   q('workmode','Какой режим работы установить?',['На территории работодателя','Дистанционно','Смешанный режим'],[
    'Работа выполняется на территории работодателя по установленному адресу.',
    'Работа выполняется дистанционно с использованием информационно-телекоммуникационных сетей.',
    'Работа выполняется в смешанном режиме с чередованием дистанционной работы и присутствия на территории работодателя.'
   ]),
   q('probation','Устанавливать испытательный срок?',['Да, в пределах закона','Нет'],[
    'Работнику устанавливается испытательный срок в пределах и на условиях, допускаемых трудовым законодательством.',
    'Испытательный срок не устанавливается.'
   ])
  );
 }
 if(/претензи|расторж|возврат-денег|акт-|расписк|доверенност|соглашен|торг-12/.test(k)){
  add(
   q('response','Какой срок предоставить для ответа?',['В срок, установленный законом','Конкретный срок в документе','Без отдельного срока'],[
    'Срок ответа определяется применимым законодательством.',
    'Получатель направляет ответ в течение срока, указанного в документе.',
    'Отдельный срок ответа не устанавливается.'
   ]),
   q('deliveryproof','Как подтвердить получение документа?',['Лично под подпись','Заказным письмом','Электронным сообщением'],[
    'Получение документа подтверждается личной подписью адресата.',
    'Документ направляется заказным письмом с подтверждением отправки и вручения.',
    'Документ направляется по согласованному электронному адресу или иному согласованному каналу связи.'
   ])
  );
 }
 return list;
};

function InputField({field,value,onChange,error}:{field:Field;value:string;onChange:(value:string)=>void;error:boolean}){return <div className="field"><label htmlFor={field.id}>{field.label}{field.required?<span className="required"> *</span>:<span className="optional"> — необязательно</span>}</label>{field.type==='textarea'?<textarea id={field.id} value={value} placeholder={field.placeholder} rows={3} onChange={e=>onChange(e.target.value)} aria-invalid={error} maxLength={3000}/>:field.type==='select'?<select id={field.id} value={value} onChange={e=>onChange(e.target.value)} aria-invalid={error}><option value="">Выберите вариант</option>{field.options?.map(x=><option key={x}>{x}</option>)}</select>:<input id={field.id} type={field.type==='date'?'date':'text'} value={value} placeholder={field.placeholder} onChange={e=>onChange(e.target.value)} aria-invalid={error} maxLength={500}/>} {error&&<small className="field-error">Заполните это поле</small>}</div>}

const dependentFields=(answers:Record<string,string>):Field[]=>{
 const out:Field[]=[];
 const add=(id:string,label:string,placeholder:string,type:Field['type']='text')=>out.push({id,label,placeholder,type,required:true});
 const term=answers.term;
 if(term==='Конкретная дата')add('detail_term_date','Дата исполнения / окончания','Выберите дату','date');
 if(term==='Период')add('detail_term_period','Продолжительность периода','Например: 30 календарных дней');
 if(term==='График или этапы')add('detail_term_schedule','График и этапы','Укажите этапы, даты и результат каждого этапа','textarea');
 const payment=answers.payment;
 if(payment==='Предоплата'){add('detail_payment_amount','Размер предоплаты','Например: 50% или 30 000 ₽');add('detail_payment_date','Срок предоплаты','Выберите дату','date');}
 if(payment==='После исполнения'){add('detail_payment_after','Срок оплаты после исполнения','Например: 5 рабочих дней');}
 if(payment==='Поэтапно'||payment==='В рассрочку / по графику')add('detail_payment_schedule','График платежей','Укажите суммы, даты и этапы платежей','textarea');
 if(answers.acceptance==='Если нет замечаний в установленный срок')add('detail_acceptance_period','Срок проверки результата','Например: 5 рабочих дней');
 if(answers.penalty==='Пени'||answers.penalty==='Штраф'){add('detail_penalty_rate','Размер неустойки','Например: 0,1% за каждый день просрочки');add('detail_penalty_limit','Предельный размер неустойки','Например: не более 10% цены договора');}
 if(answers.deposit==='Да, возвращаемый после исполнения'||answers.deposit==='Да, засчитывается в оплату')add('detail_deposit_amount','Размер обеспечительного платежа','Укажите сумму в рублях');
 if(answers.delivery==='Доставка передающей стороной'||answers.delivery==='Транспортная компания'){add('detail_delivery_address','Адрес доставки','Укажите полный адрес','textarea');add('detail_delivery_payer','Кто оплачивает доставку','Например: поставщик / покупатель');}
 if(answers.rights==='Предоставляется лицензия'){add('detail_license_term','Срок лицензии','Например: 3 года');add('detail_license_methods','Способы использования','Перечислите разрешённые способы использования','textarea');}
 if(answers.territory==='Территория по соглашению сторон')add('detail_rights_territory','Территория использования','Укажите страны или регионы');
 if(answers.revisions==='Ограниченное число правок')add('detail_revision_count','Количество циклов правок','Например: 2 цикла');
 if(answers.probation==='Да, в пределах закона')add('detail_probation_period','Продолжительность испытательного срока','Укажите срок');
 if(answers.response==='Конкретный срок в документе')add('detail_response_period','Срок для ответа','Например: 10 календарных дней');
 return out;
};

export default function Builder({template:t}:{template:Template}){
 const choices=useMemo(()=>choicesFor(t),[t]),groups=useMemo(()=>[basics,partyFields(t),termFields(t)],[t]);
 const [values,setValues]=useState<Values>({}),[answers,setAnswers]=useState<Record<string,string>>({}),[custom,setCustom]=useState<Record<string,string>>({}),[step,setStep]=useState(0),[errors,setErrors]=useState<string[]>([]),[format,setFormat]=useState<'pdf'|'docx'|null>(null),[message,setMessage]=useState(''),[confirmReset,setConfirmReset]=useState(false),[showPreview,setShowPreview]=useState(false);
 const conditionalFields=useMemo(()=>dependentFields(answers),[answers]),fields=useMemo(()=>[...groups.flat(),...conditionalFields],[groups,conditionalFields]);
 const formTop=useRef<HTMLDivElement>(null),base=useMemo(()=>compose(t,values),[t,values]);
 useEffect(()=>{try{const raw=localStorage.getItem('dogovor-online-draft-'+t.slug);if(raw){const saved=JSON.parse(raw);if(saved&&typeof saved==='object'){setValues(saved.values||{});setAnswers(saved.answers||{});setCustom(saved.custom||{});}}}catch{}},[t.slug]);
 useEffect(()=>{try{localStorage.setItem('dogovor-online-draft-'+t.slug,JSON.stringify({values,answers,custom,savedAt:new Date().toISOString()}));}catch{}},[t.slug,values,answers,custom]);
 const content=useMemo(()=>{const selected=choices.flatMap(q=>{const a=answers[q.id];if(!a||a==='Свой вариант'||a==='Не предусматривать'||a==='Не включать'||(q.id==='force'&&a==='Нет')||(q.id==='penalty'&&a.startsWith('Не включать')))return [];const i=q.options.indexOf(a);return [{id:q.id,clause:{title:q.title,text:i>=0?q.texts[i]:a}}];});const own=choices.filter(q=>answers[q.id]==='Свой вариант'&&custom[q.id]?.trim()).map(q=>({id:q.id,clause:{title:q.title,text:custom[q.id].trim()}}));const placement:Record<string,RegExp>={term:/срок|период|график|действия договора/i,payment:/стоим|цен|оплат|расч[её]т|вознагражден/i,acceptance:/при[её]м|сдач|передач|отч[её]т/i,third:/права и обязанности|обязанност|исполнени/i,penalty:/ответствен|неустойк/i,force:/непреодол|форс-мажор/i,disputes:/спор|претензи/i,delivery:/предмет|передач|достав|качеств|комплект/i,materials:/материал|оборудован|смет|дефект|недостат/i,format:/предмет|объ[её]м|услуг|этап|результат/i,rights:/прав|интеллект|лиценз/i,transfer:/передач|возврат|состояни/i,deposit:/обеспеч|залог/i,utilities:/коммунал|расход|содержан/i,estimate:/смет|цен|расход/i,defects:/недостат|дефект|гарант/i,quality:/качеств|комплект|при[её]м/i,risk:/риск|ответствен/i,revisions:/правк|изменен|результат/i,reporting:/отч[её]т|при[её]м|исполнен/i,territory:/территор|лиценз|прав/i,portfolio:/автор|портфолио|прав/i,repayment:/возврат|платеж|расч[её]т/i,interest:/процент|вознагражден|оплат/i,workmode:/режим|работ|место/i,probation:/испытан|срок|работ/i,response:/срок|ответ|претензи/i,deliveryproof:/уведомлен|направлен|получен/i};const all=[...selected,...own];const used=new Set<number>();const sections=base.sections.flatMap((section,index)=>{const add=all.filter((x,i)=>!used.has(i)&&placement[x.id]?.test(section.title));add.forEach(x=>used.add(all.indexOf(x)));return [section,...add.map(x=>x.clause)];});const remaining=all.filter((x,i)=>!used.has(i)).map(x=>x.clause);const conclusion=sections.findIndex(s=>/заключительн/i.test(s.title));sections.splice(conclusion<0?sections.length:conclusion,0,...remaining);const details=conditionalFields.filter(f=>values[f.id]?.trim()).map(f=>({title:f.label,text:values[f.id].trim()}));const detailIndex=sections.findIndex(x=>/заключительн/i.test(x.title));sections.splice(detailIndex<0?sections.length:detailIndex,0,...details);return {...base,sections};},[base,choices,answers,custom,conditionalFields,values]);
 const required=fields.filter(f=>f.required),filled=required.filter(f=>values[f.id]?.trim()).length,answered=choices.filter(q=>!!answers[q.id]&&(answers[q.id]!=='Свой вариант'||!!custom[q.id]?.trim())).length,completion=Math.round((filled+answered)/Math.max(1,required.length+choices.length)*100);
 function go(n:number){setStep(n);setErrors([]);setMessage('');if(window.innerWidth<900)setTimeout(()=>formTop.current?.scrollIntoView({behavior:'smooth',block:'start'}),50);}
 function update(id:string,v:string){setValues(p=>({...p,[id]:v}));setErrors(p=>p.filter(x=>x!==id));setMessage('');}
 function validateChoices(){const m=choices.filter(q=>!answers[q.id]||(answers[q.id]==='Свой вариант'&&!custom[q.id]?.trim())).map(q=>'choice_'+q.id);if(m.length){setErrors(m);document.getElementById(m[0])?.scrollIntoView({behavior:'smooth',block:'center'});return false;}return true;}
 function validateFields(){const m=fields.filter(f=>f.required&&!values[f.id]?.trim()).map(f=>f.id);if(m.length){setErrors(m);document.getElementById(m[0])?.focus();return false;}return true;}
 async function exportFile(type:'pdf'|'docx'){if(format)return;if(!validateChoices()){go(0);return;}if(!validateFields()){go(1);return;}setFormat(type);setMessage('');try{const m=await import('@/lib/export');await (type==='pdf'?m.exportPdf(content,t.slug):m.exportDocx(content,t.slug));try{const key='dogovor-online-documents-v1',raw=localStorage.getItem(key),docs=raw?JSON.parse(raw):[];const saved={id:Date.now().toString(36),slug:t.slug,title:content.title,updatedAt:new Date().toISOString(),content:content as DocumentContent};localStorage.setItem(key,JSON.stringify([saved,...(Array.isArray(docs)?docs:[])]));}catch(e){console.warn('Не удалось сохранить документ в локальный кабинет',e);}setMessage('Документ сформирован и добавлен в «Мои документы».');}catch(e){console.error(e);setMessage('Не удалось сформировать файл. Попробуйте ещё раз.');}finally{setFormat(null);}}
 const stepNames=['Выбор условий','Заполнение полей','Скачивание'];
 return <><div className="builder-steps" role="navigation" aria-label="Этапы конструктора">{stepNames.map((label,i)=><button key={label} className={'builder-step '+(step===i?'active':step>i?'complete':'')} disabled={i>step} onClick={()=>i<step&&go(i)} aria-current={i===step?'step':undefined}><span>{i<step?<Check size={16}/>:i+1}</span><b>{label}</b></button>)}</div><div className="builder-layout"><div ref={formTop} className="form-panel"><div className="form-head"><div><span className="kicker">ШАГ {step+1} ИЗ 3</span><h2>{stepNames[step]}</h2></div><span className="progress-percent">{completion}%</span></div><div className="progress-track"><div style={{width:completion+'%'}}/></div>
 {step===0&&<div className="choice-panel"><p className="form-sub">Выберите подходящие условия. От ваших ответов зависит содержание итогового документа. Если условие не подходит, выберите «Не предусматривать».</p>{choices.map((q,i)=><section className="condition-card" id={'choice_'+q.id} key={q.id}><div className="condition-heading"><span>{i+1}</span><h3>{q.title}</h3></div><div className="condition-options">{Array.from(new Set([...q.options,'Не предусматривать','Свой вариант'])).map(option=><label key={option} className={'condition-option '+(answers[q.id]===option?'selected':'')}><input type="radio" name={q.id} value={option} checked={answers[q.id]===option} onChange={()=>{setAnswers(p=>({...p,[q.id]:option}));setErrors(p=>p.filter(x=>x!=='choice_'+q.id));}}/><span className="fake-radio"/><span>{option}</span></label>)}</div>{answers[q.id]==='Свой вариант'&&<textarea className="custom-condition" value={custom[q.id]||''} onChange={e=>setCustom(p=>({...p,[q.id]:e.target.value}))} placeholder="Введите собственную формулировку условия..." rows={3}/ >}{errors.includes('choice_'+q.id)&&<small className="field-error">Выберите вариант или введите своё условие</small>}</section>)}<div className="form-actions"><button type="button" className="quiet-btn" onClick={()=>setConfirmReset(true)}><RotateCcw size={16}/> Очистить</button><button type="button" className="button button-red" onClick={()=>validateChoices()&&go(1)}>Продолжить <ArrowRight size={18}/></button></div></div>}
 {step===1&&<div><p className="form-sub">Заполните данные сторон и условия сделки. Связанные сведения автоматически появятся в тексте и реквизитах документа.</p><form onSubmit={e=>{e.preventDefault();if(validateFields())go(2);}} noValidate><CounterpartyBook values={values} onChange={update}/><div className="field-groups"><section className="field-group"><h3>Общие сведения о документе</h3><div className="fields">{groups[0].map(f=><InputField key={f.id} field={f} value={values[f.id]||''} error={errors.includes(f.id)} onChange={v=>update(f.id,v)}/>)}</div></section><section className="field-group"><h3>Стороны договора</h3><div className="fields">{groups[1].map(f=><InputField key={f.id} field={f} value={values[f.id]||''} error={errors.includes(f.id)} onChange={v=>update(f.id,v)}/>)}</div></section><section className="field-group"><h3>Предмет и индивидуальные условия</h3><div className="fields">{groups[2].map(f=><InputField key={f.id} field={f} value={values[f.id]||''} error={errors.includes(f.id)} onChange={v=>update(f.id,v)}/>)}</div></section>{conditionalFields.length>0&&<section className="field-group dependent-fields"><h3>Дополнительные сведения по выбранным условиям</h3><p className="form-sub">Эти поля появились в зависимости от ваших ответов на предыдущем шаге.</p><div className="fields">{conditionalFields.map(f=><InputField key={f.id} field={f} value={values[f.id]||''} error={errors.includes(f.id)} onChange={v=>update(f.id,v)}/>)}</div></section>}</div><div className="form-actions"><button type="button" className="button outline" onClick={()=>go(0)}><ArrowLeft size={17}/> Назад к условиям</button><button type="submit" className="button button-red">Продолжить <ArrowRight size={18}/></button></div></form></div>}
 {step===2&&<div className="download-panel"><div className="ready-icon"><Check size={28}/></div><h3>Документ готов к проверке</h3><p>Проверьте сформированный текст справа. Вы можете вернуться к выбору условий или заполнению полей.</p><div className="legal-download-note"><AlertCircle size={18}/><p><strong>Перед подписанием проверьте документ.</strong> Шаблон носит информационный характер и не является юридической консультацией. <a href="/dogovor-online/terms/">Условия использования</a>.</p></div><button className="download-option" disabled={!!format} onClick={()=>exportFile('pdf')}><span className="file-badge pdf"><FileText size={20}/><b>PDF</b></span><span><strong>Скачать PDF</strong><small>Для просмотра и печати</small></span>{format==='pdf'?<LoaderCircle className="spin" size={22}/>:<Download size={22}/>}</button><button className="download-option" disabled={!!format} onClick={()=>exportFile('docx')}><span className="file-badge word"><FileText size={20}/><b>DOCX</b></span><span><strong>Скачать Word</strong><small>Для редактирования</small></span>{format==='docx'?<LoaderCircle className="spin" size={22}/>:<Download size={22}/>}</button>{message&&<p role="status" className="download-message">{message}</p>}<div className="form-actions"><button className="button outline" disabled={!!format} onClick={()=>go(1)}><ArrowLeft size={17}/> Изменить данные</button><button className="quiet-btn" disabled={!!format} onClick={()=>go(0)}><RotateCcw size={16}/> Изменить условия</button></div></div>}
 <div className="privacy-note"><LockKeyhole size={17}/> Введённые данные не отправляются на сервер.</div>{confirmReset&&<div className="reset-box" role="alert"><p>Что именно очистить?</p><div><button className="button button-red button-small" onClick={()=>{setValues({});setAnswers({});setCustom({});setConfirmReset(false);go(0)}}>Поля и условия</button><button className="button outline button-small" onClick={()=>{setValues({});setConfirmReset(false);go(1)}}>Только поля</button><button className="button outline button-small" onClick={()=>setConfirmReset(false)}>Отмена</button></div></div>}</div>
 <aside className="preview-panel"><button type="button" className="preview-mobile" onClick={()=>setShowPreview(!showPreview)}><Eye size={19}/> {showPreview?'Скрыть предпросмотр':'Показать предпросмотр'}</button><div className={'preview-content '+(showPreview||step===2?'show':'')}><div className="preview-top"><h2><Eye size={19}/> Предпросмотр</h2><span className="live-indicator"><i/> Обновляется автоматически</span></div><div className="preview-paper"><div className="draft-stamp">ПРОЕКТ ДОГОВОРА</div><h3>{content.title.toUpperCase()}</h3><div className="doc-meta">{content.meta}</div><p>{content.intro}</p>{content.sections.map((s,i)=><section key={i}><h4>{i+1}. {s.title}</h4><p>{s.text}</p></section>)}<h4>Реквизиты и подписи сторон</h4><div className="signature-grid">{content.signatures.map((s,i)=><div key={i}><b>{s.label}</b><p>{s.name}</p>{s.requisites&&<p>{s.requisites}</p>}<p>Подпись: __________</p></div>)}</div></div><div className="draft-note"><AlertCircle size={17}/><p>Черновик не является юридически проверенным шаблоном. Перед подписанием уточните полноту условий и реквизитов.</p></div></div></aside></div></>;
}
