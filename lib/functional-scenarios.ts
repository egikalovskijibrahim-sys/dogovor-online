import type {Clause,Field,Template} from './templates';
import type {ContractModel} from './contract-models';
import {fieldRef as f,choiceRef as q,type EditorChoice} from './service-editor';
import {tableField} from './document-tables';
import {ANNUAL_365,ANNUAL_ACTUAL,BASIS_365,BASIS_ACTUAL,loanBasis,singleLoanTerm} from './loan-calculations';

type Answers=Record<string,string>;
type Variant=[string,string,Field[]?];
const field=(id:string,label:string,type:Field['type']='text'):Field=>({id,label,placeholder:label,type,required:true});
const text=(id:string,label:string)=>field(id,label,'textarea');
const choice=(id:string,title:string,variants:Variant[],extra:Partial<EditorChoice>={}):EditorChoice=>({id,title,options:variants.map(v=>v[0]),texts:variants.map(v=>v[1]),details:Object.fromEntries(variants.map(v=>[v[0],v[2]||[]])),...extra});
const detail=(label:string,id:string,prompt:string,clause:string,type:Field['type']='text'):Variant=>[label,clause+' '+f(id)+'.',[field(id,prompt,type)]];
const optional=(id:string,title:string,prompt:string,clause:string,extra:Partial<EditorChoice>={})=>choice(id,title,[detail('Указать условия',id+'_terms',prompt,clause,'textarea')],{omit:true,...extra});
const chosen=(id:string,...answers:string[])=>(a:Answers)=>answers.includes(a[id]);
const partyPerson=(side:1|2)=>(_a:Answers,v?:Answers)=>['Физическое лицо','Самозанятый','Иностранный гражданин'].includes(v?.['status'+side]||'');
const paid=(id:string)=>(a:Answers)=>!!a[id]&&a[id]!=='Безвозмездно';
/** Independent functional scenarios.  No third-party clause text or UI is embedded. */
export function completeFunctionalScenarios(t:Template,kind:string,m:ContractModel):ContractModel {
 const get=(id:string)=>m.choices.find(c=>c.id===id);
 const insert=(anchor:string,items:EditorChoice[],before=false)=>{
  const add=items.filter(item=>!get(item.id));if(!add.length)return;
  const tokens=add.map(item=>q(item.id)).join('\n');
  const section=m.sections.find(s=>s.text.includes(q(anchor)))||m.sections.find(s=>s.title===anchor);
  if(section&&section.text.includes(q(anchor)))section.text=section.text.replace(q(anchor),before?tokens+'\n'+q(anchor):q(anchor)+'\n'+tokens);
  else if(section)section.text+='\n'+tokens;
  else {const fallback=m.sections[m.sections.length-2]||m.sections[0];fallback.text+='\n'+tokens;}
  m.choices.push(...add);
 };
 const section=(title:string,items:EditorChoice[])=>{
  const add=items.filter(item=>!get(item.id));if(!add.length)return;
  const at=m.sections.findIndex(s=>/Дополнительные (условия|договорённости)/.test(s.title));
  m.sections.splice(at<0?m.sections.length:at,0,{title,text:add.map(x=>q(x.id)).join('\n')});
  m.choices.push(...add);
 };
 const variants=(id:string,items:Variant[])=>{
  const c=get(id);if(!c)return;
  for(const [name,body,fields] of items){if(c.options.includes(name))continue;c.options.push(name);c.texts.push(body);c.details={...c.details,[name]:fields||[]};}
 };
 const restrict=(id:string,filter:(a:Answers,v?:Answers)=>boolean)=>{const c=get(id);if(c){const prior=c.when;c.when=(a,v)=>(!prior||prior(a,v))&&filter(a,v);}};
 const reorder=(anchor:string,id:string,before=false)=>{
  if(!get(anchor)||!get(id)||anchor===id)return;
  const section=m.sections.find(s=>s.text.includes(q(anchor)));if(!section)return;
  for(const s of m.sections)s.text=s.text.split('\n').filter(line=>line.trim()!==q(id)).join('\n');
  section.text=section.text.replace(q(anchor),before?q(id)+'\n'+q(anchor):q(anchor)+'\n'+q(id));
 };
 // Use distinct controls for payment components. Keep the existing option IDs
 // stable, and preserve old drafts with the migration in the editor.
 const replaceVariant=(id:string,label:string,body:string,fields:Field[])=>{
  const c=get(id);if(!c)return;const i=c.options.indexOf(label);if(i<0)return;
  c.texts[i]=body;c.details={...c.details,[label]:fields};
 };
 const amount=(id:string,label:string,max?:number):Field=>({...field(id,label),numeric:{min:0,max}});
 const duration=(id:string):Field=>({...field(id,'Количество единиц срока'),numeric:{min:1,integer:true}});
 const periodUnit=(id:string):Field=>({id,label:'Единица срока',type:'select',options:['календарных дней','рабочих дней','недель','месяцев'],required:true});
 const advanceLabel=kind==='serviceBase'?'Частичный аванс':'Частичная предоплата';
 if(get('payment')){
  replaceVariant('payment',advanceLabel,
    'Предоплата составляет '+f('structured_advance_amount')+' руб. и перечисляется не позднее '+f('structured_advance_date')+'. Оставшаяся сумма '+f('structured_balance_amount')+' руб. перечисляется в течение '+f('structured_balance_days')+' '+f('structured_balance_unit')+' после '+f('structured_balance_event')+'.',
    [amount('structured_advance_amount','Сумма аванса, ₽'),field('structured_advance_date','Крайняя дата аванса','date'),amount('structured_balance_amount','Остаток к оплате, ₽'),duration('structured_balance_days'),periodUnit('structured_balance_unit'),{id:'structured_balance_event',label:'От какого события считать срок',type:'select',options:['передачи товара или результата','подписания документа о приёмке','получения счёта','исполнения обязательства'],required:true}]);
  variants('payment',[
   ['Аванс в процентах','Предоплата составляет '+f('advance_percent')+'% согласованной цены и перечисляется не позднее '+f('advance_percent_date')+'. Остаток цены перечисляется в течение '+f('advance_percent_days')+' '+f('advance_percent_unit')+' после исполнения обязательства.',[amount('advance_percent','Размер аванса, %',100),field('advance_percent_date','Дата предоплаты','date'),duration('advance_percent_days'),periodUnit('advance_percent_unit')]],
   ['После выставления счёта','Оплата производится в течение '+f('invoice_days')+' '+f('invoice_unit')+' после получения счёта.',[duration('invoice_days'),periodUnit('invoice_unit')]],
   ['По таблице платежей','Суммы и сроки расчётов определяются следующей таблицей: '+f('structured_payment_rows')+'.',[tableField('structured_payment_rows','График расчётов',[{label:'Дата или событие'},{label:'Сумма, ₽',numeric:true},{label:'Назначение платежа'}])]]
  ]);
 }
 const taxId=kind==='serviceBase'?'service_tax':'tax';
 if(get(taxId)){
  variants(taxId,[
   ['В том числе НДС','Согласованная цена включает НДС: ставка '+f('vat_included_rate')+'%, сумма налога '+f('vat_included_sum')+' руб.',[amount('vat_included_rate','Применимая ставка, %',100),amount('vat_included_sum','Сумма НДС, ₽')]],
   ['НДС сверх цены','НДС начисляется сверх согласованной цены по ставке '+f('vat_extra_rate')+'%; сумма налога '+f('vat_extra_sum')+' руб.',[amount('vat_extra_rate','Применимая ставка, %',100),amount('vat_extra_sum','Сумма НДС, ₽')]],
   ['Освобождение или необлагаемая операция','НДС не предъявляется по следующему основанию: '+f('vat_exemption_basis')+'.',[text('vat_exemption_basis','Основание неприменения НДС')]],
   ['Нулевая ставка','Стороны указывают ставку НДС 0%; основание применения: '+f('vat_zero_basis')+'.',[field('vat_zero_basis','Основание применения нулевой ставки')]]
  ]);
 }
 const fee=['service','serviceBase','work','digital','education','cargo'].includes(kind);
 const rent=['rent','housing','vehicleRent','freeUse'].includes(kind);
 const loan=['loan','interestLoan','freeLoan'].includes(kind);
 const employment=['employment','remoteEmployment'].includes(kind);
 const realEstate=['prodazha-garazha','prodazha-zemli','arenda','arenda-ofisa','arenda-garazha','arenda-sklada','arenda-parkinga','arenda-zemelnogo-uchastka','subarenda-pomeshcheniya','arenda-reklamnogo-mesta','dogovor-arendy-kvartiry','dogovor-arendy-komnaty','dogovor-arendy-doma','naym-zhilya'].includes(t.slug);
 const forms=['claim','act','receipt','authority','amendment','termination','installment','settlement'].includes(kind);
 // Structured, mutually exclusive liability choices. Old explanation fields
 // remain in the draft and are used as the calculation basis / circumstances.
 const sanction=(id:string,title:string,subject:string,extra:Partial<EditorChoice>={})=>{
  const rate=amount(id+'_daily_percent','Пени за день, %');
  const sum=amount(id+'_fixed_amount','Размер штрафа, ₽');
  const basis=text(id+'_rate','База начисления и ограничение размера пени');
  const grounds=text(id+'_sum','Основание и порядок уплаты штрафа');
  const combined=text(id+'_combined','База и предел пени, основания уплаты штрафа');
  const c=choice(id,title,[
   ['Пени за просрочку',subject+': за каждый день просрочки при наличии оснований ответственности начисляется пеня в размере '+f(rate.id)+'% от согласованной расчётной базы. База и предел начисления: '+f(basis.id)+'.',[rate,basis]],
   ['Разовый штраф',subject+': при наличии оснований ответственности уплачивается штраф в размере '+f(sum.id)+' руб. Основание и порядок уплаты: '+f(grounds.id)+'.',[sum,grounds]],
   ['Пени и штраф',subject+': при наличии оснований ответственности начисляется пеня '+f(rate.id)+'% за день просрочки и взимается штраф '+f(sum.id)+' руб. Условия их расчёта и применения: '+f(combined.id)+'.',[rate,sum,combined]]
  ],{omit:true,...extra});
  c.optionLabels={...c.optionLabels,'Пени за просрочку':'Пени за каждый день просрочки','Разовый штраф':'Фиксированный штраф','Пени и штраф':'Пени и фиксированный штраф'};
  return c;
 };
 // Preset tax rates are choices, not tax advice: the parties must determine
 // which rate applies to the transaction. Keep old manually entered rates.
 const addVatPresets=(id:string)=>{
  if(!get(id))return;
  variants(id,[22,10,5,7].map((rate):Variant=>[
   'НДС '+rate+'%',
   'При расчётах применяется согласованная ставка НДС '+rate+'%; сумма налога '+f('preset_vat_sum')+' руб. учитывается '+f('preset_vat_mode')+'.',
   [amount('preset_vat_sum','Сумма НДС, ₽'),{id:'preset_vat_mode',label:'Как налог учитывается в цене',type:'select',options:['в составе согласованной цены','сверх согласованной цены'],required:true}]
  ]));
 };
 addVatPresets(taxId);
 const paymentWay=(id:string)=>variants(id,[
  ['СБП','Оплата производится переводом через Систему быстрых платежей по реквизитам получателя.'],
  detail('Другой канал расчётов',id+'_channel','Идентификатор получателя и порядок перевода','Согласованный способ оплаты:','textarea')
 ]);
 ['payment_method','service_payment_method'].forEach(paymentWay);
 if(get('payment'))variants('payment',[
  detail('В день приёмки','final_acceptance_pay','Срок или событие расчёта','Оплата при приёмке производится в согласованный срок:'),
  detail('На установленную дату','final_pay_date','Дата платежа','Оплата должна поступить не позднее','date')
 ]);
 if(get('contract_notice'))variants('contract_notice',[
  detail('Электронный документооборот','final_edo','Система ЭДО и идентификаторы','Электронный обмен ведётся через'),
  detail('Почтовое отправление','final_post','Почтовые адреса / способ доставки','Юридически значимые сообщения направляются по следующим адресам:','textarea'),
  detail('Мессенджер','final_messenger','Сервис и идентификаторы сторон','Допустимый канал для согласованных сообщений:'),
  ['Личное вручение','Сообщения передаются уполномоченному получателю с фиксацией вручения.'],
  ['Курьерская доставка','Документы доставляются курьером с подтверждением вручения адресату.'],
  ['Любой согласованный способ','Стороны могут использовать любую согласованную форму доставки сообщений, позволяющую подтвердить отправку и получение, с учётом обязательных требований закона.']
 ]);
 if(get('disputes'))variants('disputes',[
  detail('Согласованная подсудность','final_jurisdiction','Суд или территориальная подсудность','Споры рассматриваются в согласованном суде в пределах допустимого законом изменения подсудности:'),
  ['По общим правилам','Если спор не урегулирован, стороны обращаются в компетентный суд.']
 ]);
 if(!forms&&!employment&&kind!=='serviceBase'){
  section('Оформление и срок действия',[
   choice('final_validity','До какого момента действует документ?',[
    ['До выполнения обязательств','Договор действует до исполнения согласованных обязательств с сохранением условий, рассчитанных на более поздний период.'],
    detail('До указанной даты','final_valid_until','Окончание срока договора','Срок действия установлен до','date'),
    detail('На определённый период','final_valid_period','Продолжительность действия','Срок действия договора составляет'),
    ['Бессрочно','Дата окончания действия отдельно не установлена.']
   ],{omit:true}),
   choice('final_execution','В каком виде подписывается документ?',[
    ['Бумажные экземпляры','Каждая сторона получает подписанный экземпляр документа.'],
    detail('Электронный обмен','final_execution_channel','Способ подписания и обмена','Стороны согласовали допустимый способ электронного подписания и обмена:','textarea')
   ],{omit:true}),
   optional('final_appendix','Нужен перечень дополнительных приложений?','Названия, номера и назначение приложений','К договору относятся следующие согласованные приложения:'),
   choice('final_attachment_mode','Подготовить отдельный сопроводительный документ?',[(fee||rent||['sale','vehicleSale','gift','vehicleGift','exchange','supply','storage','assignment','pledge'].includes(kind))?['Проект акта передачи','Стороны могут оформить фактическую передачу отдельным актом.']:['Подтверждение исполнения','Фактическое исполнение может быть отражено отдельным документом.'],['Перечень приложений','Согласованный перечень документов оформляется в приложении.']],{omit:true})
  ]);
 }
 // Distinguish delivery from acceptance and preserve explicit timing choices.
 if(fee){
  if(kind==='serviceBase'){
   variants('third',[['Сотрудники исполнителя','Исполнитель организует выполнение задания силами своих сотрудников и отвечает за результат.']]);
   variants('service_start',[['После полной оплаты','Исполнение начинается после поступления полной согласованной оплаты.'],['По согласованному решению сторон','Дата начала согласуется до начала исполнения.']]);
   variants('service_price_kind',[
    detail('Расчёт после выполнения','final_service_price_formula','Формула определения цены','Размер вознаграждения рассчитывается по результатам исполнения по следующим правилам:','textarea'),
    ['Безвозмездно','Вознаграждение за описанные услуги не предусмотрено.']
   ]);
   for(const id of ['service_tax','payment','service_payment_method'])restrict(id,paid('service_price_kind'));
   variants('payment',[
    detail('В момент оказания','final_service_immediate','Условие расчёта','Оплата производится при оказании услуг на следующих условиях:'),
    detail('По ежемесячному графику','final_service_monthly','День месяца и период','Периодические платежи перечисляются по следующему правилу:'),
    detail('Приёмка результата','final_service_accept_pay','Срок после принятия результата','Расчёт производится по факту приёмки услуги:'),
    ['Не устанавливать отдельный срок','Срок оплаты отдельно не установлен.']
   ]);
   variants('service_validity',[detail('На определённый период','final_service_valid_period','Продолжительность','Договор действует в течение'),detail('С продлением','final_service_renew','Период и срок отказа от продления','Продление действия осуществляется по следующим условиям:','textarea'),['Без конечной даты','Стороны не определяют конечную дату действия договора.']]);
   variants('service_termination',[detail('ЭДО','final_service_edo','Система электронного обмена','Документы передаются через'),detail('Мессенджер','final_service_msg','Канал связи','Стороны используют для сообщений')]);
   insert('service_price_kind',[choice('final_service_expenses','Как относятся на заказ расходы исполнителя?',[
    ['Уже включены','Обычные расходы исполнителя учтены в вознаграждении.'],
    detail('Возмещаются дополнительно','final_service_expense_details','Состав расходов и порядок подтверждения','Дополнительные расходы возмещаются по следующим правилам:','textarea')],{omit:true,when:paid('service_price_kind')})]);
   insert('service_defects',[optional('final_service_guarantee','Нужна отдельная гарантия результата?','Продолжительность и условия гарантии','Стороны установили дополнительные гарантийные условия:'),choice('final_service_defect_remedy','Как решаются претензии к качеству?',[
    ['Исправление','Согласованные недостатки устраняются исполнителем.'],['Повторное оказание','По согласованному требованию услуга выполняется повторно.'],detail('Компенсация','final_service_defect_refund','Размер и порядок возврата','Согласованный порядок возмещения:','textarea')],{omit:true})]);
   insert('service_confidential',[choice('final_service_ip','Что происходит с интеллектуальными правами на созданный результат?',[
    detail('Переход заказчику','final_service_ip_transfer','Объект и момент перехода','Стороны согласовали переход исключительного права по следующим параметрам:','textarea'),
    detail('Сохраняются у исполнителя','final_service_ip_license','Предоставляемые заказчику способы использования','Права сохраняются у исполнителя; согласованные способы использования заказчиком:','textarea')],{omit:true})]);
   section('Дополнительные условия исполнения',[optional('final_service_exit','Согласовать специальный порядок отказа?','Основания, уведомление и взаиморасчёты','Отказ и расчёты при прекращении осуществляются в согласованном порядке:'),optional('final_appendix','Приложения к договору','Названия и номера приложений','Согласованы приложения:'),choice('final_attachment_mode','Подготовить отдельный сопроводительный документ?',[[ 'Проект акта оказанных услуг','Фактическое оказание услуг может подтверждаться отдельным актом.'],['Перечень приложений','Согласованный перечень документов оформляется в отдельном приложении.']],{omit:true})]);
  }else{
   variants('third',[['Сотрудники исполнителя','Исполнение организуется собственными сотрудниками исполнителя.']]);
   variants('term',[
    ['С момента согласования задания','Начало и срок исполнения определяются согласованным заданием.'],
    detail('После полной оплаты','final_task_days','Продолжительность исполнения','Работы или услуги выполняются после полной оплаты в срок:'),
    ['В период действия договора','Исполнение осуществляется в течение периода действия договора.']
   ]);
   variants('price_calculation',[
    detail('По утверждённым тарифам','final_rates','Тарифы и способ расчёта','Расчёт цены выполняется по согласованным тарифам:','textarea'),
    detail('После выполнения','final_price_formula','Метод расчёта цены','Цена определяется по фактическому объёму в соответствии со следующими правилами:','textarea')
   ]);
   if(get('price_calculation'))insert('price_calculation',[choice('final_fee_expenses','Как учитываются расходы исполнителя?',[
    ['В составе цены','Согласованные расходы включены в цену.'],detail('Отдельное возмещение','final_fee_expenses_terms','Какие расходы и как подтверждаются','Стороны согласовали отдельное возмещение расходов:','textarea')],{omit:true,when:paid('price_calculation')})]);
   insert('defects',[choice('final_quality_remedy','Что делать при недостатках результата?',[
    ['Устранить недостатки','Согласованные недостатки устраняет исполнитель.'],['Выполнить повторно','Стороны согласуют повторное исполнение в необходимом объёме.'],detail('Соразмерная компенсация','final_quality_compensation','Критерии и порядок','Согласованный порядок компенсации:','textarea')],{omit:true})]);
   if(kind!=='work')insert('defects',[optional('final_result_warranty','Дополнительная гарантия исполнения','Срок и предмет гарантии','Согласованы дополнительные гарантийные условия:')]);
   insert('penalty',[sanction('final_delay_performer','Ответственность исполнителя за просрочку','Нарушение согласованного срока исполнения'),sanction('final_delay_customer','Ответственность заказчика за просрочку расчёта','Нарушение срока оплаты',{when:get('price_calculation')?paid('price_calculation'):undefined})]);
   insert('disputes',[optional('final_fee_confidential','Отдельный режим конфиденциальности','Какие данные и на какой срок защищаются','Стороны установили следующий режим защищаемых сведений:')]);
  }
  if(kind==='digital'){
   insert('adapt_digital_stages',[choice('final_task_spec','Где закреплены требования к результату?',[
    ['В самом договоре','Требования определяются согласованным заданием в договоре.'],
    detail('Отдельное техническое задание','final_task_spec_text','Номер / дата и содержание задания','Требования содержатся в согласованном техническом задании:','textarea')]),
    optional('final_author_warranty','Дополнительные заверения об оригинальности результата','Сведения об исходных материалах и правах','Исполнитель подтверждает согласованные сведения о правах и материалах:')]);
   insert('rights',[choice('final_change_task','Может ли исполнитель изменить требования задания?',[
    ['Только с согласия заказчика','Существенные изменения требований согласуются до выполнения.'],
    detail('В пределах согласованного допуска','final_change_allowance','Допустимые отклонения','Допускаются следующие отклонения от задания:','textarea')],{omit:true})]);
  }
 }
 // Transfer and party-specific assurances for sale/gift/exchange.
 if(kind==='vehicleSale'||kind==='vehicleGift'){
  insert('vehicle_encumbrance',[
   choice('vehicle_capacity','Подтверждают ли стороны способность самостоятельно заключить сделку?',[
    ['Подтверждают','Стороны подтверждают способность самостоятельно выразить волю при заключении сделки.'],
    detail('Указать обстоятельства','vehicle_capacity_terms','Представительство или иные обстоятельства','Стороны указывают следующие обстоятельства заключения сделки:','textarea')],{omit:true}),
   choice('vehicle_voluntary','Подтверждают ли стороны добровольность сделки?',[
    ['Подтверждают','Стороны подтверждают добровольность заключения договора и понимание его условий.'],
    detail('Иная формулировка','vehicle_voluntary_terms','Согласованное заверение','Согласованное заверение сторон:','textarea')],{omit:true}),
   choice('vehicle_disputes','Есть ли известные споры о принадлежности транспортного средства?',[
    ['Не известны','Передающей стороне не известны споры о принадлежности транспорта.'],
    detail('Известны','vehicle_dispute_description','Сведения о споре','Передающая сторона сообщает о следующих обстоятельствах:','textarea')],{omit:true})
  ]);
  if(kind==='vehicleSale'){
   const condition=get('vehicle_condition');
   if(condition){
    condition.title='Каково техническое состояние автомобиля?';
    condition.omit=true;
    variants('vehicle_condition',[
     ['Технически исправен','Продавец подтверждает, что автомобиль передаётся в технически исправном состоянии.'],
     detail('Исправен, с описанием состояния','vehicle_condition_description','Опишите состояние, износ и особенности автомобиля','Продавец подтверждает техническую исправность автомобиля и сообщает следующие сведения о его состоянии:','textarea')
    ]);
   }
   variants('transfer',[
    ['После полной оплаты','Автомобиль передаётся в срок '+f('vehicle_full_payment_transfer')+' после получения всей согласованной цены по адресу '+f('transfer_place')+'.',[field('vehicle_full_payment_transfer','Срок передачи после полной оплаты'),field('transfer_place','Место передачи')]]
   ]);
   // Preserve the shared answers in saved drafts; a new choice allows each
   // party to make an independent assurance, with its own omission/custom text.
   for(const [id,title,what] of [
    ['vehicle_capacity','Способность заключить сделку','способность самостоятельно выразить свою волю при заключении договора'],
    ['vehicle_voluntary','Добровольность сделки','добровольность заключения договора и понимание его условий']
   ] as const){
    const separate='Указать отдельно для продавца и покупателя';
    variants(id,[[separate,'']]);
    const independent=(side:'seller'|'buyer',party:string)=>choice(id+'_'+side,party+' — '+title.toLowerCase(),[
     ['Подтверждает',party+' подтверждает '+what+'.'],
     detail('Указать обстоятельства',id+'_'+side+'_terms','Уточните обстоятельства',party+' сообщает следующие обстоятельства:','textarea')
    ],{omit:true,when:chosen(id,separate)});
    insert(id,[independent('seller','Продавец'),independent('buyer','Покупатель')]);
   }
  }
  insert('vehicle_equipment',[choice('final_vehicle_trailer','Передаётся ли прицеп или иное дополнительное имущество?',[
   ['Не передаётся','Отдельный прицеп не входит в предмет сделки.'],
   detail('Передаётся','final_trailer_description','Идентификаторы прицепа и комплектность','Вместе с автомобилем передаётся следующее имущество:','textarea')],{omit:true}),
   choice('final_vehicle_marital','Сведения о семейном режиме имущества продавца или дарителя',[
    ['Личная собственность','Передающая сторона сообщает, что транспорт относится к её личному имуществу.'],
    detail('Совместное имущество','final_vehicle_consent','Сведения о согласии и его оформлении','Сторона сообщает, что вопрос согласия на распоряжение совместным имуществом урегулирован следующим образом:','textarea')
   ],{omit:true,when:partyPerson(1)}),
   optional('final_vehicle_assurances','Дополнительные заверения сторон о сделке','Какие факты подтверждает каждая сторона','Стороны дают согласованные заверения:')]);
  insert('final_vehicle_marital',[choice('vehicle_spouse_consent','Как оформлено согласие на распоряжение совместным имуществом?',[
   ['Согласие получено','Передающая сторона подтверждает получение требуемого согласия.'],
   detail('Отдельный документ','vehicle_consent_document','Дата, реквизиты и форма согласия','Сведения о документе, подтверждающем согласие:'),
   detail('Иной порядок','vehicle_consent_alternative','Согласованные обстоятельства','Передающая сторона сообщает следующие обстоятельства:','textarea')
  ],{when:(a,v)=>a.final_vehicle_marital==='Совместное имущество'&&partyPerson(1)(a,v)})]);
  if(kind==='vehicleSale')insert('penalty',[sanction('final_car_transfer_delay','Ответственность за просрочку передачи автомобиля','Нарушение согласованного срока передачи'),sanction('final_car_payment_delay','Ответственность за просрочку оплаты автомобиля','Нарушение согласованного срока расчёта')]);
 }
 if(['sale','gift','exchange','vehicleGift','preliminary'].includes(kind)){
  insert('transfer',[choice('final_property_title','Когда переходит право на передаваемое имущество?',[
   ['При выполнении согласованных условий','Переход права определяется выполнением согласованных условий и применимыми требованиями.'],
   detail('Особый порядок','final_property_title_terms','Событие и условия перехода','Стороны фиксируют следующий порядок перехода прав:','textarea')],{omit:true}),
   optional('final_property_expenses','Как распределяются расходы на оформление?','Расходы, плательщик и сроки','Расходы распределяются следующим образом:')]);
  if(kind==='gift'||kind==='vehicleGift')insert('transfer',[optional('final_gift_relation','Указать отношения дарителя и одаряемого?','Вид родственной или иной связи','Стороны сообщают о следующих отношениях:'),optional('final_gift_condition','Заверения о предмете дара','Ограничения, состояние и сведения о недостатках','Даритель сообщает следующие сведения о даре:')]);
  if(kind==='exchange')insert('acceptance',[optional('final_exchange_condition','Описать состояние обоих объектов обмена','Состояние объектов и известные недостатки','Стороны подтверждают сведения о передаваемых объектах:'),optional('final_exchange_third_rights','Ограничения и права третьих лиц','Перечень прав, оснований или ограничений','Стороны сообщили о следующих обстоятельствах:')]);
  if(kind==='preliminary')insert('advance',[optional('final_preliminary_registration','Порядок оформления основной сделки','Срок, место, необходимые документы','Подготовка основной сделки осуществляется следующим образом:')]);
 }
 if(realEstate&&['sale','preliminary'].includes(kind)){
  insert('transfer',[optional('final_property_registration','Порядок государственной регистрации','Кто подаёт документы, сроки и расходы','Стороны согласовали следующий порядок оформления перехода права:'),optional('final_property_occupancy','Сведения о пользователях и освобождении объекта','Пользователи и сроки освобождения помещения','Порядок фактического освобождения и передачи имущества:')]);
 }
 if(kind==='sale'){
  const askSale=(id:string,title:string,guide:string,opts:Variant[],extra:Partial<EditorChoice>={})=>choice(id,title,opts,{omit:true,guide:{summary:guide,explanation:'Указанные условия войдут в договор только после выбора и заполнения необходимых сведений.'},...extra});
  insert('specific_condition',[askSale('sale_rights','Права других лиц и ограничения','Продавцу следует раскрыть известные права третьих лиц и препятствия для передачи имущества покупателю, а также согласовать последствия обнаружения таких обстоятельств.',[
   ['Не известны','Продавец подтверждает отсутствие известных ему прав третьих лиц и ограничений, препятствующих согласованному отчуждению.'],
   detail('Есть ограничения','sale_rights_detail','Вид права, ограничение, его основание и условия снятия','Известные сторонам ограничения и условия передачи:','textarea')
  ])],true);
  variants('transfer',[
   ['Одновременно с расчётом','Передача имущества осуществляется одновременно с получением согласованной цены по адресу '+f('sale_transfer_location')+'.',[field('sale_transfer_location','Место передачи')]],
   ['После получения аванса','Передача имущества осуществляется в течение '+f('sale_advance_days')+' '+f('sale_advance_unit')+' после получения предусмотренного договором аванса по адресу '+f('sale_transfer_location')+'.',[duration('sale_advance_days'),periodUnit('sale_advance_unit'),field('sale_transfer_location','Место передачи')]],
   ['По перечню и графику','Передача имущества производится в соответствии со следующим согласованным графиком: '+f('sale_transfer_schedule')+'.',[tableField('sale_transfer_schedule','График передачи имущества',[{label:'Имущество'},{label:'Срок'},{label:'Место'}])]]
  ]);
  variants('payment',[['При фактической передаче','Покупатель уплачивает согласованную цену в момент фактической передачи имущества.']]);
  if(t.slug==='kuplya-prodazha'){
   insert('specific_condition',[askSale('sale_object_category','Какой вид движимого имущества продаётся?','Укажите отличительные характеристики вещи или партии, чтобы предмет сделки можно было идентифицировать без дополнительных предположений.',[
    ['Готовые изделия','Количество передаваемых изделий: '+f('sale_goods_count')+' '+f('sale_goods_unit')+'.',[{...amount('sale_goods_count','Количество'),numeric:{min:0.000001}},field('sale_goods_unit','Единица измерения')]],
    ['Оборудование','Характеристики оборудования: '+f('sale_machine_specs')+'; количество '+f('sale_goods_count')+' '+f('sale_goods_unit')+'.',[text('sale_machine_specs','Модель, изготовитель, серийный номер, состояние'),{...amount('sale_goods_count','Количество'),numeric:{min:0.000001}},field('sale_goods_unit','Единица измерения')]],
    ['Запасные части','Каталожные обозначения деталей: '+f('sale_part_codes')+'; количество '+f('sale_goods_count')+' '+f('sale_goods_unit')+'.',[text('sale_part_codes','Номера, артикулы, совместимость'),{...amount('sale_goods_count','Количество'),numeric:{min:0.000001}},field('sale_goods_unit','Единица измерения')]],
    ['Перечень объектов','Характеристики и количество имущества определены в таблице: '+f('sale_object_rows')+'.',[tableField('sale_object_rows','Перечень движимого имущества',[{label:'Наименование'},{label:'Идентификатор / характеристики'},{label:'Количество',numeric:true},{label:'Единица'}])]]
   ],{omit:false}),
   askSale('sale_packaging','Требования к упаковке и оборотной таре','Выбор определяет, кто обеспечивает упаковку, передаётся ли она вместе с вещью и нужно ли возвращать многооборотную тару продавцу.',[
    ['Без специальной упаковки','Дополнительные требования к упаковке не устанавливаются; обязательные требования сохраняются.'],
    detail('Упаковка остаётся покупателю','sale_pack_terms','Материал, качество и стоимость упаковки','Упаковка передаётся вместе с имуществом на следующих условиях:','textarea'),
    ['Оборотная тара возвращается','Покупатель возвращает тару в течение '+f('sale_pack_days')+' '+f('sale_pack_unit')+' после передачи. Перечень и порядок возврата: '+f('sale_pack_terms')+'.',[duration('sale_pack_days'),periodUnit('sale_pack_unit'),text('sale_pack_terms','Перечень тары, место возврата и расходы')]]
   ]),
   askSale('sale_warranty','Дополнительная гарантия на имущество','Отделите согласованную гарантию продавца или производителя от установленных законом требований к качеству и ответственности за недостатки.',[
    ['Не устанавливается','Отдельная договорная гарантия не устанавливается; предусмотренные законом требования к качеству имущества сохраняются.'],
    ['Гарантия продавца','Продавец предоставляет гарантию на '+f('sale_warranty_period')+' с '+f('sale_warranty_event')+'. Порядок обращения: '+f('sale_warranty_terms')+'.',[field('sale_warranty_period','Гарантийный срок'),field('sale_warranty_event','Событие начала срока'),text('sale_warranty_terms','Порядок обращения и условия гарантии')]],
    detail('Гарантия изготовителя','sale_maker_warranty','Срок и подтверждающие документы','Сведения о гарантии изготовителя:','textarea')
   ])],true);
   insert('penalty',[askSale('sale_detailed_liability','Добавить отдельные правила ответственности?','Оговорите последствия задержки передачи, расчётов и выявленных недостатков отдельно, если общей законной ответственности для сделки недостаточно.',[
    ['По общим правилам','Ответственность за нарушение обязательств определяется применимым законодательством и другими условиями договора.'],
    ['Отдельные условия','Стороны дополнительно согласовали нижеуказанные меры ответственности с сохранением императивных требований закона.']
   ],{omit:false}),
   sanction('sale_seller_delay','Просрочка передачи имущества продавцом','Нарушение срока передачи имущества',{when:chosen('sale_detailed_liability','Отдельные условия')}),
   sanction('sale_buyer_delay','Просрочка оплаты имущества покупателем','Нарушение срока оплаты имущества',{when:chosen('sale_detailed_liability','Отдельные условия')}),
   askSale('sale_defects_remedy','Действия при обнаружении неоговорённых недостатков','Согласуйте практический способ предъявления требований и устранения недостатков, не ограничивая права, которые предоставлены покупателю законом.',[
    detail('Исправить недостатки','sale_defects_days','Срок устранения','При наличии оснований продавец устраняет недостатки в течение'),
    ['Снизить цену','При наличии оснований покупатель может требовать соразмерного снижения цены.'],
    ['Возместить расходы','При наличии оснований возмещаются разумные подтверждённые расходы на устранение недостатков.'],
    ['Заменить имущество','При наличии основания для замены продавец предоставляет соответствующее согласованным характеристикам имущество.'],
    ['Выбор покупателя','Покупатель выбирает доступное ему по закону требование с учётом характера недостатков.']
   ],{when:chosen('sale_detailed_liability','Отдельные условия')})]);
   variants('sale_buyer_delay',[['Приостановление встречной передачи','При наличии предусмотренных законом оснований продавец вправе приостановить встречную передачу в соответствующем объёме.']]);
   for(const id of ['sale_seller_delay','sale_buyer_delay']){const c=get(id)!;c.guide={summary:'Укажите конкретные санкции за нарушение согласованного срока или не добавляйте отдельное условие.',explanation:'Размер и основание ответственности должны соответствовать применимым обязательным нормам и условиям сделки.'};}
  }
  const subjectChoices=['sale_object_category','sale_packaging','sale_warranty','sale_rights'].filter(id=>!!get(id));
  for(const s of m.sections)s.text=s.text.split('\n').filter(line=>!subjectChoices.some(id=>line.trim()===q(id))).join('\n');
  const subject=m.sections[0];
  const category=subjectChoices.includes('sale_object_category')?q('sale_object_category')+'\n':'';
  subject.text=category+subject.text+'\n'+subjectChoices.filter(id=>id!=='sale_object_category').map(q).join('\n');
  if(get('sale_detailed_liability'))reorder('penalty','sale_detailed_liability',true);
 }
 if(kind==='supply'){
  insert('supply_list',[choice('supply_goods_kind','Как определяется вид поставляемого товара?',[
   ['Существующий товар','Поставка относится к согласованному товару, имеющемуся в наличии.'],
   detail('Товар под изготовление или закупку','supply_goods_production','Характеристики и требования к будущему товару','Поставщик обеспечивает изготовление или закупку товара согласно следующим требованиям:','textarea'),
   detail('Различные виды товаров','supply_goods_mixed','Условия по отдельным позициям','В отношении отдельных позиций действуют следующие условия:','textarea')],{omit:true})],true);
  // The basic supply scheme already has a cadence question. Move it into the
  // goods section rather than adding a contradictory second choice.
  const cadence=get('specific_condition');
  if(cadence&&t.slug!=='dogovor-postavki-oborudovaniya'){
   variants('specific_condition',[
    detail('Регулярная поставка','supply_cadence_interval','Периодичность и объём каждой поставки','Товар поставляется регулярно по следующим параметрам:','textarea'),
    detail('По согласованному графику','supply_cadence_schedule','График и объём партий','Товар поставляется по следующему графику:','textarea'),
    detail('Согласно приложению','supply_cadence_annex','Номер или название приложения','Партии определяются в приложении:')
   ]);
   reorder('supply_list','specific_condition');
  }else{
   insert('supply_list',[choice('supply_cadence','Как планируются партии оборудования?',[
    ['Один раз','Поставка оборудования производится одной партией.'],
    detail('Регулярно','supply_cadence_interval','Периодичность','Партии поставляются с периодичностью:'),
    detail('По графику','supply_cadence_schedule','График партий','Поставка осуществляется по согласованному графику:','textarea'),
    detail('По заявкам','supply_cadence_request','Порядок согласования заявок','Поставка осуществляется по заявкам:','textarea')])]);
  }
  insert('delivery',[choice('supply_delivery_organizer','Кто организует перевозку до места передачи?',[
   ['Поставщик','Перевозку до места передачи организует поставщик.'],
   ['Покупатель','Перевозку до места передачи организует покупатель.'],
   detail('Согласованный перевозчик','supply_carrier','Наименование перевозчика и порядок взаимодействия','Перевозку выполняет согласованный перевозчик:','textarea')
  ],{when:chosen('delivery','Доставка','По этапам поставки')}),
   choice('supply_risk','Когда распределяется риск случайной утраты товара?',[
    ['При передаче покупателю','Стороны согласовали переход риска при фактической передаче товара покупателю.'],
    ['При передаче перевозчику','Стороны согласовали переход риска при передаче товара перевозчику.'],
    detail('Особое событие','supply_risk_event','Событие перехода риска','Переход риска определяется следующим событием:')
   ],{omit:true})]);
  insert('final_validity',[choice('supply_extension','Предусмотрено ли продление действия договора?',[
   ['Без автоматического продления','Автоматическое продление срока договора не предусмотрено.'],
   ['Автоматическое продление','Договор продлевается на '+f('supply_extension_period')+', если одна из сторон не направит уведомление об отказе не позднее чем за '+f('supply_extension_notice')+' до окончания текущего срока.',[field('supply_extension_period','Период продления'),field('supply_extension_notice','Срок предварительного уведомления')]],
   ['По дополнительному соглашению','Стороны могут продлить срок договора отдельным соглашением.']
  ],{when:chosen('final_validity','До указанной даты','На определённый период')})]);
  insert('delivery',[choice('final_supply_period','От какого события начинается поставка?',[
   ['По согласованному календарному сроку','Поставка осуществляется в согласованный календарный срок.'],
   detail('По заявке покупателя','final_supply_request','Срок после получения заявки','Срок поставки исчисляется с получения заявки в течение'),
   detail('После оплаты','final_supply_paid','Срок после оплаты','Поставка производится после согласованного платежа в течение')],{omit:true}),
   optional('final_supply_packaging','Согласовать тару и маркировку','Требования и возврат тары','Стороны согласовали требования к упаковке и маркировке:')]);
  insert('goods_defects',[choice('final_supply_remedy','Как урегулировать недостатки товара?',[
   ['Замена товара','Согласованное требование о замене исполняется поставщиком.'],['Устранение недостатков','Стороны согласуют устранение выявленных недостатков.'],detail('Другой порядок','final_supply_remedy_text','Порядок рассмотрения и исполнения требований','Стороны согласовали следующий порядок:','textarea')],{omit:true})]);
  insert('penalty',[sanction('final_supply_pay_delay','Просрочка оплаты покупателем','Нарушение согласованного срока расчёта'),sanction('final_supply_delivery_delay','Просрочка поставщиком','Нарушение срока поставки')]);
  variants('supply_goods_kind',[
   detail('Готовые изделия','supply_product_code','Артикулы и дополнительные признаки','Идентификация готовой продукции:','textarea'),
   detail('Машины и оборудование','supply_equipment_identifiers','Модели, изготовители и серийные номера','Дополнительные характеристики оборудования:','textarea'),
   detail('Строительное сырьё и материалы','supply_material_grade','Марка, сорт, стандарты','Характеристики материалов:','textarea'),
   detail('Детали и комплектующие','supply_part_number','Каталожные номера и совместимость','Требования к комплектующим:','textarea'),
   detail('Пищевая продукция','supply_food_condition','Условия перевозки, пригодности и остаточного срока годности','Дополнительные требования к пищевой продукции:','textarea')
  ]);
  variants('payment',[
   ['Одновременно с передачей','Покупатель уплачивает согласованную цену при фактической передаче товара.'],
   detail('За каждую принятую партию','supply_batch_payment','Срок расчёта за каждую партию','Цена каждой партии оплачивается по следующему правилу:')
  ]);
  variants('term',[
   ['В момент поступления оплаты','Поставка производится одновременно с получением согласованной оплаты.'],
   ['После получения аванса','Поставка производится в течение '+f('supply_advance_days')+' '+f('supply_advance_unit')+' с момента получения предусмотренного договором аванса.',[duration('supply_advance_days'),periodUnit('supply_advance_unit')]],
   ['После полной оплаты','Поставка производится в течение '+f('supply_full_days')+' '+f('supply_full_unit')+' с момента получения полной цены.',[duration('supply_full_days'),periodUnit('supply_full_unit')]],
   ['По таблице сроков','Сроки поставки установлены в таблице: '+f('supply_deadline_rows')+'.',[tableField('supply_deadline_rows','Сроки поставки',[{label:'Позиция или партия'},{label:'Дата или событие'},{label:'Количество'}])]]
  ]);
  // The previous optional question about the starting event duplicated the new
  // variants of term. Retain it only when a prior draft actually selected it.
  for(const id of ['final_supply_period','delay_terms']){
   const old=get(id);if(old){old.legacyOnly=true;old.title='Условие прежнего черновика: '+old.title.toLowerCase();}
  }
  variants('supply_transfer_doc',[detail('Иной передаточный документ','supply_other_doc','Наименование документа','Передача товара оформляется документом:')]);
  variants('supply_warranty',[['Без дополнительной гарантии','Дополнительный договорный гарантийный срок не устанавливается; права покупателя, предусмотренные законом, сохраняются.']]);
  variants('final_supply_remedy',[
   ['Соразмерное снижение цены','При неоговорённых недостатках покупатель вправе заявить требование о соразмерном снижении цены в предусмотренных законом или договором случаях.'],
   ['Возмещение затрат на ремонт','Покупатель вправе потребовать возмещения обоснованных и документально подтверждённых расходов на устранение недостатков в предусмотренных законом случаях.'],
   ['Требование выбирает покупатель','Покупатель выбирает предусмотренные законом и согласованные договором способы защиты с учётом характера недостатков.']
  ]);
  variants('final_supply_pay_delay',[
   ['Приостановка встречного исполнения','При наличии предусмотренных законом оснований поставщик вправе приостановить встречное исполнение в соответствующем объёме до устранения нарушения расчётов.'],
   ['Неустойка или приостановка','При наличии оснований поставщик вправе использовать предусмотренное законом приостановление встречного исполнения либо требовать договорную пеню '+f('supply_delay_rate')+'% за каждый день просрочки от '+f('supply_delay_base')+'.',[amount('supply_delay_rate','Пени за день, %'),field('supply_delay_base','База начисления')]]
  ]);
  variants('final_supply_delivery_delay',[
   ['Уменьшение цены за задержку','При согласованном нарушении срока поставки цена просроченной партии уменьшается на '+f('supply_reduce_rate')+'% за каждый день задержки, не более '+f('supply_reduce_limit')+'% цены этой партии. Обязательные права сторон сохраняются.',[amount('supply_reduce_rate','Снижение цены за день, %',100),amount('supply_reduce_limit','Предельное снижение, %',100)]]
  ]);

 }
 if(rent){
  insert('term',[choice('final_rent_ownership','На каком основании имущество предоставляется пользователю?',[
   ['Право собственности','Передающая сторона сообщает, что владеет имуществом на праве собственности.'],
   detail('Иное подтверждённое основание','final_rent_authority','Документ и полномочие предоставления имущества','Основание предоставления имущества:','textarea')],{omit:true})],true);
  if(kind!=='housing')insert('term',[choice('final_rent_extension','Будет ли продление срока пользования?',[
   ['По отдельному согласованию','Продление оформляется отдельным согласием сторон.'],
   detail('Автоматическое продление','final_rent_extension_terms','Период и срок уведомления','Условия возможного продления договора:','textarea')],{omit:true})]);
  if(kind!=='freeUse')variants('rent_interval',[detail('Ежедневно','final_daily_due','Срок ежедневного расчёта','Плата перечисляется за каждый согласованный день по следующему правилу:'),detail('За неделю','final_weekly_due','Срок еженедельной оплаты','Оплата производится за недельный период по следующему правилу:')]);
  if(kind==='housing'){
   insert('housing_residents',[choice('final_housing_guests','Гости и передача жилья другим лицам',[
    ['Только с согласия наймодателя','Передача помещения другим лицам предварительно согласуется.'],
    detail('Согласованные правила','final_guest_rules','Правила пребывания гостей и передачи помещения','Стороны определили следующие правила проживания и пребывания гостей:','textarea')],{omit:true})]);
   reorder('housing_meters','housing_smoking',true);
   insert('transfer_docs',[optional('final_housing_initial','Состояние помещения при передаче','Состояние, дефекты, счётчики и ключи','Исходное состояние помещения фиксируется следующим образом:')]);
  }
  if(kind==='rent'&&realEstate){
   insert('maintenance',[choice('final_rent_utilities','Как оплачиваются коммунальные и эксплуатационные расходы?',[
    ['В составе платы','Согласованные коммунальные расходы включены в арендную плату.'],
    detail('Отдельно по документам','final_rent_utilities_text','Виды расходов и расчёт','Арендатор оплачивает отдельно следующие расходы:','textarea')],{omit:true}),
    optional('final_rent_meter','Порядок фиксации приборов учёта','Кто фиксирует показания, как часто','Показания приборов учёта фиксируются по следующим правилам:'),
    optional('final_rent_internet','Оплата связи и интернета','Плательщик и порядок расчётов','Расходы на связь и интернет распределяются следующим образом:')]);
  }
  if(kind==='vehicleRent'){
   insert('vehicle_insurance',[optional('final_vehicle_accident','Действия при ДТП и повреждении транспорта','Каналы уведомления, оформление документов и порядок взаимодействия','При происшествии стороны действуют по следующему согласованному порядку:'),
    optional('final_vehicle_buyout','Предусмотреть последующий выкуп?','Цена, сроки и условия отдельной сделки','Стороны согласовали параметры возможного выкупа:')]);
  }
  if(kind==='freeUse')insert('maintenance',[optional('final_free_inspection','Проверка состояния имущества','Как и когда передающая сторона может осмотреть имущество','Стороны согласовали порядок осмотра:'),
   optional('final_free_third_use','Использование имущества третьими лицами','Условия допуска третьих лиц','Стороны согласовали условия доступа третьих лиц:')]);
  insert('penalty',[sanction('final_rent_transfer_delay','Ответственность за задержку передачи имущества','Просрочка передачи'),sanction('final_rent_return_delay','Ответственность за задержку возврата имущества','Просрочка возврата'),optional('final_rent_damage','Порядок компенсации повреждений','Что учитывается и как фиксируется ущерб','Стороны согласовали порядок фиксации и возмещения повреждений:')]);
  if(kind!=='freeUse')insert('penalty',[sanction('final_rent_pay_delay','Ответственность за задержку платы','Просрочка арендной платы')]);
 }
 if(kind==='storage'){
  const storagePaid=get('storage_paid');
  if(storagePaid){const i=storagePaid.options.indexOf('Платное хранение');if(i>=0){storagePaid.texts[i]='Хранение осуществляется за плату, размер и сроки которой определяются ниже.';storagePaid.details={...storagePaid.details,'Платное хранение':[]};}}
  variants('term',[['До востребования','Имущество хранится до предъявления согласованного требования о возврате.']]);
  variants('transfer_docs',[['Квитанция','Фактическое принятие подтверждается выдачей квитанции.'],['Жетон или номерной знак','При принятии имущества выдаётся предусмотренный сторонами жетон или номерной знак.']]);
  insert('term',[choice('final_storage_object','Какая категория имущества принимается?',[
   ['Товар или продукция','На хранение передаётся согласованный товар.'],['Личные вещи','Принимаются описанные личные вещи.'],['Транспорт','Принимается описанное транспортное средство.'],detail('Особая категория','final_storage_special','Вид и свойства имущества','Категория и особенности хранения:')],{omit:true}),
   choice('final_storage_place','Какое помещение используется для хранения?',[
    ['Общий склад','Имущество размещается на складе общего назначения.'],['Закрытый склад','Имущество размещается в закрытом помещении.'],detail('Специализированное помещение','final_storage_place_terms','Специальный режим помещения','Стороны согласовали специализированное место и условия:','textarea')],{omit:true})],true);
  insert('storage_access',[choice('final_storage_use','Разрешено ли хранителю пользоваться имуществом?',[
   ['Не разрешено','Использование вещи хранителем вне целей сохранности не согласовано.'],detail('В согласованных пределах','final_storage_use_terms','Цель и пределы пользования','Допустимые пределы пользования вещью:','textarea')],{omit:true}),
   optional('final_storage_value','Указать оценочную стоимость принятой вещи?','Оценка и порядок её подтверждения','Стороны согласовали сведения об оценке имущества:'),
   optional('final_storage_third','Передача на хранение другому лицу','Условия допустимой передачи и уведомления','Стороны определили порядок привлечения другого хранителя:'),
   optional('final_storage_unclaimed','Если вещь не забрали вовремя','Уведомление, продление и согласованный порядок действий','При несвоевременном получении вещи стороны действуют следующим образом:'),
   optional('final_storage_loading','Порядок приёма, перемещения и выгрузки','Ответственная сторона, место и условия','Действия по погрузке и разгрузке выполняются следующим образом:')]);
  insert('storage_paid',[choice('final_storage_calc','Как рассчитывается стоимость хранения?',[
   detail('Фиксированная сумма','storage_fee','Сумма вознаграждения, ₽','Вознаграждение за хранение составляет'),detail('За день','final_storage_daily','Ставка за день','Плата за день составляет'),detail('За час','final_storage_hour','Ставка за час','Плата за час составляет'),detail('За месяц','final_storage_month','Ставка за месяц','Плата за месяц составляет'),detail('По тарифам','final_storage_tariff','Тарифы и формула','Плата определяется по следующим тарифам:','textarea')],{when:chosen('storage_paid','Платное хранение')}),
   choice('final_storage_payment','Когда производится оплата хранения?',[
    ['При передаче вещи','Согласованная плата вносится при передаче вещи.'],['При возврате вещи','Окончательный расчёт осуществляется при возврате вещи.'],detail('В установленный срок','storage_pay','Дата или событие расчёта','Оплата производится в согласованный срок:'),detail('Периодическими платежами','final_storage_pay_schedule','Период и срок оплаты','График расчётов установлен следующим образом:','textarea')],{when:chosen('storage_paid','Платное хранение')}),
   choice('final_storage_method','Способ оплаты хранения',[['Банковский перевод','Оплата производится безналичным переводом.'],['Наличные','Оплата производится наличными с необходимым подтверждением.'],['СБП','Оплата производится через СБП.']],{omit:true,when:chosen('storage_paid','Платное хранение')}),
   optional('final_storage_extra_cost','Чрезвычайные расходы на сохранность вещи','Условия согласования и возмещения расходов','Стороны согласовали порядок чрезвычайных расходов:')]);
  insert('penalty',[optional('final_storage_loss','Утрата, повреждение или порча вещи','Порядок определения и возмещения ущерба','Стороны определили порядок рассмотрения и возмещения ущерба:'),sanction('final_storage_return_delay','Просрочка выдачи имущества','Нарушение согласованного срока возврата'),sanction('final_storage_pay_delay','Просрочка платы за хранение','Нарушение срока оплаты',{when:chosen('storage_paid','Платное хранение')})]);
  insert('storage_conditions',[optional('final_storage_insurance','Страхование имущества','Кто оформляет, риски и расходы','Согласованный порядок страхования:' )]);
  // Independent storage-specific paths. The generic description and condition
  // stay available; additional fields make the selected asset identifiable.
  replaceVariant('final_storage_object','Товар или продукция','Хранитель принимает товар по данным основного описания. Количество и единицы: '+f('storage_goods_quantity')+'; вес/размеры и упаковка: '+f('storage_goods_packaging')+'.',[field('storage_goods_quantity','Количество и единицы товара'),text('storage_goods_packaging','Вес, габариты, упаковка и маркировка')]);
  replaceVariant('final_storage_object','Личные вещи','Предметы личного пользования идентифицированы следующими признаками: '+f('storage_personal_details')+'.',[text('storage_personal_details','Марка, модель, цвет и индивидуальные особенности')]);
  replaceVariant('final_storage_object','Транспорт','Передаваемый транспорт: '+f('storage_vehicle_make')+', VIN или заводской номер '+f('storage_vehicle_vin')+', регистрационный знак '+f('storage_vehicle_plate')+'. Сведения о комплектности: '+f('storage_vehicle_equipment')+'.',[field('storage_vehicle_make','Вид, марка, модель, год'),field('storage_vehicle_vin','VIN / заводской номер'),field('storage_vehicle_plate','Регистрационный знак (или нет)'),text('storage_vehicle_equipment','Комплектность и видимые повреждения')]);
  variants('final_storage_object',[
   ['Скоропортящиеся товары','Принята партия скоропортящихся товаров. Срок годности: '+f('storage_food_expiry')+'; допустимые температура, влажность и иные условия: '+f('storage_food_regime')+'.',[field('storage_food_expiry','Дата окончания срока годности','date'),text('storage_food_regime','Требуемый режим и упаковка')]],
   ['Перечень в описи','Состав и количество имущества определяются описью: '+f('storage_inventory_table')+'.',[tableField('storage_inventory_table','Опись при приёмке',[{label:'Предмет и идентификатор'},{label:'Количество'},{label:'Состояние / комплектность'}])]]
  ]);
  variants('storage_access',[
   ['Осмотр по согласованному времени','Осмотр допускается в согласованное с хранителем время; право поклажедателя потребовать возврата вещи сохраняется.'],
   ['Без предварительной заявки','Поклажедатель может осматривать имущество в пределах режима работы и правил безопасности объекта без отдельной записи.']
  ]);
  insert('term',[choice('storage_start','От какого события считать согласованный период хранения?',[
   ['От фактического приёма','Согласованный период исчисляется со дня фактической передачи вещи хранителю.'],
   ['От полной оплаты','Если хранение возмездное, согласованный оплачиваемый период исчисляется со дня полной оплаты. Это не отменяет обязанностей хранителя по уже принятой вещи.'],
   ['От аванса','Если стороны согласовали предоплату, оплачиваемый период исчисляется со дня её поступления. Это не отменяет обязанности по сохранности фактически принятой вещи.']
  ],{omit:true,when:chosen('storage_paid','Платное хранение')})]);
  variants('final_storage_value',[['Конкретная оценка','Для определения стоимости имущества стороны согласовали оценку '+f('storage_value_amount')+' руб. Вопрос о возмещении разрешается с учётом закона и обстоятельств нарушения.',[amount('storage_value_amount','Оценочная стоимость, ₽')]]]);
  variants('final_storage_third',[['Только с согласием','Передача другому хранителю допускается с согласия поклажедателя либо в предусмотренных законодательством случаях. Хранитель сообщает о такой передаче.'],['Допускается с уведомлением','Стороны согласовали возможность привлечь другого хранителя с уведомлением поклажедателя; ответственность первоначального хранителя сохраняется в установленных законом пределах.']]);
  variants('final_storage_unclaimed',[['Продолжить хранение','Если вещь не получена в установленный срок, хранитель продолжает хранение; стороны согласовывают дальнейшие расходы и дату выдачи.'],['Распоряжение после предупреждения','При неисполнении обязанности забрать имущество хранитель направляет письменное предупреждение и предоставляет срок '+f('storage_collect_notice')+'. Дальнейшие действия осуществляются только в порядке, допускаемом применимым законом.',[field('storage_collect_notice','Срок для получения после предупреждения')]]]);
  variants('final_storage_loading',[['Поклажедатель','Погрузку и выгрузку организует поклажедатель за свой счёт с соблюдением правил доступа и безопасности.'],['Хранитель','Погрузку и выгрузку организует хранитель за свой счёт, если иное не определено согласованной ценой.']]);
  variants('final_storage_payment',[
   ['Разовый платёж к дате','Оплата хранения должна поступить не позднее '+f('storage_payment_due')+'.',[field('storage_payment_due','Дата оплаты','date')]],
   ['Предоплата и доплата','Аванс составляет '+f('storage_advance_pct')+'% согласованной платы и вносится не позднее '+f('storage_advance_due')+'. Оставшаяся сумма подлежит оплате '+f('storage_balance_due')+'.',[amount('storage_advance_pct','Размер предоплаты, %',100),field('storage_advance_due','Дата аванса','date'),field('storage_balance_due','Дата или событие окончательного расчёта')]],
   ['По таблице расчётов','Суммы и сроки платежей за хранение определены графиком: '+f('storage_payment_table')+'.',[tableField('storage_payment_table','График платежей за хранение',[{label:'Дата / событие'},{label:'Сумма, ₽',numeric:true},{label:'Назначение'}])]]
  ]);
  variants('final_storage_extra_cost',[['Согласовать лимит','Чрезвычайные расходы, подпадающие под применимые требования закона, заранее согласовываются в пределах '+f('storage_extra_cost_cap')+' руб. Порядок уведомления и подтверждения: '+f('storage_extra_cost_notice')+'.',[amount('storage_extra_cost_cap','Лимит расходов, ₽'),text('storage_extra_cost_notice','Как согласовать и подтвердить расходы')]]]);
  insert('final_storage_method',[choice('storage_continued_fee','Как оплачивается дальнейшее хранение после согласованного срока?',[
   ['По прежним ставкам','До фактической выдачи начисляется плата по согласованным ставкам с учётом законодательства.'],
   ['Особый расчёт','Порядок расчёта платы за последующий период: '+f('storage_continued_rate')+'.',[text('storage_continued_rate','Ставка и порядок расчёта дополнительных дней')]]
  ],{omit:true,when:chosen('storage_paid','Платное хранение')})]);
  variants('final_storage_insurance',[['Оформляет поклажедатель','Поклажедатель самостоятельно организует согласованное страхование имущества. Стороны согласовали взаимодействие при страховом случае: '+f('storage_insurance_claim')+'.',[text('storage_insurance_claim','Риски, срок и взаимодействие')]],['Оформляет хранитель','Хранитель организует страхование на согласованных условиях; страховая премия и порядок её возмещения: '+f('storage_insurance_cost')+'.',[text('storage_insurance_cost','Риски, срок, премия и порядок возмещения')]]]);
  variants('final_storage_loss',[['В полном размере по закону','При наличии оснований ответственности ущерб возмещается в объёме, определяемом применимым законом.'],['Отдельный порядок расчёта','Стороны согласовали порядок оценки ущерба: '+f('storage_damage_formula')+'. Условие не ограничивает обязательные по закону гарантии.',[text('storage_damage_formula','Метод и документы оценки ущерба')]]]);
  insert('final_storage_loss',[choice('storage_post_expiry','Ответственность за сохранность после наступления обязанности забрать вещь',[
   ['По законодательству','После наступления обязанности поклажедателя забрать имущество ответственность хранителя определяется применимыми положениями законодательства.'],
   ['Дополнительные гарантии','В допустимых законом пределах хранитель предоставляет следующие дополнительные гарантии сохранности: '+f('storage_post_expiry_terms')+'.',[text('storage_post_expiry_terms','Дополнительные гарантии и период их действия')]]
  ],{omit:true}),sanction('storage_conditions_delay','Ответственность за нарушение согласованного режима хранения','Нарушение согласованных условий сохранности')]);
  insert('contract_end',[choice('storage_effective','Когда возникает обязательство по хранению?',[
   ['При фактической передаче','Обязанность по сохранности принятой вещи возникает с её фактической передачей хранителю.'],
   ['Обязательство заранее принять вещь','Если законодательство допускает для данного хранителя договорное обязательство заранее принять вещь, он обязуется принять её '+f('storage_intake_due')+'. Обязанность по сохранности конкретной вещи возникает с её фактического приёма.',[field('storage_intake_due','Дата согласованного приёма','date')]]
  ],{omit:true})],true);

 }
 if(kind==='cargo'){
  insert('cargo_loading',[choice('final_cargo_carrier','Кому принадлежит транспорт?',[
   ['Перевозчику','Перевозчик использует транспорт, находящийся в его распоряжении.'],detail('Другому владельцу','final_cargo_vehicle_owner','Основание пользования транспортом','Основание использования привлечённого транспорта:')],{omit:true}),
   optional('final_cargo_subcontract','Привлечение других перевозчиков','Порядок привлечения и согласования','Стороны согласовали порядок привлечения дополнительных перевозчиков:'),
   optional('final_cargo_route_stops','Промежуточные остановки','Места, сроки и условия остановок','Согласованные промежуточные пункты маршрута:')]);
  insert('penalty',[sanction('final_cargo_wait','Оплата простоя или задержки','Простой транспорта по обстоятельствам, согласованным сторонами'),optional('final_cargo_refusal','Отказ или изменение заявки','Срок, условия отказа и подтверждённые расходы','Стороны согласовали порядок отмены и изменения заявки:'),optional('final_cargo_loss','Утрата или повреждение груза','Порядок фиксации и рассмотрения требований','Стороны согласовали порядок урегулирования требований по грузу:')]);
 }
 if(loan){
  insert('loan_transfer',[choice('final_loan_disbursement','Когда предоставляются деньги?',[
   ['При заключении договора','Передача предусмотрена при заключении договора.'],
   detail('После заключения','final_loan_issue_time','Дата, период или событие предоставления','Сумма предоставляется в согласованный срок:'),
   ['Переданы ранее','Стороны фиксируют, что деньги уже переданы; факт передачи подтверждается имеющимися документами.'] ],{omit:true})]);
  insert('adapt_loan_repayment',[choice('final_loan_early','Как организуется досрочный возврат?',[
   ['В согласованном порядке','Досрочный возврат производится с соблюдением применимых требований и согласованного порядка.'],
   detail('С предварительным уведомлением','final_early_notice','Срок и способ уведомления','Стороны согласовали следующий порядок уведомления о досрочном возврате:','textarea')],{omit:true})]);
  if(kind!=='freeLoan')insert(kind==='loan'?'adapt_interest':'term',[choice('final_interest_frequency','Периодичность уплаты процентов',[
   ['При возврате суммы','Проценты уплачиваются вместе с окончательным расчётом.'],
   detail('Каждый расчётный период','final_interest_period','Период и день уплаты','Проценты перечисляются с согласованной периодичностью:'),
   detail('По графику','final_interest_schedule','Сроки и размеры процентных платежей','Порядок уплаты процентов:','textarea')],{omit:true,when:kind==='loan'?a=>!!a.adapt_interest&&!['Беспроцентный заём','Не включать условие'].includes(a.adapt_interest):undefined})]);
  insert('penalty',[sanction('final_loan_issue_delay','Ответственность за просрочку предоставления займа','Просрочка предоставления суммы'),sanction('final_loan_return_delay','Ответственность за просрочку возврата займа','Просрочка возврата суммы')]);
 }
 if(employment){
  insert('employment_term',[choice('final_job_type','Работа по основному месту или по совместительству?',[
   ['Основное место работы','Работа по договору является основной.'],['Совместительство','Работа выполняется на условиях совместительства.']]),
   choice('final_job_duties','Где определён перечень обязанностей?',[
    ['В тексте договора','Трудовая функция определяется согласованным описанием в договоре.'],detail('Должностная инструкция','final_job_instruction','Название и реквизиты инструкции','Подробные обязанности определены в документе:')]),
   optional('final_job_qualification','Требования к квалификации','Образование, стаж или установленная квалификация','Согласованные требования к квалификации:')],true);
  insert('adapt_work_place',[choice('final_job_rest','Как определяется отпуск?',[
   ['По общим правилам','Отпуск предоставляется в установленном порядке.'],detail('Дополнительные условия','final_job_rest_extra','Дополнительные дни и условия','Стороны согласовали дополнительные условия отдыха:','textarea')],{omit:true}),
   optional('final_job_local_acts','Перечень локальных актов','Правила, положения и инструкции','Работнику предоставлены для ознакомления следующие документы:')]);
  insert('work_bonus',[choice('final_wage_type','Форма основной части вознаграждения',[
   ['Оклад','Основная часть заработной платы устанавливается в форме согласованного оклада.'],['Тарифная ставка','Основная часть рассчитывается по согласованной тарифной ставке.'],detail('Сдельная система','final_wage_formula','Расценки и порядок расчёта','Согласованная система расчёта основной части:','textarea')]),
   optional('final_wage_index','Порядок индексации','Правила и применимые документы','Порядок индексации определяется следующими условиями:'),
   optional('final_job_guarantees','Дополнительные льготы и компенсации','Виды и порядок предоставления','Согласованы следующие дополнительные гарантии:')]);
  const oldPayDates=m.fields.find(x=>x.id==='pay_dates');
  if(oldPayDates){m.fields=m.fields.filter(x=>x.id!=='pay_dates');for(const s of m.sections)s.text=s.text.split('\n').filter(l=>!l.includes(f('pay_dates'))).join('\n');}
  insert('work_bonus',[
   choice('employment_payment_method','Как выплачивается заработная плата?',[
    ['На банковский счёт','Заработная плата перечисляется по банковским реквизитам, указанным работником.'],
    ['В месте работы','Заработная плата выплачивается в месте работы с оформлением платёжных документов.'],
    detail('Согласованный порядок','employment_pay_method_terms','Способ и порядок выплаты','Согласованный порядок выплаты заработной платы:','textarea')]),
   choice('employment_pay_days','Как указать даты выплаты заработной платы?',[
    ['По согласованному порядку','Согласованные даты выплаты и порядок: '+f('pay_dates')+'.',[oldPayDates||field('pay_dates','Даты и порядок выплаты')]],
    ['Указать отдельно','За первую половину месяца выплата производится '+f('employment_first_pay_day')+', за вторую — '+f('employment_second_pay_day')+'.',[field('employment_first_pay_day','Дата выплаты за первую половину'),field('employment_second_pay_day','Дата выплаты за вторую половину')]]
   ])
  ]);
  section('Права, обязанности и защита сведений',[
   choice('employment_personal_data','Указать порядок обработки персональных данных?',[
    ['По применимым требованиям','Обработка персональных данных работника осуществляется в рамках применимых требований и для целей трудовых отношений.'],
    detail('Дополнительные условия','employment_personal_data_terms','Цели, документы и порядок защиты','Дополнительные согласованные условия обработки и защиты данных:','textarea')],{omit:true}),
   choice('employment_discipline','Закрепить порядок соблюдения трудовой дисциплины?',[
    ['В соответствии с локальными актами','Работник соблюдает применимые правила внутреннего трудового распорядка и требования охраны труда.'],
    detail('Дополнительные условия','employment_discipline_terms','Правила и документы','Согласованные требования к организации работы:','textarea')],{omit:true}),
   choice('employment_liability','Указать условия материальной ответственности?',[
    ['По применимым требованиям','Материальная ответственность определяется применимыми обязательными правилами.'],
    detail('С учётом отдельного соглашения','employment_liability_terms','Реквизиты соглашения и обстоятельства','Сведения об отдельном соглашении, если его заключение допускается:','textarea')],{omit:true}),
   choice('employment_confidential','Предусмотреть обязательства по конфиденциальности?',[
    detail('Установить условия','employment_confidential_terms','Категории защищаемой информации и документы','Работник соблюдает согласованный режим защиты следующих сведений:','textarea')],{omit:true}),
   choice('employment_termination','Указать порядок оформления прекращения трудовых отношений?',[
    ['По общему порядку','Прекращение трудовых отношений оформляется по предусмотренным обязательным требованиям основаниям и процедурам.'],
    detail('Дополнительные организационные условия','employment_termination_terms','Передача дел, документов и имущества','При прекращении работы стороны согласовали следующий организационный порядок:','textarea')],{omit:true})
  ]);
  section('Документы и результаты работы',[optional('final_job_work_product','Служебные результаты интеллектуальной деятельности','Порядок фиксации и передачи служебных результатов','Стороны согласовали порядок работы со служебными результатами:'),optional('final_job_property_return','Возврат оборудования, документов и доступов','Перечень и порядок возврата','Порядок передачи и возврата имущества работодателя:')]);
 }
 if(kind==='agency'){
  insert('agency_name',[choice('final_agency_frequency','Как передаются и исполняются поручения?',[
   ['Единое поручение','Исполнитель выполняет единое согласованное поручение.'],detail('Регулярные поручения','final_agency_frequency_text','Канал и периодичность поручений','Отдельные поручения согласуются следующим образом:','textarea')]),
   optional('final_agency_third','Допустимость привлечения помощников','Согласование и пределы полномочий','Порядок привлечения дополнительных исполнителей:'),
   optional('final_agency_price','Порядок определения вознаграждения','Фиксированная сумма, процент или формула','Стороны согласовали способ расчёта вознаграждения:')]);
  insert('agency_report',[optional('final_agency_report_deadline','Срок рассмотрения отчёта','Период, срок замечаний и способ предоставления','Отчёт рассматривается по следующим правилам:'),optional('final_agency_expense','Расходы исполнителя','Лимиты и документы, подтверждающие расходы','Стороны согласовали состав и порядок возмещения расходов:')]);
  insert('penalty',[sanction('final_agency_delay','Просрочка выполнения поручения','Нарушение срока поручения'),sanction('final_agency_pay_delay','Просрочка вознаграждения','Нарушение срока расчёта')]);
 }
 if(kind==='license'){
  variants('rights_price',[detail('Процент от дохода','final_royalty','Ставка и база расчёта','Вознаграждение рассчитывается по следующим правилам:','textarea'),['Без отдельной платы','Отдельное вознаграждение не согласовано; применимость такого условия проверяется сторонами.']]);
  insert('license_type',[choice('final_license_object','Вид объекта прав',[
   ['Программное обеспечение','Согласованный объект относится к программному обеспечению.'],
   ['Произведение','Согласованный объект относится к произведениям.'],
   ['Средство индивидуализации','Согласованный объект относится к средствам индивидуализации.'],
   detail('Другой объект','final_license_other','Вид и идентификатор объекта','Вид лицензируемого объекта:')],{omit:true})]);
  insert('license_report',[optional('final_license_control','Проверка использования прав','Формат отчёта, сведения и сроки проверки','Согласованный порядок контроля использования прав:'),optional('final_license_confidential','Охрана непубличных материалов','Категории сведений и сроки охраны','Обязанности по охране сведений согласованы следующим образом:')]);
 }
 if(kind==='assignment'){
  insert('rights_transfer',[optional('final_rights_warranty','Заверения о наличии и объёме прав','Правоустанавливающие документы, ограничения и права третьих лиц','Передающая сторона сообщает согласованные сведения о правах:'),optional('final_rights_registration','Регистрация перехода права','Орган, документы, сроки и расходы','Согласованный порядок оформления перехода права:')]);
 }
 if(kind==='confidential'){
  insert('nda_direction',[choice('final_nda_basis','Связано ли соглашение с другим документом?',[
   ['Самостоятельное соглашение','Режим конфиденциальности согласован отдельным документом.'],detail('Связано с договором','final_nda_contract','Реквизиты связанного договора','Обязательства относятся к следующему договору:')],{omit:true}),
   choice('final_nda_channel','В каком виде передаются сведения?',[
   ['Электронно','Сведения передаются в электронной форме.'],['Бумага или носитель','Сведения передаются на материальном носителе.'],['Устно и письменно','Режим распространяется на согласованные устные и письменные сведения.'],detail('Несколько каналов','final_nda_channels','Каналы и способ идентификации защищаемых материалов','Согласованы следующие каналы передачи:','textarea')]),
   optional('final_nda_receipt','Фиксация передачи информации','Документ и порядок подтверждения получения','Стороны определили порядок подтверждения передачи сведений:'),optional('final_nda_medium','Кому принадлежит физический носитель?','Сведения о носителе, возврате и принадлежности','Порядок распоряжения материальным носителем:')]);
  insert('nda_return',[optional('final_nda_after','Сохранение конфиденциальности после окончания договора','Срок и пределы дополнительных обязательств','После окончания соглашения сохраняются следующие обязательства:')]);
 }
 if(kind==='cooperation'){
  insert('coop_profit',[optional('final_coop_contributions','Вклады участников','Вклады, сроки и подтверждение их внесения','Вклады участников согласованы следующим образом:'),optional('final_coop_cost_limit','Лимит совместных расходов','Сумма, период и порядок дополнительного согласования','Стороны согласовали лимиты расходов:'),optional('final_coop_distribution','Порядок выплат и расчёта общего результата','Формула, периодичность и отчётность','Согласованные правила распределения результата:')]);
  insert('coop_decisions',[optional('final_coop_admin','Ведение общих дел и учёта','Ответственная сторона и порядок отчётности','Порядок управления общими делами:'),optional('final_coop_meeting','Встречи и протоколирование решений','Периодичность, способ принятия и оформления решений','Стороны согласовали порядок встреч и решений:'),optional('final_coop_new_member','Присоединение нового участника','Согласие, вклад и порядок вступления','Порядок присоединения нового участника:'),optional('final_coop_ip','Права на совместные результаты','Принадлежность, разрешённое использование и передача','Согласованы условия использования совместных результатов:')]);
  // Structured cooperation settings supplement the free-text options that
  // earlier drafts used. Multi-party identity/signatures need a separate model.
  variants('coop_profit',[
   ['Равными долями','Согласованный распределяемый финансовый результат делится между участниками поровну.'],
   detail('По формуле','coop_profit_formula','Формула распределения результата','Распределение финансового результата производится по следующей формуле:','textarea')
  ]);
  variants('coop_decisions',[
   detail('Уполномоченный участник','coop_manager_scope','Кто действует и в каких пределах','Участники поручают ведение согласованных дел следующему участнику:','textarea'),
   detail('Коллегиальное управление','coop_voting_rules','Состав, порядок голосования и перечень решений','Решения принимаются по следующим коллегиальным правилам:','textarea')
  ]);
  variants('final_coop_distribution',[
   detail('Раз в месяц','coop_monthly_settlement','День расчёта и порядок отчёта','Расчёт распределяемого результата производится ежемесячно на следующих условиях:'),
   detail('Раз в квартал','coop_quarterly_settlement','Срок расчёта и порядок отчёта','Расчёт распределяемого результата производится ежеквартально на следующих условиях:'),
   detail('После согласованного события','coop_event_settlement','Событие, подтверждение и срок расчёта','Расчёт производится после наступления следующего события:','textarea')
  ]);
  variants('final_coop_cost_limit',[
   detail('По утверждённому бюджету','coop_budget','Бюджет, период и согласование перерасхода','Общие расходы производятся в пределах утверждённого бюджета на следующих условиях:','textarea'),
   detail('Фиксированный предел','coop_cost_cap','Сумма, период и валюта','Лимит общих расходов определяется следующим образом:')
  ]);
  variants('final_coop_admin',[
   detail('Учёт ведёт определённый участник','coop_accounting_manager','Участник, объём учёта и период отчёта','Ведение учёта и представление согласованной отчётности поручаются:')
  ]);
  variants('final_coop_meeting',[
   detail('Регулярные дистанционные встречи','coop_remote_meeting','Периодичность и способ связи','Рабочие встречи проводятся дистанционно по следующему графику:'),
   detail('Очные рабочие встречи','coop_in_person_meeting','Периодичность и адрес или порядок согласования','Очные встречи организуются следующим образом:'),
   detail('По запросу участника','coop_requested_meeting','Кто вправе созвать, срок и уведомление','Рабочая встреча созывается по запросу на следующих условиях:')
  ]);
  variants('final_coop_new_member',[
   ['Только с согласия всех','Присоединение нового участника требует согласия всех действующих участников и оформления согласованных условий вступления.'],
   detail('По установленному порядку голосования','coop_admission_vote','Порог голосов и условия вступления','Присоединение нового участника осуществляется по следующим правилам:','textarea'),
   ['Не допускается в период действия соглашения','В рамках настоящего соглашения присоединение нового участника не предусматривается.']
  ]);
  variants('final_coop_ip',[
   detail('Права у создателя','coop_creator_rights','Какими результатами вправе пользоваться остальные участники','Условия сохранения прав у создателя и предоставления прав использования другим участникам:','textarea'),
   detail('Согласованное распределение прав','coop_allocated_rights','Объекты, правообладатели, объём и порядок оформления','Распределение прав на согласованные результаты оформляется с учётом следующих условий:','textarea')
  ]);
  insert('coop_profit',[
   choice('final_coop_territory','Где осуществляется общий проект?',[
    ['На территории России','Совместная деятельность организуется на территории Российской Федерации.'],
    detail('В определённых регионах','coop_regions','Регионы и распределение территорий','География проекта определяется следующим образом:'),
    detail('Дистанционный проект','coop_online_channels','Онлайн-каналы и ограничения','Проект реализуется дистанционно с использованием согласованных каналов:')
   ],{omit:true}),
   choice('final_coop_marketing','Предельный бюджет продвижения',[
    detail('Процент от согласованной базы','coop_marketing_percent','Процент, расчётная база и период','Расходы на продвижение ограничиваются следующим процентом от согласованной базы:'),
    detail('Сумма на период','coop_marketing_amount','Сумма, валюта и период','Бюджет расходов на продвижение устанавливается в следующем размере:'),
    detail('Отдельное утверждение','coop_marketing_approval','Кто и как утверждает бюджет','Расходы на продвижение утверждаются по следующей процедуре:')
   ],{omit:true})
  ]);
  insert('final_coop_admin',[
   choice('final_coop_authority','Как оформляются полномочия действовать от имени участников?',[
    detail('Доверенность','coop_authority_document','Лицо, реквизиты, срок и объём полномочий','Полномочия оформляются доверенностью на следующих условиях:'),
    detail('Письменное соглашение','coop_authority_agreement','Лицо, объём и необходимые документы','Представительство оформляется согласованными документами с учётом следующих условий:')
   ],{omit:true})
  ]);
  insert('final_coop_meeting',[
   choice('final_coop_protocol','Как фиксируются решения?',[
    ['Письменная фиксация каждого решения','Принятые участниками решения фиксируются письменно с указанием даты и содержания.'],
    detail('Фиксация ключевых решений','coop_protocol_topics','Какие вопросы требуют протокола и кто его ведёт','Обязательная фиксация предусмотрена для следующих решений:','textarea')
   ],{omit:true})
  ]);
  insert('final_coop_ip',[
   choice('final_coop_confidentiality','Защита информации проекта',[
    detail('Режим конфиденциальности','coop_confidential_scope','Состав закрытых сведений, доступ и срок действия','Участники устанавливают следующий порядок защиты согласованных сведений:','textarea'),
    detail('Согласовать меры коммерческой тайны','coop_trade_secret_terms','Перечень сведений и конкретные организационные меры','Участники согласовали меры защиты информации и порядок работы с ней:','textarea')
   ],{omit:true}),
   choice('final_coop_publicity','Публичные сообщения о проекте',[
    ['По взаимному согласованию','Публичное раскрытие согласованных сведений о проекте предварительно согласовывается участниками.'],
    detail('В установленных пределах','coop_publicity_scope','Разрешённые сведения, названия, каналы и ограничения','Публичные сообщения разрешены в следующих согласованных пределах:','textarea')
   ],{omit:true}),
   optional('final_coop_warranties','Согласованные заверения участников','Факты, сроки, критерии и последствия недостоверности','Участники дают следующие заверения:')
  ]);
  insert('coop_exit',[
   choice('final_coop_incomplete','Что происходит с незавершёнными задачами при выходе?',[
    detail('Завершение выходящим участником','coop_finish_tasks','Перечень задач и сроки','При выходе выполнение согласованных незавершённых задач организуется следующим образом:','textarea'),
    detail('Передача по согласованию','coop_handover_tasks','Кому, какие задачи, сроки и необходимые согласия','Передача незавершённых задач оформляется на следующих условиях:','textarea')
   ],{omit:true}),
   choice('final_coop_continuity','Продолжение проекта после выхода участника',[
    detail('После оформления соглашения оставшихся участников','coop_continuity_terms','Условия продолжения, полномочия и взаиморасчёты','Продолжение совместной деятельности урегулируется следующим образом:','textarea'),
    detail('Прекращение по согласованной процедуре','coop_closeout_terms','Завершение обязательств, расчёты и распределение результатов','При прекращении проекта участники действуют в следующем порядке:','textarea')
   ],{omit:true})
  ]);
 }
 if(kind==='pledge'){
  insert('pledge_possession',[optional('final_pledge_substitute','Замена предмета залога','Допустимость, согласие и порядок замены','Согласованный порядок замены предмета залога:'),
   optional('final_pledge_scope','Объём обеспечиваемого обязательства','Состав и предел обеспеченных требований','Стороны согласовали объём обеспечиваемых требований:'),
   optional('final_pledge_other_rights','Права третьих лиц и ограничения','Зарегистрированные или иные известные обременения','Стороны сообщают сведения об ограничениях предмета залога:'),
   optional('final_pledge_disposal','Распоряжение предметом залога','Допустимые сделки и порядок согласования','Согласованный порядок распоряжения предметом залога:')]);
  insert('pledge_storage',[optional('final_pledge_risk','Распределение риска и расходов на содержание','Страхование, содержание, ремонт и ответственность','Распределение согласованных расходов и обязанностей:')]);
  insert('penalty',[optional('final_pledge_enforcement','Порядок обращения взыскания','Допустимый порядок и согласованные уведомления','Стороны согласовали следующий порядок в пределах применимого законодательства:')]);
 }
 if(kind==='cession'){
  insert('debtor_notice',[choice('final_cession_consent','Предусмотрено ли согласие должника?',[
   ['Отдельное согласие не требуется по применимым правилам','Стороны исходят из отсутствия необходимости отдельного согласия должника на согласованную уступку.'],detail('Согласие оформляется','final_cession_consent_doc','Форма, дата и реквизиты согласия','Стороны согласовали оформление согласия следующим образом:')],{omit:true}),optional('final_cession_transfer','Момент передачи требования','Дата, событие и подтверждающие документы','Согласованный момент перехода требования:'),optional('final_cession_assurance','Заверения об уступаемом требовании','Наличие, объём, основания и ограничения требования','Первоначальный кредитор сообщает согласованные сведения:')]);
  insert('penalty',[sanction('final_cession_docs_delay','Просрочка передачи документов','Нарушение срока передачи подтверждающих документов'),sanction('final_cession_pay_delay','Просрочка оплаты уступки','Нарушение согласованного срока расчёта')]);
 }
 // Special forms: no unrelated contract-level payment or performance clauses.
 if(kind==='claim'){
  insert('notice_delivery',[optional('final_claim_previous','Предыдущие обращения по спору','Даты, способы и результаты обращений','Ранее вопрос урегулировался следующим образом:'),optional('final_claim_details','Реквизиты для исполнения требования','Канал ответа или реквизиты для возврата','Для исполнения требования указаны следующие сведения:')]);
 }
 if(kind==='act'){
  insert('act_claims',[choice('final_act_sign','Как подтверждается составление акта?',[
   ['На бумаге','Акт оформляется в бумажном виде.'],detail('Электронно','final_act_sign_channel','Система и порядок подписания','Акт оформляется согласованным электронным способом:')],{omit:true})]);
  if(t.slug==='akt-sverki')insert('act_claims',[optional('final_balance_details','Детализация сверки по документам','Дата, номер и суммы первичных документов','Расчёты подтверждаются следующими сведениями:'),optional('final_balance_settle','Срок погашения согласованной задолженности','Сумма, срок и порядок погашения','Стороны согласовали следующие сведения о расчётах:')]);
 }
 if(kind==='receipt'){
  insert('receipt_purpose',[optional('final_receipt_witness','Свидетели при оформлении расписки','ФИО и сведения о свидетелях','При оформлении присутствовали:'),optional('final_receipt_time','Указать время фактической передачи?','Время и место передачи','Фактическая передача произошла при следующих обстоятельствах:'),optional('final_receipt_docs','Документы, переданные вместе с распиской','Перечень документов','Вместе с распиской переданы:')]);
 }
 if(kind==='authority'){
  insert('substitution',[optional('final_authority_payment','Право производить расчёты от имени доверителя','Суммы, полномочия и ограничения','Представителю предоставлены следующие полномочия по расчётам:'),optional('final_authority_sign','Образец подписи представителя','ФИО и сведения о подписи','Сведения об образце подписи представителя:'),choice('final_authority_certification','Как оформляется удостоверение доверенности?',[
   ['В предусмотренной законом форме','Доверенность оформляется в требуемой для её назначения форме.'],detail('Нотариальное удостоверение','final_authority_notary','Сведения об удостоверении','Согласованные сведения об удостоверении:')],{omit:true})]);
 }
 if(kind==='amendment'){
  section('Отдельные изменения условий',[optional('final_amend_price','Изменить цену договора?','Новая цена и пункт исходного договора','Стороны согласовали изменение цены:'),optional('final_amend_payment','Изменить порядок оплаты?','Новые сроки, суммы и способ расчётов','Стороны согласовали изменение порядка расчётов:'),optional('final_amend_term','Изменить срок исполнения?','Новые даты и пункт договора','Стороны согласовали изменение срока:'),optional('final_amend_appendices','Добавить документы к соглашению?','Названия и номера приложений','Согласованы следующие приложения:')]);
 }
 if(kind==='termination')section('Урегулирование после прекращения',[optional('final_termination_refund','Возврат ранее перечисленных сумм','Суммы, получатель и сроки','Стороны согласовали порядок возврата средств:'),optional('final_termination_return','Возврат имущества и документов','Что передаётся, где и когда','Стороны согласовали порядок возврата имущества и документов:'),optional('final_termination_fault','Зафиксировать неисполненные обязательства','Какие обязательства и как урегулируются','Стороны указали следующие обстоятельства и порядок их урегулирования:')]);
 if(kind==='installment'){
  insert('early_payment',[optional('final_debt_interest','Проценты за период рассрочки','Ставка, период и порядок начисления','Согласованы следующие условия расчёта процентов:'),optional('final_debt_allocation','Очередность зачёта платежей','Правила распределения поступивших средств','Согласованные правила зачёта платежей:'),optional('final_debt_security','Обеспечение исполнения графика','Вид и оформление обеспечения','Согласованы условия обеспечения:'),optional('final_debt_confirmation','Подтверждение полного погашения','Документ и срок его предоставления','Полное погашение подтверждается следующим образом:')]);
 }
 if(kind==='settlement'){
  insert('compensation',[optional('final_settlement_status','Сведения о семейном положении','Реквизиты брака, развода или соглашения','Стороны сообщают следующие сведения:'),optional('final_settlement_registration','Оформление перехода прав на имущество','Необходимые документы, регистрация и расходы','Согласованный порядок оформления перехода прав:'),optional('final_settlement_costs','Расходы по оформлению соглашения','Сторона и порядок оплаты расходов','Стороны согласовали распределение расходов:')]);
 }
 // Second-pass review: use separate, meaningful decisions for commonly negotiated
 // closing terms. Keep saved answer keys and existing detail values intact.
 const rewrite=(id:string,label:string,body:string)=>{
  const c=get(id);if(!c)return;const i=c.options.indexOf(label);if(i>=0)c.texts[i]=body;
 };
 const explain=(id:string,summary:string,explanation:string,options?:Record<string,string>)=>{
  const c=get(id);if(c)c.guide={summary,explanation,options};
 };
 const opt=(id:string,title:string,label:string,prompt:string,body:string)=>choice(id,title,[detail(label,id+'_terms',prompt,body,'textarea')],{omit:true});
 const civilCourtText='Спор подлежит рассмотрению компетентным судом согласно применимым процессуальным правилам.';
 const courtLimit='Соглашение о суде действует только в разрешённых законом пределах и не ограничивает гарантированные законом права на обращение в суд, в том числе права потребителя.';
 const claimsParent=get('disputes');
 if(claimsParent){
  claimsParent.title='Разрешение возможных споров';
  const isService=kind==='serviceBase';
  const negotiation=isService?'Переговоры и установленный законом порядок':'Переговоры';
  const legacyClaim=isService?'Претензия и дальнейшее обращение в суд':'Письменная претензия';
  const oldDays=isService?'service_claim_days':'claim_days';
  rewrite('disputes',negotiation,'Стороны предпринимают попытку урегулировать разногласия путём переговоров. Если договорённость не достигнута, заинтересованная сторона вправе обратиться за защитой права в установленном порядке.');
  rewrite('disputes',legacyClaim,'При возникновении разногласий стороны обмениваются письменными претензиями. Получившая претензию сторона рассматривает её и направляет мотивированный ответ в следующий срок со дня получения: '+f(oldDays)+'. Требования закона об обязательном досудебном порядке сохраняются.');
  rewrite('disputes','Согласованная подсудность','Разногласия, которые не удалось урегулировать, передаются на рассмотрение согласованного суда: '+f('final_jurisdiction')+'. '+courtLimit);
  rewrite('disputes','По общим правилам',civilCourtText);
  variants('disputes',[
   ['Претензионный порядок с точным сроком','Стороны стремятся урегулировать разногласия путём переговоров и обмена письменными претензиями. Получатель претензии направляет мотивированный ответ в течение '+f('review_claim_count')+' '+f('review_claim_unit')+' со дня её получения. Обязательные правила досудебного урегулирования и право на судебную защиту не отменяются.',[duration('review_claim_count'),periodUnit('review_claim_unit')]]
  ]);
  insert('disputes',[
   choice('review_court','Как определяется суд для рассмотрения спора?',[
    ['По правилам закона',civilCourtText],
    ['По соглашению сторон','При недостижении соглашения спор рассматривается следующим судом: '+f('review_court_name')+', адрес: '+f('review_court_address')+'. '+courtLimit,[field('review_court_name','Наименование суда'),field('review_court_address','Адрес суда')]]
   ],{when:chosen('disputes',negotiation,legacyClaim,'Претензионный порядок с точным сроком')})
  ]);
  explain('disputes','Определите порядок переговоров, претензии и дальнейшего обращения в суд.','Претензионный порядок позволяет зафиксировать требования и срок ответа. Он не должен ограничивать установленные законом права стороны. Отдельное указание суда требуется только при допустимом соглашении о подсудности.',{'Претензионный порядок с точным сроком':'Введите число и единицу срока; затем выберите суд.','Согласованная подсудность':'Укажите согласованный суд; обязательные правила сохраняются.','По общим правилам':'Специальная подсудность в договоре не устанавливается.'});
  explain('review_court','Выберите суд отдельно от порядка претензии.','Если специальное соглашение не требуется или закон не позволяет изменить подсудность, оставьте определение суда по процессуальным правилам.');
 }
 const forceBody='Сторона, не исполнившая обязательство вследствие чрезвычайных и непредотвратимых при данных условиях обстоятельств, освобождается от ответственности в той мере, в какой доказаны основания освобождения, предусмотренные законом. Она сообщает другой стороне о возникновении и влиянии таких обстоятельств и принимает разумные меры для уменьшения последствий.';
 const forceResume='После прекращения препятствий сторона уведомляет другую сторону и возобновляет исполнение, если обязательство сохраняется. Стороны согласовывают последствия длительной невозможности исполнения с учётом применимых требований закона.';
 const forceId=get('contract_force')?'contract_force':get('force')?'force':'';
 if(forceId){
  const c=get(forceId)!;c.title='Обстоятельства непреодолимой силы';
  rewrite(forceId,forceId==='force'?'Да':'С уведомлением',forceBody+'\n'+forceResume);
  if(forceId==='contract_force')rewrite(forceId,'Подробный порядок',forceBody+' Согласованный порядок направления уведомления и подтверждения: '+f('force_rules')+'.\n'+forceResume);
  variants(forceId,[['Указать срок уведомления','При возникновении предусмотренных законом оснований освобождения от ответственности сторона уведомляет другую сторону в течение '+f('review_force_count')+' '+f('review_force_unit')+' с момента, когда ей стало известно о препятствии. Способ уведомления и подтверждения: '+f('review_force_evidence')+'.\n'+forceResume,[duration('review_force_count'),periodUnit('review_force_unit'),text('review_force_evidence','Способ уведомления и подтверждающие документы')]]]);
  explain(forceId,'Можно отдельно согласовать уведомление о форс-мажоре и возобновление исполнения.','Само наименование события ещё не доказывает, что оно исключает ответственность. Учитываются характер обстоятельства, влияние на конкретное обязательство и применимое законодательство.');
 }
 if(get('contract_end')){
  rewrite('contract_end','По установленному законом порядку','Изменение и прекращение договора допускаются в случаях и порядке, предусмотренных законодательством или соглашением сторон. При прекращении стороны урегулируют неисполненные денежные обязательства и иные сохраняющиеся требования.');
  rewrite('contract_end','Дополнительный порядок','В допустимых законом пределах стороны согласовали следующие основания прекращения, срок и способ уведомления, а также порядок взаиморасчётов: '+f('end_rules')+'. Условия, которые по своему назначению действуют после прекращения договора, сохраняют силу.');
  variants('contract_end',[detail('По соглашению с оформлением расчётов','review_end_settlement','Документ о прекращении, порядок и срок завершения расчётов','При прекращении договора по соглашению сторон порядок оформления и завершения расчётов определяется следующим образом:','textarea')]);
 }
 if(get('final_validity')){
  rewrite('final_validity','До выполнения обязательств','Договор вступает в силу с момента его заключения в установленной форме и действует до исполнения обязательств, если иной срок не согласован сторонами или не установлен законом. Условия, рассчитанные на последующий период, и ответственность за допущенные нарушения сохраняются.');
  rewrite('final_validity','До указанной даты','Срок действия договора установлен до '+f('final_valid_until')+'. Окончание срока не устраняет возникшие требования и ответственность за нарушения; последствия определяются законом и другими условиями договора.');
  rewrite('final_validity','На определённый период','Стороны установили следующий срок действия договора: '+f('final_valid_period')+'. Истечение срока не освобождает от ответственности за ранее допущенные нарушения.');
  rewrite('final_validity','Бессрочно','Окончательная дата срока действия отдельно не установлена. Прекращение договора осуществляется по правилам, применимым к данному виду обязательств.');
 }
 if(get('final_execution')){
  rewrite('final_execution','Бумажные экземпляры','Договор составляется на русском языке в подписанных бумажных экземплярах одинаковой юридической силы.');
  rewrite('final_execution','Электронный обмен','Стороны согласовали следующий способ электронного подписания, позволяющий установить лицо, выразившее волю, и обеспечить сохранность согласованного содержания: '+f('final_execution_channel')+'. Обязательные требования к форме договора соблюдаются.');
  insert('final_execution',[choice('review_copies','Количество и распределение бумажных экземпляров',[
   ['По одному каждой стороне','Каждая сторона получает по одному подписанному экземпляру договора.'],
   ['Указать количество и получателей','Договор составлен в количестве '+f('review_copy_count')+' подписанных экземпляров. Распределение экземпляров: '+f('review_copy_holders')+'.',[{...field('review_copy_count','Количество экземпляров'),numeric:{min:2,integer:true}},text('review_copy_holders','Кому передаются экземпляры')]]
  ],{when:chosen('final_execution','Бумажные экземпляры')})]);
  explain('review_copies','Количество экземпляров зависит от участников и оформления сделки.','Если документ требуется также для регистрации или иного органа, укажите количество и получателей вручную.');
 }
 if(get('final_appendix')){
  const c=get('final_appendix')!;c.title='Приложения и сопроводительные документы';
  rewrite('final_appendix','Указать условия','Согласованные сторонами документы являются приложениями к договору в следующем составе: '+f('final_appendix_terms')+'. Приложения оформляются в согласованной форме и не заменяют исполнение самого обязательства.');
  variants('final_appendix',[['Перечень с номерами и назначением','Перечень согласованных приложений и их назначение определены следующей таблицей: '+f('review_annex_rows')+'.',[tableField('review_annex_rows','Перечень приложений',[{label:'Номер приложения'},{label:'Наименование и дата'},{label:'Назначение'}])]]]);
  explain('final_appendix','Перечислите только документы, которые действительно относятся к этой сделке.','Таблица формирует перечень, а не готовые подписанные документы. Для отдельного проекта акта используйте соответствующий вопрос конструктора. Если других приложений нет, пропустите условие.');
 }
 // For each specialized family use its own subject matter rather than adding
 // unrelated generic questions. In particular, standalone documents need no
 // generic performance / force majeure terms.
 if(kind==='preliminary'){
  m.sections[0].text=m.sections[0].text.replace('Стороны согласовали намерение заключить основной договор на согласованных ниже условиях.','Стороны обязуются в предусмотренной законом форме заключить основной договор о продаже указанного ниже имущества на согласованных условиях. Настоящий предварительный договор сам по себе не передаёт право собственности.');
  get('term')!.title='Когда стороны обязуются заключить основной договор?';
  rewrite('term','Конкретная дата','Стороны обязуются заключить основной договор не позднее '+f('term_date')+'.');
  rewrite('term','Период','Основной договор должен быть заключён в течение следующего согласованного периода: '+f('term_period')+'.');
  rewrite('term','По графику','Подготовка и заключение основного договора производятся согласно согласованным срокам: '+f('term_schedule')+'.');
  rewrite('term','До исполнения','Если стороны не установили отдельного срока заключения основного договора, применяется срок, определяемый законодательством для предварительного договора.');
  get('term')!.optionLabels={...get('term')!.optionLabels,'До исполнения':'Срок определяется законом'};
  rewrite('final_property_title','При выполнении согласованных условий','Переход права собственности будет оформлен по основному договору при выполнении согласованных условий и предусмотренных законом требований.');
  rewrite('final_property_title','Особый порядок','В основном договоре стороны предусматривают следующий порядок перехода прав: '+f('final_property_title_terms')+'.');
  get('final_property_title')!.title='Как будет оформлен переход права по основной сделке?';
  variants('advance',[
   ['Аванс','Стороны согласовали предварительный платёж в размере '+f('review_prelim_advance')+' руб. в счёт будущей цены. Если основной договор не заключается, судьба суммы определяется следующими условиями и законом: '+f('review_prelim_refund')+'.',[amount('review_prelim_advance','Сумма аванса, ₽'),text('review_prelim_refund','Условия возврата / зачёта')]],
   ['Задаток','В обеспечение обязанности заключить основной договор стороны согласовали задаток в сумме '+f('review_prelim_deposit')+' руб., подлежащий передаче '+f('review_prelim_deposit_date')+'. Зачёт и последствия неисполнения определяются законом и согласованными условиями: '+f('review_prelim_deposit_rules')+'.',[amount('review_prelim_deposit','Сумма задатка, ₽'),field('review_prelim_deposit_date','Дата передачи','date'),text('review_prelim_deposit_rules','Порядок передачи и зачёта')]]
  ]);
  insert('final_preliminary_registration',[
   opt('review_prelim_encumbrance','Ограничения на отчуждение','Указать известные ограничения','Обременения, права третьих лиц и документы для их проверки','До заключения основной сделки стороны согласовали раскрытие и проверку следующих ограничений:'),
   opt('review_prelim_seller_docs','Что должен представить продавец до сделки?','Перечень документов','Документы о праве, согласия, сроки предоставления','Продавец до заключения основной сделки предоставляет следующие документы в согласованные сроки:'),
   opt('review_prelim_buyer_funds','Как покупатель оплатит имущество по основной сделке?','Указать источники и сроки','Собственные, заёмные средства, условия расчёта','При подготовке основного договора учитываются следующие согласованные условия финансирования:'),
   opt('review_prelim_preparation','Подготовка и согласование проекта основного договора','Согласовать процедуру','Кто готовит проект, срок передачи, место оформления','Стороны организуют подготовку основного договора следующим образом:'),
   opt('review_prelim_handover','Передача имущества по основному договору','Согласовать условия передачи','Дата, место, документы, комплектность','Основной договор должен предусматривать следующие условия передачи имущества:'),
   opt('review_prelim_registration_fee','Расходы на нотариуса, регистрацию или посредника','Уточнить распределение','Виды расходов, плательщики, сроки','Расходы по подготовке и оформлению основной сделки распределяются следующим образом:'),
   sanction('review_prelim_breach','Последствия уклонения от заключения основного договора','Нарушение согласованной обязанности заключить основной договор')
  ]);
 }
 if(t.slug==='dogovor-komissii'){
  insert('agency_name',[
   choice('review_commission_territory','Территория исполнения поручения',[['Без отдельного ограничения','Стороны не устанавливают отдельного территориального ограничения поручения.'],detail('Согласованная территория','review_commission_regions','Регионы, площадки или адреса','Комиссионер исполняет поручение в согласованных территориальных пределах:')],{omit:true}),
   choice('review_commission_exclusive','Можно ли поручить такие же сделки другим комиссионерам?',[['Да','Комитент вправе поручить аналогичные сделки другим лицам.'],detail('Исключительное поручение','review_commission_exclusive_scope','Товары, срок и территория ограничения','Стороны согласовали следующее ограничение на параллельные поручения:')],{omit:true}),
   opt('review_commission_discount','Скидки, акции и отступление от указаний','Согласовать порядок','Пределы изменения цены, согласование, отчётность','Комиссионер согласовывает отступления от установленных указаний по следующему правилу:')
  ]);
  insert('final_agency_expense',[
   opt('review_commission_storage','Расходы на хранение имущества','Согласовать возмещение','Условия хранения, тарифы и подтверждающие документы','Стороны определяют возмещение согласованных расходов на хранение следующим образом:'),
   opt('review_commission_proceeds','Перечисление выручки комитенту','Указать срок и расчёт','Событие, срок перечисления, удержания и реквизиты','Денежные средства от исполнения поручения перечисляются комитенту по следующему правилу:'),
   choice('review_commission_sub','Субкомиссия',[['Не предусмотрена','Передача поручения субкомиссионеру по соглашению не предусмотрена.'],detail('При согласовании','review_commission_sub_rules','Пределы привлечения, согласование и ответственность','Привлечение субкомиссионера допускается на согласованных условиях:')],{omit:true}),
   choice('review_commission_guarantee','Ручательство за исполнение третьим лицом (делькредере)',[
    ['Без дополнительного ручательства','Дополнительное ручательство за исполнение сделки третьим лицом не принимается; сохраняется ответственность по применимым нормам закона.'],
    detail('С ручательством','review_commission_guarantee_terms','Сделки, размер дополнительного вознаграждения, пределы ручательства','Комиссионер принимает ручательство за исполнение третьим лицом согласованных сделок на следующих условиях:','textarea')
   ],{omit:true})
  ]);
  insert('penalty',[opt('review_commission_risk','Сохранность полученного имущества','Уточнить условия','Хранение, страхование, уведомление об утрате или повреждении','Стороны согласовали меры обеспечения сохранности имущества комитента:')]);
 }
 if(kind==='license'){
  insert('final_license_control',[
   opt('review_license_registration','Регистрация предоставления права, если требуется','Указать порядок','Кто подаёт заявление, документы, расходы и срок','Если предоставление права требует регистрации, стороны исполняют соответствующие обязанности в следующем порядке:'),
   opt('review_license_warranty','Заверения о полномочиях и ограничениях','Согласовать заверения','Документы, объём предоставляемых прав, ограничения и подтверждение','Стороны согласовали следующие заверения о полномочиях, объёме прав и существующих ограничениях:')
  ]);
  insert('penalty',[sanction('review_license_fee_delay','Просрочка платежа за предоставленное право','Нарушение срока оплаты'),sanction('review_license_access_delay','Просрочка предоставления права или материалов','Нарушение согласованного срока предоставления')]);
  if(t.slug==='dogovor-sublicenzii'){
   m.sections[0].text=m.sections[0].text.replace('Правообладатель предоставляет согласованный объём использования указанного объекта прав в пределах заключённого договора.','Лицензиат предоставляет сублицензиату право использования указанного объекта в пределах прав, способов использования, территории и срока исходного лицензионного договора, при наличии необходимого письменного согласия лицензиара.');
   insert('license_type',[choice('review_sublicense_consent','Документ, подтверждающий согласие лицензиара',[
    detail('Условие в исходной лицензии','review_sublicense_consent_clause','Реквизиты исходной лицензии и разрешающий пункт','Письменное согласие лицензиара закреплено в следующем условии исходной лицензии:'),
    detail('Отдельное письменное согласие','review_sublicense_consent_doc','Дата, номер и объём согласия','Основанием предоставления сублицензии служит следующее письменное согласие лицензиара:')
   ],{custom:false}),choice('review_sublicense_limits','Пределы срока и использования',[
    detail('В пределах исходной лицензии','review_sublicense_expiry','Дата окончания исходной лицензии и ограничения','Права сублицензиата ограничены исходной лицензией, в том числе следующими условиями и предельным сроком:')
   ],{custom:false})]);
   rewrite('sublicense','С согласия','Дальнейшее предоставление права использования допускается лишь в разрешённых исходной лицензией пределах, при наличии необходимых полномочий и письменных согласий.');
   get('sublicense')!.title='Допускается ли дальнейшее предоставление права использования?';
   explain('review_sublicense_consent','Письменное согласие лицензиара необходимо для сублицензии.','Не указывайте согласие, если его фактически нет. Проверьте исходный лицензионный договор, разрешённые способы использования и допустимый срок.');
  }
 }
 if(kind==='confidential'){
  insert('nda_exclusions',[
   choice('review_nda_required_disclosure','Раскрытие по обязательному требованию закона',[['С уведомлением, если разрешено','При обязательном раскрытии получатель ограничивает объём сведений необходимым и, если закон это допускает, уведомляет раскрывающую сторону.'],detail('Согласованный порядок','review_nda_disclosure_rules','Кому и как направлять уведомление, объём раскрываемых сведений','При обязательном раскрытии сведений действует следующий порядок с соблюдением закона:')],{omit:true}),
   opt('review_nda_incident','Уведомление об утрате или раскрытии сведений','Указать процедуру','Срок, адресат, меры защиты','При выявлении несанкционированного доступа или раскрытия получатель действует по следующей процедуре:')
  ]);
 }
 if(kind==='cession'){
  insert('debtor_notice',[opt('review_cession_notification','Подтверждение уведомления должника','Указать способ','Кто направляет уведомление, срок, доказательство доставки','Стороны согласовали следующий порядок подтверждения направления уведомления должнику:')]);
  insert('recourse',[opt('review_cession_existing_payments','Платежи должника до и после уведомления','Согласовать расчёты','Какие суммы и в какой срок перечисляются новому кредитору','Стороны согласовали порядок передачи полученного исполнения с учётом предусмотренной законом защиты должника:'),opt('review_cession_claim_status','Объём и состояние уступаемого требования','Указать сведения','Основная сумма, дополнительные требования, спорность, подтверждающие документы','Передаваемое требование уточняется следующими сведениями:')]);
 }
 if(kind==='claim'){
  if(t.slug==='pretenziya-vozvrat-deneg'){
   rewrite('specific_condition','Тем же способом оплаты','Прошу возвратить денежные средства тем же способом, которым была внесена оплата.');
   rewrite('specific_condition','На указанный счёт','Прошу возвратить денежные средства на указанный счёт: '+f('specific_detail')+'.');
  }else if(t.slug==='pretenziya-kachestvo-uslug'){
   rewrite('specific_condition','Устранить недостатки','Прошу устранить перечисленные недостатки в установленный срок.');
   rewrite('specific_condition','Уменьшить стоимость / вернуть оплату','Прошу урегулировать требование о стоимости или возврате уплаченной суммы следующим образом: '+f('specific_detail')+'.');
  }
  insert('specific_condition',[
   opt('review_claim_breach','Когда и в чём возникло нарушение?','Уточнить обстоятельства','Дата, пункт договора, срок исполнения и фактические обстоятельства','Дополнительно заявитель указывает следующие обстоятельства нарушения:'),
   opt('review_claim_penalty','Дополнительное денежное требование (неустойка или проценты)','Привести расчёт','Правовое или договорное основание, период, ставка и сумма','Дополнительно заявитель предъявляет денежное требование с приложением следующего расчёта:'),
   opt('review_claim_loss','Возмещение документально подтверждённых убытков','Привести состав и сумму','Основание, расходы, причинная связь и доказательства','Заявитель также требует возмещения следующих подтверждённых убытков:'),
   opt('review_claim_additional','Дополнительные требования','Указать требования','Действие, сумма, основание и срок каждого требования','Помимо основного требования заявитель предъявляет следующие требования:')
  ]);
  insert('notice_delivery',[
   choice('review_claim_reply','Куда направить письменный ответ?',[
    detail('Почтовый адрес','review_claim_reply_post','Адрес для ответа','Письменный ответ прошу направить по адресу:'),
    detail('Электронная почта','review_claim_reply_email','Электронный адрес для ответа','Ответ прошу направить на электронный адрес:'),
    detail('Оба способа','review_claim_reply_both','Почтовый и электронный адрес','Ответ прошу направить по следующим адресам:')
   ],{omit:true}),
   opt('review_claim_payment','Реквизиты для исполнения денежного требования','Указать реквизиты','Получатель, способ перечисления и реквизиты','При удовлетворении денежного требования возврат или выплата производится по следующим реквизитам:'),
   choice('review_claim_next','Последствия неисполнения требования',[
    ['Обращение за защитой права','При отказе или отсутствии ответа в установленный срок заявитель оставляет за собой право использовать предусмотренные законодательством способы защиты.'],
    detail('Уточнить дальнейшие действия','review_claim_next_terms','Допустимые действия при неисполнении','При неисполнении требования заявитель намерен использовать следующие предусмотренные законом способы защиты:')
   ],{omit:true})
  ]);
 }
 if(kind==='act'){
  if(t.slug==='akt-uslug'){
   insert('act_claims',[
    choice('review_act_volume','Объём фактически оказанных услуг',[['В полном согласованном объёме','Заказчик подтверждает оказание услуг в полном согласованном объёме на дату оформления акта.'],detail('Частично','review_act_partial','Что фактически выполнено, остаток и замечания','Фактически оказанные услуги и неисполненный объём определены следующим образом:','textarea')],{omit:true}),
    choice('review_act_timing','Соблюдение сроков оказания услуг',[['Срок соблюдён','Согласованный срок оказания услуг соблюдён.'],detail('Имеется отклонение','review_act_timing_terms','Согласованный и фактический сроки, замечания','Стороны фиксируют следующее отклонение от срока оказания услуг:')],{omit:true}),
    opt('review_act_remedy','Как урегулируются замечания к результату?','Указать порядок','Недостатки, действия, сроки и ответственные','По зафиксированным замечаниям стороны согласовали следующие действия:',),
    opt('review_act_tax','Уточнение налогов в сумме акта','Указать ставку и сумму либо основание','Ставка и сумма НДС или основание неприменения','Стороны уточняют налоговые сведения об указанной в акте сумме:'),
    opt('review_act_due','Сумма к последующей оплате','Уточнить расчёт','Общая стоимость, ранее перечисленные суммы, остаток, срок','Состояние расчётов за фактически оказанные услуги стороны зафиксировали следующим образом:')
   ]);
   restrict('review_act_remedy',chosen('act_claims','С замечаниями'));
  }else if(t.slug==='akt-sverki'){
   insert('act_claims',[
    choice('review_balance_basis','Согласование конечного сальдо',[['Подтверждено обеими сторонами','Стороны подтверждают согласованное конечное сальдо за указанный период на основании сверенных документов.'],detail('Имеются расхождения','review_balance_differences','Спорная сумма, документы и позиции участников','Стороны зафиксировали расхождения при сверке:','textarea')],{omit:true}),
    opt('review_balance_currency','Валюта и направление задолженности','Уточнить сведения','Валюта, должник, кредитор, согласованная сумма','Согласованное сальдо относится к следующему обязательству:'),
    opt('review_balance_documents','Уточнение первичных документов','Указать перечень','Номера, даты, суммы и основание','При сверке стороны использовали следующие документы:')
   ]);
  }else{
   insert('act_claims',[
    opt('review_handover_condition','Фактическое состояние и комплектность','Указать состояние','Описание, дефекты, комплектность и принадлежности','На дату фактической передачи стороны зафиксировали следующее состояние имущества:'),
    opt('review_handover_place','Место и момент фактической передачи','Уточнить данные','Дата, время и место передачи','Фактическая передача оформлена со следующими данными:')
   ]);
  }
  insert('final_act_sign',[opt('review_act_copies','Экземпляры акта','Указать количество и получателей','Число экземпляров, получатели','Акт составлен в подписанных экземплярах и распределяется следующим образом:')]);
 }
 if(kind==='settlement'){
  m.sections[0].text='Стороны оформляют соглашение о разделе общего имущества супругов. Соглашение подлежит нотариальному удостоверению; настоящее заполнение является проектом до выполнения требуемой процедуры.\n'+m.sections[0].text;
  insert('settlement_inventory',[
   opt('review_settlement_personal','Имущество, не входящее в раздел','Указать исключения','Описание имущества и основания принадлежности','Стороны отдельно указывают имущество, не включённое в согласованный раздел:'),
   opt('review_settlement_debt','Кредиты и общие обязательства','Уточнить расчёты','Кредитор, остаток, договорённость между супругами','Во внутренних отношениях супруги договорились о следующем распределении расходов по обязательствам; права кредиторов без их необходимого согласия не изменяются:'),
   opt('review_settlement_home','Пользование жильём после раздела','Согласовать условия','Лица, помещение, сроки и расходы','В пределах имеющихся прав стороны согласовали следующий порядок пользования жилым помещением:'),
   opt('review_settlement_rights','Известные права третьих лиц и обременения','Раскрыть сведения','Ипотека, залог, ограничения, лица и документы','Стороны раскрыли следующие сведения об ограничениях разделяемого имущества:')
  ]);
  insert('compensation',[
   opt('review_settlement_valuation','Оценка имущества и основание компенсации','Указать оценку','Порядок оценки, стоимость, документ и дата','Для целей раздела стороны определили стоимость имущества следующим образом:'),
   opt('review_settlement_comp_payment','Порядок перечисления компенсации','Уточнить расчёты','Способ оплаты, сроки, реквизиты','Компенсация уплачивается по следующим согласованным правилам:')
  ]);
  restrict('review_settlement_comp_payment',chosen('compensation','С компенсацией'));
  insert('final_settlement_registration',[opt('review_settlement_notary','Подготовка к нотариальному удостоверению','Договориться о подготовке','Документы, место, срок и распределение нотариальных расходов','Для нотариального удостоверения стороны согласовали следующий порядок подготовки документов:')]);
 }
 if(kind==='installment'){
  insert('early_payment',[
   choice('review_debt_term','Предельный срок рассрочки',[
    detail('До установленной даты','review_debt_end_date','Дата полного возврата','Полное погашение предусмотрено не позднее','date'),
    detail('В течение согласованного периода','review_debt_end_period','Период с даты заключения','Срок рассрочки составляет следующий период с даты заключения соглашения:')
   ],{omit:true}),
   opt('review_debt_basis','Подтверждение размера задолженности на дату соглашения','Указать расчёт','Основной долг, проценты, расходы, дата и основание','Стороны согласовали следующий состав задолженности на дату заключения соглашения:'),
   opt('review_debt_overdue','Действия при нарушении графика','Указать порядок','Уведомление, срок устранения, допускаемые последствия просрочки','При нарушении очередного срока платежа стороны руководствуются следующим согласованным порядком с учётом закона:')
  ]);
  variants('final_debt_allocation',[['По общим правилам закона','Если иное допустимое соглашение не достигнуто, платежи засчитываются в предусмотренной применимым законодательством очередности.']]);
  variants('final_debt_interest',[['Без дополнительных процентов по рассрочке','За предоставление самой рассрочки отдельная плата не начисляется; иные существующие денежные требования определяются первоначальным обязательством и соглашением сторон.']]);
  insert('final_debt_confirmation',[opt('review_debt_documents','Документы, подтверждающие каждый платёж','Уточнить документы','Платёжное поручение, расписка, выписка или другой документ','В подтверждение платежей стороны используют следующие документы:'),opt('review_debt_change','Изменение графика по соглашению','Уточнить процедуру','Форма согласования, срок уведомления и новый график','Изменение графика оформляется следующим способом:')]);
  section('Разногласия и оформление',[
   opt('review_debt_disputes','Урегулирование разногласий по графику','Согласовать порядок','Претензионный порядок и сроки ответа','Стороны согласовали следующий дополнительный порядок урегулирования разногласий с сохранением установленных законом прав:'),
   opt('review_debt_copies','Экземпляры соглашения','Указать распределение','Количество и получатели подписанных экземпляров','Подписанные экземпляры соглашения распределяются следующим образом:')
  ]);
 }
 if(kind==='termination'){
  get('term')!.title='Когда прекращается действие основного договора?';
  rewrite('term','Конкретная дата','Действие основного договора прекращается '+f('term_date')+'.');
  rewrite('term','Период','Основной договор прекращается по истечении согласованного периода: '+f('term_period')+'.');
  rewrite('term','По графику','Прекращение основного договора и завершение обязательств происходят по согласованным этапам: '+f('term_schedule')+'.');
  rewrite('term','До исполнения','Основной договор прекращается после исполнения согласованных сохраняющихся обязательств.');
  insert('final_termination_refund',[opt('review_termination_deadline','Когда завершаются взаиморасчёты?','Указать крайний срок','Дата либо срок, расчёты и подтверждение платежа','Сохраняющиеся взаиморасчёты должны быть завершены согласно следующим срокам:')]);
  section('Заключительные положения соглашения',[
   choice('review_termination_effective','Вступление соглашения в силу',[
    ['С подписания','Соглашение вступает в силу в момент его заключения в требуемой форме.'],
    detail('В согласованную дату','review_termination_effective_date','Дата вступления в силу','Соглашение вступает в силу','date')
   ],{omit:true}),
   opt('review_termination_survival','Какие условия исходного договора продолжают действовать?','Указать условия','Расчёты, конфиденциальность, гарантии, порядок споров и иные обязательства','После прекращения основного договора стороны сохраняют следующие обязательства и условия в согласованных и законных пределах:'),
   choice('review_termination_sign','Форма подписания соглашения',[
    ['На бумаге','Соглашение оформляется в подписанных бумажных экземплярах.'],
    detail('В электронной форме','review_termination_channel','Способ электронного подписания','Соглашение оформляется согласованным способом электронного подписания при соблюдении требуемой формы:')
   ],{omit:true}),
   opt('review_termination_copies','Распределение экземпляров','Указать количество','Количество и получатели экземпляров','Стороны согласовали следующее распределение экземпляров:'),
   opt('review_termination_annex','Документы к соглашению','Перечислить документы','Акты, графики расчётов и другие согласованные документы','К соглашению относятся следующие согласованные приложения:')
  ]);
 }
 if(kind==='amendment')section('Оформление изменений',[
  opt('review_amend_form','Форма подписания изменений','Уточнить форму','Бумага, допустимое электронное подписание, обязательные требования формы','Соглашение оформляется с соблюдением требуемой для изменений формы следующим способом:'),
  opt('review_amend_history','Соотношение с предыдущими редакциями','Уточнить пункты','Номер, дата, отменяемые редакции','Стороны согласовали, каким образом новая редакция соотносится с ранее оформленными изменениями:')
 ]);
 if(kind==='receipt')insert('receipt_purpose',[opt('review_receipt_payment_parts','Назначение и состав полученной суммы','Уточнить назначение','Основной долг, часть оплаты, аванс или иное основание','Полученная сумма относится к следующим фактически исполненным денежным обязательствам:')]);
 if(kind==='authority'){
  insert('substitution',[opt('review_authority_limits','Ограничения полномочий представителя','Перечислить ограничения','Суммы, территории, организации и действия, исключённые из полномочий','Представитель действует в пределах предоставленных полномочий и следующих ограничений:')]);
 }
 if(employment){
  section('Оформление трудового договора',[
   choice('review_job_copies','Оформление экземпляров трудового договора',[
    ['Бумажные экземпляры','Трудовой договор составляется в подписанных экземплярах для работника и работодателя. Получение работником своего экземпляра подтверждается в установленном порядке.'],
    detail('Электронное оформление','review_job_edo','Допустимый порядок кадрового документооборота','Оформление и выдача трудового договора производятся с соблюдением применимых требований трудового законодательства и следующего порядка:')
   ],{omit:true}),
   opt('review_job_disputes','Порядок обращения при трудовом споре','Уточнить внутренний порядок','Контакт работодателя, порядок обращения, сроки ответа','Работник вправе обратиться по следующим внутренним каналам; это не ограничивает установленные законом способы защиты трудовых прав:')
  ]);
 }

 // Loan-specific sequence. A monetary loan is not an instalment sale: the
 // transfer method, disbursement timing and principal repayment are independent.
 if(loan){
  const arrange=(id:string,order:string[])=>{
   const c=get(id)!;
   const ordered=[...order.filter(o=>c.options.includes(o)),...c.options.filter(o=>!order.includes(o))];
   c.texts=ordered.map(o=>c.texts[c.options.indexOf(o)]);c.options=ordered;
  };
  const loanMoney=(id:string,label:string):Field=>({...field(id,label),numeric:{min:0.01}});
  const schedule=(id:string,title:string)=>tableField(id,title,[{label:'Дата / срок'},{label:'Сумма, ₽',numeric:true},{label:'Назначение'}]);
  const transfer=get('loan_transfer')!;
  transfer.title='Каким способом займодавец предоставит деньги?';
  arrange('loan_transfer',['Наличными','Банковский перевод','Частями по графику']);
  rewrite('loan_transfer','Наличными','Деньги передаются наличными. Заёмщик выдаёт займодавцу подписанную расписку после фактического получения каждой суммы.');
  rewrite('loan_transfer','Банковский перевод','Деньги перечисляются на счёт заёмщика или указанного им получателя. Передача подтверждается банковскими документами о поступлении средств.');
  explain('loan_transfer','Способ выдачи определяет документ, которым можно подтвердить поступление денег.','Указание способа само по себе не подтверждает, что сумма уже получена. При наличном расчёте храните подписанную расписку.');
  const issue=get('final_loan_disbursement')!;
  issue.title='Когда займодавец передаёт сумму?';
  issue.omit=false;
  variants(issue.id,[
   detail('К определённой дате','loan_issue_date','Дата выдачи денег','Передача суммы предусмотрена не позднее','date'),
   ['По графику выдачи','Сроки и суммы отдельных перечислений определены графиком: '+f('loan_issue_rows')+'.',[schedule('loan_issue_rows','График выдачи займа')]]
  ]);
  arrange(issue.id,['К определённой дате','При заключении договора','По графику выдачи','После заключения','Переданы ранее']);
  issue.optionLabels={...issue.optionLabels,'При заключении договора':'В день подписания'};
  rewrite(issue.id,'При заключении договора','Стороны согласовали передачу суммы в день подписания документа.');
  rewrite(issue.id,'Переданы ранее','Стороны указывают, что передача средств была произведена ранее; факт и размер поступления подтверждаются отдельно оформленными документами.');
  restrict(issue.id,a=>a.loan_transfer!=='Частями по графику');
  insert('loan_transfer',[choice('loan_transfer_place','Уточнить место передачи наличных?',[
   ['Не требуется',''],detail('Указать адрес','loan_issue_place','Место передачи денег','Наличные передаются по согласованному адресу:')
  ],{when:chosen('loan_transfer','Наличными')})]);
  insert('loan_transfer_place',[choice('loan_issue_receipt','Подготовить проект расписки о выдаче денег?',[
   ['Без проекта расписки',''],['Подготовить расписку','Для подтверждения фактической выдачи стороны могут заполнить подготовленный проект расписки заёмщика.']
  ],{when:chosen('loan_transfer','Наличными')})]);
  // Preserve the former term field for the legacy "one payment" choice; it is
  // now unambiguously a return deadline, not another unrelated disbursement date.
  const term=get('term')!;term.title='Когда нужно полностью вернуть сумму?';
  restrict('term',chosen('adapt_loan_repayment','Одним платежом'));
  rewrite('term','Конкретная дата','Весь основной долг подлежит возврату не позднее '+f('term_date')+'.');
  rewrite('term','Период','Основной долг возвращается по окончании следующего согласованного периода: '+f('term_period')+'.');
  rewrite('term','По графику','Срок полного погашения определяется указанным сторонами сроком: '+f('term_schedule')+'.');
  rewrite('term','До исполнения','Если срок возврата отдельно не определён, применяется предусмотренный законодательством порядок возврата по требованию займодавца.');
  term.optionLabels={...term.optionLabels,'До исполнения':'До востребования'};
  const repay=get('adapt_loan_repayment')!;
  repay.title='Как заёмщик погашает основной долг?';
  variants(repay.id,[
   ['Ежемесячно','Основной долг погашается ежемесячными платежами. Дата первого платежа: '+f('loan_monthly_start')+'; сумма обычного платежа: '+f('loan_monthly_amount')+' руб.; последняя дата возврата: '+f('loan_monthly_end')+'.',[field('loan_monthly_start','Первый платёж','date'),loanMoney('loan_monthly_amount','Сумма ежемесячного платежа, ₽'),field('loan_monthly_end','Последний срок погашения','date')]],
   ['Еженедельно','Основной долг погашается еженедельными платежами. Дата первого платежа: '+f('loan_weekly_start')+'; сумма обычного платежа: '+f('loan_weekly_amount')+' руб.; последняя дата возврата: '+f('loan_weekly_end')+'.',[field('loan_weekly_start','Первый платёж','date'),loanMoney('loan_weekly_amount','Сумма еженедельного платежа, ₽'),field('loan_weekly_end','Последний срок погашения','date')]],
   detail('До востребования','loan_demand_period','Срок после получения требования','При возврате по требованию заёмщик погашает долг в следующий согласованный срок:')
  ]);
  arrange(repay.id,['В конкретную дату','Ежемесячно','Еженедельно','Табличный график','До востребования','Одним платежом','По графику','Регулярными платежами']);
  repay.optionLabels={...repay.optionLabels,'Табличный график':'По таблице платежей'};
  insert(repay.id,[choice('loan_final_installment','Одинаковая ли сумма всех платежей?',[
   ['Последний платёж в пределах остатка','Обычные платежи уменьшают основной долг. Последний платёж производится в размере остатка основного долга.'],
   ['Отдельная сумма последнего платежа','Завершающий платёж основного долга составляет '+f('loan_last_amount')+' руб. График не освобождает заёмщика от обязанности вернуть весь основной долг.',[loanMoney('loan_last_amount','Размер последнего платежа, ₽')]]
  ],{when:chosen('adapt_loan_repayment','Ежемесячно','Еженедельно')})]);
  const method=get('payment_method')!;
  method.title='Каким способом возвращаются деньги?';
  arrange(method.id,['Наличными','Безналичный перевод','СБП','Перевод на карту']);
  rewrite(method.id,'Наличными','Заёмщик возвращает наличные деньги займодавцу. Фактическое получение каждого платежа подтверждается подписанной займодавцем распиской.');
  rewrite(method.id,'Безналичный перевод','Заёмщик перечисляет деньги на счёт займодавца. Если иной момент возврата не установлен законом или договором, платёж считается полученным при поступлении на счёт займодавца.');
  rewrite(method.id,'СБП','Возврат производится через Систему быстрых платежей на указанный займодавцем счёт; исполнение подтверждается банковскими документами.');
  insert('payment_method',[choice('loan_return_place','Уточнить место возврата наличных?',[
   ['Не требуется',''],detail('Указать адрес','loan_repayment_place','Место возврата денег','Наличные возвращаются по адресу:')
  ],{when:chosen('payment_method','Наличными')})]);
  insert('loan_return_place',[choice('loan_return_receipt','Подготовить проект расписки о возврате?',[
   ['Без проекта расписки',''],['Подготовить расписку','Фактический возврат может быть подтверждён распиской займодавца, оформляемой по подготовленному проекту.']
  ],{when:chosen('payment_method','Наличными')})]);
  const purpose=get('loan_purpose')!;
  purpose.title='Назначение займа';
  arrange(purpose.id,['Целевой заём','Без отдельной цели']);
  rewrite(purpose.id,'Без отдельной цели','Заём предоставляется без согласованного целевого назначения.');
  rewrite(purpose.id,'Целевой заём','Деньги предоставляются для следующей цели: '+f('loan_use')+'. Заёмщик ведёт учёт расходов и по обоснованному запросу займодавца предъявляет подтверждающие документы.\nПри нарушении условий целевого использования или обязанности обеспечить контроль применяются предусмотренные законом последствия.');
  purpose.optionLabels={...purpose.optionLabels,'Целевой заём':'Целевой','Без отдельной цели':'Без целевого назначения'};
  const collateral=get('loan_collateral')!;
  collateral.title='Обеспечивается ли заём залогом имущества заёмщика?';
  variants(collateral.id,[
   ['Без обеспечения','Стороны не согласовывают дополнительное договорное обеспечение возврата суммы займа.'],
   ['Залог имущества',[
    'Для обеспечения денежного обязательства стороны согласовали залог имущества заёмщика. Предмет залога: '+f('loan_pledge_property')+'. Условия оценки и надлежащего оформления: '+f('loan_pledge_terms')+'.',
    'Предмет залога остаётся у заёмщика, если стороны не согласовали иное в условиях оформления залога. Заёмщик обеспечивает его сохранность, не отчуждает его без согласия займодавца в случаях, предусмотренных законом или договором.',
    'Если обеспечение утрачено либо его условия ухудшены по обстоятельствам, за которые займодавец не отвечает, применяются предусмотренные законом права займодавца в отношении досрочного возврата.',
    'При нарушении обеспеченного обязательства взыскание на имущество и его реализация осуществляются в установленном законом порядке. Если полученной суммы недостаточно, оставшееся требование удовлетворяется в порядке, предусмотренном законом.',
    'Остаток выручки сверх суммы обеспеченного требования возвращается залогодателю не позднее '+f('loan_pledge_surplus_days')+' календарных дней после получения выручки, если обязательными нормами не установлен иной срок.',
    'Условие применяется при соблюдении требований к существенным условиям, форме, регистрации и иным процедурам соответствующего вида залога.'
   ].join('\n'),[text('loan_pledge_property','Идентифицирующие признаки имущества'),text('loan_pledge_terms','Стоимость, место хранения, порядок оформления залога'),{...duration('loan_pledge_surplus_days'),label:'Срок возврата излишка, календарных дней'}]],
   detail('Поручительство','loan_surety_terms','Поручитель и порядок оформления','Стороны предусмотрели отдельное оформление поручительства:')
  ]);
  arrange(collateral.id,['Без обеспечения','Залог имущества','Поручительство','Отдельное обеспечение']);
  explain(collateral.id,'Выберите способ дополнительного обеспечения, если он согласован.','Оформление условий займа не заменяет соблюдение формы и иных требований к договору залога или поручительства.');
  // Annual interest has an explicit contractual day-count basis. The single
  // disbursement / single repayment calculation is shown inside the document
  // immediately after selecting the rate, not hidden behind another question.
  const priceField=m.fields.find(x=>x.id==='price');
  if(priceField)priceField.numeric={min:0.01};
  const annualRate={...field('annual_rate','Годовая ставка, %'),numeric:{min:0}};
  const rateWords=field('loan_rate_words','Ставка прописью');
  const calcFields:Field[]=[
   field('loan_issue_date','Дата предоставления всей суммы','date'),
   field('repayment_date','Дата полного возврата','date'),
   {...field('loan_calc_days','Количество дней (автоматически)'),numeric:{min:0,integer:true}},
   amount('loan_calc_interest','Проценты за срок, ₽ (автоматически)'),
   amount('loan_calc_total','Всего к возврату, ₽ (автоматически)')
  ];
  const annualClause=(fixed:boolean|'30'|'day',rateId:string,single:boolean):string=>{
   const period=fixed==='30'?'Месячная':fixed==='day'?'Дневная':'Годовая';
   const head=period+' ставка за пользование займом, в процентах: '+f(rateId)+' ('+f('loan_rate_words')+').';
   const divisor=fixed==='30'?'30':fixed==='day'?'1':fixed?'365':'число дней в календарном году';
   const basis=fixed==='30'?'Для расчёта месяц принимается равным 30 дням.':fixed==='day'?'Ставка относится к одному календарному дню.':fixed?'Расчётный год: 365 дней независимо от високосного года.':'Расчётный год: 365 или 366 дней в соответствующем календарном году.';
   const formula='Проценты = остаток основного долга × '+period.toLowerCase()+' ставка / 100 × число дней'+(fixed==='day'?'':' / '+divisor)+'. '+basis+' День предоставления суммы не включается, день её возврата включается.'+(fixed===false?' При переходе между годами проценты считаются отдельно за дни каждого года и складываются.':'');
   if(!single)return head+'\n'+formula+'\nПри выдаче частями или погашении части долга проценты исчисляются отдельно за каждый период с неизменным остатком; полученные суммы складываются.';
   return [
    head,
    'Расчёт платежей за согласованный срок при выдаче всей суммы и возврате одним платежом:',
    formula,
    'Дата предоставления всей суммы займа: '+f('loan_issue_date')+'.',
    'Дата полного возврата основного долга: '+f('repayment_date')+'.',
    'Количество календарных дней пользования займом: '+f('loan_calc_days')+'.',
    'Расчётная сумма процентов за этот срок: '+f('loan_calc_interest')+' руб.',
    'Общая сумма основного долга и процентов за согласованный срок: '+f('loan_calc_total')+' руб. При изменении фактических дат или остатка сумма процентов пересчитывается по указанной формуле. При расчёте одним платежом проценты уплачиваются вместе с основным долгом, если отдельно не согласован иной порядок.'
   ].join('\n');
  };
  const annualVariant=(fixed:boolean|'30'|'day',rateId:string,single:boolean)=>{
   const rateField=rateId==='annual_rate'?annualRate:rateId==='monthly_rate'?{...field(rateId,'Месячная ставка, %'),numeric:{min:0}}:rateId==='daily_rate'?{...field(rateId,'Дневная ставка, %'),numeric:{min:0}}:null;
   const details=[...(rateField?[rateField]:[]),rateWords,...(single?calcFields:[])];
   return {text:annualClause(fixed,rateId,single),details};
  };
  if(kind==='loan'){
   const interest=get('adapt_interest')!;interest.title='На каких условиях начисляются проценты?';
   variants(interest.id,[
    [ANNUAL_365,annualClause(true,'annual_rate',true),annualVariant(true,'annual_rate',true).details],
    ['Дневная ставка','Проценты за пользование непогашенной суммой начисляются по дневной ставке '+f('daily_rate')+'%.',[{...field('daily_rate','Дневная ставка, %'),numeric:{min:0}}]]
   ]);
   replaceVariant(interest.id,ANNUAL_ACTUAL,annualClause(false,'annual_rate',true),annualVariant(false,'annual_rate',true).details);
   arrange(interest.id,[ANNUAL_365,ANNUAL_ACTUAL,'Месячная ставка','Дневная ставка','Беспроцентный заём','Процентный заём']);
   replaceVariant(interest.id,'Месячная ставка',annualClause('30','monthly_rate',true),annualVariant('30','monthly_rate',true).details);
   replaceVariant(interest.id,'Дневная ставка',annualClause('day','daily_rate',true),annualVariant('day','daily_rate',true).details);
   interest.projectOption=(option,a)=>[ANNUAL_365,ANNUAL_ACTUAL].includes(option)?annualVariant(option===ANNUAL_365,'annual_rate',singleLoanTerm(a)):option==='Месячная ставка'?annualVariant('30','monthly_rate',singleLoanTerm(a)):option==='Дневная ставка'?annualVariant('day','daily_rate',singleLoanTerm(a)):undefined;
   // Do not inherit the older exclusion predicate: the added annual mode is paid.
   get('final_interest_frequency')!.when=chosen('adapt_interest',ANNUAL_365,ANNUAL_ACTUAL,'Месячная ставка','Дневная ставка','Процентный заём');
  }else if(kind==='interestLoan'){
   const rateField=m.fields.find(x=>x.id==='rate');
   if(rateField){rateField.numeric={min:0};rateField.label='Процентная ставка, %';rateField.placeholder='Например, 10';}
   const basis=choice('loan_interest_basis','Как применяется процентная ставка?',[
    [BASIS_365,annualClause(true,'rate',true),annualVariant(true,'rate',true).details],
    [BASIS_ACTUAL,annualClause(false,'rate',true),annualVariant(false,'rate',true).details],
    ['Месячная',annualClause('30','rate',true),annualVariant('30','rate',true).details],
    ['Дневная',annualClause('day','rate',true),annualVariant('day','rate',true).details]
   ]);
   basis.projectOption=(option,a)=>[BASIS_365,BASIS_ACTUAL].includes(option)?annualVariant(option===BASIS_365,'rate',singleLoanTerm(a)):option==='Месячная'?annualVariant('30','rate',singleLoanTerm(a)):option==='Дневная'?annualVariant('day','rate',singleLoanTerm(a)):undefined;
   insert('final_interest_frequency',[basis],true);
  }
  if(kind!=='freeLoan'){
   const interestWhen=(a:Answers)=>{
    if(kind==='loan'&&![ANNUAL_365,ANNUAL_ACTUAL,'Месячная ставка','Дневная ставка','Процентный заём'].includes(a.adapt_interest))return false;
    if(kind==='interestLoan'&&!a.loan_interest_basis)return false;
    return !loanBasis(a);
   };
   // This choice remains useful for nonannual and custom models. For a fixed
   // annual basis the formula is already declared, so avoid duplicated clauses.
   insert('final_interest_frequency',[choice('loan_interest_calculation','Как определяется сумма начисленных процентов?',[
    ['По фактическому остатку и сроку','Начисление производится на фактический остаток основного долга за период пользования деньгами с учётом согласованной ставки.'],
    detail('Согласовать особый расчёт','loan_interest_formula','Формула, база начисления и округление','Стороны применяют следующий согласованный порядок расчёта процентов:','textarea')
   ],{when:a=>interestWhen(a)||!!loanBasis(a)&&!singleLoanTerm(a)})]);
   // For scheduled annual loans, retain a custom formula only if explicitly
   // chosen, as the base rate already specifies how to calculate balances.
   const calculation=get('loan_interest_calculation')!;
   calculation.when=a=>interestWhen(a)||!!loanBasis(a)&&!singleLoanTerm(a);
  }
  for(const [id,who] of [['final_loan_issue_delay','займодавец'],['final_loan_return_delay','заёмщик']] as const){
   const c=get(id)!;
   c.title=who==='заёмщик'?'Ответственность заёмщика за задержку возврата':'Ответственность займодавца за задержку выдачи';
   c.omitFirst=true;
   variants(id,[['Пени и штраф','При нарушении согласованного срока '+who+' уплачивает неустойку в виде пени и штрафа на следующих условиях: '+f(id+'_combined')+'.',[text(id+'_combined','Ставка пени, база и предел; сумма штрафа и основания его уплаты')]]]);
  }
  for(const id of ['penalty','delay_terms']){
   const legacy=get(id);if(legacy){legacy.legacyOnly=true;legacy.title='Условие из предыдущего черновика: '+legacy.title.toLowerCase();}
  }
  const issuePenalty=get('final_loan_issue_delay')!;
  issuePenalty.texts=issuePenalty.texts.map(body=>'Если обязанность займодавца предоставить сумму возникла в соответствии с применимыми нормами законодательства, действует следующее условие. '+body);
  explain('final_loan_issue_delay','Ответственность применяется только при наличии обязанности предоставить заём.','Для займодавца-гражданина момент заключения договора обычно определяется фактической передачей денег. Условие не создаёт не предусмотренной законом обязанности.');
  explain('final_loan_return_delay','Неустойка относится к нарушению срока, а не к обычным процентам за пользование займом.','Даже беспроцентный заём подлежит возврату. Указывайте ответственность с учётом применимых требований закона.');
  // A conventional path keeps the decision about purpose and security next to
  // repayment. More specialised controls remain accessible without blocking
  // the ordinary path or dropping a previously selected answer.
  const advancedLoan=['loan_issue_receipt','loan_return_place','loan_return_receipt','final_loan_early','final_interest_frequency','loan_interest_calculation','contract_notice','final_validity','final_execution','review_copies','final_attachment_mode'];
  for(const id of advancedLoan){const c=get(id);if(c)c.advanced=true;}
  const coreLoan:Record<string,string[]>={
   loan_transfer:['Наличными','Банковский перевод'],
   final_loan_disbursement:['К определённой дате','При заключении договора','По графику выдачи'],
   adapt_interest:[ANNUAL_365,'Месячная ставка','Дневная ставка','Беспроцентный заём'],
   loan_interest_basis:[BASIS_365,'Месячная','Дневная'],
   adapt_loan_repayment:['В конкретную дату','Ежемесячно','Еженедельно','Табличный график'],
   payment_method:['Наличными','Безналичный перевод'],
   loan_collateral:['Без обеспечения','Залог имущества'],
   contract_end:['Подробная настройка займа','По установленному законом порядку'],
   disputes:['По общим правилам','Согласованная подсудность'],
   contract_force:['Общая оговорка о форс-мажоре','Согласованный перечень событий'],
   final_appendix:['Да','Нет']
  };
  for(const [id,options] of Object.entries(coreLoan)){const c=get(id);if(c)c.primaryOptions=options;}
  get('loan_collateral')!.primaryOmit=false;
  const end=get('contract_end')!;
  end.title='Порядок прекращения договора займа';end.omitFirst=true;
  const detailedEnd:Field[]=[
   {...duration('loan_end_notice_days'),label:'Срок после получения письменного уведомления, дней'},
   {...duration('loan_end_missed_payments'),label:'Количество нарушений сроков платежа'},
   {...duration('loan_end_issue_delay'),label:'Допустимая задержка выдачи, дней'}
  ];
  variants(end.id,[['Подробная настройка займа',[
   'Договор прекращается по соглашению сторон либо по основаниям, допускающим односторонний отказ в силу закона или договора.',
   'При наличии основания для одностороннего отказа сторона направляет другой стороне письменное уведомление. Договорные последствия наступают по истечении '+f('loan_end_notice_days')+' календарных дней после его получения, если императивные нормы не предусматривают иной момент.',
   'При '+f('loan_end_missed_payments')+' или более нарушениях согласованных сроков возврата займодавец вправе потребовать досрочного исполнения оставшегося обязательства в допустимых законом пределах. Предусмотренные законом права займодавца не ограничиваются этим условием.',
   'Если обязанность предоставить сумму возникла и её исполнение задержано более чем на '+f('loan_end_issue_delay')+' календарных дней, заёмщик вправе отказаться от дальнейшего получения средств в пределах закона. При прекращении договора фактически полученный долг и начисления урегулируются по правилам договора и закона.'
  ].join('\n'),detailedEnd]]);
  arrange(end.id,['Подробная настройка займа','По установленному законом порядку']);
  end.optionLabels={...end.optionLabels,'Подробная настройка займа':'Подробные условия договора','По установленному законом порядку':'По законодательству'};
  const dispute=get('disputes')!;
  dispute.title='Порядок рассмотрения споров';dispute.primaryOmit=false;
  dispute.optionLabels={...dispute.optionLabels,'По общим правилам':'По законодательству','Согласованная подсудность':'Указать суд в договоре'};
  arrange(dispute.id,['По общим правилам','Согласованная подсудность']);
  const complaint={...duration('loan_claim_days'),label:'Срок рассмотрения претензии'};
  const complaintUnit:Field={...periodUnit('loan_claim_unit'),options:['календарных дней','рабочих дней','месяцев']};
  const complaintText='До обращения в суд стороны направляют друг другу письменные претензии и рассматривают их в течение '+f('loan_claim_days')+' '+f('loan_claim_unit')+' со дня получения, если иной порядок не обязателен в силу закона.';
  replaceVariant(dispute.id,'По общим правилам',complaintText+'\n'+civilCourtText,[complaint,complaintUnit]);
  replaceVariant(dispute.id,'Согласованная подсудность',complaintText+'\nРазногласия рассматриваются в согласованном суде: '+f('final_jurisdiction')+', адрес: '+f('loan_court_address')+'. '+courtLimit,[complaint,complaintUnit,field('final_jurisdiction','Наименование суда'),field('loan_court_address','Адрес суда')]);
  const force=get('contract_force')!;
  force.omitFirst=true;
  replaceVariant(force.id,'Подробный порядок',forceBody+' Перечень согласованных обстоятельств и влияния на исполнение: '+f('force_rules')+'.\nСрок уведомления — '+f('review_force_count')+' '+f('review_force_unit')+'; подтверждение: '+f('review_force_evidence')+'.\n'+forceResume,[text('force_rules','Перечень обстоятельств'),duration('review_force_count'),periodUnit('review_force_unit'),text('review_force_evidence','Способ подтверждения')]);
  const loanForceCore='Сторона освобождается от ответственности за нарушение обязательства при доказанности чрезвычайного и непредотвратимого при данных условиях обстоятельства, его влияния на исполнение и наличии предусмотренных законом оснований.';
  const loanForceResume='После устранения препятствия сторона возобновляет исполнение в разумный срок, если обязательство продолжает действовать.';
  variants(force.id,[
   ['Общая оговорка о форс-мажоре',loanForceCore+'\n'+loanForceResume],
   ['Согласованный перечень событий',loanForceCore+' Стороны учитывают следующие обстоятельства: '+f('loan_force_events')+'. Само наличие события из перечня не освобождает от ответственности автоматически.\n'+loanForceResume,[{...text('loan_force_events','Перечень обстоятельств'),placeholder:'Например, чрезвычайные природные явления или обязательные ограничения органов власти'}]]
  ]);
  arrange(force.id,['Общая оговорка о форс-мажоре','Согласованный перечень событий']);
  force.optionLabels={...force.optionLabels,'Общая оговорка о форс-мажоре':'Общая формулировка','Согласованный перечень событий':'Перечень конкретных обстоятельств'};
  const appendix=get('final_appendix')!;
  appendix.title='Предусмотрены ли приложения к договору?';
  appendix.primaryOmit=false;appendix.primaryCustom=false;
  variants(appendix.id,[['Да',''],['Нет','']]);
  arrange(appendix.id,['Да','Нет']);
  appendix.optionLabels={...appendix.optionLabels,'Указать условия':'Да, перечислить приложения'};
  const issueAppendix=choice('loan_appendix_issue','Включать график выдачи займа?',[
   ['Да','График выдачи средств согласован в приложении: '+f('loan_appendix_issue_rows')+'.',[schedule('loan_appendix_issue_rows','График выдачи займа')]],
   ['Нет','']
  ],{when:chosen('final_appendix','Да'),guide:{summary:'Отдельным приложением можно закрепить согласованные даты и суммы передачи денежных средств.',explanation:'Если таблица выдачи уже заполнена в предмете договора, повторно вводить её не потребуется. При отказе от отдельного приложения первоначальный согласованный график сохраняется.'},projectOption:(option,a)=>option==='Да'&&(a.loan_transfer==='Частями по графику'||a.final_loan_disbursement==='По графику выдачи')?{text:'Согласованный график выдачи займа является приложением к договору.',details:[]}:undefined});
  const returnAppendix=choice('loan_appendix_return','Включать график возврата займа?',[
   ['Да','График погашения займа согласован в приложении: '+f('loan_appendix_return_rows')+'.',[schedule('loan_appendix_return_rows','График возврата займа')]],
   ['Нет','']
  ],{when:chosen('final_appendix','Да'),guide:{summary:'Отдельным приложением можно закрепить сроки, суммы и назначение платежей при возврате займа.',explanation:'Если график погашения уже согласован в условиях возврата, он используется без повторного ввода. Отказ от приложения не отменяет основной график платежей.'},projectOption:(option,a)=>option==='Да'&&a.adapt_loan_repayment==='Табличный график'?{text:'Согласованный график погашения займа является приложением к договору.',details:[]}:undefined});
  insert('final_appendix',[issueAppendix,returnAppendix]);
  // Keep all shared closing choices and their existing answer keys, but place
  // them after the loan-specific conditions rather than inside unrelated terms.
  const sections:Clause[]=[];
  const block=(title:string,...lines:string[])=>sections.push({title,text:lines.filter(Boolean).join('\n')});
  const refs=(...ids:string[])=>ids.filter(id=>!!get(id)).map(q);
  block('Предмет займа','Займодавец предоставляет заёмщику денежные средства; заёмщик обязан вернуть полученную сумму на согласованных условиях.','Сумма основного долга: '+f('price')+' руб.',...refs('loan_transfer','final_loan_disbursement','loan_transfer_place','loan_issue_receipt'));
  block('Возврат займа и проценты',...(kind==='freeLoan'?['Заём предоставляется без процентов за пользование денежными средствами.']:kind==='interestLoan'?['Согласованная процентная ставка: '+f('rate')+'.',...refs('loan_interest_basis'),'Порядок начисления: '+f('interest_order')+'.']:refs('adapt_interest')),...refs('final_interest_frequency','loan_interest_calculation'),...refs('adapt_loan_repayment','term','loan_final_installment','payment_method','loan_return_place','loan_return_receipt','final_loan_early','loan_purpose','loan_collateral'));
  block('Ответственность сторон','За нарушение обязательств стороны отвечают в пределах, установленных законом и согласованными условиями договора.',...refs('final_loan_issue_delay','final_loan_return_delay','penalty','delay_terms'));
  block('Прекращение обязательств',...refs('contract_end'));
  block('Разрешение разногласий',...refs('disputes','review_court','contract_notice'));
  block('Непреодолимая сила',...refs('contract_force'));
  block('Заключительные положения','Стороны подтверждают, что согласовали условия добровольно и понимают характер принятого обязательства.','Недействительность отдельного условия не прекращает действие остальных положений, если из закона или существа сделки не следует иное.','Для займа, предоставляемого гражданином, момент заключения определяется фактической передачей суммы или её части в соответствии с законом. Согласованные сроки возврата сохраняют силу до исполнения обязательств.','Каждая сторона получает экземпляр подписанного документа, если стороны не согласовали другой способ оформления.',...refs('final_validity','final_execution','review_copies','final_appendix','final_attachment_mode'));
  block('Приложения к займу',...refs('loan_appendix_issue','loan_appendix_return'));
  block('Дополнительные условия',f('extra'));
  m.sections=sections;
  // Consistent traversal order for the progress meter and the document.
  const order=sections.flatMap(s=>Array.from(s.text.matchAll(/\[\[choice:([\w-]+)\]\]/g),match=>match[1]));
  m.choices.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 }

 // Additional independently authored clauses from the catalog topic review.
 if(kind==='work'){
  insert('acceptance',[
   choice('work_result_rights','Кому принадлежат права на охраняемые результаты работ?',[
    ['Специальный режим не устанавливается','Вопрос принадлежности интеллектуальных прав определяется применимыми нормами и иными согласованными документами.'],
    ['Исключительное право передаётся заказчику','При наличии у подрядчика отчуждаемого исключительного права стороны согласуют его передачу на следующие результаты: '+f('work_rights_object')+'. Момент перехода: '+f('work_rights_event')+'. Вознаграждение за передачу (либо его согласованное включение в цену): '+f('work_rights_fee')+'. Неотчуждаемые права автора сохраняются.',[text('work_rights_object','Конкретные результаты'),text('work_rights_event','Момент и способ оформления передачи'),text('work_rights_fee','Вознаграждение или порядок определения')]],
    ['Предоставляется право использования','В отношении результатов '+f('work_license_object')+' подрядчик при наличии соответствующего права предоставляет заказчику право использования в следующих пределах: '+f('work_license_scope')+'. Срок, территория и вознаграждение: '+f('work_license_terms')+'.',[text('work_license_object','Конкретный результат'),text('work_license_scope','Разрешённые способы использования и вид лицензии'),text('work_license_terms','Срок, территория, вознаграждение')]]
   ],{omit:true,guide:{summary:'Условие нужно только для охраняемых интеллектуальных результатов, например проектной документации, чертежей или программ.',explanation:'Определите конкретный результат, права подрядчика, объём передачи и расчёты. При отсутствии охраняемого результата отдельное условие не требуется.'}}),
   choice('work_retention','Удержание результата или имущества при неоплате',[
    ['По правилам законодательства','При неисполнении заказчиком денежного обязательства подрядчик может использовать право удержания в случаях и порядке, предусмотренных законом. Удержание само по себе не предоставляет права произвольного распоряжения чужим имуществом.'],
    detail('Отдельно согласованный порядок','work_retention_terms','Какое имущество, основания, уведомление и порядок возврата','В допустимых законом пределах стороны согласовали следующее условие удержания:','textarea')
   ],{omit:true,guide:{summary:'Согласуйте, будет ли применяться удержание результата или находящегося у подрядчика имущества при нарушении срока оплаты.',explanation:'Право удержания ограничено требованиями закона. Не применяйте его автоматически к имуществу, которое подрядчику не передавалось.'}})
  ]);
 }
 if(kind==='cooperation'){
  insert('final_validity',[choice('coop_renewal','Продление срока сотрудничества',[
   ['Без автоматического продления','Истечение согласованного срока не продлевает договор автоматически. Участники могут письменно согласовать продолжение сотрудничества.'],
   ['Автоматическое продление','Если договор заключён на определённый срок, он продлевается на '+f('coop_renew_count')+' '+f('coop_renew_unit')+', если не позднее чем за '+f('coop_renew_notice')+' календарных дней до его окончания ни один участник не направит остальным письменное уведомление об отказе от продления. Это условие не ограничивает предусмотренные законом основания прекращения участия.',[duration('coop_renew_count'),periodUnit('coop_renew_unit'),{...duration('coop_renew_notice'),label:'Срок уведомления до окончания договора, дней'}]],
   detail('По новому соглашению','coop_renew_terms','Какие участники и в какой срок согласуют продление','Условия продолжения сотрудничества по новому соглашению:','textarea')
  ],{omit:true,when:a=>['До указанной даты','На определённый период'].includes(a.final_validity)||(!a.final_validity||a.final_validity==='Не включать условие')&&['Конкретная дата','Период'].includes(a.term),guide:{summary:'Укажите, продолжается ли сотрудничество после окончания согласованного срока или требуется новое решение всех участников.',explanation:'Для договора без определённой даты окончания автоматическое продление не требуется. Оговорка не отменяет предусмотренные законом основания прекращения.'}})]);
 }
 if(['agency','cession'].includes(kind)){
  insert(kind==='cession'?'final_cession_assurance':'agency_report',[choice('transaction_confidentiality','Режим защищаемой информации',[
   ['По применимым правилам','Стороны соблюдают установленные законом и иными согласованными документами требования к раскрытию и обработке информации.'],
   ['Согласовать специальный режим','Участники определили следующие защищаемые сведения: '+f('transaction_confidential_scope')+'. Порядок доступа, допустимое раскрытие и период защиты: '+f('transaction_confidential_rules')+'. Требование не препятствует исполнению обязательного предписания закона или законному уведомлению уполномоченного лица.',[text('transaction_confidential_scope','Какие сведения защищаются'),text('transaction_confidential_rules','Правила доступа, срок и исключения')]]
  ],{omit:true,guide:{summary:'Определите, какие сведения о сделке, поручении или должнике не должны передаваться посторонним лицам без законного основания.',explanation:'Согласуйте пределы защиты, сроки хранения информации и случаи обязательного раскрытия; не препятствуйте законному уведомлению должника.'}})]);
 }
 if(kind==='cession'){
  insert('payment',[choice('cession_tax_treatment','Налоговые сведения о цене передаваемого требования',[
   detail('Указать применимый порядок','cession_tax_rules','Основание налогового режима, база, сумма и отражение в цене','В отношении цены уступки стороны согласовали следующие налоговые сведения:','textarea')
  ],{omit:true,guide:{summary:'Налоговый режим уступки зависит от природы требования, участников и обстоятельств сделки; цена и налоговая база не всегда совпадают.',explanation:'Уточните применимое основание и порядок расчёта у налогового специалиста. Конструктор не определяет налоговую базу для уступаемого требования.'}})]);
 }

 // Some paid templates previously had no explicit tax question. The optional
 // setting is shown only in the relevant paid branch and never asserts that
 // the selected rate is legally applicable by itself.
 if(!get('tax')&&!get('service_tax')){
  const anchor=fee&&get('price_calculation')?'payment':kind==='storage'?'final_storage_calc':['rent','housing','vehicleRent'].includes(kind)?'rent_interval':['license','assignment'].includes(kind)?'rights_price':kind==='agency'?'payment':'';
  if(anchor&&get(anchor)){
   const condition=fee&&get('price_calculation')?paid('price_calculation'):kind==='storage'?chosen('storage_paid','Платное хранение'):undefined;
   insert(anchor,[choice('tax','Налоговые условия согласованного вознаграждения',[
    ['НДС не выделяется','НДС отдельно не выделяется в согласованной цене.'],
    detail('Освобождение или необлагаемая операция','vat_exemption_reason','Применимое основание','НДС не предъявляется по следующему основанию:','textarea'),
    detail('Иная применимая ставка','vat_other_terms','Ставка, сумма, включение в цену и основание','Стороны согласовали следующие сведения о налоге:','textarea')
   ],{omit:true,when:condition})]);
   addVatPresets('tax');
  }
 }
 // A paid-start variant is available before the price decision, but disappears
 // once the parties explicitly choose a gratuitous contract. The resolver
 // also excludes that answer's old fields and clause from the final document.
 const onlyIfNotFree=(id:string,parent:string,free:string,options:string[])=>{
  const c=get(id);if(c){const prior=c.optionWhen;c.optionWhen=(option,a,v)=>(!prior||prior(option,a,v))&&!(a[parent]===free&&options.includes(option));}
 };
 onlyIfNotFree('transfer','storage_paid','Безвозмездное',['После оплаты']);
 onlyIfNotFree('term','price_calculation','Безвозмездно',['После полной оплаты','После аванса']);
 onlyIfNotFree('service_start','service_price_kind','Безвозмездно',['После аванса','После полной оплаты']);
 // Permanently gratuitous transfers must never offer a payment-dependent
 // delivery condition. Preserve dates and personal data in existing drafts.
 if(['gift','vehicleGift','freeUse'].includes(kind)){
  const c=get('transfer');if(c){
   const ix=c.options.indexOf('После оплаты');
   if(ix>=0){c.options.splice(ix,1);c.texts.splice(ix,1);if(c.details)delete c.details['После оплаты'];}
   variants('transfer',[detail('После согласованного события','free_transfer_event','Событие, срок и место передачи','Безвозмездная передача осуществляется в следующем порядке:','textarea')]);
  }
 }
 // The catalogue contains specialised documents for which the previous
 // reference map found only a related general form. Give each of those
 // documents a concrete domain-specific choice rather than pretending that
 // generic service/lease clauses are equivalent to a specialised template.
 type Specialty={slugs:string;id:string;title:string;context:string;variants:Variant[]};
 const specialties:Specialty[]=[
  {slugs:'dogovor-ekspertizy',id:'special_expert_materials',title:'Что делать, если для экспертизы недостаточно материалов?',context:'Эксперт должен понимать, какие исходные материалы можно использовать, как получить недостающие сведения и отразить ограничения в заключении.',variants:[
   detail('Запросить дополнительные материалы','expert_request_period','Срок и способ запроса материалов','При недостаточности исходных данных эксперт запрашивает дополнительные материалы по следующему порядку:','textarea'),
   detail('Вывод с оговорками','expert_limitations','Допустимые пределы и оговорки','Эксперт отражает в заключении ограничения исследования, обусловленные следующими согласованными обстоятельствами:','textarea')]},
  {slugs:'dogovor-soprovozhdeniya',id:'special_support_report',title:'Как подтверждаются текущие задачи сопровождения?',context:'Ежедневные обращения и периодические результаты необходимо фиксировать так, чтобы обе стороны могли проверить объём оказанных услуг.',variants:[
   detail('Реестр обращений','support_request_register','Система, реквизиты записи и период выгрузки','Исполнитель ведёт реестр обращений по следующему регламенту:','textarea'),
   detail('Периодический отчёт','support_reporting_rule','Периодичность и состав отчёта','Результаты сопровождения подтверждаются отчётами:','textarea')]},
  {slugs:'dogovor-arendy-instrumenta',id:'special_tool_consumables',title:'Кто обеспечивает расходные материалы для инструмента?',context:'Отдельно распределите поставку оснастки, расходных материалов и замену изношенных деталей, не смешивая эти обязанности с арендной платой.',variants:[
   ['Арендатор','Пользователь самостоятельно обеспечивает согласованные расходные материалы, если иное не установлено договором.'],
   detail('Арендодатель передаёт комплект','tool_consumables','Виды, количество и порядок расчёта','Арендодатель передаёт расходные материалы на следующих условиях:','textarea')]},
  {slugs:'dogovor-sozdaniya-logotipa',id:'special_logo_variations',title:'Какие версии логотипа передаются заказчику?',context:'Определите комплект итоговых файлов: основные версии, варианты для разных фонов, векторные исходники и требования к их передаче.',variants:[
   detail('Один утверждённый вариант','logo_final_formats','Форматы и размеры файлов','Заказчику передаётся один утверждённый вариант логотипа в следующих форматах:','textarea'),
   detail('Комплект версий','logo_versions','Цветовые версии, размеры, исходники','Заказчику передаётся следующий комплект версий и исходных файлов:','textarea')]},
  {slugs:'dogovor-fotosyomki fotograf-uslugi',id:'special_photo_selection',title:'Кто выбирает кадры для обработки?',context:'Перед сдачей фотографий согласуйте порядок отбора снимков, число обрабатываемых кадров и порядок передачи исходных файлов.',variants:[
   detail('Исполнитель отбирает кадры','photo_selection_count','Количество фотографий и уровень обработки','Исполнитель самостоятельно отбирает кадры и обрабатывает их согласно следующим требованиям:','textarea'),
   detail('Заказчик выбирает из предварительной подборки','photo_review_period','Размер подборки, срок выбора и число обработанных кадров','Исполнитель предоставляет предварительную подборку; выбор и обработка выполняются в следующем порядке:','textarea')]},
  {slugs:'dogovor-videosemki videosemka',id:'special_video_approval',title:'Как согласовываются монтаж и правки видеоматериала?',context:'Согласуйте количество версий, длительность проверки чернового монтажа и перечень передаваемых файлов, чтобы отделить правки от нового задания.',variants:[
   detail('Одна согласованная версия','video_single_format','Длительность и формат итогового видео','Исполнитель передаёт одну согласованную итоговую версию:','textarea'),
   detail('Черновой монтаж и раунды правок','video_edit_rounds','Число раундов, сроки согласования и форматы','Черновой монтаж и последующие изменения согласовываются по следующему регламенту:','textarea')]},
  {slugs:'dogovor-vedeniya-socsetey smm-uslugi',id:'special_smm_approval',title:'Когда исполнитель вправе публиковать материалы?',context:'Разграничьте подготовку материалов, утверждение контента и доступ к аккаунтам, включая действия при изменении согласованного плана.',variants:[
   detail('После утверждения каждой публикации','smm_approve_channel','Канал и срок подтверждения','Публикация каждого материала допускается после утверждения заказчиком по следующему порядку:','textarea'),
   detail('В пределах утверждённого контент-плана','smm_plan_limit','Период, границы доступа и порядок отклонений','Исполнитель размещает материалы в пределах утверждённого контент-плана на следующих условиях:','textarea')]},
  {slugs:'dogovor-uborki-pomeshcheniya kliningovye-uslugi',id:'special_cleaning_check',title:'Как фиксируется результат уборки?',context:'Определите проверяемые зоны и критерии качества, включая порядок сообщения о пропущенных работах или повреждении имущества.',variants:[
   detail('Чек-лист по зонам','cleaning_checklist','Зоны и критерии проверки','Приёмка уборки осуществляется по согласованному чек-листу:','textarea'),
   detail('По журналу регулярной уборки','cleaning_log','Периодичность, ответственные и замечания','Выполнение уборки подтверждается журналом со следующими сведениями:','textarea')]},
  {slugs:'dogovor-arendy-motocikla',id:'special_motorcycle_equipment',title:'Как передаются защитная экипировка и принадлежности?',context:'Различайте состояние мотоцикла, его принадлежности и предоставляемую защитную экипировку, включая порядок их возврата.',variants:[
   ['Без экипировки','Защитная экипировка по данному договору отдельно не передаётся.'],
   detail('С экипировкой по описи','moto_equipment','Наименования, состояние и условие возврата','Вместе с мотоциклом передаётся следующий комплект экипировки:','textarea')]},
  {slugs:'dogovor-predvaritelnoy-kupli-prodazhi',id:'special_preliminary_checks',title:'Какие документы проверяются до основной сделки?',context:'Определите перечень документов и сроки их передачи до заключения основного договора, чтобы подготовительные действия были проверяемыми.',variants:[
   detail('Предварительная проверка документов','preliminary_checks','Перечень документов и крайний срок','До заключения основного договора стороны осуществляют проверку следующих документов:','textarea'),
   detail('Подготовка к установленной дате','preliminary_meeting','Дата, место и ответственные за подготовку','Подготовительные действия и встреча для оформления основной сделки согласованы следующим образом:','textarea')]},
  {slugs:'tehnicheskaya-podderzhka',id:'special_support_priority',title:'Как распределяются обращения по срочности?',context:'Согласуйте критерии критичных и обычных обращений, рабочее время поддержки и сроки реакции, отделяя реакцию от устранения неисправности.',variants:[
   detail('Единый срок реакции','support_single_sla','Рабочее время и срок реакции','Для обращений устанавливается единый следующий срок реакции:','textarea'),
   ['По категориям срочности','Стороны согласовали классификацию обращений, сроки реакции и целевые сроки устранения: '+f('support_sla_rows')+'.',[tableField('support_sla_rows','Категории обращений',[{label:'Категория'},{label:'Критерий'},{label:'Срок реакции'},{label:'Срок устранения'}])]] ]},
  {slugs:'tovarny-znak',id:'special_trademark_record',title:'Как стороны организуют регистрацию распоряжения товарным знаком?',context:'Определите ответственного за подачу документов, обмен необходимыми сведениями и распределение расходов на регистрационные действия.',variants:[
   detail('Документы готовит правообладатель','mark_owner_registration','Срок, документы и расходы','Правообладатель организует подготовку документов для регистрационных действий на следующих условиях:','textarea'),
   detail('Совместная подготовка','mark_joint_registration','Распределение действий и расходов','Стороны совместно обеспечивают необходимые регистрационные действия согласно следующему порядку:','textarea')]},
  {slugs:'veterinarnye-uslugi',id:'special_vet_consent',title:'Как согласовывается изменение объёма ветеринарных услуг?',context:'Зафиксируйте способ согласования дополнительных процедур и расходов, не смешивая договорное согласование с профессиональной оценкой состояния животного.',variants:[
   detail('Предварительное согласование','vet_approval_rule','Контакты и порядок согласования','Дополнительные оплачиваемые услуги согласовываются с заказчиком в следующем порядке:','textarea'),
   detail('Согласованный предел расходов','vet_expense_limit','Лимит и порядок согласования превышения','Дополнительные расходы согласуются с учётом следующего установленного предела:','textarea')]},
  {slugs:'organizaciya-meropriyatiya',id:'special_event_changes',title:'Как согласовываются изменения программы мероприятия?',context:'Уточните порядок изменения даты, площадки или программы, сроки согласования и подтверждение уже понесённых расходов.',variants:[
   detail('Письменное утверждение изменений','event_change_approval','Ответственные, сроки и подтверждение','Изменения даты, площадки или программы допускаются по следующему порядку:','textarea'),
   detail('Резервный согласованный сценарий','event_backup_plan','Условия перехода и порядок расчётов','При наступлении согласованных обстоятельств используется следующий резервный сценарий:','textarea')]},
  {slugs:'dostavka-tovarov',id:'special_delivery_failed',title:'Что делать, если получатель отсутствует?',context:'Заранее согласуйте порядок связи, повторной доставки или возврата отправления, включая документирование попытки вручения и расходы.',variants:[
   detail('Повторная доставка','delivery_retry_terms','Срок, связь и стоимость повторной попытки','При невозможности вручения согласовывается повторная доставка в следующем порядке:','textarea'),
   detail('Возврат отправителю','delivery_return_terms','Адрес, сроки и расходы','При невозможности вручения отправление возвращается в следующем порядке:','textarea')]},
  {slugs:'remont-tehniki',id:'special_repair_diagnostics',title:'Как утверждаются дополнительные работы после диагностики?',context:'Разделите первоначальную диагностику, согласование новой сметы и ремонт, чтобы дополнительные работы не включались в стоимость без согласия заказчика.',variants:[
   detail('После согласования новой сметы','repair_estimate_approval','Канал, срок и предельная стоимость','Дополнительные работы выполняются после согласования дополненной сметы по следующему порядку:','textarea'),
   detail('В пределах согласованного лимита','repair_diagnostic_limit','Допустимый лимит и условия превышения','Дополнительные работы согласуются в пределах следующих заранее определённых условий:','textarea')]},
  {slugs:'perevod-dokumentov',id:'special_translation_format',title:'Как оформляется результат перевода?',context:'Уточните язык, формат, требования к терминологии и необходимость отдельного удостоверения, не подразумевая его автоматически.',variants:[
   detail('Редактируемый электронный документ','translation_file_format','Формат, язык и требования к оформлению','Перевод представляется в следующем электронном формате:','textarea'),
   detail('Печатный комплект','translation_print_terms','Число экземпляров, формат, способ удостоверения при необходимости','Перевод оформляется в виде следующего комплекта документов:','textarea')]},
  {slugs:'landshaftnye-raboty',id:'special_landscape_care',title:'Как организуется уход после выполнения работ?',context:'Разграничьте выполнение посадки и благоустройства, последующий уход, сезонные ограничения и ответственность за состояние переданных растений.',variants:[
   ['Отдельный уход не входит','Последующий уход за переданными объектами не входит в согласованный объём работ, если иное не указано в договоре.'],
   detail('Уход в согласованный период','landscape_care_terms','Перечень работ, график и срок ухода','В согласованный объём входит последующий уход на следующих условиях:','textarea')]},
  {slugs:'izgotovlenie-mebeli',id:'special_furniture_measurement',title:'Как утверждаются размеры и чертежи мебели?',context:'Определите, кто выполняет замеры, когда заказчик утверждает проект и как оформляются изменения, влияющие на стоимость или срок изготовления.',variants:[
   detail('По контрольному замеру исполнителя','furniture_measurement_rule','Дата замера и способ утверждения','Исполнитель выполняет контрольный замер, проект утверждается в следующем порядке:','textarea'),
   detail('По размерам заказчика','furniture_customer_dimensions','Перечень чертежей и порядок проверки','Работы выполняются по предоставленным заказчиком и согласованным размерам:','textarea')]},
  {slugs:'arenda-reklamnogo-mesta',id:'special_ad_permits',title:'Кто согласовывает размещение и демонтаж конструкции?',context:'Определите договорное распределение действий по согласованию размещения, содержанию и демонтажу рекламной конструкции с учётом обязательных разрешений.',variants:[
   detail('Арендатор','ad_tenant_permits','Согласования, расходы и срок демонтажа','Арендатор выполняет согласованные действия по размещению и демонтажу:','textarea'),
   detail('Действия распределяются','ad_shared_permits','Действия каждой стороны и сроки','Распределение действий по согласованию размещения и демонтажу установлено следующим образом:','textarea')]},
  {slugs:'arenda-spectehniki',id:'special_machine_hours',title:'Как фиксируются часы эксплуатации спецтехники?',context:'Согласуйте учёт фактического времени работы, простоя и показаний счётчиков, чтобы порядок оплаты и возврата можно было подтвердить документами.',variants:[
   detail('Показания счётчика','machine_meter_rule','Способ фиксации, период и простой','Работа спецтехники фиксируется по показаниям счётчика в следующем порядке:','textarea'),
   detail('Журнал смен','machine_shift_log','Длительность смены и подтверждение','Время эксплуатации отражается в согласованном журнале смен:','textarea')]},
  {slugs:'repetitorstvo',id:'special_tutor_homework',title:'Как организуются задания и обратная связь между занятиями?',context:'Уточните, входит ли проверка самостоятельных работ в согласованную стоимость, когда передаются задания и в какие сроки даётся обратная связь.',variants:[
   ['Только занятия','Проверка заданий вне согласованных занятий отдельно не предусмотрена.'],
   detail('Задания и проверка входят','tutor_homework_rule','Канал, объём и сроки обратной связи','Самостоятельные задания и обратная связь организуются следующим образом:','textarea')]},
  {slugs:'seo-uslugi',id:'special_seo_reporting',title:'По каким показателям предоставляется отчёт о продвижении?',context:'Согласуйте измеримые данные, источники статистики и период отчётности; не превращайте целевые показатели в неподтверждённую гарантию позиции.',variants:[
   detail('Отчёт о выполненных работах','seo_work_report','Перечень работ и период отчёта','Исполнитель предоставляет отчёт о выполненных действиях:','textarea'),
   detail('Отчёт по согласованным показателям','seo_metrics_report','Источники, показатели и период','Результаты отслеживаются по согласованному перечню показателей и источников:','textarea')]},
  {slugs:'razrabotka-mobilnogo-prilozheniya',id:'special_mobile_release',title:'Кто отвечает за публикацию приложения и учётные записи?',context:'Разграничьте передачу сборки, подготовку материалов для публикации, доступ к кабинетам владельца и действия при замечаниях площадки.',variants:[
   detail('Заказчик публикует сборку','mobile_release_assets','Платформы, файлы и инструкция','Исполнитель предоставляет заказчику согласованный комплект для самостоятельной публикации:','textarea'),
   detail('Исполнитель сопровождает публикацию','mobile_publish_role','Платформы, полномочия, доступы и сроки','Исполнитель оказывает сопровождение публикации в пределах согласованных полномочий:','textarea')]},
  {slugs:'marketingovye-uslugi',id:'special_marketing_budget',title:'Как утверждаются расходы на продвижение?',context:'Отделите стоимость услуг исполнителя от бюджета на сторонние размещения, согласование дополнительных затрат и отчётность по расходам.',variants:[
   ['Только вознаграждение','Оплачиваемые внешние размещения в согласованный объём услуг не входят, если иное не указано сторонами.'],
   detail('Отдельный утверждённый бюджет','marketing_budget_rule','Лимит, согласование и отчётность','Внешние рекламные расходы осуществляются в пределах следующего согласованного бюджета:','textarea')]},
  {slugs:'pretenziya-vozvrat-deneg',id:'special_claim_payment_evidence',title:'Как подтверждается оплата, которую требуется вернуть?',context:'Укажите платёжные документы и сведения о транзакции, чтобы получатель претензии мог соотнести требование с конкретным платежом.',variants:[
   detail('Безналичный платёж','claim_bank_evidence','Номер, дата и сумма операции','В подтверждение оплаты приводятся сведения о безналичном платеже:','textarea'),
   detail('Кассовый документ или расписка','claim_cash_evidence','Реквизиты подтверждающего документа','В подтверждение передачи денежных средств указываются:','textarea')]},
  {slugs:'dogovor-sovmestnoy-deyatelnosti',id:'special_joint_decision',title:'Как принимаются решения по общему проекту?',context:'Согласуйте порядок принятия решений, пределы самостоятельных действий и подтверждение согласия остальных участников проекта.',variants:[
   ['Единогласное согласование','Решения общего проекта принимаются по согласованию всех участников в пределах согласованных полномочий.'],
   detail('По распределённым полномочиям','joint_decision_rule','Перечень решений, ответственные и порядок согласования','Стороны распределили полномочия и порядок принятия общих решений следующим образом:','textarea')]}
 ];
 const specialty=specialties.find(x=>x.slugs.split(' ').includes(t.slug));
 if(specialty){
  const target=m.sections[0];
  const c=choice(specialty.id,specialty.title,specialty.variants,{omit:true,guide:{summary:specialty.context,explanation:'Выбранный порядок уточняет предмет или исполнение именно этого документа. Если вопрос не относится к сделке, его можно исключить.'}});
  target.text+='\n'+q(c.id);m.choices.push(c);
 }
 if(!loan&&get('penalty')&&m.choices.some(c=>(c.id.startsWith('final_')||c.id.startsWith('sale_'))&&c.options.includes('Пени и штраф'))){
  const generic=get('penalty')!;
  generic.title='Неустойка за другие нарушения договора';
  generic.guide={summary:'Укажите неустойку только для нарушений, не охваченных предыдущими специальными условиями.',explanation:'Не повторяйте ту же пеню или штраф в отдельном пункте. Если иных нарушений не требуется оговаривать, пропустите вопрос.'};
 }
 // Standard path is intentionally shorter than the extended editor. Do not
 // count supplemental document-format and duplicate sanctions as mandatory
 // decisions. Existing answers remain active; nothing is silently discarded.
 if(!loan&&kind!=='vehicleSale'){
  for(const id of ['final_execution','review_copies','final_attachment_mode','review_claim_additional','review_claim_loss','review_claim_payment']){
   const c=get(id);if(c&&!(['final_execution','review_copies'].includes(id)&&['gift','assignment','nda','ip','authority','receipt'].includes(kind)))c.advanced=true;
  }
  const g=get('penalty');
  if(g?.title==='Неустойка за другие нарушения договора')g.advanced=true;
  const primary:Record<string,string[]>={
   contract_notice:['Электронно','Письменно','Личное вручение','Почтовое отправление','Любой согласованный способ'],
   contract_end:['По установленному законом порядку','Дополнительный порядок'],
   contract_force:['С уведомлением','Подробный порядок'],
   final_validity:['До выполнения обязательств','До указанной даты','На определённый период'],
  };
  for(const [id,list] of Object.entries(primary)){const c=get(id);if(!c)continue;const supported=list.filter(x=>c.options.includes(x));if(supported.length>=2&&supported.length<c.options.length)c.primaryOptions=supported;}
 }
 // Storage uses an independently authored, domain-specific default journey.
 // Keep previous options/fields available for saved drafts and extended use.
 if(kind==='storage'){
  const standard=(id:string,options:string[],omit?:boolean)=>{const c=get(id)!;const ordered=[...options,...c.options.filter(o=>!options.includes(o))];const old=new Map(c.options.map((o,i)=>[o,c.texts[i]]));c.options=ordered;c.texts=ordered.map(o=>old.get(o)!);c.primaryOptions=options;if(omit===false)c.primaryOmit=false;else if(omit===true)c.omit=true;};
  const label=(id:string,title:string,labels:Record<string,string>={})=>{const c=get(id)!;c.title=title;c.optionLabels={...c.optionLabels,...labels};};
  const charge=(a:Answers)=>a.storage_paid!=='Безвозмездное'&&a.final_storage_calc!=='Безвозмездное хранение';
  const explicitlyPaid=(a:Answers)=>charge(a)&&(a.storage_paid==='Платное хранение'||!!a.final_storage_calc);
  const tr=get('transfer')!,oldTransferWhen=tr.optionWhen;tr.optionWhen=(o,a,v)=>(!oldTransferWhen||oldTransferWhen(o,a,v))&&(charge(a)||o!=='После оплаты');
  const paidOnly=['final_storage_payment','final_storage_method','final_storage_pay_delay','storage_continued_fee'];
  for(const id of paidOnly)get(id)!.when=charge;
  get('tax')!.when=explicitlyPaid;
  for(const id of ['transfer','storage_paid','adapt_rent_return','storage_conditions','tax','penalty','review_court','contract_end','final_validity','final_execution','review_copies','final_appendix','final_attachment_mode'])get(id)!.advanced=true;
  // Subject and receipt.
  standard('final_storage_object',['Товар или продукция','Личные вещи','Транспорт','Скоропортящиеся товары','Перечень в описи'],false);
  label('final_storage_object','Какое имущество сдают на хранение?',{'Товар или продукция':'Товарная партия','Транспорт':'Транспортное средство','Скоропортящиеся товары':'Продукты питания','Перечень в описи':'По перечню в приложении'});
  replaceVariant('final_storage_object','Скоропортящиеся товары','На хранение приняты пищевые продукты. Срок годности: '+f('storage_food_expiry')+'; требования к среде и упаковке: '+f('storage_food_regime')+'.',[field('storage_food_expiry','Дата окончания срока годности','date'),text('storage_food_regime','Требуемый режим и упаковка')]);
  standard('final_storage_place',['Общий склад','Закрытый склад','Специализированное помещение'],true);
  label('final_storage_place','Тип места хранения',{'Общий склад':'Склад общего пользования','Специализированное помещение':'Специализированное хранилище','Не включать условие':'Не уточнять тип'});
  replaceVariant('final_storage_place','Общий склад','Имущество размещается на складе общего пользования. Если к отношениям применяются правила публичного складского хранения, стороны соблюдают их.',[]);
  standard('transfer_docs',['По акту','Квитанция','Жетон или номерной знак'],false);
  label('transfer_docs','Чем хранитель подтверждает приём вещи?',{'По акту':'Акт приёма-передачи','Жетон или номерной знак':'Номерной жетон'});
  replaceVariant('transfer_docs','По акту','Приём имущества удостоверяется актом с описанием, состоянием, количеством принятых вещей и датой передачи.',[]);
  replaceVariant('transfer_docs','Квитанция','Хранитель выдаёт документ о приёме с данными о вещи, её состоянии и дате принятия. Квитанция подтверждает фактическую передачу.',[]);
  replaceVariant('transfer_docs','Жетон или номерной знак','Если такая форма удостоверения приёма разрешена применимыми нормами или обычна для данного вида хранения, хранитель выдаёт номерной знак. Иные обязательные требования к форме договора сохраняются.',[]);
  // Keep old single-date field as the end date and introduce a start date.
  replaceVariant('term','Конкретная дата','Согласованный срок хранения установлен с '+f('storage_term_begin')+' по '+f('term_date')+'. Право поклажедателя потребовать возврат раньше срока сохраняется.',[field('storage_term_begin','Дата начала хранения','date'),field('term_date','Дата окончания хранения','date')]);
  replaceVariant('term','Период','Согласованный срок хранения: '+f('term_period')+'. Право потребовать досрочный возврат сохраняется.',[field('term_period','Продолжительность хранения')]);
  standard('term',['Конкретная дата','Период','До востребования'],false);
  label('term','Продолжительность хранения',{'Конкретная дата':'Даты начала и окончания','Период':'Согласованный период','До востребования':'До востребования'});
  const start=get('storage_start')!;
  start.when=a=>a.storage_paid!=='Безвозмездное';
  start.optionWhen=(o,a)=>charge(a)||o==='От фактического приёма';
  standard(start.id,['От полной оплаты','От аванса','От фактического приёма'],false);
  label(start.id,'С какого события отсчитывается срок?',{'От полной оплаты':'После полной оплаты хранения','От аванса':'После внесения аванса','От фактического приёма':'С передачи имущества'});
  replaceVariant(start.id,'От аванса','Отсчёт согласованного оплачиваемого периода начинается при поступлении аванса '+f('storage_start_advance')+' руб. Обязанность сохранить фактически принятые вещи возникает независимо от оплаты.',[amount('storage_start_advance','Сумма аванса для начала срока, ₽')]);
  replaceVariant(start.id,'От фактического приёма','Отправной точкой срока считается передача имущества, подтверждённая документом: '+f('storage_start_doc')+'.',[field('storage_start_doc','Документ, подтверждающий передачу')]);
  standard('final_storage_use',['В согласованных пределах','Не разрешено'],false);
  label('final_storage_use','Предоставляется ли право пользования вещью?',{'В согласованных пределах':'Да, в согласованных пределах','Не разрешено':'Нет'});
  replaceVariant('final_storage_use','Не разрешено','Без отдельного согласия хранитель не пользуется принятой вещью и не разрешает пользоваться ею другим лицам, кроме необходимых для сохранности действий, допускаемых законом и договором.',[]);
  variants('final_storage_value',[['Оценка не согласуется','']]);
  standard('final_storage_value',['Конкретная оценка','Оценка не согласуется'],false);
  label('final_storage_value','Нужно ли зафиксировать стоимость вещи?',{'Конкретная оценка':'Да','Оценка не согласуется':'Нет'});
  // Rights and obligations.
  standard('final_storage_third',['Только с согласием','Допускается с уведомлением'],false);
  label('final_storage_third','Передача имущества другому хранителю',{'Только с согласием':'С предварительным согласием владельца','Допускается с уведомлением':'Без отдельного согласия, с уведомлением'});
  replaceVariant('final_storage_third','Только с согласием','Передача другому хранителю требует согласия поклажедателя, за исключением законных чрезвычайных случаев. Первоначальный хранитель без промедления сообщает о передаче и сохраняет ответственность за привлечённое лицо.',[]);
  replaceVariant('final_storage_third','Допускается с уведомлением','Поклажедатель разрешает хранителю передавать имущество другому хранителю без получения нового согласия. О передаче необходимо незамедлительно сообщить; обязательства и ответственность первоначального хранителя сохраняются.',[]);
  variants('final_storage_unclaimed',[
   ['Реализация по согласованной процедуре','Если вещь не получена, стороны согласовали порядок реализации: '+f('storage_sale_procedure')+'. Продажа допускается только при наличии правового основания, с соблюдением обязательных правил уведомления, оценки, торгов и перечисления остатка выручки владельцу.',[text('storage_sale_procedure','Срок, способ реализации и уведомление владельца')]],
   ['Утилизация в разрешённых случаях','Если хранение вещи в дальнейшем невозможно, утилизация допускается лишь по законному основанию либо отдельному действительному согласию собственника; согласованный порядок: '+f('storage_disposal_procedure')+'. Обязательные требования к безопасности, уведомлениям и возмещению ущерба сохраняются.',[text('storage_disposal_procedure','Основания, согласие, документирование и расходы')]]
  ]);
  replaceVariant('final_storage_unclaimed','Распоряжение после предупреждения','Если поклажедатель уклоняется от получения вещи, хранитель направляет письменное предупреждение и предоставляет срок '+f('storage_collect_notice')+'. По истечении этого срока вещь может быть реализована в порядке, допускаемом законом; после вычета причитающейся платы и расходов на продажу остаток выручки передаётся поклажедателю.',[field('storage_collect_notice','Срок после письменного предупреждения')]);
  standard('final_storage_unclaimed',['Продолжить хранение','Распоряжение после предупреждения','Реализация по согласованной процедуре','Утилизация в разрешённых случаях'],true);
  label('final_storage_unclaimed','Как действовать, если вещь не востребована?',{'Продолжить хранение':'Продолжать хранение','Распоряжение после предупреждения':'Продать после письменного предупреждения','Реализация по согласованной процедуре':'Продать по согласованным правилам','Утилизация в разрешённых случаях':'Утилизировать при законном основании'});
  standard('final_storage_loading',['Поклажедатель','Хранитель'],true);
  label('final_storage_loading','Кто выполняет и оплачивает погрузку и выгрузку?',{'Поклажедатель':'Поклажедатель за свой счёт','Хранитель':'Хранитель за свой счёт'});
  variants('storage_access',[
   ['Посещения не согласованы','Отдельное право посещения зоны хранения не согласовано. Осмотр возможен с разрешения хранителя; поклажедатель сохраняет право получить вещь по требованию.'],
   ['После уведомления','Поклажедатель вправе осматривать и фиксировать состояние вещи, с предварительным предупреждением хранителя. Срок уведомления составляет '+f('storage_visit_notice')+' '+f('storage_visit_unit')+'. Соблюдаются правила безопасности, упаковка и маркировка изменяются только по согласованию.',[duration('storage_visit_notice'),{...periodUnit('storage_visit_unit'),options:['часов','календарных дней','рабочих дней']}]]
  ]);
  standard('storage_access',['Посещения не согласованы','После уведомления','Без предварительной заявки'],true);
  label('storage_access','Посещение вещи во время хранения',{'Посещения не согласованы':'Доступ не согласован','После уведомления':'Доступ с предварительным уведомлением','Без предварительной заявки':'Доступ без предварительного уведомления'});
  standard('storage_continued_fee',['По прежним ставкам'],true);
  label('storage_continued_fee','Уточнить плату после окончания срока?',{'По прежним ставкам':'Включить начисление платы','Не включать условие':'Не включать отдельный пункт'});
  get('storage_continued_fee')!.primaryCustom=false;
  // Fees: one decision in the default editor, legacy paid/free control remains
  // in extended mode. Free storage must not surface price or VAT fields.
  const calc=get('final_storage_calc')!;
  calc.when=a=>a.storage_paid!=='Безвозмездное';
  if(t.slug!=='dogovor-hraneniya-platnogo')variants(calc.id,[['Безвозмездное хранение','Договорное вознаграждение за хранение не устанавливается. Необходимые расходы возмещаются в порядке, предусмотренном законом либо согласованном сторонами.']]);
  calc.optionWhen=(o,a)=>o!=='Безвозмездное хранение'||a.storage_paid!=='Платное хранение';
  for(const [o,id,title,body] of [['Фиксированная сумма','storage_fee','Плата за весь срок, ₽','Плата за согласованный срок составляет'],['За час','final_storage_hour','Плата за час, ₽','За час хранения начисляется'],['За день','final_storage_daily','Плата за сутки, ₽','За сутки хранения начисляется'],['За месяц','final_storage_month','Плата за месяц, ₽','За месяц хранения начисляется']] as const)replaceVariant(calc.id,o,body+' '+f(id)+' руб.',[amount(id,title)]);
  standard(calc.id,['Фиксированная сумма','За час','За день','За месяц','По тарифам',...(t.slug!=='dogovor-hraneniya-platnogo'?['Безвозмездное хранение']:[])],false);
  label(calc.id,'Размер вознаграждения за хранение',{'Фиксированная сумма':'Фиксированная плата','За час':'За час хранения','За день':'За сутки хранения','За месяц':'За месяц хранения','По тарифам':'По прайс-листу','Безвозмездное хранение':'Без платы за хранение'});
  // The legacy paid switch is retained, but cannot duplicate the selected fee.
  get('storage_paid')!.projectOption=(o,a)=>o==='Платное хранение'&&a.final_storage_calc?{text:'',details:[]}:undefined;
  variants('storage_costs',[
   ['Единовременно','Обычные согласованные расходы, если они не входят в вознаграждение, возмещаются одним платежом в размере '+f('storage_expense_amount')+' руб. в срок '+f('storage_expense_due')+'. Двойное взыскание одних и тех же расходов не допускается.',[amount('storage_expense_amount','Сумма расходов, ₽'),field('storage_expense_due','Срок оплаты расходов')]],
   ['Поэтапно','Отдельно подлежащие возмещению расходы оплачиваются по графику: '+f('storage_expense_table')+'. Включённые в вознаграждение расходы повторно не оплачиваются.',[tableField('storage_expense_table','График компенсации расходов',[{label:'Дата / период'},{label:'Сумма, ₽',numeric:true},{label:'Назначение'}])]]
  ]);
  standard('storage_costs',['Единовременно','Поэтапно'],true);
  label('storage_costs','Как возмещаются расходы на хранение?',{'Единовременно':'Одним платежом','Поэтапно':'По графику'});
  variants('final_storage_extra_cost',[
   ['Согласовать возмещение','Необходимые непредвиденные расходы согласовываются отдельно. Предварительное согласие даётся в пределах '+f('storage_extra_pct')+'% вознаграждения; при превышении лимита применяются закон и отдельное согласование.',[amount('storage_extra_pct','Предельная доля вознаграждения, %',100)]],
   ['Без предварительного согласия','Предварительное согласие на чрезвычайные расходы не предоставляется; порядок согласования и возможного возмещения определяется законодательством.']
  ]);
  // With no remuneration there is no percentage base; use ruble limit instead.
  const extras=get('final_storage_extra_cost')!;
  extras.projectOption=(o,a)=>o==='Согласовать возмещение'&&!charge(a)?{text:'Предварительно согласованные чрезвычайные расходы ограничены суммой '+f('storage_extra_free_cap')+' руб. Иные расходы согласуются и возмещаются в порядке, допускаемом законом.',details:[amount('storage_extra_free_cap','Лимит расходов, ₽')]}:undefined;
  standard(extras.id,['Согласовать возмещение','Без предварительного согласия'],false);
  label(extras.id,'Предварительное согласие на чрезвычайные расходы?',{'Согласовать возмещение':'Да','Без предварительного согласия':'Нет','Согласовать лимит':'Да, предел в рублях'});
  standard('final_storage_payment',['Разовый платёж к дате','Предоплата и доплата','По таблице расчётов'],true);
  label('final_storage_payment','Порядок внесения вознаграждения',{'Разовый платёж к дате':'Одним платежом в указанную дату','Предоплата и доплата':'Частичная предоплата','По таблице расчётов':'Поэтапно по графику'});
  insert('final_storage_payment',[choice('storage_payment_event','С каким событием связан окончательный расчёт?',[
   ['Передача имущества','Если для платежа не установлен отдельный срок или график, окончательный расчёт производится при передаче имущества хранителю.'],
   ['Возврат имущества','Если для платежа не установлен отдельный срок или график, окончательный расчёт производится при выдаче вещи поклажедателю.']
  ],{omit:true,when:a=>charge(a)&&!['При передаче вещи','При возврате вещи'].includes(a.final_storage_payment),guide:{summary:'Уточните момент окончательной оплаты, если точная дата или отдельный график не определяют срок платежа.',explanation:'При наличии конкретных сроков или графика именно они имеют приоритет.'}})]);
  standard('final_storage_method',['Наличные','Банковский перевод','СБП'],true);
  label('final_storage_method','Каким способом вносится плата?',{'Наличные':'Наличными','Банковский перевод':'Безналично','СБП':'Через систему быстрых платежей'});
  standard('final_storage_insurance',['Оформляет поклажедатель','Оформляет хранитель'],true);
  label('final_storage_insurance','Кто оформляет страхование вещи?',{'Оформляет поклажедатель':'Поклажедатель за свой счёт','Оформляет хранитель':'Хранитель с возмещением расходов поклажедателем'});
  // Liability and lawful limits.
  insert('final_storage_loss',[choice('storage_damaged_refusal','Отказ от вещи, непригодной после повреждения',[
   ['Допускается','Если из-за повреждения, за которое отвечает хранитель, вещь не может использоваться по первоначальному назначению, поклажедатель вправе отказаться от неё и потребовать возмещения в предусмотренном законом объёме.'],
   ['Не устанавливать договорное право','Дополнительное договорное право на отказ не устанавливается. Предусмотренные обязательными нормами права на отказ, компенсацию и возврат сохраняются.']
  ],{omit:true,guide:{summary:'Определите, нужен ли отдельный пункт о праве отказаться от вещи, если её повреждение исключает первоначальное использование.',explanation:'Отказ от отдельного условия не отменяет обязательных прав поклажедателя.'}})],true);
  variants('final_storage_loss',[['Компенсация части оценки','При наличии основания ответственности стороны согласовали размер компенсации '+f('storage_damage_pct')+'% подтверждённой стоимости утраченной или повреждённой вещи в той мере, в какой такой порядок допустим законом. Обязательные гарантии и право на возмещение при умышленном нарушении не ограничиваются.',[amount('storage_damage_pct','Доля подтверждённой стоимости, %',100)]]]);
  standard('final_storage_loss',['В полном размере по закону','Компенсация части оценки'],true);
  label('final_storage_loss','Размер возмещения при потере или повреждении',{'В полном размере по закону':'Полное возмещение по закону','Компенсация части оценки':'Согласованная доля стоимости'});
  variants('storage_post_expiry',[['Без дополнительных гарантий','По наступлении обязанности забрать вещь дополнительные договорные гарантии не предоставляются. Ответственность хранителя, установленная законом, в том числе за умысел или грубую неосторожность в применимых случаях, сохраняется.']]);
  standard('storage_post_expiry',['По законодательству','Без дополнительных гарантий'],false);
  label('storage_post_expiry','Ответственность после срока хранения',{'По законодательству':'Предусмотрена по закону','Без дополнительных гарантий':'Без дополнительной гарантии'});
  for(const id of ['final_storage_return_delay','storage_conditions_delay','final_storage_pay_delay']){
   standard(id,id==='storage_conditions_delay'?['Разовый штраф','Пени за просрочку']:['Пени за просрочку','Разовый штраф'],true);
   get(id)!.omitFirst=true;
  }
  label('final_storage_return_delay','Ответственность хранителя за просрочку выдачи');
  label('storage_conditions_delay','Ответственность за нарушение режима хранения');
  label('final_storage_pay_delay','Ответственность поклажедателя за просрочку оплаты');
  replaceVariant('disputes','Согласованная подсудность','При отсутствии соглашения по спору он рассматривается согласованным судом: '+f('final_jurisdiction')+', адрес: '+f('storage_court_address')+'. '+courtLimit,[field('final_jurisdiction','Наименование суда'),field('storage_court_address','Адрес суда')]);
  standard('disputes',['По общим правилам','Согласованная подсудность'],true);
  label('disputes','Суд для рассмотрения споров',{'По общим правилам':'По правилам законодательства','Согласованная подсудность':'По соглашению сторон'});
  variants('contract_force',[['Закрепить общую оговорку',forceBody+'\n'+forceResume],['Не добавлять оговорку','']]);
  standard('contract_force',['Закрепить общую оговорку','Не добавлять оговорку'],false);
  label('contract_force','Условие о непреодолимой силе',{'Закрепить общую оговорку':'Включить','Не добавлять оговорку':'Не включать'});
  variants('contract_notice',[
   ['Электронный обмен документами','Сообщения и документы могут передаваться по согласованным электронным каналам: '+f('storage_notice_channels')+'. Стороны обеспечивают возможность установить отправителя, содержание и доставку; требования закона к форме отдельных документов сохраняются.',[text('storage_notice_channels','Адреса и согласованные каналы связи')]],
   ['Лично и почтой','Юридически значимые сообщения направляются по адресам в реквизитах с подтверждением вручения либо вручаются лично под подпись.']
  ]);
  standard('contract_notice',['Электронный обмен документами','Лично и почтой'],false);
  label('contract_notice','Обмен документами и уведомлениями',{'Электронный обмен документами':'Электронные средства связи','Лично и почтой':'Лично или почтовым отправлением'});
  standard('storage_effective',['Обязательство заранее принять вещь','При фактической передаче'],false);
  label('storage_effective','Момент вступления договора в силу',{'Обязательство заранее принять вещь':'При подписании (если это допустимо)','При фактической передаче':'С передачи вещи'});
  // Body order follows the practical storage workflow, not generic rent order.
  const sections:Clause[]=[];
  const refs=(...ids:string[])=>ids.filter(id=>!!get(id)).map(q);
  const block=(title:string,...lines:string[])=>sections.push({title,text:lines.filter(Boolean).join('\n')});
  block('Предмет хранения',...refs('final_storage_object'),'Передаваемое имущество: '+f('subject')+'.','Состав и комплектность: '+f('inventory')+'.','Состояние при передаче: '+f('condition')+'.',...refs('final_storage_place'),'Адрес места хранения: '+f('location')+'.',...refs('transfer_docs','term','storage_start','transfer','final_storage_use','final_storage_value'));
  block('Права и обязанности участников',...refs('final_storage_third','final_storage_unclaimed','final_storage_loading','storage_access'),'Хранитель обеспечивает сохранность принятого имущества в течение согласованного срока и принимает необходимые меры безопасности с учётом свойств вещи и обязательных требований.','При необходимости изменить условия хранения хранитель своевременно сообщает поклажедателю и действует в порядке, установленном законом.','Имущество выдаётся поклажедателю по требованию, в состоянии с учётом естественного износа и свойств вещи. При наступлении обязанности получить вещь поклажедатель забирает её без необоснованной задержки.',...refs('storage_continued_fee','adapt_rent_return','storage_conditions'));
  block('Плата и расходы на хранение',...refs('storage_paid','final_storage_calc','storage_costs','final_storage_extra_cost','final_storage_payment','storage_payment_event','final_storage_method','final_storage_insurance','tax'));
  block('Ответственность участников','Стороны несут ответственность в предусмотренных законом и договором пределах. Основания и размер ответственности хранителя, включая профессионального хранителя, при утрате, недостаче либо повреждении определяются применимыми нормами.',...refs('storage_damaged_refusal','final_storage_loss','storage_post_expiry','final_storage_return_delay','storage_conditions_delay','final_storage_pay_delay','penalty'));
  block('Споры и непреодолимая сила',...refs('disputes','review_court','contract_force'));
  block('Заключительные положения','В неурегулированной части применяются нормы законодательства Российской Федерации.','Дополнения и изменения оформляются в требуемой законом форме по согласованию сторон.',...refs('contract_notice','storage_effective','contract_end','final_validity','final_execution','review_copies','final_appendix','final_attachment_mode'),'Каждая сторона получает подписанный экземпляр договора, если иной согласованный порядок не предусмотрен.');
  block('Дополнительные условия',f('extra'));
  m.sections=sections;
  const order=sections.flatMap(s=>Array.from(s.text.matchAll(/\[\[choice:([\w-]+)\]\]/g),match=>match[1]));
  m.choices.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 }
 for(const c of m.choices)if(c.omit&&c.options.some(o=>o==='Пени за просрочку')&&c.options.some(o=>o==='Разовый штраф'))c.omitFirst=true;
 if(['claim','receipt','authority'].includes(kind))for(const s of m.sections)if(s.title==='Дополнительные договорённости')s.title='Дополнительные сведения';
 m.sections=m.sections.filter(s=>s.text.trim());
 return m;
}

/** An advisory signal; arbitrary user clauses may provide another lawful
 * interpretation. Never change selected answers silently. */
export function paymentTimingWarning(answers:Answers):string{
 const payment=answers.payment;
 const transfer=answers.transfer;
 const term=answers.term;
 const later=['После исполнения','В день приёмки','При фактической передаче','Одновременно с передачей'].includes(payment);
 const requiresPayment=['После оплаты','После получения аванса'].includes(transfer)||['После получения аванса','После полной оплаты'].includes(term);
 const simultaneous=transfer==='Одновременно с расчётом'||term==='В момент поступления оплаты';
 if(answers.storage_paid==='Безвозмездное'&&transfer==='После оплаты')return 'Проверьте условия хранения: выбран безвозмездный договор, но передача вещи привязана к оплате.';
 if((answers.price_calculation==='Безвозмездно'&&term==='После полной оплаты')||(answers.service_price_kind==='Безвозмездно'&&['После аванса','После полной оплаты'].includes(answers.service_start)))return 'Проверьте срок начала: выбран безвозмездный договор, но начало исполнения зависит от оплаты.';
 if(later&&requiresPayment)return 'Проверьте порядок расчётов: передача зависит от поступления оплаты, но оплата выбрана при передаче или после исполнения. Укажите согласованное событие, с которого начнётся исполнение.';
 if(simultaneous&&payment==='После исполнения')return 'Проверьте условия сделки: передача выбрана одновременно с расчётом, а оплата — после исполнения.';
 return '';
}
