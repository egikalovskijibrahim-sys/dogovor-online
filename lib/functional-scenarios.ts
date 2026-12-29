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
 // The default journeys use independently authored legal decisions grouped by
 // transaction type. Keep specialist controls, prior option IDs and all fixed
 // fields. The same ordered clause stream drives the editor and both exports.
 if(!loan&&kind!=='storage'&&kind!=='vehicleSale'){
  const title=(id:string,name:string,labels:Record<string,string>={})=>{const c=get(id);if(c){c.title=name;c.optionLabels={...c.optionLabels,...labels};}};
  const main=(id:string,opts:string[],config:Partial<EditorChoice>={})=>{
   const c=get(id);if(!c)return;
   const keys=opts.filter(o=>c.options.includes(o));
   if(!keys.length)return;
   const map=new Map(c.options.map((o,i)=>[o,c.texts[i]]));
   c.options=[...keys,...c.options.filter(o=>!keys.includes(o))];c.texts=c.options.map(o=>map.get(o)!);
   c.primaryOptions=keys;Object.assign(c,config);
  };
  const advanced=(...ids:string[])=>ids.forEach(id=>{const c=get(id);if(c)c.advanced=true;});
  const summary=(message:string)=>({summary:message,explanation:'Выберите подходящее условие и заполните связанные поля. Обязательные требования законодательства сохраняются.'});
  const add=(anchor:string,id:string,name:string,options:Variant[],message:string,config:Partial<EditorChoice>={})=>{
   insert(anchor,[choice(id,name,options,{guide:summary(message),...config})]);
  };
  type Step=[string,string[]];
  const steps=(...parts:[string,string][]):Step[]=>parts.map(([name,ids])=>[name,ids.split(' ').filter(Boolean)]);
  // The existing fixed paragraphs and fields are not rewritten by this
  // layout operation. Original question-only lines are moved exactly once;
  // appendices retain their independent data composition.
  const arrange=(plan:Step[])=>{
   const slots=new Map<string,number>();
   const existing=new Set(m.choices.map(c=>c.id));
   const grouped=plan.map(([name,ids],i)=>{
    const unique=ids.filter(id=>existing.has(id)&&!slots.has(id));
    unique.forEach(id=>slots.set(id,i));
    return {title:name,ids:unique,body:[] as string[],extra:[] as string[]};
   });
   const tail:Clause[]=[];
   for(const [index,s] of m.sections.entries()){
    if(s.title.startsWith('Приложение')){tail.push(s);continue;}
    const lines=s.text.split('\n');
    const matching=lines.map(l=>l.trim().match(/^\[\[choice:([\w-]+)\]\]$/)?.[1]).filter((id):id is string=>!!id);
    const linked=matching.map(id=>slots.get(id)).filter((v):v is number=>v!==undefined);
    // Keep the initial identifying information at the head of the document.
    // Otherwise retain fixed clauses with the most closely related block.
    const target=index===0?0:linked.length?[...linked].sort((a,b)=>linked.filter(x=>x===b).length-linked.filter(x=>x===a).length||a-b)[0]:undefined;
    const rest=lines.filter(l=>{const id=l.trim().match(/^\[\[choice:([\w-]+)\]\]$/)?.[1];return !id||!slots.has(id);});
    if(target===undefined){if(rest.some(l=>l.trim()))tail.push({...s,text:rest.join('\n')});continue;}
    for(const l of rest){if(!l.trim())continue;if(/^\s*\[\[choice:/.test(l))grouped[target].extra.push(l);else grouped[target].body.push(l);}
   }
   const arranged=grouped.map(s=>({title:s.title,text:[...s.body,...s.ids.map(q),...s.extra].join('\n')})).filter(s=>s.text.trim());
   m.sections=[...arranged,...tail];
   const sequence=Array.from(m.sections.map(s=>s.text).join('\n').matchAll(/\[\[choice:([\w-]+)\]\]/g),x=>x[1]);
   m.choices.sort((a,b)=>sequence.indexOf(a.id)-sequence.indexOf(b.id));
  };
  const closing=steps(['Прекращение договора и разрешение споров','contract_force contract_end disputes review_court contract_notice'],['Срок действия и приложения','final_validity final_execution review_copies final_appendix final_attachment_mode']);
  // Generic closing clauses are kept separate from the subject. The common
  // court, force majeure, termination and delivery options are real choices,
  // not cosmetic label changes.
  if(get('disputes')){
   main('disputes',['По общим правилам','Согласованная подсудность','Претензионный порядок с точным сроком'],{primaryCustom:false});
   title('disputes','Как определяется порядок рассмотрения споров?');
  }
  if(get('contract_force')){
   main('contract_force',['С уведомлением','Подробный порядок'],{omit:true,omitFirst:true});
   title('contract_force','Условия о непреодолимой силе',{'С уведомлением':'Общая оговорка','Подробный порядок':'Перечень обстоятельств и порядок действий'});
  }
  if(get('contract_end')){
   variants('contract_end',[
    detail('Нарушение обязательств другой стороной','catalog_end_breach','Основания, срок уведомления, расчёты при прекращении','При существенном или ином согласованном нарушении допускается прекращение договора в предусмотренных законом случаях и следующем порядке:','textarea')
   ]);
   main('contract_end',['По установленному законом порядку','Дополнительный порядок','Нарушение обязательств другой стороной'],{omit:true});
  }
  if(get('contract_notice')){
   variants('contract_notice',[
    detail('Курьерская доставка','catalog_courier_address','Адреса и способ подтверждения получения','Документы передаются курьером с подтверждением доставки по следующим реквизитам:','textarea')
   ]);
   main('contract_notice',['Личное вручение','Почтовое отправление','Курьерская доставка','Электронно','Любой согласованный способ']);
  }
  const commonRemedies=(id:string)=>{
   if(!get(id))return;
   variants(id,[
    ['Возврат уплаченных средств','При наличии предусмотренных законом или договором оснований исполнитель возвращает средства за неисполненную либо ненадлежащим образом исполненную часть обязательства.'],
    ['Способ защиты выбирает заказчик','Заказчик вправе выбирать применимый по закону и договору способ защиты: устранение недостатков, повторное исполнение, уменьшение цены или возврат причитающихся средств.']
   ]);
   const c=get(id)!;
   main(id,[...c.options.filter(o=>['Устранить недостатки','Выполнить повторно','Соразмерная компенсация','Исправление','Повторное оказание','Компенсация'].includes(o)),'Возврат уплаченных средств','Способ защиты выбирает заказчик'],{omit:true,omitFirst:true});
  };
  const infoProtection=(id:string)=>{
   if(!get(id))return;
   variants(id,[['Специальный режим не согласован','']]);
   main(id,[...get(id)!.options.filter(o=>o!=='Специальный режим не согласован'),'Специальный режим не согласован'],{primaryOmit:false,primaryCustom:false});
   title(id,'Согласовать защиту переданных сведений?',{'Да':'Да, предусмотреть','Указать условия':'Да, согласовать условия','Специальный режим не согласован':'Нет отдельного условия'});
  };
  const guarantee=(id:string)=>{
   if(!get(id))return;
   variants(id,[['Без дополнительной гарантии','Дополнительная договорная гарантия не устанавливается. Обязательные гарантии и права в отношении недостатков сохраняются.']]);
   const c=get(id)!;
   main(id,[...c.options],{omit:true,omitFirst:true});
   title(id,'Гарантийные условия',{'Указать условия':'Установить гарантию'});
  };
  const feeOptions=(priceId:string,payId:string,methodId:string)=>{
   if(get(priceId))main(priceId,priceId==='service_price_kind'?['Фиксированная цена','Расчёт после выполнения','По времени работы','Периодический платёж','Безвозмездно','По тарифам / спецификации']:['Фиксированная сумма','После выполнения','Почасовая ставка','Регулярная абонентская плата','Безвозмездно','По утверждённым тарифам']);
   if(get(payId)){
    const c=get(payId)!;
    if(priceId!=='service_price_kind')variants(payId,[
     ['При предоставлении услуги или работы','Согласованная цена уплачивается при предоставлении результата или соответствующей части услуг.'],
     detail('Абонентская оплата','catalog_subscription_due','Размер, период и день платежа','Абонентская плата вносится по следующим параметрам:','textarea')
    ]);
    main(payId,priceId==='service_price_kind'?['После исполнения','Полностью заранее','Частичный аванс','В момент оказания','Приёмка результата','По ежемесячному графику','По этапам или периодам','На установленную дату','Не устанавливать отдельный срок']:['После исполнения','Полная предоплата','Частичная предоплата','При предоставлении услуги или работы','В день приёмки','По графику','На установленную дату','Абонентская оплата','По таблице платежей']);
    if(priceId==='service_price_kind')c.omit=true;
   }
   if(get(methodId)){
    variants(methodId,[
     detail('Выбирает исполнитель','catalog_payee_method','Допустимые способы и реквизиты','Получатель определяет способ расчёта в пределах согласованных способов:','textarea')
    ]);
    if(methodId==='service_payment_method')variants(methodId,[
     ['По выставленному счёту','Оплата осуществляется по платёжным реквизитам в счёте исполнителя.'],
     ['На банковскую карту','Оплата производится переводом по согласованным реквизитам банковской карты.'],
     ['По выбору заказчика','Заказчик выбирает согласованный наличный или безналичный способ оплаты.']
    ]);
    main(methodId,methodId==='service_payment_method'?['По выставленному счёту','Банковским переводом','СБП','Наличными','По выбору заказчика','На банковскую карту','Выбирает исполнитель','Любым согласованным способом']:['По счёту','Безналичный перевод','СБП','Наличными','Выбор плательщика','Перевод на карту','Выбирает исполнитель']);
   }
  };
  if(['service','work','digital','education'].includes(kind)){
   variants('adapt_digital_stages',[
    detail('Регулярное исполнение','catalog_periodicity','Периодичность, объём и способ согласования','Исполнение осуществляется с согласованной периодичностью:','textarea')
   ]);
   title('adapt_digital_stages',kind==='work'?'Как организовано выполнение работ?':'Как организовано исполнение?',{'Единая сдача':'Однократное исполнение','По этапам':'Отдельные этапы','Регулярное исполнение':'Регулярно','По заявкам':'По отдельным заявкам'});
   main('adapt_digital_stages',['Единая сдача','По этапам','Регулярное исполнение','По заявкам'],{primaryCustom:false});
   variants('term',[
    ['С подписания договора','Исполнение начинается после заключения договора; конечный срок определяется согласованным объёмом и установленными сторонами сроками.'],
    ['Две календарные даты','Срок исполнения: с '+f('catalog_start_date')+' по '+f('catalog_finish_date')+'.',[field('catalog_start_date','Дата начала','date'),field('catalog_finish_date','Дата окончания','date')]],
    ['После согласованной предоплаты','Начало исполнения зависит от внесения предусмотренного договором аванса. Продолжительность: '+f('catalog_advance_duration')+'.',[field('catalog_advance_duration','Срок после предоплаты')]]
   ]);
   const termChoice=get('term');
   if(termChoice){const prior=termChoice.optionWhen;termChoice.optionWhen=(o,a,v)=>(!prior||prior(o,a,v))&&(o!=='После согласованной предоплаты'||a.price_calculation!=='Безвозмездно');}
   main('term',kind==='digital'?['Конкретная дата','Период','По графику']:['Две календарные даты','С момента согласования задания','С подписания договора','После согласованной предоплаты','После полной оплаты','В период действия договора','По графику','Конкретная дата','Период']);
   if(get('third'))main('third',['Исполнитель лично','С привлечением третьих лиц','С согласия заказчика','Сотрудники исполнителя'],{primaryCustom:false});
   feeOptions('price_calculation','payment','payment_method');
   commonRemedies('final_quality_remedy');
   guarantee('final_result_warranty');guarantee('work_warranty');infoProtection('final_fee_confidential');
   // Distinct liability decisions preserve scope and amount of each penalty.
   for(const id of ['final_delay_performer','final_delay_customer'])main(id,['Пени за просрочку','Разовый штраф','Пени и штраф'],{omit:true,omitFirst:true});
   if(kind==='work'){
    add('third','catalog_work_permit','Требуется лицензия или иное обязательное разрешение?',[
     ['Особое разрешение не требуется','Стороны исходят из того, что согласованные работы не требуют специального разрешения. При наличии обязательного требования исполнитель обязан его соблюдать.'],
     detail('Необходимое разрешение имеется','catalog_work_permit_number','Вид, реквизиты разрешения и обладатель','Для выполнения работ требуется следующее действующее разрешение:','textarea')
    ],'Уточните наличие обязательных документов для конкретного вида работ. Если они требуются законом, договор не заменяет их получение.');
    main('catalog_work_permit',get('catalog_work_permit')!.options,{primaryCustom:false});
    variants('work_retention',[['Без договорного удержания','Дополнительное договорное право удержания не устанавливается; применяются обязательные нормы закона.']]);
    advanced('estimate','work_itemization','final_fee_expenses','defects','service_delivery_form','delay_terms');
    arrange([...steps(['Предмет и порядок выполнения','adapt_digital_stages catalog_work_permit third materials term special_repair_diagnostics specific_condition'],['Цена и расчёты','price_calculation payment tax payment_method final_fee_expenses'],['Сдача и качество результата','acceptance work_warranty final_fee_confidential work_result_rights'],['Ответственность участников','final_delay_performer final_quality_remedy final_delay_customer work_retention']),...closing]);
   }else if(kind==='digital'&&['dogovor-razrabotki-sayta','razrabotka-sayta','razrabotka-mobilnogo-prilozheniya','dogovor-sozdaniya-logotipa','dogovor-dizayna','dizayn-uslugi','avtorskiy-zakaz'].includes(t.slug)){
    const software=['dogovor-razrabotki-sayta','razrabotka-sayta','razrabotka-mobilnogo-prilozheniya'].includes(t.slug);
    const design=['dogovor-sozdaniya-logotipa','dogovor-dizayna','dizayn-uslugi'].includes(t.slug);
    if(software||design||t.slug==='avtorskiy-zakaz'){
     const kinds=software?(t.slug==='razrabotka-mobilnogo-prilozheniya'?['Мобильное приложение','Программный модуль']:['Веб-сайт','Веб-приложение или программный продукт']):design?(t.slug==='dogovor-sozdaniya-logotipa'?['Логотип','Комплект фирменной графики']:['Графические материалы','Коммуникационный дизайн','Дизайн сайта','Интерфейс приложения','Анимационная графика','Предметный дизайн','Дизайн интерьера','Ландшафтный проект']):['Литературное произведение','Изображение или графика','Аудиовизуальный материал','Программа или иной результат'];
     add('final_task_spec','catalog_digital_object','Вид создаваемого результата',kinds.map(k=>[k,'Вид результата, создаваемого по заданию заказчика: '+k.toLowerCase()+'.']),'Определите категорию результата. Технические характеристики, состав работ и критерии приёмки уточняются в самом задании.');
    }
    if(software)add('final_author_warranty','catalog_digital_author','Исполнитель сам является автором результата?',[
     ['Исполнитель — автор','Исполнитель подтверждает, что создаёт согласованный результат самостоятельно, с учётом правомерно используемых материалов.'],
     ['Исполнитель организует создание','Если результат создают работники или привлечённые авторы, исполнитель обеспечивает правомерное получение прав в согласованном объёме.']
    ],'Различайте фактического автора и лицо, которое организует разработку и распоряжается результатом. Это влияет на оформление интеллектуальных прав.');
    variants('final_task_spec',[detail('Согласованная заявка','catalog_project_request','Номер, дата и содержание заявки','Требования определяются согласованной заявкой:','textarea')]);
    main('final_task_spec',design?['Отдельное техническое задание','В самом договоре']:['В самом договоре','Отдельное техническое задание','Согласованная заявка']);
    main('service_delivery_form',['Электронно','На материальном носителе'],{primaryCustom:false});
    main('rights',['Передача исключительного права','Лицензия']);
    variants('final_change_task',[['Отступления исключены','Исполнитель соблюдает согласованное задание; изменения выполняются только по оформленному сторонами изменению задания.']]);
    main('final_change_task',['В пределах согласованного допуска','Отступления исключены'],{primaryOmit:false,primaryCustom:false});
    variants('final_author_warranty',[['Без отдельных заверений','']]);
    main('final_author_warranty',['Без отдельных заверений','Указать условия'],{primaryOmit:false,primaryCustom:false});
    main('payment',['Полная предоплата','Частичная предоплата','После исполнения','В день приёмки']);
    main('payment_method',['Наличными','Безналичный перевод','Комбинированный']);
    // Other digital/service specialities keep their own role, scope and
    // delivery controls instead of receiving irrelevant website-only choices.
    advanced('adapt_digital_stages','defects','final_fee_expenses','final_result_warranty','final_quality_remedy','final_fee_confidential');
    arrange([...steps(['Задание и сроки разработки','catalog_digital_object final_task_spec term catalog_digital_author adapt_digital_stages'],['Передача результата и интеллектуальные права','service_delivery_form rights acceptance revisions'],['Вознаграждение и порядок расчёта','price_calculation tax payment payment_method'],['Исполнение и заверения','third final_change_task final_author_warranty specific_condition'],['Ответственность по договору','final_delay_performer final_delay_customer']),...closing]);
   }else if(kind==='service'||kind==='digital'){
    // Preserve the service-specific object (expertise, audit, legal advice,
    // photo, maintenance and others), but use a clear main path.
    advanced('acceptance','defects','service_delivery_form','final_fee_expenses');
    arrange([...steps(['Предмет и исполнение услуг','adapt_digital_stages third term'],['Стоимость и расчёты','price_calculation payment payment_method tax final_fee_expenses'],['Качество и режим информации','final_result_warranty final_fee_confidential rights acceptance'],['Ответственность участников','final_delay_performer final_quality_remedy final_delay_customer']),...closing]);
   }else{
    arrange([...steps(['Организация обучения','education_format education_schedule education_cancel'],['Вознаграждение и расчёты','price_calculation payment payment_method tax final_fee_expenses'],['Подтверждение и качество','acceptance final_result_warranty final_fee_confidential service_delivery_form'],['Ответственность','final_delay_performer final_quality_remedy final_delay_customer']),...closing]);
   }
  }
  if(kind==='serviceBase'){
   feeOptions('service_price_kind','payment','service_payment_method');
   commonRemedies('final_service_defect_remedy');guarantee('final_service_guarantee');infoProtection('service_confidential');
   variants('final_service_exit',[['По законодательству','Договор прекращается по основаниям и в порядке, предусмотренным применимым законодательством.']]);
   main('final_service_exit',['По законодательству','Указать условия'],{omit:true});
   for(const [id,name,what] of [
    ['catalog_service_delay_provider','Ответственность за задержку оказания услуг','Просрочка исполнения со стороны исполнителя'],
    ['catalog_service_delay_customer','Ответственность заказчика за просрочку платежа','Просрочка оплаты со стороны заказчика']
   ] as const){
    const c=sanction(id,name,what,{guide:summary('Установите договорные последствия именно этого нарушения. Срок, сумма и база расчёта должны согласовываться с условиями оплаты и исполнения.'),when:id.endsWith('customer')?paid('service_price_kind'):undefined});
    insert('service_delay',[c]);
    // Old drafts retain their combined clause; never duplicate it in new
    // documents when the user has explicitly selected the former decision.
    const condition=c.when;c.when=(a,v)=>(!condition||condition(a,v))&&(!a.service_delay||a.service_delay==='Не включать условие');
    main(id,['Пени за просрочку','Разовый штраф','Пени и штраф'],{omit:true,omitFirst:true});
   }
   const legacy=get('service_delay');if(legacy)legacy.legacyOnly=true;
   advanced('service_location','service_tasks_table','service_materials','service_info','service_defects','service_originals');
   arrange(steps(['Предмет и организация услуг','service_frequency third service_start service_end'],['Цена и порядок оплаты','service_price_kind payment service_payment_method service_tax final_service_expenses'],['Качество, информация и права','final_service_guarantee service_confidential final_service_ip acceptance'],['Ответственность участников','catalog_service_delay_provider final_service_defect_remedy catalog_service_delay_customer service_delay'],['Прекращение и урегулирование разногласий','force final_service_exit disputes review_court service_termination'],['Срок действия и приложения','service_validity final_appendix final_attachment_mode']));
  }
  if(kind==='supply'){
   const equipment=t.slug==='dogovor-postavki-oborudovaniya';
   if(!equipment){
    variants('supply_goods_kind',[
     detail('Материалы общего назначения','catalog_supply_material','Виды, единицы и характеристики материалов','К поставке относятся следующие материалы:','textarea'),
     ['Ассортимент в спецификации','Стороны определяют ассортимент и количество по согласованной спецификации.']
    ]);
    main('supply_goods_kind',['Готовые изделия','Машины и оборудование','Строительное сырьё и материалы','Детали и комплектующие','Материалы общего назначения','Пищевая продукция','Ассортимент в спецификации'],{primaryOmit:false});
    // A table is required only when that subject choice or the original
    // assortment selector asks for it. Existing table data is preserved.
    main('supply_list',['Таблица нескольких позиций','В основных полях'],{primaryCustom:false});
    const list=get('supply_list')!,priorList=list.optionWhen;
    list.optionWhen=(o,a,v)=>(!priorList||priorList(o,a,v))&&(a.supply_goods_kind!=='Ассортимент в спецификации'||o==='Таблица нескольких позиций');
    main('specific_condition',['Единовременная партия','Отдельными партиями по заявкам','Регулярная поставка','Согласно приложению'],{primaryCustom:false});
   }else{
    advanced('supply_goods_kind');
    variants('supply_cadence',[detail('Согласно приложению','catalog_equipment_schedule','Номер и дата согласованного графика','Периоды и состав поставки определяются по приложению:')]);
    main('supply_cadence',['Один раз','По графику','Регулярно','Согласно приложению'],{primaryCustom:false});
   }
   title('supply_goods_kind','Что входит в поставку?');
   main('payment',['После исполнения','Полная предоплата','Частичная предоплата','Одновременно с передачей','За каждую принятую партию','По таблице платежей',...(equipment?['После выставления счёта']:[])]);
   main('tax',['НДС не выделяется','Освобождение или необлагаемая операция','НДС 22%','НДС 5%','НДС 7%','Указать НДС']);
   main('payment_method',['Наличными','Безналичный перевод','Перевод на карту','Аккредитив','Выбор плательщика',...(equipment?['По счёту']:[])]);
   main('term',['Конкретная дата','После получения аванса','После полной оплаты','В момент поступления оплаты','По графику','По таблице сроков']);
   // Transfer location is separate from the person organizing transportation.
   variants('delivery',[
    detail('По адресу покупателя','catalog_supply_buyer_address','Точный адрес покупателя','Товары передаются покупателю по адресу:'),
    detail('По адресу поставщика','catalog_supply_seller_address','Точный адрес поставщика','Товары передаются на объекте поставщика по адресу:'),
    detail('Согласованный иной адрес','catalog_supply_other_address','Точный адрес места передачи','Согласовано иное место фактической передачи:')
   ]);
   title('delivery','Где передаётся поставка?');
   main('delivery',['По адресу покупателя','По адресу поставщика','Согласованный иной адрес']);
   const organizer=get('supply_delivery_organizer');if(organizer){organizer.when=a=>a.delivery!=='Самовывоз';organizer.omit=true;}
   main('supply_delivery_organizer',['Поставщик','Покупатель','Согласованный перевозчик'],{omit:true});
   main('supply_unload',['Поставщик','Покупатель','Перевозчик'],{omit:true});
   main('supply_transfer_doc',['Передаточный акт','УПД','Накладная','Иной передаточный документ']);
   main('supply_warranty',['Без дополнительной гарантии','За счёт поставщика','Гарантия производителя'],{omit:true,omitFirst:true});
   main('final_supply_delivery_delay',['Пени за просрочку','Уменьшение цены за задержку','Разовый штраф'],{omit:true,omitFirst:true});
   main('final_supply_remedy',['Соразмерное снижение цены','Устранение недостатков','Возмещение затрат на ремонт','Замена товара','Требование выбирает покупатель'],{omit:true,omitFirst:true});
   main('final_supply_pay_delay',['Пени за просрочку','Разовый штраф','Приостановка встречного исполнения','Неустойка или приостановка'],{omit:true,omitFirst:true});
   advanced('final_supply_packaging','supply_risk','transfer_docs','acceptance','goods_defects','final_appendix');
   arrange(steps(['Предмет и периодичность поставки','supply_goods_kind supply_list '+(equipment?'supply_cadence':'specific_condition')],['Стоимость и расчёты','payment tax payment_method'],['Порядок передачи','term delivery supply_delivery_organizer supply_unload supply_transfer_doc '+(equipment?'specific_condition ':'')+'supply_warranty'],['Ответственность по договору','final_supply_delivery_delay final_supply_remedy final_supply_pay_delay'],['Прекращение и споры','contract_force contract_end disputes review_court contract_notice'],['Срок действия и продление','final_validity supply_extension final_execution review_copies final_appendix final_attachment_mode']));
  }
  if(['rent','housing','vehicleRent','freeUse'].includes(kind)){
   const home=kind==='housing';
   const real=home||['arenda','arenda-ofisa','arenda-garazha','arenda-sklada','arenda-parkinga','arenda-zemelnogo-uchastka','subarenda-pomeshcheniya','arenda-reklamnogo-mesta'].includes(t.slug);
   const isCar=kind==='vehicleRent';
   main('final_rent_ownership',['Право собственности','Иное подтверждённое основание'],{primaryCustom:false});
   title('final_rent_ownership','Владелец предоставляет собственное имущество?',{'Право собственности':'Да, собственник','Иное подтверждённое основание':'Нет, другое законное основание'});
   if(t.slug==='subarenda-pomeshcheniya'){
    const ownership=get('final_rent_ownership')!;
    main(ownership.id,['Иное подтверждённое основание'],{primaryCustom:false});
    const prior=ownership.optionWhen;ownership.optionWhen=(o,a,v)=>(!prior||prior(o,a,v))&&o!=='Право собственности';
    title(ownership.id,'На каком основании арендатор предоставляет помещение в субаренду?',{'Иное подтверждённое основание':'Действующий договор аренды или иное подтверждённое полномочие'});
   }
   variants('final_rent_extension',[['Без автоматического продления','По окончании срока вопрос о дальнейшем пользовании решается согласно договору и применимым правилам. Автоматическое продление отдельно не согласовано.']]);
   main('final_rent_extension',['Без автоматического продления','Автоматическое продление','По отдельному согласованию']);
   variants('rent_interval',[
    detail('Почасовая оплата','catalog_rent_hourly','Ставка за час и момент платежа','Плата за использование имущества рассчитывается по согласованной почасовой ставке и сроку расчёта:','textarea'),
    detail('Ежемесячный аванс','catalog_rent_prepaid_day','День месяца и сумма','Плата за очередной месяц вносится авансом по следующим условиям:','textarea'),
    detail('По окончании расчётного периода','catalog_rent_end_period','Период и срок после его окончания','Плата вносится после истечения очередного расчётного периода по следующим правилам:','textarea')
   ]);
   main('rent_interval',real?['Ежемесячно','Ежемесячный аванс','По окончании расчётного периода','Единый платёж','По графику']:['Ежемесячно','Почасовая оплата','Ежедневно','За неделю','Единый платёж','По графику','По окончании расчётного периода']);
   if(real&&!home){
    variants('final_rent_utilities',[
     ['Платит арендодатель','Обязанность оплатить коммунальные и эксплуатационные услуги в согласованной части несёт арендодатель.'],
     detail('Платит арендатор','catalog_rent_utilities','Виды услуг и порядок расчётов','Коммунальные и эксплуатационные услуги оплачиваются арендатором по следующим условиям:','textarea')
    ]);
    main('final_rent_utilities',['Платит арендодатель','Платит арендатор','В составе платы','Отдельно по документам']);
    variants('final_rent_meter',[
     ['Арендодатель фиксирует показания','Показания приборов учёта фиксирует арендодатель с предоставлением сведений арендатору.'],
     detail('Арендатор передаёт показания','catalog_rent_meter_day','Дата, порядок и канал передачи','Арендатор передаёт показания в согласованном порядке:','textarea')
    ]);
    main('final_rent_meter',['Арендодатель фиксирует показания','Арендатор передаёт показания'],{omit:true});
    variants('final_rent_internet',[['Платит арендодатель','Согласованные расходы на интернет несёт арендодатель.'],['Платит арендатор','Согласованные услуги связи и интернет оплачивает арендатор.']]);
    main('final_rent_internet',['Платит арендатор','Платит арендодатель'],{omit:true});
    if(!get('housing_broker'))add('deposit','catalog_rent_broker','Оплачивается ли посредническое вознаграждение?',[
     ['Нет отдельной комиссии','Сторонами не согласована отдельная посредническая комиссия в рамках настоящего договора.'],
     detail('Комиссия согласована','catalog_rent_broker_terms','Получатель, сумма и срок','Стороны согласовали следующие сведения о посреднических расходах:','textarea')
    ],'Разделите арендную плату и возможную комиссию агента. Настоящий договор сам по себе не создаёт обязанности перед третьим лицом.');
   }
   if(home){
    main('housing_extension',['Отдельное соглашение','Согласованное продление'],{primaryCustom:false});
    variants('housing_meters',[['По согласованному порядку','Стороны совместно фиксируют показания приборов учёта при передаче объекта и в согласованные расчётные даты.']]);
    const meter=get('housing_meters');if(meter)meter.when=undefined;
    main('housing_meters',['Наймодатель','Наниматель','По согласованному порядку'],{omit:true});
    title('maintenance','Кто организует ремонт и содержание?',{'Передающая сторона':'Наймодатель','Пользователь':'Наниматель','Распределяются':'По распределению обязанностей'});
    variants('housing_broker',[['Комиссия не предусмотрена','Отдельная посредническая комиссия настоящим договором не устанавливается.']]);
    main('housing_broker',['Комиссия не предусмотрена','Произвольная сумма']);
    advanced('transfer_docs','tax','final_validity','contract_force','contract_notice');
    arrange(steps(['Предмет, срок и условия найма','final_rent_ownership term housing_extension transfer'],['Правила проживания и содержание','housing_residents final_housing_guests pets housing_smoking housing_meters maintenance'],['Оплата найма и дополнительные расходы','rent_interval utilities housing_internet deposit payment_method housing_broker'],['Передача и возврат жилого помещения','housing_inventory final_housing_initial adapt_rent_return'],['Ответственность участников','final_rent_transfer_delay final_rent_pay_delay final_rent_damage final_rent_return_delay'],['Прекращение, споры и приложения','contract_end disputes review_court final_appendix final_validity final_execution review_copies final_attachment_mode']));
   }else if(kind==='rent'||isCar){
    if(isCar){
     add('final_rent_ownership','catalog_vehicle_rent_mode','Как предоставляется транспорт?',[
      ['Без экипажа','Транспорт предоставляется без оказания услуг по управлению.'],
      ['С экипажем','Транспорт предоставляется с услугами по управлению и технической эксплуатации в согласованном объёме.']
     ],'Вид аренды определяет, кто управляет транспортом и выполняет его техническую эксплуатацию. Условия должны соответствовать фактическому предоставлению транспорта.');
     const mode=get('catalog_vehicle_rent_mode')!;
     if(t.slug==='arenda-transporta-ekipazh')main(mode.id,['С экипажем'],{primaryCustom:false});
     else main(mode.id,['Без экипажа'],{primaryCustom:false});
    }
    if(t.slug==='arenda-parkinga'||t.slug==='subarenda-pomeshcheniya'){
     add('final_rent_ownership','catalog_subrent_consent',t.slug==='arenda-parkinga'?'Разрешена ли передача места в субаренду?':'Получено ли согласие собственника на субаренду?',[
      ['Согласие имеется','Передача имущества в пользование третьему лицу согласована с уполномоченным лицом в необходимом объёме.'],
      ['Согласие отсутствует или требуется','Передача в субаренду недопустима до получения обязательного по закону или договору согласия.']
     ],'Согласуйте допустимость субаренды. Учитывайте условия основного договора, объём полномочий и ограничения, установленные законом.');
    }
    if(real){
     arrange(steps(['Предмет и срок пользования','final_rent_ownership catalog_subrent_consent term final_rent_extension final_rent_meter'],['Плата и содержание имущества','rent_interval tax final_rent_utilities final_rent_internet payment_method deposit catalog_rent_broker maintenance'],['Передача и возврат','transfer transfer_docs specific_condition adapt_rent_return rent_improvements'],['Ответственность сторон','final_rent_transfer_delay final_rent_pay_delay final_rent_damage final_rent_return_delay'],['Прекращение, споры и документы','contract_end disputes review_court contract_force contract_notice final_validity final_appendix final_execution review_copies final_attachment_mode']));
    }else{
     arrange(steps(['Предмет и способ пользования','final_rent_ownership catalog_vehicle_rent_mode term final_rent_extension mileage vehicle_condition vehicle_encumbrance vehicle_title_basis vehicle_equipment'],['Плата и обеспечение','rent_interval tax payment_method deposit final_vehicle_buyout'],['Передача и эксплуатация','transfer transfer_docs maintenance vehicle_insurance specific_condition adapt_rent_return'],['Ответственность за нарушение условий','final_rent_transfer_delay final_rent_damage final_rent_pay_delay final_rent_return_delay final_vehicle_accident'],['Споры и срок действия','disputes review_court contract_notice contract_end contract_force final_validity final_appendix final_execution review_copies final_attachment_mode']));
    }
   }else{
    arrange(steps(['Предмет и срок пользования','final_rent_ownership term final_rent_extension mileage vehicle_condition vehicle_encumbrance'],['Передача и содержание','transfer transfer_docs maintenance final_free_inspection final_free_third_use adapt_rent_return rent_improvements'],['Ответственность сторон','final_rent_transfer_delay final_rent_return_delay final_rent_damage'],['Прекращение и споры','contract_end disputes review_court contract_force contract_notice final_validity final_appendix']));
   }
  }
  if(kind==='cargo'){
   advanced('final_fee_confidential','acceptance','defects','final_result_warranty','final_quality_remedy');
   variants('final_cargo_carrier',[detail('На основании аренды','catalog_cargo_lease','Документ, срок и реквизиты аренды','Перевозчик использует транспорт на основании аренды:','textarea')]);
   main('final_cargo_carrier',['Перевозчику','На основании аренды','Другому владельцу']);
   variants('final_cargo_subcontract',[
    ['Разрешено с ответственностью перевозчика','Перевозчик может привлекать других лиц, сохраняя ответственность перед заказчиком в предусмотренных законом и договором пределах.'],
    ['Не разрешено','Привлечение иных перевозчиков не допускается без согласования с заказчиком, кроме случаев, предусмотренных законом.']
   ]);
   main('final_cargo_subcontract',['Разрешено с ответственностью перевозчика','Не разрешено'],{omit:true});
   add('final_cargo_subcontract','catalog_cargo_retention','Допускается удержание груза до расчёта?',[
    ['В установленных законом случаях','Перевозчик может использовать право удержания груза в случаях и пределах, предусмотренных законом и договором.'],
    ['Договорное удержание не предусмотрено','Дополнительное право удержания договором не устанавливается; применяются обязательные нормы закона.']
   ],'Разграничьте последствия неоплаты и обязанность выдать груз. Недопустимо удерживать имущество вопреки обязательным требованиям.',{omit:true});
   add('cargo_loading','catalog_cargo_preparation','Кто обеспечивает готовность груза к отправлению?',[
    ['Отправитель','Отправитель подготавливает груз, упаковку и сведения для перевозки в согласованное время.'],
    detail('Обязанности распределены','catalog_cargo_prepare','Упаковка, документы, сроки и ответственные','Подготовка к перевозке осуществляется по следующим согласованным правилам:','textarea')
   ],'Распределите подготовку груза к отгрузке, упаковку, документы и сроки. Эти обязанности отличаются от фактической погрузки.',{omit:true});
   add('cargo_accept','catalog_cargo_vehicle_failure','Что делать, если транспорт не соответствует заданию?',[
    ['Заменить транспорт','При непригодности предоставленного транспорта перевозчик предоставляет подходящую замену в согласованный срок: '+f('catalog_cargo_replace_due')+'.',[field('catalog_cargo_replace_due','Срок предоставления замены')]],
    ['Отказ в предусмотренных случаях','Заказчик вправе воспользоваться применимыми по закону и договору средствами защиты, если перевозка не может быть выполнена согласованным транспортом.']
   ],'Определите порядок замены неисправного или неподходящего транспорта и последствия невозможности согласованной перевозки.',{omit:true});
   add('final_cargo_loss','catalog_cargo_wrong_info','Ответственность за неверные сведения о грузе',[
    ['Возмещение обоснованных убытков','Сторона, предоставившая недостоверные сведения, отвечает за вызванные этим убытки при наличии предусмотренных законом оснований.'],
    detail('Договорная санкция','catalog_cargo_info_penalty','Мера ответственности, сумма и основания','За недостоверные сведения предусматривается согласованная мера ответственности:','textarea')
   ],'Укажите последствия ошибок в характеристиках груза и сопроводительных сведениях без исключения обязательной ответственности перевозчика.',{omit:true});
   arrange(steps(['Предмет перевозки и транспорт','final_cargo_carrier term final_cargo_subcontract catalog_cargo_retention'],['Отправление, перевозка и выдача груза','final_cargo_route_stops catalog_cargo_preparation cargo_loading cargo_unloading cargo_accept cargo_insurance final_cargo_refusal'],['Стоимость и расчёты','price_calculation payment tax payment_method'],['Ответственность участников','final_cargo_refusal catalog_cargo_wrong_info catalog_cargo_vehicle_failure cargo_delay final_cargo_wait final_delay_customer final_cargo_loss final_delay_performer'],['Прекращение, споры и документы','contract_force contract_end disputes review_court contract_notice final_validity final_appendix']));
  }
  // Individual non-family documents keep their important domain controls.
  // Reorder those with clear public analogues without using a generic service
  // order for a legally different transaction.
  if(kind==='cession'){
   add('final_cession_assurance','catalog_cession_invalid','Ответственность за недействительность уступаемого требования',[
    ['По установленным законом правилам','Цедент отвечает за действительность уступленного требования в предусмотренных законом пределах.'],
    detail('Дополнительные гарантии цедента','catalog_cession_invalid_terms','Основания, срок и размер договорной ответственности','При недействительности уступленного требования действуют следующие дополнительные условия ответственности:','textarea')
   ],'Отличайте ответственность кредитора за действительность уступаемого требования от ответственности должника за фактическое исполнение обязательства.',{omit:true});
   arrange([...steps(['Предмет уступки и уведомление должника','final_cession_consent debtor_notice review_cession_notification final_cession_transfer final_cession_assurance'],['Цена и передача документов','payment cession_tax_treatment transfer_docs review_cession_existing_payments review_cession_claim_status cession_evidence'],['Конфиденциальность и ответственность','transaction_confidentiality final_cession_docs_delay catalog_cession_invalid final_cession_pay_delay recourse']),...closing]);
  }
  if(kind==='confidential'){
   add('final_nda_basis','catalog_nda_categories','Какие сведения относятся к защищаемым?',[
    detail('Согласованный перечень','catalog_nda_data','Категории сведений и исключения','Конфиденциальными признаются следующие сведения:','textarea'),
    detail('Сведения, обозначенные при передаче','catalog_nda_marking','Способ маркировки и подтверждения передачи','Режим распространяется на сведения, обозначенные при передаче в следующем порядке:','textarea')
   ],'Определите круг защищаемой информации и способ её идентификации. Общедоступные и обязательные к раскрытию сведения не могут произвольно объявляться закрытыми.');
   add('final_nda_medium','catalog_nda_owner','Кому принадлежит материальный носитель?',[
    ['Передающей стороне','Право собственности на переданный носитель сохраняется у передающей стороны, если иное не согласовано.'],
    ['Получающей стороне','Право собственности на носитель предоставляется получателю; режим конфиденциальности и интеллектуальные права на сведения отдельно не изменяются.']
   ],'Отделите право на физический экземпляр от права использования сведений и исключительных прав на содержащиеся в нём материалы.',{omit:true});
   arrange(steps(['Предмет и круг защищаемой информации','nda_direction final_nda_basis catalog_nda_categories final_nda_channel final_nda_receipt final_nda_medium catalog_nda_owner'],['Обязанности при использовании и возврате','nda_return nda_exclusions review_nda_required_disclosure review_nda_incident'],['Ответственность за нарушение','penalty contract_force'],['Споры, обмен и продолжительность защиты','disputes review_court contract_notice term final_validity final_nda_after final_execution review_copies final_appendix']));
  }
  if(kind==='pledge'){
   add('pledge_possession','catalog_pledge_basis','Когда возникает обеспечиваемое обязательство?',[
    ['Уже возникло','Залог обеспечивает существующее обязательство, определённое настоящим договором.'],
    detail('Возникнет в будущем','catalog_pledge_future','Основание возникновения, условия и момент','Залог обеспечивает будущее обязательство при его возникновении на следующих условиях:','textarea')
   ],'Определите основное обязательство, которое обеспечивается залогом, и момент его возникновения. Данные должны позволять идентифицировать обязательство.');
   add('final_pledge_disposal','catalog_pledge_later','Допустим ли последующий залог?',[
    ['Допускается по правилам закона','Последующий залог возможен при соблюдении предусмотренных законом и договором условий и обязанностей по уведомлению.'],
    ['Ограничен условиями соглашения','Стороны согласовали ограничение последующего залога в пределах, допускаемых законом.']
   ],'Уточните возможность последующих обременений. Согласованный порядок не должен отменять обязательные правила об очередности и уведомлении.');
   for(const [id,name,what] of [['catalog_pledge_current_repair','Текущий ремонт заложенного имущества','Текущее обслуживание и ремонт'],['catalog_pledge_major_repair','Капитальный ремонт заложенного имущества','Капитальный ремонт']] as const)add('pledge_storage',id,name,[
    ['Залогодатель',what+' в согласованной части организует залогодатель.'],
    ['Залогодержатель',what+' в согласованной части организует залогодержатель.']
   ],'Распределите обязанности по содержанию и ремонту предмета залога. Обязательные требования по сохранности имущества продолжают действовать.',{omit:true});
   arrange(steps(['Предмет залога и основное обязательство','catalog_pledge_basis term pledge_possession final_pledge_substitute final_pledge_scope final_pledge_other_rights final_pledge_disposal catalog_pledge_later'],['Сохранность и расходы','pledge_insurance final_pledge_risk pledge_storage catalog_pledge_current_repair catalog_pledge_major_repair transfer_docs'],['Обращение взыскания и ответственность','final_pledge_enforcement penalty'],['Споры и заключительные условия','disputes review_court contract_force final_validity contract_notice contract_end final_appendix']));
  }
  if(kind==='amendment'){
   add('other_terms','catalog_amend_termination','Необходимо ли прекратить отдельные обязательства?',[
    ['Полное прекращение','Стороны согласовали прекращение основного договора в пределах, допускаемых законодательством, с сохранением обязательств, которые должны действовать после прекращения.'],
    detail('Частичное прекращение','catalog_amend_part','Какие обязательства прекращаются, с какой даты','Стороны прекращают следующие части ранее согласованных обязательств:','textarea')
   ],'Укажите, прекращается весь договор или только согласованная часть обязательств. Учитывайте расчёты и права, возникшие к моменту прекращения.',{omit:true});
   arrange(steps(['Содержание изменений','final_amend_price final_amend_payment final_amend_term other_terms catalog_amend_termination'],['Действие и оформление соглашения','effective review_amend_form amend_copies final_amend_appendices transfer_docs review_amend_history']));
  }
  if(kind==='termination'){
   variants('review_termination_effective',[
    ['После расчётов и передачи','Основной договор прекращается после исполнения согласованных завершающих расчётов и возврата имущества или документов, если иной обязательный момент не установлен законом.'],
    ['После возврата имущества','Основной договор прекращается после согласованного возврата имущества и документов в предусмотренных законом пределах.']
   ]);
   add('review_termination_survival','catalog_termination_disputes','Порядок разрешения оставшихся разногласий',[
    ['По применимому законодательству','Оставшиеся споры разрешаются в порядке, предусмотренном применимым законодательством Российской Федерации.'],
    detail('Согласованная подсудность','catalog_termination_court','Наименование суда и адрес','При наличии допустимого соглашения о подсудности споры рассматриваются следующим судом:','textarea')
   ],'Уточните подсудность неурегулированных требований после прекращения, не изменяя обязательную компетенцию судов и специальные гарантии.',{omit:true});
   arrange(steps(['Нарушения и завершающие расчёты','final_termination_fault final_termination_refund review_termination_deadline return_property final_termination_return'],['Момент прекращения и требования','review_termination_effective claims review_termination_survival catalog_termination_disputes term'],['Оформление и приложения','review_termination_sign review_termination_copies review_termination_annex termination_final_act']));
  }
  if(kind==='receipt'){
   add('receipt_purpose','catalog_receipt_place','Нужно ли уточнить адрес составления расписки?',[
    detail('Указать населённый пункт или адрес','catalog_receipt_address','Место составления','Расписка составлена по следующему месту:')], 'Место составления помогает уточнить обстоятельства передачи денег. Оно не заменяет реквизиты сторон и подтверждение самой передачи.',{omit:true});
   arrange(steps(['Основание и подтверждение денежного расчёта','receipt_purpose payment_method review_receipt_payment_parts final_receipt_witness catalog_receipt_place final_receipt_time final_receipt_docs receipt_balance receipt_currency']));
  }
  if(kind==='authority'){
   arrange(steps(['Полномочия представителя','authority_doc review_authority_limits final_authority_payment substitution'],['Срок, оформление и прекращение полномочий','term final_authority_sign final_authority_certification authority_termination']));
  }
  if(kind==='sale'&&t.slug!=='kuplya-prodazha'){
   // A sale of registered property has additional decisions about financing,
   // advance payment, registration costs and factual delivery.
   if(t.slug==='prodazha-zemli'){
    add('sale_rights','catalog_land_extract','Есть ли актуальная выписка из ЕГРН?',[
     detail('Выписка представлена','catalog_land_extract_info','Дата, номер и сведения выписки','Продавцом предоставлены следующие сведения из ЕГРН:','textarea'),
     ['Выписка будет получена','Стороны согласовали получение актуальных сведений ЕГРН до регистрации перехода права.']
    ],'Уточните сведения об участке, правообладателе и зарегистрированных ограничениях. Наличие выписки не заменяет фактическую проверку соответствующих данных.');
    add('sale_rights','catalog_land_buildings','Есть ли здания или сооружения на участке?',[
     ['Отсутствуют','По сведениям продавца на участке отсутствуют здания и сооружения, требующие отдельного описания в сделке.'],
     detail('Имеются объекты','catalog_land_buildings_info','Объекты, кадастровые номера, собственники и судьба прав','На участке имеются следующие объекты:','textarea')
    ],'Отдельно укажите постройки, их правовой статус и связь со сделкой. Соблюдайте установленные законом правила отчуждения участка и находящихся на нём объектов.');
   }
   add('payment','catalog_sale_credit','Привлекается ли кредит для приобретения объекта?',[
    ['Собственные средства','Покупатель производит расчёты за счёт собственных средств.'],
    detail('Кредитные средства','catalog_sale_credit_details','Кредитор, сумма, сроки и согласованный способ расчётов','Приобретение финансируется с использованием кредитных средств по следующим согласованным параметрам:','textarea')
   ],'Разграничьте цену договора и источник финансирования. Условия кредитора или ипотеки согласуются отдельно и не возникают автоматически из этого договора.');
   add('payment','catalog_sale_deposit','Передавались ли деньги до заключения договора?',[
    ['Предварительная передача отсутствовала','До заключения договора предварительная сумма в счёт цены не передавалась.'],
    detail('Аванс получен','catalog_sale_advance','Сумма, дата, документ и порядок зачёта','В счёт цены ранее перечислен аванс:','textarea'),
    detail('Задаток по соглашению','catalog_sale_earnest','Сумма, дата и реквизиты соглашения о задатке','Стороны указывают сведения о ранее согласованном и переданном задатке:','textarea')
   ],'Укажите основание и размер ранее переданных денежных средств. Аванс и задаток имеют разные последствия; при сомнении необходимо уточнить документ.');
   add('final_property_expenses','catalog_sale_broker','Участие посредника и комиссия',[
    ['Не согласована в данном договоре','Отдельная посредническая комиссия настоящим договором не устанавливается.'],
    detail('Стоимость посреднических услуг согласована','catalog_sale_broker_info','Получатель, сумма и основание выплаты','Сведения о согласованных посреднических расходах:','textarea')
   ],'Отделите комиссию посредника от цены отчуждаемого имущества и расходов на регистрацию. Обязанность третьего лица определяется отдельным соглашением.',{omit:true});
   add('transfer','catalog_sale_items','Передаются ли дополнительные вещи вместе с объектом?',[
    ['Отдельные вещи не передаются','Отдельное движимое имущество в согласованный состав передачи не включено.'],
    detail('Передаются по перечню','catalog_sale_items_list','Названия, количество, состояние и стоимость при необходимости','Вместе с основным объектом передаются следующие вещи:','textarea')
   ],'Укажите дополнительные вещи и оборудование, переходящие к покупателю, чтобы отличать их от самого объекта недвижимости.',{omit:true});
   arrange(steps(['Предмет и сведения об объекте','catalog_land_extract catalog_land_buildings sale_rights property_identification'],['Финансирование и расчёты','catalog_sale_credit catalog_sale_deposit payment payment_method tax final_property_expenses catalog_sale_broker'],['Регистрация и передача объекта','final_property_registration final_property_title transfer catalog_sale_items final_property_occupancy transfer_docs acceptance specific_condition'],['Ответственность и прекращение','penalty contract_end contract_force'],['Разногласия и заключительные условия','disputes review_court contract_notice final_validity final_execution review_copies final_appendix']));
  }
  if(kind==='preliminary'){
   add('review_prelim_buyer_funds','catalog_prelim_credit','Предполагается ли кредитное финансирование?',[
    ['Без кредита','Для заключения основного договора покупатель планирует использовать собственные средства.'],
    detail('С кредитом','catalog_prelim_credit_info','Предполагаемые сроки одобрения и условия финансирования','Покупатель планирует привлечь кредитные средства; стороны согласовали следующий порядок подготовки к основному договору:','textarea')
   ],'Зафиксируйте намерения по источнику средств без создания обязанности банка выдать кредит. При необходимости согласуйте последствия отказа в финансировании.');
   arrange(steps(['Объект и подготовка основной сделки','special_preliminary_checks review_prelim_encumbrance review_prelim_seller_docs review_prelim_buyer_funds catalog_prelim_credit'],['Цена, предварительные платежи и срок','advance term review_prelim_registration_fee final_property_expenses review_prelim_preparation'],['Заключение основного договора и передача','final_preliminary_registration final_property_title review_prelim_handover preliminary_notice'],['Последствия нарушения обязательств','review_prelim_breach penalty contract_end contract_force'],['Разногласия и оформление','disputes review_court contract_notice final_validity final_execution review_copies final_appendix final_attachment_mode']));
  }
  if(kind==='gift'||kind==='vehicleGift'){
   add('final_gift_relation','catalog_gift_value','Следует ли указать оценку дара?',[
    ['Не указывать оценку','Стороны не устанавливают договорную цену дара; передача является безвозмездной.'],
    ['Указать оценочную стоимость','Оценочная стоимость дара составляет '+f('catalog_gift_amount')+' руб.; она указана для идентификации и не является встречным платежом.',[amount('catalog_gift_amount','Оценочная стоимость, ₽')]]
   ],'Уточните, нужна ли оценочная стоимость имущества. Дарение безвозмездно, и указание стоимости само по себе не превращает его в продажу.');
   if(kind==='gift'){
    add('transfer','catalog_gift_object','Категория передаваемого дара',[
     ['Движимое имущество','Предмет дарения — согласованное движимое имущество, индивидуализированное в договоре.'],
     ['Денежные средства','Предмет дарения — денежные средства в размере, согласованном в описании дара.'],
     ['Имущественное право','Предметом дарения является указанное в договоре передаваемое имущественное право. Передача осуществляется с соблюдением применимых правил.']
    ],'Уточните вид дара. Для недвижимости и иных объектов со специальным порядком отчуждения необходимо использовать соответствующую форму договора.');
    add('final_gift_condition','catalog_gift_faults','Известны ли недостатки дара?',[
     ['Не известны','Дарителю не известны недостатки, о которых он обязан предупредить одаряемого.'],
     detail('Имеются известные недостатки','catalog_gift_faults_info','Описание недостатков и возможных последствий','Даритель сообщил об известных ему недостатках дара:','textarea')
    ],'Сообщите об известных обстоятельствах, влияющих на безопасное использование дара. Обязанности дарителя, установленные законом, сохраняются.');
   }
   add('final_gift_condition','catalog_gift_cancel','Сохранить право отмены при смерти одаряемого?',[
    ['Не согласовывать дополнительное право','Дополнительное право отмены дарения в связи со смертью одаряемого не устанавливается.'],
    ['Даритель вправе отменить дарение, пережив одаряемого','В случае, если даритель переживёт одаряемого, даритель вправе отменить дарение в предусмотренном гражданским законодательством порядке.']
   ],'Решите, предусматривается ли отдельное право отмены дарения на случай, если даритель переживёт одаряемого. Иные законные основания отмены сохраняются.');
   arrange(steps(['Дар и участники','catalog_gift_object catalog_gift_value final_gift_relation vehicle_encumbrance mileage vehicle_condition catalog_gift_faults final_gift_condition'],['Порядок и расходы передачи','transfer final_property_title final_property_expenses transfer_docs property_identification final_vehicle_assurances'],['Прекращение и споры','catalog_gift_cancel contract_end penalty disputes review_court contract_force contract_notice'],['Оформление и приложения','final_validity final_execution review_copies final_appendix final_attachment_mode']));
  }
  if(kind==='exchange'){
   arrange(steps(['Предмет обмена и заверения','final_exchange_condition final_exchange_third_rights property_identification'],['Доплата и порядок передачи','difference transfer acceptance final_property_title final_property_expenses'],['Ответственность, прекращение и споры','penalty contract_force contract_end disputes review_court contract_notice'],['Заключительные условия','final_validity final_execution review_copies final_appendix final_attachment_mode']));
  }
  if(kind==='license'){
   add('license_type','catalog_license_territory','Где допускается использование объекта?',[
    ['На территории Российской Федерации','Право использования предоставляется на территории Российской Федерации в согласованном объёме.'],
    detail('Иная согласованная территория','territory','Страны, регионы или иные границы','Лицензия действует на следующей согласованной территории:','textarea')
   ],'Определите территориальные пределы предоставляемых способов использования. Это отдельное условие от простого или исключительного характера лицензии.');
   // The old territory field is now used as a branch field. Reuse its ID so
   // a draft still has its previous value; a fixed Russia choice must not
   // produce a second, conflicting territory in the document.
   m.fields=m.fields.filter(x=>x.id!=='territory');
   for(const s of m.sections)s.text=s.text.split('\n').filter(line=>!line.includes(f('territory'))).join('\n');

   add('term','catalog_license_delivery','Как подтверждается предоставление права и материалов?',[
    ['Передаточный документ','Предоставление необходимых материалов подтверждается подписанным сторонами передаточным документом.'],
    detail('Электронный доступ','catalog_license_access','Канал, идентификатор доступа и подтверждение','Материалы предоставляются посредством согласованного электронного доступа:','textarea'),
    detail('Материальный носитель','catalog_license_medium','Носитель и порядок его передачи','Материалы передаются на следующем носителе:','textarea')
   ],'Согласуйте способ подтверждения предоставления материалов или доступа, не смешивая его с моментом возникновения права, определяемым законом и договором.');
   if(t.slug==='dogovor-sublicenzii'){
    add('review_sublicense_consent','catalog_sublicense_owner','Нужно ли уточнить первоначального правообладателя?',[
     detail('Указать сведения','catalog_sublicense_owner_info','Правообладатель и реквизиты исходного договора','Первоначальный правообладатель и основание полномочий лицензиата:','textarea')
    ],'Проверьте исходную лицензию, правообладателя и допустимость сублицензии. Предоставляемые права не могут превышать объём прав лицензиата.',{omit:true});
   }
   arrange(steps(['Предмет, пределы и предоставление права','catalog_sublicense_owner final_license_object license_type catalog_license_territory review_sublicense_consent review_sublicense_limits term catalog_license_delivery'],['Платежи и отчётность','rights_price tax license_report sublicense final_license_control review_license_registration review_license_warranty specific_condition'],['Ответственность за нарушение','review_license_fee_delay review_license_access_delay penalty final_license_confidential'],['Прекращение и урегулирование споров','contract_force contract_end disputes review_court contract_notice'],['Срок действия и оформление','final_validity final_execution review_copies final_appendix final_attachment_mode']));
  }
  if(kind==='assignment'){
   add('final_rights_registration','catalog_rights_encumbrance','Есть ли ограничения в отношении исключительного права?',[
    ['Не известны','По сведениям правообладателя отсутствуют нераскрытые договорные или зарегистрированные ограничения, препятствующие распоряжению согласованным правом.'],
    detail('Имеются ограничения','catalog_rights_encumbrance_info','Вид ограничения, сведения о третьем лице, документ','Правообладатель сообщил о следующих ограничениях распоряжения правом:','textarea')
   ],'Уточните залог, ранее предоставленные лицензии и иные ограничения распоряжения правом. Сведения должны соответствовать действительным обстоятельствам.');
   arrange(steps(['Предмет и сведения о праве','final_rights_registration catalog_rights_encumbrance final_rights_warranty special_trademark_record'],['Передача и вознаграждение','assignment_materials rights_transfer rights_price tax'],['Ответственность и урегулирование споров','penalty contract_force contract_end disputes review_court contract_notice'],['Срок действия и оформление','final_validity final_execution review_copies final_appendix final_attachment_mode']));
  }
  if(kind==='employment'||kind==='remoteEmployment'){
   add('employment_discipline','catalog_job_employer_duties','Ответственность работодателя',[
    ['За просрочку выплаты зарплаты','Работодатель несёт ответственность за нарушение сроков выплаты заработной платы в порядке и размере, установленных трудовым законодательством.'],
    ['За незаконное лишение возможности трудиться','При незаконном лишении возможности трудиться работодатель возмещает неполученный заработок в предусмотренных законом случаях и порядке.'],
    ['Обе предусмотренные законом гарантии','Ответственность за задержку выплат и незаконное лишение возможности трудиться определяется трудовым законодательством.']
   ],'Обязательная ответственность работодателя действует независимо от содержания договора. Выбор уточняет, какие именно гарантии требуется явно отразить.',{omit:true,primaryCustom:false});
   if(kind==='employment')add('employment_worktime','catalog_job_special_conditions','Работа в условиях, отличающихся от обычных',[
    ['Не планируется','На дату заключения договора работа в особых режимах сверх согласованного графика не планируется. При их возникновении применяются обязательные гарантии.'],
    detail('Особые условия предусмотрены','catalog_job_special_rule','Вид режима, основания и предусмотренные законом гарантии','Стороны уточнили следующие особенности труда и применимые гарантии:','textarea')
   ],'Укажите предусмотренные особенности режима работы, например ночное время или иные отклонения от обычного графика. Договор не отменяет обязательных гарантий.');
   arrange(steps(['Трудовая функция и условия занятости','final_job_duties final_job_qualification final_job_type probation employment_term'],['Рабочее время, место и отдых','employment_worktime adapt_work_place employment_remote_equipment final_job_rest'],['Оплата труда и гарантии','final_wage_type final_wage_index catalog_job_special_conditions work_bonus employment_payment_method employment_pay_days final_job_guarantees final_job_work_product'],['Обязанности и ответственность','employment_discipline employment_liability employment_confidential catalog_job_employer_duties employment_personal_data'],['Прекращение и оформление договора','employment_termination final_job_property_return final_job_local_acts review_job_copies review_job_disputes']));
  }
  if(kind==='agency'){
   const commission=t.slug==='dogovor-komissii', mandate=t.slug==='dogovor-porucheniya';
   if(mandate){
    add('agency_name','catalog_mandate_authority','Оформляется ли доверенность поверенному?',[
     ['Доверенность выдаётся','Доверитель оформляет поверенному доверенность в требуемой законом форме и в пределах согласованного поручения.'],
     ['Отдельная доверенность не предусмотрена','Отдельная доверенность не оформляется, если для согласованных действий закон не требует подтверждения полномочий в такой форме.']
    ],'Уточните документ о полномочиях поверенного, объём представительства и необходимую форму. При обязательности доверенности договор её не заменяет.');
    guarantee('review_license_warranty');
    add('agency_report','catalog_mandate_quality','Последствия ненадлежащего выполнения поручения',[
     ['Исправление в допустимой части','Поверенный устраняет нарушения при возможности исправления и несёт ответственность в предусмотренных законом пределах.'],
     detail('Согласованная компенсация','catalog_mandate_damage','Основания и порядок компенсации','При ненадлежащем выполнении поручения действуют следующие договорные условия компенсации:','textarea')
    ],'Отдельно определите последствия недостатков исполнения поручения, а не только просрочку. Важны полномочия, вина и причинённые убытки.',{omit:true});
   }else if(!commission){
    add('term','catalog_agency_territory','Где агент исполняет поручение?',[
     ['Территория не ограничивается договором','Отдельное географическое ограничение исполнения поручения не установлено.'],
     detail('Согласованная территория','catalog_agency_territory_info','Территория, объекты и пределы поручения','Агент выполняет поручение на следующей согласованной территории:','textarea')
    ],'Определите территориальные пределы поручения агента. Ограничения не должны противоречить обязательным требованиям закона.');
    add('final_agency_price','catalog_agency_currency','В какой валюте выражено вознаграждение?',[
     ['Рубли','Вознаграждение выражено и уплачивается в российских рублях.'],
     detail('Рублёвый эквивалент согласованной валюты','catalog_agency_currency_terms','Валюта выражения, курс, дата определения курса','Вознаграждение выражается в согласованном эквиваленте с расчётом в порядке, допустимом законодательством:','textarea')
    ],'Уточните валюту выражения денежного обязательства и правила определения рублёвого эквивалента, если он применяется.');
   }
   if(commission){
    arrange(steps(['Поручение и пределы комиссии','agency_name review_commission_territory review_commission_exclusive term final_agency_frequency'],['Вознаграждение, расходы и отчётность','final_agency_price payment tax final_agency_expense review_commission_storage agency_report final_agency_report_deadline review_commission_discount review_commission_proceeds'],['Исполнение поручения и риски','review_commission_sub review_commission_guarantee review_commission_risk final_agency_third agency_approval'],['Ответственность по договору','final_agency_delay final_agency_pay_delay penalty'],['Прекращение и заключительные условия','contract_force contract_end disputes review_court contract_notice transaction_confidentiality final_validity final_execution review_copies final_appendix']));
   }else{
    arrange(steps(['Содержание и срок поручения','agency_name catalog_mandate_authority catalog_agency_territory term final_agency_frequency final_agency_third'],['Вознаграждение и расходы','final_agency_price catalog_agency_currency payment tax final_agency_expense'],['Отчётность и согласование','agency_report final_agency_report_deadline agency_approval transaction_confidentiality'],['Ответственность участников','final_agency_delay catalog_mandate_quality final_agency_pay_delay penalty'],['Прекращение и споры','contract_force contract_end disputes review_court contract_notice final_validity final_execution review_copies final_appendix']));
   }
  }
  if(kind==='cooperation'){
   add('final_coop_ip','catalog_coop_brand','Как используются фирменные материалы участников?',[
    ['Без права самостоятельного использования','Использование товарных знаков и фирменных материалов другого участника допускается только при наличии надлежащего согласия.'],
    detail('В согласованных пределах','catalog_coop_brand_terms','Материалы, способы использования, территория и срок','Стороны согласовали следующий порядок использования фирменных материалов с соблюдением необходимых разрешений:','textarea')
   ],'Разграничьте совместные результаты и ранее существующие обозначения или материалы участников. Сотрудничество не означает автоматического предоставления лицензии.',{omit:true});
   arrange(steps(['Предмет и организация проекта','final_coop_territory final_coop_marketing final_coop_contributions final_coop_cost_limit coop_profit final_coop_distribution'],['Управление и принятие решений','coop_decisions final_coop_admin final_coop_authority final_coop_meeting final_coop_protocol final_coop_new_member'],['Права, информация и заверения','final_coop_ip catalog_coop_brand final_coop_confidentiality final_coop_publicity final_coop_warranties'],['Ответственность и прекращение','penalty term final_validity coop_renewal coop_exit final_coop_incomplete final_coop_continuity contract_force contract_end'],['Споры, обмен и оформление','disputes review_court contract_notice final_execution review_copies final_appendix final_attachment_mode']));
  }
  if(kind==='claim'){
   arrange(steps(['Основания претензии и требования','specific_condition review_claim_breach final_claim_previous review_claim_penalty review_claim_loss review_claim_additional final_claim_details review_claim_payment'],['Срок, порядок ответа и направление','review_claim_reply review_claim_next notice_delivery claim_attachments']));
  }
  if(kind==='act'){
   arrange(steps(['Подтверждаемые обстоятельства','review_act_volume review_act_timing review_handover_condition review_handover_place review_balance_basis review_balance_currency review_balance_documents final_balance_details act_claims review_act_remedy review_act_tax review_act_due final_balance_settle'],['Оформление и приложения','act_items transfer_docs final_act_sign adapt_notice_delivery review_act_copies']));
  }
  if(kind==='installment'){
   arrange(steps(['Основание и размер задолженности','review_debt_basis review_debt_documents review_debt_term review_debt_overdue'],['График и способ платежей','installment_table payment_method final_debt_interest final_debt_allocation early_payment final_debt_security final_debt_confirmation'],['Нарушения, изменение и споры','penalty review_debt_change review_debt_disputes review_debt_copies']));
  }
  if(kind==='settlement'){
   arrange(steps(['Состав и оценка имущества','settlement_inventory review_settlement_valuation final_settlement_status review_settlement_personal review_settlement_debt review_settlement_home review_settlement_rights'],['Передача, компенсация и расходы','compensation review_settlement_comp_payment transfer transfer_docs final_settlement_registration final_settlement_costs'],['Оформление раздела','review_settlement_notary']));
  }
  // Directly observed specialist forms. These describe the same practical
  // decisions in our own words, with our own clauses and validation.
  const specialize=(id:string,name:string,items:Variant[],help:string,opts:{omit?:boolean,custom?:boolean}={})=>{
   const c=get(id);
   if(c){variants(id,items);title(id,name);c.guide=summary(help);}
   else add(m.choices[0]?.id||m.sections[0].title,id,name,items,help,{omit:!!opts.omit,custom:opts.custom!==false});
   const g=get(id)!;
   g.specialized=true;
   if(opts.omit)g.omit=true;
   main(id,items.map(x=>x[0]),{advanced:false,primaryOmit:!!opts.omit,primaryCustom:opts.custom!==false,omitFirst:false});
  };
  const finishSpecial=(plan:Step[],legacy:string[]=[])=>{
   const ids=new Set(plan.flatMap(([,list])=>list));
   const extra=m.choices.filter(c=>!ids.has(c.id));
   extra.forEach(c=>{c.advanced=true;if(legacy.includes(c.id))c.legacyOnly=true;});
   const all=[...plan, ['Дополнительные настройки',extra.map(c=>c.id)] as Step];
   arrange(all);
  };
  const FDate=(id:string,label:string)=>field(id,label,'date');
  const money=(id:string,label:string)=>amount(id,label);
  const D=(label:string,id:string,prompt:string,prefix:string)=>detail(label,id,prompt,prefix,'textarea');
  const moveFixed=(id:string,sectionName:string)=>{
   let lines:string[]=[];
   for(const s of m.sections){if(s.title.startsWith('Приложение'))continue;const src=s.text.split('\n');const matching=src.filter(l=>l.includes(f(id))&&!l.includes('[[choice:'));if(matching.length){lines.push(...matching);s.text=src.filter(l=>!matching.includes(l)).join('\n');}}
   const dest=m.sections.find(s=>s.title===sectionName);if(dest&&lines.length)dest.text=lines.join('\n')+'\n'+dest.text;
  };
  const detachFixed=(id:string)=>{
   const old=m.fields.find(x=>x.id===id);
   if(!old)return undefined;
   m.fields=m.fields.filter(x=>x.id!==id);
   for(const s of m.sections)s.text=s.text.split('\n').filter(l=>!(l.includes(f(id))&&!l.includes('[[choice:'))).join('\n');
   return old;
  };
  if(t.slug==='franshiza'){
   specialize('final_license_object','Какие исключительные права предоставляются в составе франшизы?',[
    ['Знак и секрет производства','В состав предоставляемого комплекса входит право использования указанного товарного знака и согласованных секретов производства.'],
    ['Знак, коммерческое обозначение и секреты производства','В состав комплекса входят указанный товарный знак, согласованное коммерческое обозначение и секреты производства.'],
    D('Комплекс раскрыт в приложении','franchise_rights_list','Перечень прав и регистрационные сведения знака','Комплекс, включая право использования товарного знака, определён в следующем приложении:')
   ],'В коммерческой концессии необходимо определить именно комплекс исключительных прав, включая зарегистрированный товарный знак, а не произвольный объект лицензии.',{custom:false});
   // An ordinary licence object cannot replace the required franchise complex.
   const object=get('final_license_object')!;object.optionWhen=(o)=>object.primaryOptions!.includes(o);
   specialize('franchise_activity','Для какого бизнеса предоставляется комплекс прав?',[
    ['Розничные продажи','Использование комплекса разрешается для согласованной розничной торговли.'],['Бытовые и иные услуги','Комплекс используется при оказании согласованных услуг потребителям.'],['Предприятие питания','Комплекс используется для согласованной деятельности предприятия общественного питания.'],['Изготовление продукции','Права предоставлены для согласованной производственной деятельности.']
   ],'Определите сферу предпринимательского использования бренда и передаваемого опыта, чтобы остальные виды деятельности не считались разрешёнными автоматически.');
   specialize('catalog_license_territory','Где пользователь вправе работать под брендом?',[
    detail('Один конкретный объект','territory','Адрес предприятия','Использование комплекса ограничено следующим объектом:'),
    detail('Город или отдельный регион','franchise_region','Город, субъект РФ или перечень населённых пунктов','Территория предоставленного права:'),
    ['На территории Российской Федерации','Комплекс предоставлен для использования на территории Российской Федерации.']
   ],'Укажите географические границы использования комплекса: конкретную точку, согласованный город, регион либо всю территорию России.');
   specialize('franchise_exclusive','Защита территории от конкурирующих точек сети',[
    ['Только пользователь','В согласованных границах правообладатель не предоставляет аналогичный комплекс другим лицам и не ведёт конкурирующую деятельность, если такое ограничение допустимо законом.'],
    ['Правообладатель сохраняет собственные точки','Правообладатель сохраняет возможность вести собственную деятельность, но не предоставляет аналогичный комплекс иным пользователям на согласованной территории в допустимых законом пределах.'],
    ['Без территориальной исключительности','Передача комплекса не ограничивает допустимую законом деятельность правообладателя либо иных пользователей.']
   ],'Разграничьте право самого правообладателя работать на территории и право открывать там точки других пользователей. Учитывайте антимонопольные нормы.');
   specialize('franchise_entry','Вступительный платёж за франшизу',[
    ['Разовая оплата','Вступительное вознаграждение составляет '+f('franchise_entry_amount')+' руб. и перечисляется не позднее '+f('franchise_entry_due')+'.',[money('franchise_entry_amount','Размер вступительного платежа, ₽'),FDate('franchise_entry_due','Дата оплаты')]],
    ['Оплата несколькими взносами','Вступительное вознаграждение перечисляется по следующему согласованному графику: '+f('franchise_entry_schedule')+'.',[tableField('franchise_entry_schedule','График вступительного вознаграждения',[{label:'Срок платежа'},{label:'Размер, ₽',numeric:true}])]],
    ['Без отдельного вступительного платежа','Самостоятельный вступительный платёж не устанавливается; вознаграждение определяется по согласованным регулярным платежам.']
   ],'Разовый взнос при входе в сеть отличается от платежей за дальнейшее использование комплекса. Установите размер и даты перечисления.');
   specialize('rights_price','Как определяется регулярное вознаграждение (роялти)?',[
    ['Доля выручки','Регулярное вознаграждение равно '+f('franchise_royalty_rate')+'% от согласованной выручки. База, расчётный период и срок платежа: '+f('franchise_royalty_basis')+'.',[amount('franchise_royalty_rate','Ставка, %',100),text('franchise_royalty_basis','База выручки, период, срок')]],
    ['Установленная сумма','Регулярный платёж составляет '+f('franchise_royalty_amount')+' руб. Период и срок перечисления: '+f('franchise_royalty_due')+'.',[money('franchise_royalty_amount','Сумма роялти, ₽'),text('franchise_royalty_due','Период и срок')]],
    ['Сумма плюс доля выручки','Регулярная плата состоит из '+f('franchise_royalty_fixed')+' руб. и '+f('franchise_royalty_pct')+'% от согласованной выручки. Порядок расчёта и платежа: '+f('franchise_royalty_mix')+'.',[money('franchise_royalty_fixed','Постоянная часть, ₽'),amount('franchise_royalty_pct','Переменная ставка, %',100),text('franchise_royalty_mix','База и период')]],
    ['Без отдельных роялти','Регулярные роялти не установлены; комплекс предоставляется за согласованный вступительный платёж.']
   ],'Регулярное вознаграждение может рассчитываться как процент, фиксированная сумма или комбинация этих способов. Не допускается безвозмездная концессия.');
   const roy=get('rights_price')!,entry=get('franchise_entry')!;
   roy.optionWhen=(o,a)=>o!=='Без отдельной платы'&&(o!=='Без отдельных роялти'||a.franchise_entry!=='Без отдельного вступительного платежа');
   entry.optionWhen=(o,a)=>o!=='Без отдельного вступительного платежа'||a.rights_price!=='Без отдельных роялти';
   // A commercial concession is remunerated. A draft may choose either
   // remuneration model, but cannot omit both payments simultaneously.
   get('rights_price')!.optionWhen=(o,a)=>o!=='Без отдельных роялти'||a.franchise_entry!=='Без отдельного вступительного платежа';
   specialize('specific_condition','Какую помощь правообладатель оказывает при открытии?',[
    D('Документы, стандарты и инструктаж','franchise_launch_basic','Перечень документов и программа инструктажа','Правообладатель передаёт материалы и обучает сотрудников по программе:'),
    D('Также сопровождение открытия','franchise_launch_full','Работы при подготовке объекта, ответственные и сроки','Помимо передачи стандартов и обучения правообладатель оказывает помощь в запуске:'),
    D('Объём помощи в приложении','franchise_launch_annex','Реквизиты приложения о запуске','Поддержка запуска оказывается в объёме следующего приложения:')
   ],'Уточните действия правообладателя до начала работы точки: стандарты, обучение, подготовка помещения и организационная помощь.');
   specialize('review_license_registration','Кто обеспечивает регистрацию предоставления прав?',[
    ['Правообладатель подаёт и оплачивает','Правообладатель обеспечивает подачу документов на регистрацию предоставления права и несёт соответствующие расходы.'],
    ['Правообладатель подаёт, пользователь оплачивает','Правообладатель обеспечивает регистрацию; согласованные расходы по пошлине возмещает пользователь.'],
    ['Документы подаёт пользователь','Пользователь организует подачу документов при необходимом содействии правообладателя. Стороны обеспечивают соблюдение обязательных требований регистрации.']
   ],'Для зарегистрированного товарного знака важны государственная регистрация предоставления права, документы, полномочия заявителя и оплата расходов.',{custom:false});
   specialize('final_license_control','Нужны дополнительные условия контроля сети?',[
    ['Применяются требования закона','Специальные договорные процедуры контроля не согласованы; обязательные требования законодательства сохраняются.'],
    ['Установить дополнительные меры','Стороны согласуют дополнительные процедуры контроля качества и охраны комплекса прав.']
   ],'Выберите, требуется ли отдельное описание проверок качества, отчётности и мер защиты переданного комплекса прав.',{custom:false});
   const controlOff=(a:Answers)=>a.final_license_control==='Установить дополнительные меры';
   add('final_license_control','franchise_quality_audit','Проверка качества и соблюдения стандартов',[
    D('Плановые и внеплановые проверки','franchise_audit_terms','Порядок, периодичность и основания проверок','Контроль осуществляется в следующем порядке:'),
    D('Проверки по согласованному регламенту','franchise_audit_annex','Реквизиты регламента','Порядок контроля определяется регламентом:')
   ],'Установите допустимые проверки, порядок уведомления, фиксацию нарушений и действия для их устранения.',{when:controlOff,omit:true});
   add('franchise_quality_audit','franchise_confidential_controls','Дополнительная защита секретов и материалов',[
    D('Режим защиты в договоре','franchise_secret_rules','Доступ, хранение, возврат и запрет разглашения','Устанавливаются следующие дополнительные меры охраны:'),
    D('Отдельный режим конфиденциальности','franchise_secret_annex','Реквизиты и условия документа','Дополнительные меры защиты закреплены в документе:')
   ],'Уточните допустимые меры для предотвращения разглашения секретов производства и неправомерного использования материалов.',{when:controlOff,omit:true});
   specialize('franchise_noncompete','Согласовать ограничение конкурирующей деятельности?',[
    D('В период действия договора','franchise_noncompete_terms','Виды конкурирующей деятельности и границы','В допустимых законом пределах на период договора согласовано ограничение конкуренции:'),
    D('В период договора и после окончания','franchise_noncompete_after','Виды, территория, срок и обоснование ограничения','Стороны согласовали следующее ограничение лишь в той части, в которой оно допустимо применимым законом:')
   ],'Проверьте обоснованность, территорию и срок ограничения конкуренции по правилам коммерческой концессии и антимонопольного законодательства.',{omit:true});
   specialize('final_validity','Как устанавливается срок коммерческой концессии?',[
    detail('На определённый период','franchise_valid_period','Срок действия','Договор заключён на'),
    D('Срок с условием о продлении','franchise_renew','Исходный срок, продолжительность продления и уведомление','Срок и порядок продления в допустимых законом пределах согласованы так:'),
    ['Без определённого срока','Стороны заключили договор без указания конечной даты; прекращение производится по правилам, установленным для такого договора.']
   ],'Согласуйте продолжительность использования комплекса и возможное продление, не смешивая срок с датой государственной регистрации.');
   specialize('contract_end','Нужно ли подробно определить прекращение концессии?',[
    ['Применяется законодательство','Основания, порядок и последствия прекращения договора определяются применимыми нормами законодательства.'],
    ['Дополнительная процедура','Дополнительно согласован следующий порядок прекращения: '+f('franchise_end_terms')+'.',[text('franchise_end_terms','Основания, сроки уведомления, последствия и регистрация прекращения')]]
   ],'Согласуйте допустимые основания отказа, уведомления, окончательный расчёт, прекращение использования обозначений и регистрационные действия.',{custom:false});
   specialize('contract_force','Оговорка о чрезвычайных обстоятельствах',[
    ['С уведомлением','При возникновении обстоятельств непреодолимой силы сторона своевременно уведомляет другую сторону; освобождение от ответственности определяется законом.']
   ],'Определите порядок уведомления и подтверждения обстоятельств непреодолимой силы, если стороны хотят специально его закрепить.',{omit:true});
   specialize('disputes','Дополнительный порядок урегулирования разногласий',[
    D('Согласовать процедуру','franchise_dispute_order','Порядок переговоров, претензии и суд','Разногласия урегулируются в согласованном порядке с соблюдением обязательных правил подсудности:')
   ],'Стороны могут согласовать переговоры, сроки рассмотрения претензии и допустимый порядок обращения в компетентный суд.',{omit:true});
   specialize('contract_notice','Каналы юридически значимых сообщений',[
    D('Электронная почта','franchise_mail','Адреса и подтверждение получения','Для сообщений используется электронная почта:'),
    D('Почтовые отправления и электронная почта','franchise_post_mail','Почтовые адреса и электронная почта','Сообщения направляются почтой либо электронной почтой по следующим реквизитам:'),
    D('Электронный документооборот','franchise_edo','Оператор ЭДО и идентификаторы','Стороны используют электронный документооборот:')
   ],'Уточните допустимые адреса и способы доставки уведомлений, включая возможность установить отправителя и подтвердить получение.');
   restrict('term',a=>!a.final_validity);
   restrict('license_type',a=>!object.primaryOptions!.includes(a.final_license_object));
   finishSpecial(steps(['Комплекс прав и территория','final_license_object franchise_activity catalog_license_territory franchise_exclusive'],['Вознаграждение','franchise_entry rights_price'],['Обязанности правообладателя','specific_condition review_license_registration final_license_control franchise_quality_audit franchise_confidential_controls'],['Обязанности пользователя','franchise_noncompete'],['Срок, прекращение и заключительные положения','final_validity contract_end contract_force disputes contract_notice']),['license_type','term','catalog_license_delivery','sublicense','license_report','review_license_warranty','final_license_confidential','review_court']);
   const obligations=m.sections.find(s=>s.title==='Обязанности пользователя')!;
   obligations.text='Пользователь соблюдает согласованные стандарты качества, применяет обозначения только в предоставленных пределах, защищает полученные секреты производства и информирует клиентов о договорном основании использования бренда.\n'+obligations.text;
   const first=m.sections[0];first.text=first.text.replace('Правообладатель предоставляет согласованный объём использования указанного объекта прав в пределах заключённого договора.','Правообладатель за согласованное вознаграждение предоставляет пользователю комплекс исключительных прав для предпринимательской деятельности вместе с соответствующим опытом и деловой репутацией.');
  }
  if(kind==='education'){
   specialize('education_student','Кто будет обучаться?',[
    ['Сам заказчик','Занятия предназначены непосредственно для заказчика.'],
    ['Ребёнок заказчика','Занятия предназначены для указанного ребёнка заказчика; полномочия законного представителя подтверждаются в предусмотренном законом порядке.'],
    ['Работники заказчика','Обучение проходят согласованные работники заказчика по его направлению.'],
    ['Другое согласованное лицо','Занятия предназначены для указанного третьего лица по согласованию с заказчиком.']
   ],'Личность обучающегося может отличаться от того, кто заключает договор и оплачивает занятия; укажите получателя образовательных услуг.',{custom:false});
   specialize('education_format','В какой форме проводятся занятия?',[
    detail('Очно','education_place','Адрес учебного помещения','Занятия проходят по адресу'),
    detail('Онлайн с живым преподавателем','education_live_platform','Платформа и порядок подключения','Онлайн-занятия проходят в реальном времени на платформе'),
    D('Самостоятельный просмотр записей','education_record_access','Платформа, материалы и доступ','Исполнитель предоставляет доступ к записям занятий на следующих условиях:'),
    D('Сочетание очных и дистанционных занятий','education_hybrid','Адрес, платформа и распределение занятий','Смешанный формат обучения организуется так:')
   ],'Выберите формат взаимодействия с преподавателем и доступа к материалам. От него зависят место занятий и способ подтверждения исполнения.');
   specialize('education_program','Где закреплена программа обучения?',[
    D('Отдельное приложение','education_program_annex','Название, дата и номер программы','Состав и объём обучения определяются приложением:'),
    D('Опубликованная программа','education_program_url','Адрес и редакция программы на дату заключения','Согласована следующая версия программы, опубликованная исполнителем:'),
    ['В тексте настоящего договора','Программа и объём обучения определяются приведённым в настоящем договоре описанием.']
   ],'Зафиксируйте содержание и редакцию программы, чтобы обе стороны могли определить согласованный объём занятий и материалов.',{custom:false});
   specialize('education_schedule','Как определяется продолжительность обучения?',[
    ['Период между датами','Обучение проводится с '+f('edu_start')+' по '+f('edu_finish')+'.',[FDate('edu_start','Дата начала'),FDate('edu_finish','Дата окончания')]],
    ['Определённое число занятий','Программа включает '+f('edu_class_count')+' занятий. График их проведения: '+f('edu_schedule_terms')+'.',[duration('edu_class_count'),text('edu_schedule_terms','Расписание')]],
    D('Доступ к программе на срок','edu_access_period','Срок доступа и начало отсчёта','Доступ к материалам предоставляется на следующих условиях:')
   ],'Выберите, считается ли срок по календарным датам, количеству занятий или периоду доступа к электронным материалам.');
   specialize('education_fee','Когда и как оплачивается обучение?',[
    ['Весь курс заранее','Стоимость курса составляет '+f('education_course_price')+' руб. Оплата производится до начала занятий, не позднее '+f('education_pay_date')+'.',[money('education_course_price','Стоимость курса, ₽'),FDate('education_pay_date','Срок оплаты')]],
    ['Взносы по графику','Плата за обучение перечисляется согласно графику: '+f('education_payment_table')+'.',[tableField('education_payment_table','График оплаты обучения',[{label:'Срок'},{label:'Сумма, ₽',numeric:true}])]],
    ['Оплата каждого занятия','Стоимость одного занятия составляет '+f('education_class_price')+' руб. Порядок расчёта: '+f('education_class_pay')+'.',[money('education_class_price','Цена занятия, ₽'),text('education_class_pay','Срок оплаты занятия')]]
   ],'Разграничьте оплату всей программы, оплату частями и расчёт за фактически согласованные отдельные занятия.');
   specialize('education_cancel','Пропуск занятия обучающимся',[
    ['Перенос при уведомлении за сутки','При уведомлении исполнителя не позднее чем за 24 часа стороны согласуют другую дату занятия.'],
    ['Занятие не переносится','Отдельное право на перенос пропущенного занятия не согласовано. Размер платы и последствия отказа определяются с соблюдением обязательных прав потребителя.'],
    ['Доступ к записи занятия','При пропуске занятия обучающемуся предоставляется запись при наличии согласованного формата записи и необходимого согласия участников.']
   ],'Определите, можно ли перенести пропущенное занятие или получить запись. Условие не отменяет обязательные права заказчика.',{omit:true});
   specialize('education_provider_cancel','Если занятие не состоялось по причине исполнителя',[
    ['Назначить новое время','Исполнитель согласует с заказчиком другую дату занятия без дополнительной платы.'],
    ['Вернуть стоимость занятия','Исполнитель возвращает оплату за занятие, которое не было проведено.'],
    ['Возврат и договорная неустойка','Исполнитель возвращает оплату за непроведённое занятие и уплачивает согласованную неустойку '+f('education_cancel_penalty')+' руб. при наличии оснований ответственности; обязательные права заказчика сохраняются.',[money('education_cancel_penalty','Договорная неустойка, ₽')]]
   ],'Отдельно определите последствия отмены занятия исполнителем: перенос, возврат причитающейся платы или дополнительная компенсация.',{omit:true});
   specialize('education_refund','Расчёт при отказе заказчика от обучения',[
    ['По неосвоенной части программы','Оплата за неоказанные услуги возвращается пропорционально их объёму с учётом применимых правил об уже оказанных услугах и фактически понесённых расходах.'],
    ['С учётом подтверждённых расходов','При отказе заказчика производится расчёт за фактически оказанные услуги и связанные с исполнением подтверждённые расходы в пределах, допускаемых законом.']
   ],'При отказе учитываются фактически оказанные услуги и законные подтверждённые расходы. Условия не могут лишать потребителя права отказаться от договора.');
   specialize('education_materials','Как обучающийся вправе использовать материалы?',[
    ['Для собственного обучения','Материалы предоставлены для личного обучения; передача или распространение за его пределами возможны при наличии необходимых прав и разрешений.']
   ],'При необходимости согласуйте пределы использования полученных материалов, учитывая права авторов и законные исключения.',{omit:true});
   specialize('education_result','Уточнение зависимости результата от обучающегося',[
    ['Зависит также от участия обучающегося','Освоение программы зависит в том числе от участия и выполнения заданий обучающимся. Это не исключает обязанность исполнителя обеспечить согласованные объём и качество услуг.']
   ],'Можно пояснить зависимость результата от посещаемости и выполнения заданий, не освобождая исполнителя от обязательств по качеству.',{omit:true,custom:false});
   specialize('final_execution','Способ подписания учебного договора',[
    ['Бумажные экземпляры','Договор подписывается на бумаге.'],
    D('Электронная подпись','education_esign','Вид подписи и сервис','Договор подписывается электронной подписью по следующему согласованному порядку:'),
    D('Обмен подписанными копиями','education_scan_mail','Адреса почты и порядок идентификации','Стороны согласовали обмен подписанными электронными копиями в допустимой законом форме:')
   ],'Выберите способ подписания, обеспечивающий возможность установить стороны, волеизъявление и содержание согласованного документа.',{custom:false});
   for(const id of ['price_calculation','payment'])restrict(id,a=>!a.education_fee);
   restrict('term',a=>!a.education_schedule);
   finishSpecial(steps(['Обучающийся, формат и программа','education_student education_format education_program education_schedule'],['Расчёты','education_fee'],['Перенос, отказ и материалы','education_cancel education_provider_cancel education_refund education_materials education_result special_tutor_homework'],['Оформление','final_execution']),['price_calculation','payment','term','acceptance','service_delivery_form','final_result_warranty','final_quality_remedy','final_delay_performer','final_delay_customer','defects']);
  }
  if(['dogovor-uborki-pomeshcheniya','kliningovye-uslugi'].includes(t.slug)){
   specialize('cleaning_object','Какого типа объект требуется убрать?',[
    ['Офисное помещение','Услуги оказываются в указанном офисном помещении.'],['Жилое помещение','Услуги оказываются в указанной квартире или жилом доме.'],['Торговый объект','Услуги оказываются в согласованном торговом помещении.'],['Склад или производственное помещение','Услуги оказываются на указанном складе или производственном объекте.'],['Общие зоны жилого дома','Убираются указанные общие зоны многоквартирного дома.'],D('Другой объект','cleaning_object_type','Характеристика объекта','Услуги относятся к следующему объекту:')
   ],'Тип помещения влияет на перечень зон, режим доступа, безопасные способы уборки и требования к её результату.',{custom:false});
   specialize('adapt_digital_stages','Какой вид уборки согласован?',[
    D('Периодическая уборка по расписанию','cleaning_schedule','График, частота и часы','Регулярная уборка выполняется по следующему графику:'),
    ['Однократная генеральная уборка','Исполнитель выполняет разовую генеральную уборку в объёме согласованного задания.'],
    ['Уборка после строительных работ','Исполнитель убирает объект после ремонта или строительства в согласованном объёме.'],
    ['Разовая обычная уборка','Исполнитель выполняет однократную поддерживающую уборку.']
   ],'Отличайте регулярный график от разового заказа, генеральной и послеремонтной уборки: перечень операций и стоимость могут различаться.');
   specialize('cleaning_worklist','Где согласован перечень уборочных операций?',[
    D('Приложенный чек-лист','cleaning_checklist','Реквизиты перечня операций и зон','Объём уборки определяется приложенным чек-листом:'),
    ['В самом договоре','Перечень уборочных операций и зон определён описанием в настоящем договоре.']
   ],'Зафиксируйте список операций и поверхностей, чтобы заказчик и исполнитель могли объективно проверить согласованный результат.',{custom:false});
   specialize('specific_condition','Кто предоставляет средства и оборудование?',[
    ['Исполнитель, расходы входят в цену','Моющие средства, расходные материалы и инвентарь предоставляет исполнитель; их стоимость входит в согласованную цену.'],
    ['Заказчик предоставляет всё необходимое','Необходимые для согласованных работ средства и инвентарь предоставляет заказчик.'],
    ['Расходники заказчика, инвентарь исполнителя','Расходные материалы предоставляет заказчик, необходимый инвентарь — исполнитель.']
   ],'Согласуйте поставщика средств, расходников и оборудования и отразите, входит ли их стоимость в установленную цену.');
   specialize('cleaning_chemicals','Особые требования к используемым средствам',[
    ['Без резких запахов и известных аллергенов','Исполнитель выбирает подходящие для поверхностей средства без резкого запаха и согласованных известных аллергенов в пределах доступных безопасных средств.'],
    D('По согласованному списку','cleaning_approved_products','Допустимые средства, ограничения и особенности поверхностей','Используются следующие согласованные средства:')
   ],'Укажите согласованные ограничения по веществам, запаху и совместимости с поверхностями, не отменяя требований безопасности.',{omit:true,custom:false});
   specialize('price_calculation','По какой единице рассчитывается цена уборки?',[
    ['Ежемесячная фиксированная цена','Цена за согласованный месячный объём составляет '+f('price')+' руб.',[money('price','Месячная цена, ₽')]],
    ['Цена одного посещения','Цена одной согласованной уборки составляет '+f('price')+' руб.',[money('price','Цена уборки, ₽')]],
    ['Ставка за квадратный метр','Цена определяется исходя из '+f('cleaning_m2_rate')+' руб. за квадратный метр фактически согласованной площади.',[money('cleaning_m2_rate','Ставка за м², ₽')]],
    ['Почасовая ставка','Плата рассчитывается по ставке '+f('cleaning_hour_rate')+' руб. в час за согласованный объём фактически оказанных услуг.',[money('cleaning_hour_rate','Ставка за час, ₽')]]
   ],'Определите единицу расчёта: месяц, посещение, площадь либо согласованное время работы. Ставка должна соответствовать объёму услуг.');
   specialize('payment','Когда оплачиваются услуги уборки?',[
    ['Предварительная оплата','Плата вносится заранее в согласованном порядке: '+f('cleaning_prepay_terms')+'.',[text('cleaning_prepay_terms','Срок и сумма предоплаты')]],
    ['После каждого посещения','Оплата каждой уборки производится после её выполнения в срок '+f('cleaning_visit_pay')+'.',[field('cleaning_visit_pay','Срок расчёта')]],
    ['По ежемесячному акту','Заказчик оплачивает услуги за месяц после оформления акта в срок '+f('cleaning_month_pay')+'.',[field('cleaning_month_pay','Срок оплаты акта')]]
   ],'Установите момент оплаты отдельно от единицы цены, например аванс, расчёт после визита или ежемесячный акт.');
   get('payment')!.when=a=>a.price_calculation!=='Безвозмездно';
   specialize('cleaning_access','Как персонал получает доступ в помещение?',[
    ['Заказчик присутствует при уборке','Доступ к объекту предоставляется заказчиком либо его представителем во время уборки.'],
    D('Ключи передаются по акту','cleaning_key_act','Перечень ключей, порядок хранения и возврата','Ключи передаются по акту и используются в согласованном порядке:'),
    D('Пропуск по списку','cleaning_access_list','Список работников, время и правила доступа','Персонал проходит на объект согласно правилам и согласованному списку:')
   ],'Согласуйте присутствие заказчика, порядок выдачи ключей либо пропусков; обеспечьте возможность вернуть средства доступа после оказания услуг.');
   specialize('special_cleaning_check','Как заказчик принимает результат уборки?',[
    ['Осмотр непосредственно после выполнения','Заказчик проверяет согласованные зоны после уборки и фиксирует обнаруженные замечания.'],
    ['Сообщение о недостатках в течение суток','Обнаруженные при обычном осмотре недостатки сообщаются исполнителю в течение суток после уборки. Это не ограничивает обязательные права заказчика при скрытых недостатках.'],
    ['Ежемесячный акт','Факт и объём регулярных услуг подтверждаются актом по результатам месяца.']
   ],'Определите способ подтверждения качества и форму фиксации замечаний; отдельный срок не отменяет обязательных требований закона.');
   specialize('cleaning_valuables','Как поступают с ценными и хрупкими предметами?',[
    ['Заказчик убирает их заранее','Заказчик заранее освобождает согласованные рабочие поверхности от ценных и хрупких вещей. Ответственность за причинённый вред определяется законом и договором.'],
    D('Предметы фиксируются в описи','cleaning_valuables_inventory','Перечень и состояние предметов','Ценные и хрупкие вещи фиксируются в согласованной описи:')
   ],'Разграничьте действия с ценными вещами и ответственность за их повреждение. При необходимости зафиксируйте перечень и состояние.',{omit:true,custom:false});
   specialize('cleaning_before','Фиксация состояния помещения перед началом',[
    ['Предварительный осмотр и фотографии','Стороны фиксируют исходное состояние доступных зон осмотром и, при согласии и соблюдении применимых требований, фотоматериалами.']
   ],'Предварительная фиксация помогает отличить уже существовавшие дефекты от повреждений, возникших в процессе уборки.',{omit:true,custom:false});
   finishSpecial(steps(['Объект и объём уборки','cleaning_object adapt_digital_stages cleaning_worklist specific_condition cleaning_chemicals'],['Цена и порядок расчётов','price_calculation payment'],['Доступ, качество и сохранность имущества','cleaning_access special_cleaning_check cleaning_valuables cleaning_before']),['acceptance','defects','service_delivery_form','final_result_warranty','final_fee_expenses']);
  }
  if(['arenda-transporta-ekipazh','arenda-spectehniki'].includes(t.slug)){
   const crewOnly=t.slug==='arenda-transporta-ekipazh';
   if(!crewOnly)specialize('machine_operator','Кто управляет специальной техникой?',[
    ['Машинист арендатора','Техника передаётся без услуг управления; арендатор организует эксплуатацию силами квалифицированного персонала.'],
    ['Машинист арендодателя','Арендодатель предоставляет технику с квалифицированным машинистом и обеспечивает управление и техническую эксплуатацию в предусмотренном законом порядке.']
   ],'Уточните, передаётся ли техника с оператором. Это влияет на обязанности по эксплуатации, ремонту, страхованию и ответственность.',{custom:false});
   const types=crewOnly?['Легковой автомобиль','Грузовое транспортное средство','Автобус','Самоходная машина или специальная техника','Иное транспортное средство']:['Дорожная или землеройная техника','Техника для подъёма грузов','Складская машина или погрузчик','Комплект нескольких машин','Иная спецтехника'];
   specialize('machine_type','Вид передаваемой техники',types.map((k,i):Variant=>[k,'Согласованный вид техники: '+k.toLowerCase()+'.'+(!crewOnly&&i===3?' Перечень единиц: '+f('machine_inventory')+'.':''),!crewOnly&&i===3?[tableField('machine_inventory','Перечень единиц спецтехники',[{label:'Вид / модель'},{label:'Серийный или регистрационный номер'},{label:'Количество',numeric:true}])]:[]]),'Вид техники и способ её идентификации влияют на перечень документов, эксплуатацию и правила передачи.',{custom:false});
   if(crewOnly)specialize('catalog_vehicle_rent_mode','Как предоставляется транспорт с экипажем?',[
    D('В распоряжении на весь период','crew_period','Период и режим предоставления','Транспорт и экипаж предоставляются на весь согласованный период:'),
    D('По отдельным заявкам','crew_requests','Порядок, сроки подачи и подтверждения заявок','Транспорт предоставляется по согласованным заявкам арендатора:'),
    D('Для рейса или мероприятия','crew_trip','Рейс, место, время и назначение','Транспорт предоставляется для следующего рейса или мероприятия:')
   ],'Определите режим предоставления машины с экипажем: постоянное пользование, отдельные заявки или конкретная согласованная поездка.',{custom:false});
   else{
    specialize('machine_location','Допустимое место работы спецтехники',[
     detail('На согласованном объекте','machine_site','Адрес объекта','Использование допускается на объекте:'),
     detail('На согласованной территории','machine_region','Описание границ территории','Использование допускается в пределах:')
    ],'Согласуйте место работы машины, учитывая назначение, технические ограничения и допустимый режим эксплуатации.',{omit:true,custom:false});
    specialize('machine_delivery','Кто доставляет технику на объект и забирает обратно?',[
     ['Арендодатель оплачивает доставку','Арендодатель организует доставку и обратную перевозку за свой счёт.'],['Арендодатель доставляет за счёт арендатора','Перевозку организует арендодатель; согласованные расходы возмещает арендатор.'],['Арендатор организует перевозку','Доставку и обратную перевозку согласованной техники организует арендатор.']
    ],'Определите, кто отвечает за перевозку в обе стороны и кто несёт согласованные расходы на доставку.');
   }
   specialize('machine_breakdown','Что согласовано на случай неисправности техники?',[
    D('Предоставить замену в срок','machine_replace_due','Срок замены и требования к другой машине','При неисправности арендодатель обеспечивает согласованную замену:'),
    ['Не начислять плату за вынужденный простой','Плата за невозможность использования из-за неисправности, за которую отвечает арендодатель, не начисляется за соответствующий период.'],
    D('Замена и отсутствие платы за простой','machine_replace_both','Срок замены и правила фиксации простоя','При невозможности эксплуатации по причине, за которую отвечает арендодатель, он обеспечивает замену и плата за простой не начисляется на следующих условиях:')
   ],'Разграничьте невозможность использования вследствие неисправности и обычный простой; согласуйте замену и порядок учёта времени.',{omit:true,custom:false});
   specialize('rent_interval','Единица расчёта арендной платы',[
    ...(crewOnly?[['За календарный месяц','Указанная ставка платы применяется за месяц.'],['За час работы','Указанная ставка применяется за час согласованной работы.'],['За километр пробега','Указанная ставка применяется за километр согласованного фактического пробега.'],['За смену или поездку','Указанная ставка применяется за согласованную смену или рейс.']]:[['За моточас','Указанная ставка применяется за моточас фактической согласованной эксплуатации.'],['За рабочую смену','Указанная ставка применяется за согласованную смену.'],['За сутки','Указанная ставка применяется за сутки аренды.'],['За месяц','Указанная ставка применяется за месяц аренды.']]) as Variant[]
   ],'Согласованная цена должна иметь понятную единицу расчёта; определите, как учитываются фактические часы, пробег, смены или периоды.');
   if(!crewOnly)specialize('machine_idle','Как оплачивается простой не по вине арендодателя?',[
    ['По полной ставке','Согласованный простой по причинам, за которые арендодатель не отвечает, оплачивается по полной ставке.'],
    ['По отдельной сниженной ставке','За такой простой применяется ставка '+f('machine_idle_rate')+' руб. за согласованную единицу времени.',[money('machine_idle_rate','Сниженная ставка, ₽')]],
    ['Без платы за простой','Отдельная плата за согласованный простой по причинам, за которые арендодатель не отвечает, не начисляется.']
   ],'Определите правила учёта и оплаты простоя, не смешивая его с неисправностью техники или задержкой предоставления.',{omit:true,custom:false});
   specialize('machine_payment','Когда перечисляется арендная плата?',[
    D('Авансом за период','machine_advance','Срок аванса и расчётный период','Арендная плата перечисляется заранее за согласованный период:'),
    D('После подтверждения работ за период','machine_act_pay','Срок оплаты и документ учёта','Плата вносится по фактически согласованному использованию после подтверждения периода:'),
    ...(!crewOnly?[D('Часть заранее, остаток после исполнения','machine_part_pay','Размер аванса, остаток и сроки','Арендная плата перечисляется частично заранее с последующим расчётом:')]:[])
   ],'Установите сроки платежей отдельно от тарифа и укажите, каким документом подтверждается фактическое время или объём использования.');
   if(crewOnly){
    specialize('crew_operating_cost','Кто несёт расходы на топливо и поездки?',[
     ['Арендатор оплачивает эксплуатационные расходы','Коммерческие эксплуатационные расходы, включая согласованное топливо и дорожные платежи, несёт арендатор.'],
     ['Топливо за счёт арендатора, остальное за счёт арендодателя','Топливо оплачивает арендатор; прочие согласованные дорожные расходы несёт арендодатель.'],
     ['Включены в арендную плату','Согласованные расходы на топливо и дорожные платежи включены в арендную плату.']
    ],'Отдельно определите распределение топлива и расходов коммерческой эксплуатации. Управление и техническая эксплуатация экипажем не перекладываются автоматически.');
    specialize('vehicle_insurance','Обязанность страхования транспорта с экипажем',[
     ['Обязательное страхование арендодателем','Арендодатель обеспечивает обязательное страхование транспорта и ответственности в предусмотренных законом случаях.'],
     ['Также добровольное страхование','Арендодатель обеспечивает обязательные полисы и согласованное добровольное страхование. Условия: '+f('crew_casco_terms')+'.',[text('crew_casco_terms','Виды риска, срок и полис')]]
    ],'Укажите обязательные полисы и дополнительное добровольное страхование. Законные обязанности участников сохраняются.');
    specialize('crew_traffic_fines','Распределение расходов при нарушении ПДД',[
     ['Несёт ответственная сторона арендодателя','Ответственность за нарушение правил управления транспортом определяется законом; связанные с виновными действиями экипажа расходы несёт арендодатель в установленных пределах.'],
     ['Возмещение из-за указаний арендатора','Если нарушения и расходы возникли вследствие неправомерных указаний арендатора, он возмещает подтверждённые убытки арендодателя при наличии законных оснований.']
    ],'Договор не меняет публично-правовую ответственность за нарушение ПДД. Можно согласовать распределение подтверждённых расходов между сторонами.');
    specialize('crew_cargo_risk','Ответственность за пассажиров и груз',[
     ['Без дополнительной ответственности за перевозку груза','Самостоятельная договорная ответственность за перевозку груза не устанавливается; обязательные нормы и ответственность за причинение вреда сохраняются.'],
     ['Учитывается вина экипажа','Арендодатель отвечает за подтверждённый вред и убытки, возникшие вследствие виновных действий экипажа, в пределах применимого законодательства и договора.']
    ],'Различайте аренду с экипажем и отдельный договор перевозки: обязательная ответственность за причинённый вред сохраняется независимо от выбранного варианта.');
   }else{
    specialize('deposit','Что происходит с обеспечительным платежом?',[
     ['Возврат после передачи техники обратно','Обеспечительный платёж '+f('machine_deposit_return')+' руб. возвращается после исполнения обеспеченных обязательств и возврата техники с учётом обоснованных удержаний.',[money('machine_deposit_return','Обеспечительный платёж, ₽')]],
     ['Зачёт в арендную плату','Обеспечительный платёж '+f('machine_deposit_credit')+' руб. засчитывается в счёт арендной платы на согласованных условиях.',[money('machine_deposit_credit','Обеспечительный платёж, ₽')]]
    ],'Обеспечительный платёж не равен авансу автоматически. Согласуйте сумму, основания зачёта или возврата.',{omit:true,custom:false});
    specialize('machine_insurance','Кто обеспечивает страхование спецтехники?',[
     D('Арендатор обеспечивает согласованные полисы','machine_lessee_cover','Полисы, объём и период страхования','Арендатор обеспечивает страхование в согласованных пределах с учётом обязательных требований закона:'),
     D('Полисы арендодателя','machine_owner_cover','Полисы и сроки','Техника застрахована арендодателем на следующих условиях:')
    ],'Ответственный за страхование определяется с учётом режима эксплуатации, обязательных требований и условий договора.',{omit:true});
    const ins=get('machine_insurance')!;ins.optionWhen=(o,a)=>o!=='Арендатор обеспечивает согласованные полисы'||a.machine_operator!=='Машинист арендодателя';
   }
   specialize('penalty','Какие нарушения обеспечиваются договорной неустойкой?',[
    D(crewOnly?'Оплата и неподача транспорта':'Оплата и возврат техники','machine_penalty_both','Ставки, база начисления и основания каждого нарушения','Стороны согласовали неустойку за оба вида просрочки:'),
    D('Только просрочка оплаты','machine_penalty_pay','Ставка и база начисления','При просрочке оплаты применяется:'),
    ...(crewOnly?[D('Только неподача транспорта','machine_penalty_delivery','Ставка и основание','При нарушении срока предоставления транспорта применяется:')]:[])
   ],'Выберите конкретное нарушение и размер договорной неустойки. Законные последствия других нарушений при этом сохраняются.',{omit:true});
   specialize('contract_end','Допустимый договором порядок отказа',[
    ['Уведомление за 10 дней','При наличии допустимого законом права на односторонний отказ сторона уведомляет контрагента не менее чем за 10 календарных дней, если обязательный срок не больше.'],
    ['Уведомление за 30 дней','Если отказ допускается законом или договором, сторона уведомляет контрагента не менее чем за 30 календарных дней с соблюдением обязательных сроков.'],
    ['При нарушении контрагентом','Прекращение по инициативе стороны в связи с нарушением контрагентом допускается по установленным законом и договором основаниям.']
   ],'Согласуйте допустимые основания и срок уведомления о прекращении, не ограничивая обязательные права, предусмотренные законом.');
   specialize('machine_sublease','Допускается ли передача техники в субаренду?',[
    ['Без отдельного согласия','При соблюдении назначения и срока договора субаренда допускается без отдельного согласия в пределах, допустимых законом.'],
    ['С предварительным согласием','Передача в субаренду допускается после предварительного согласия арендодателя.'],
    ['Субаренда исключена','Передавать согласованную технику в субаренду без изменения договора не допускается.']
   ],'Определите допустимость передачи машины другой стороне; срок субаренды не может превышать срок основной аренды, если законом не установлено иное.',{custom:false});
   if(crewOnly)specialize('final_execution','Форма подписания договора аренды',[
    ['Бумажные экземпляры','Стороны подписывают договор на бумаге.'],D('Электронная подпись','crew_signing','Сервис и вид допустимой электронной подписи','Договор подписывается в письменной электронной форме по следующему порядку:')
   ],'Для аренды транспорта с экипажем требуется письменная форма. Выберите способ, позволяющий идентифицировать стороны и подтвердить содержание договора.',{custom:false});
   const route=crewOnly?steps(['Транспорт и порядок предоставления','machine_type catalog_vehicle_rent_mode'],['Вознаграждение и эксплуатационные расходы','rent_interval machine_payment crew_operating_cost vehicle_insurance'],['Исправность и ответственность','machine_breakdown crew_traffic_fines crew_cargo_risk penalty'],['Прекращение, субаренда и оформление','contract_end machine_sublease final_execution']):steps(['Управление, вид и место эксплуатации','machine_operator machine_type machine_location machine_delivery machine_breakdown'],['Арендная плата и обеспечение','rent_interval machine_idle machine_payment deposit machine_insurance'],['Ответственность и прекращение','penalty machine_sublease contract_end']);
   finishSpecial(route,['final_rent_ownership','term','final_rent_extension','final_vehicle_buyout','maintenance','specific_condition','rent_improvements','final_rent_transfer_delay','final_rent_pay_delay','final_rent_return_delay','final_rent_damage','final_vehicle_accident']);
   moveFixed('price',crewOnly?'Вознаграждение и эксплуатационные расходы':'Арендная плата и обеспечение');
   if(crewOnly)m.sections[0].text=m.sections[0].text.replace('Арендодатель предоставляет арендатору указанный транспорт во временное пользование.','Арендодатель предоставляет согласованный транспорт за плату во временное владение и пользование вместе с услугами управления и технической эксплуатации собственным экипажем.');
  }
  if(t.slug==='akt-sverki'){
   const basis=detachFixed('basis')||text('basis','Основание расчётов');
   const period=detachFixed('period')||text('period','Период сверки');
   const opening=detachFixed('opening_balance')||money('opening_balance','Начальное сальдо, ₽');
   const transactions=detachFixed('transactions')||text('transactions','Сведения об операциях');
   const closingField=detachFixed('closing_balance')||money('closing_balance','Конечное сальдо, ₽');
   specialize('reconciliation_scope','Какие взаиморасчёты сверяются?',[
    ['По одному договору','Сверка проведена по договору: '+f(basis.id)+'.',[basis]],
    ['По нескольким договорам','Сверка проведена по следующим договорам: '+f(basis.id)+'.',[{...basis,label:'Договоры, номера и даты',type:'textarea'}]],
    ['По всем взаиморасчётам','Сверка охватывает все согласованные взаиморасчёты сторон.']
   ],'Укажите, какие обязательства входят в акт: один договор, несколько документов либо все расчёты между участниками.',{custom:false});
   specialize('reconciliation_period','За какой период сверяются расчёты?',[
    ['Между календарными датами','Период сверки: с '+f('recon_start')+' по '+f('recon_end')+'.',[FDate('recon_start','Начало периода'),FDate('recon_end','Конец периода')]],
    ['На конкретную дату','Расчёты сверены по состоянию на '+f('recon_asof')+'.',[FDate('recon_asof','Дата сверки')]],
    ['С начала действия договора','Расчёты сверены с начала действия согласованного договора по '+f('recon_from_contract')+'.',[FDate('recon_from_contract','Дата окончания сверки')]],
    ['Иные согласованные даты','Период сверки: '+f(period.id)+'.',[period]]
   ],'Установите границы проверяемого периода либо конкретную дату, по состоянию на которую подтверждаются сведения.',{custom:false});
   specialize('reconciliation_opening','Сальдо на начало периода',[
    ['Задолженности нет','На начало согласованного периода задолженность отсутствует.'],
    ['Долг перед первой стороной','На начало периода задолженность в пользу первой стороны составляет '+f(opening.id)+' руб.',[{...opening,label:'Начальный долг, ₽',type:'text',numeric:{min:0}}]],
    ['Долг перед второй стороной','На начало периода задолженность в пользу второй стороны составляет '+f(opening.id)+' руб.',[{...opening,label:'Начальный долг, ₽',type:'text',numeric:{min:0}}]]
   ],'Отдельно укажите начальное сальдо и направление задолженности; оно не должно смешиваться с операциями проверяемого периода.',{omit:true,custom:false});
   specialize('reconciliation_operations','Представление начислений и платежей',[
    ['Две отдельные таблицы','Начисления за период: '+f('recon_accruals')+'. Платежи за период: '+f('recon_payments')+'.',[tableField('recon_accruals','Начислено',[{label:'Дата и документ'},{label:'Сумма, ₽',numeric:true}]),tableField('recon_payments','Оплачено',[{label:'Дата и документ'},{label:'Сумма, ₽',numeric:true}])]],
    ['Общие суммы за период','Всего начислено '+f('recon_total_accrual')+' руб., оплачено '+f('recon_total_payment')+' руб.',[money('recon_total_accrual','Начислено, ₽'),money('recon_total_payment','Оплачено, ₽')]],
    ['Описать в свободной форме','Сведения о проведённых операциях: '+f(transactions.id)+'.',[transactions]]
   ],'Выберите детализацию операций: отдельные таблицы начислений и оплат или согласованные итоговые суммы за период.');
   specialize('review_balance_basis','Итоговое сальдо по результатам сверки',[
    ['Долг перед первой стороной','По результатам сверки задолженность в пользу первой стороны составляет '+f(closingField.id)+' руб.',[{...closingField,label:'Итоговый долг, ₽',type:'text',numeric:{min:0}}]],
    ['Долг перед второй стороной','По результатам сверки задолженность в пользу второй стороны составляет '+f(closingField.id)+' руб.',[{...closingField,label:'Итоговый долг, ₽',type:'text',numeric:{min:0}}]],
    ['Взаимной задолженности нет','По согласованным данным задолженность сторон на дату сверки отсутствует.']
   ],'Зафиксируйте направление и размер конечного сальдо по согласованным данным. Не смешивайте его с начальным остатком.',{custom:false});
   specialize('act_claims','Есть ли расхождения между данными участников?',[
    ['Данные совпадают','Стороны подтверждают отсутствие расхождений в согласованных данных сверки.'],
    D('Выявлены конкретные расхождения','recon_differences','Документы, суммы и причины расхождений','Зафиксированы следующие расхождения:'),
    D('Акт подписывается с разногласиями','recon_disagreement','Позиции сторон и неурегулированные суммы','Акт подписан с разногласиями; спорные суммы не считаются согласованными:')
   ],'Не следует представлять спорные расчёты как признанную задолженность. Отдельно отразите расхождения, позиции участников и согласованную часть.',{custom:false});
   specialize('reconciliation_penalty','Учитываются ли проценты и неустойка?',[
    ['В сальдо акта не включаются','Проценты и неустойка настоящим актом не сверяются; их отсутствие в акте само по себе не означает отказ от соответствующих требований.'],
    ['Показать отдельно','В отдельной строке согласованной сверки отражена сумма процентов и неустойки '+f('recon_penalties')+' руб. Основания: '+f('recon_penalty_basis')+'.',[money('recon_penalties','Проценты и неустойка, ₽'),text('recon_penalty_basis','Документ и основание')]]
   ],'Разграничьте основной долг, проценты и санкции, чтобы данные акта не создавали непредусмотренное соглашение о размере ответственности.');
   specialize('final_balance_settle','Указать дату оплаты согласованной задолженности?',[
    detail('Погашение к дате','recon_due','Согласованный срок','Для согласованной задолженности установлен следующий срок оплаты:','date')
   ],'Срок погашения отражается только для согласованного долга и не должен автоматически изменять условия основного договора.',{omit:true});
   restrict('final_balance_settle',a=>a.review_balance_basis!=='Взаимной задолженности нет'&&a.act_claims!=='Акт подписывается с разногласиями');
   specialize('final_act_sign','Способ подписания акта',[
    ['Бумажные экземпляры','Акт оформлен в двух экземплярах, по одному для каждой стороны.'],
    D('Электронная подпись','recon_esign','Способ и система подписания','Акт оформляется электронным документом с согласованным способом подписания:')
   ],'Выберите бумажную форму либо согласованное электронное подписание, обеспечивающее идентификацию уполномоченных лиц.',{custom:false});
   finishSpecial(steps(['Предмет, период и начальный остаток','reconciliation_scope reconciliation_period reconciliation_opening'],['Операции и результат','reconciliation_operations review_balance_basis act_claims reconciliation_penalty final_balance_settle'],['Оформление','final_act_sign']),['review_balance_currency','review_balance_documents','final_balance_details','act_items','transfer_docs','adapt_notice_delivery','review_act_copies']);
  }
  // Reviewed adjacent service forms: keep subject-specific questions, but
  // expose the shared commercial decisions before the user has answered price.
  // Explicitly gratuitous services must not export a stale payment condition.
  const informationServices=['dogovor-ekspertizy','dogovor-soprovozhdeniya'];
  const generalServices=['dogovor-fotosyomki','dogovor-videosemki','fotograf-uslugi','videosemka','veterinarnye-uslugi','organizaciya-meropriyatiya','perevod-dokumentov','tehnicheskaya-podderzhka'];
  const advertisingServices=['dogovor-vedeniya-socsetey','smm-uslugi','seo-uslugi','marketingovye-uslugi'];
  const resultServices=['dogovor-sozdaniya-logotipa','razrabotka-mobilnogo-prilozheniya','remont-tehniki','landshaftnye-raboty','izgotovlenie-mebeli'];
  const reviewedFee=[...informationServices,...generalServices,...advertisingServices,...resultServices,'okazanie-uslug'].includes(t.slug);
  const expandPrimary=(id:string,items:Variant[],config:Partial<EditorChoice>={})=>{
   const c=get(id);if(!c)return;
   const primary=c.primaryOptions||c.options.slice();
   variants(id,items);main(id,[...new Set([...primary,...items.map(x=>x[0])])],config);
  };
  if(reviewedFee){
   const base=kind==='serviceBase', priceId=base?'service_price_kind':'price_calculation';
   const methodId=base?'service_payment_method':'payment_method',taxKey=base?'service_tax':'tax';
   const customerDelay=base?'catalog_service_delay_customer':'final_delay_customer';
   const expenses=base?'final_service_expenses':'final_fee_expenses';
   // These particular predicates depend on price only; unset price is not
   // a gratuitous contract. A free selection hides all paid terms immediately.
   for(const id of ['payment',methodId,taxKey,customerDelay,expenses]){
    const c=get(id);if(c)c.when=a=>a[priceId]!=='Безвозмездно';
   }
   if(!base){
    expandPrimary('term',[
     ['Две календарные даты','Период исполнения начинается '+f('catalog_start_date')+' и завершается '+f('catalog_finish_date')+'.',[FDate('catalog_start_date','Дата начала'),FDate('catalog_finish_date','Дата окончания')]],
     D('После согласованной предоплаты','catalog_advance_duration','Срок после аванса','Исполнитель приступает к согласованному исполнению после внесения аванса; продолжительность:'),
     D('После полной оплаты','final_task_days','Срок после оплаты','Исполнитель приступает после поступления полной цены; срок исполнения:'),
     ['С подписания договора','Исполнитель приступает с подписания договора и выполняет обязательства в согласованные сроки.'],
     ['В период действия договора','Согласованные действия выполняются в течение срока действия договора.']
    ],{primaryCustom:true});
    expandPrimary('payment',[
     D('По этапам исполнения','semantic_fee_stages','Этап, сумма и момент каждого платежа','Части вознаграждения перечисляются по следующему согласованному графику этапов:'),
     D('Ежемесячно','semantic_fee_month','День платежа и расчётный период','За каждый согласованный месяц оплата производится по следующим правилам:'),
     ['Не устанавливать отдельный порядок','Отдельный договорный порядок внесения вознаграждения не согласован; применяется установленный законом и прочими условиями порядок.']
    ],{primaryCustom:true});
   }else{
    expandPrimary('payment',[
     D('Абонентская оплата','semantic_base_subscription','Размер и период платежа','Абонентские платежи перечисляются в согласованном размере и порядке:')
    ],{primaryCustom:true});
   }
   expandPrimary(methodId,[
    D('Платёжным поручением','semantic_payment_order','Реквизиты получателя и назначение платежа','Расчёты проводятся платёжным поручением по следующим реквизитам:'),
    ['Наличные или перевод по выбору заказчика','Заказчик выбирает допустимый законом наличный расчёт либо перевод по согласованным реквизитам.'],
    ['Наличные или перевод по выбору исполнителя','Исполнитель указывает допустимый законом наличный либо безналичный способ перечисления вознаграждения.']
   ],{primaryCustom:true});
   if(!base&&!advertisingServices.includes(t.slug)&&!informationServices.includes(t.slug)){
    const c=get(expenses);if(c){c.advanced=false;c.primaryOmit=true;c.omit=true;c.omitFirst=true;reorder(methodId,expenses);}
   }
   expandPrimary(customerDelay,[
    D('Приостановить услуги до оплаты','semantic_fee_suspension','Условия приостановления, уведомление и возобновление','При просрочке согласованного платежа исполнитель вправе при наличии допустимых оснований приостановить дальнейшее исполнение по следующей процедуре:')
   ]);
   const noticeId=base?'service_termination':'contract_notice';
   expandPrimary(noticeId,[
    D('Личное вручение с подтверждением','semantic_notice_in_person','Получатели и подтверждение передачи','Документы вручаются лично с фиксацией получателя и даты:'),
    D('Курьер с подтверждением доставки','semantic_notice_courier','Адреса и подтверждение доставки','Документы передаются курьером по согласованным реквизитам:'),
    D('Все согласованные каналы','semantic_notice_channels','Почта, электронный адрес, ЭДО и другие допустимые каналы','Стороны согласовали следующие способы юридически значимых сообщений:')
   ],{primaryCustom:true});
   if(!base)expandPrimary('final_validity',[
    D('Автоматическое продление','semantic_service_renew','Период продления и срок уведомления','После завершения согласованного срока договор продлевается по следующим правилам:'),
    ['Без заранее определённой конечной даты','Договор действует без заранее определённой конечной даты до его прекращения по предусмотренным основаниям.']
   ]);
   // Explicitly preserve extra conditions for photography, expert work and
   // similar specialized forms instead of removing them to match a generic form.
   if(!base&&['service','digital'].includes(kind)&&!resultServices.includes(t.slug)){
    if(get('rights'))get('rights')!.advanced=false;
    else{
     specialize('semantic_info_rights','Как распределяются права на охраняемые результаты?',[
      ['Передача исключительного права заказчику','В отношении созданных охраняемых результатов исключительное право передаётся заказчику в согласованных сторонами пределах. Порядок передачи, вознаграждение и перечень результатов: '+f('semantic_info_rights_terms')+'.',[text('semantic_info_rights_terms','Результаты, вознаграждение и порядок передачи')]],
      ['Права остаются у исполнителя','Исключительное право на охраняемые результаты сохраняется у исполнителя. Стороны согласуют разрешённое заказчику использование: '+f('semantic_info_use_terms')+'.',[text('semantic_info_use_terms','Разрешённое использование и срок')]]
     ],'Выберите отдельное условие только для охраняемого результата, когда требуется определить право заказчика на использование материалов.',{omit:true,custom:false});
     reorder('final_fee_confidential','semantic_info_rights');
    }
   }
  }
  // Movable assets: distinguish the billing unit, advance / arrears, security
  // deposit disposition and optional purchase. They are distinct decisions.
  if(['dogovor-arendy-instrumenta','dogovor-arendy-motocikla'].includes(t.slug)){
   specialize('semantic_rent_period','На какой период предоставляется имущество?',[
    ['На часы','Имущество предоставляется на согласованное количество часов: '+f('semantic_rent_hours')+'.',[duration('semantic_rent_hours')]],
    ['На сутки','Имущество предоставляется на согласованное количество суток: '+f('semantic_rent_days')+'.',[duration('semantic_rent_days')]],
    ['На длительный срок','Имущество передаётся на длительный согласованный срок.']
   ],'Отделите длительность пользования имуществом от срока действия договора и графика расчётов.',{custom:false});
   reorder('final_rent_ownership','semantic_rent_period');
   expandPrimary('rent_interval',[
    D('Аванс за месяц','semantic_rent_month_advance','Дата аванса за каждый месяц','Арендная плата за расчётный месяц перечисляется предварительно:'),
    D('После каждого месяца','semantic_rent_month_post','Срок расчёта после месяца','Арендная плата за фактический месяц пользования перечисляется по следующему порядку:'),
    D('Вся сумма заранее','semantic_rent_full_advance','Сумма и срок оплаты','Арендная плата за согласованный срок перечисляется полностью заранее:'),
    D('Частично заранее','semantic_rent_split','Аванс и окончательный платёж','Арендная плата перечисляется частями в следующие сроки:'),
    D('После окончания пользования','semantic_rent_final','Срок окончательного расчёта','Арендная плата за фактический период пользования перечисляется по завершении аренды:')
   ],{primaryCustom:true});
   const schedule=get('rent_interval')!;const priorSchedule=schedule.optionWhen;
   schedule.optionWhen=(o,a,v)=>(!priorSchedule||priorSchedule(o,a,v))&&(!['На часы','На сутки'].includes(a.semantic_rent_period)||!['Аванс за месяц','После каждого месяца','Ежемесячно','Ежемесячный аванс'].includes(o));
   expandPrimary('deposit',[
    ['Возврат обеспечения после аренды','Арендатор перечисляет обеспечение '+f('semantic_rent_return_deposit')+' руб.; после возврата имущества и исполнения обеспеченных обязательств остаток возвращается с учётом обоснованных удержаний.',[money('semantic_rent_return_deposit','Размер обеспечения, ₽')]],
    ['Обеспечение засчитывается в аренду','Обеспечительный платёж '+f('semantic_rent_credit_deposit')+' руб. засчитывается в арендную плату по согласованным правилам: '+f('semantic_rent_credit_terms')+'.',[money('semantic_rent_credit_deposit','Размер обеспечения, ₽'),text('semantic_rent_credit_terms','Момент и условия зачёта')]]
   ],{primaryCustom:false});
   specialize('final_vehicle_buyout','Предусматривается ли последующий выкуп?',[
    ['Без права выкупа','Право выкупа по данному договору не согласовано.'],
    ['Отдельное соглашение о выкупе','Условия возможного выкупа подлежат согласованию в отдельном письменном соглашении.'],
    D('Выкуп на условиях договора','semantic_rent_buyout_terms','Выкупная стоимость, сроки и переход права','Стороны согласовали выкуп имущества в следующем порядке:')
   ],'Выкуп не является автоматическим следствием аренды: согласуйте применимость, стоимость и переход права.',{custom:false});
   reorder('deposit','final_vehicle_buyout');
   expandPrimary('final_rent_damage',[
    ['Возмещение подтверждённого ущерба','При наличии оснований ответственности арендатор возмещает документально подтверждённый ущерб имуществу.'],
    ['Договорный штраф','При наличии оснований ответственности за повреждение имущества уплачивается штраф '+f('semantic_damage_fine')+' руб. Основания: '+f('semantic_damage_basis')+'.',[money('semantic_damage_fine','Штраф, ₽'),text('semantic_damage_basis','Основание ответственности')]]
   ]);
  }

  // The remaining adjacent forms retain their concrete subject. These choices
  // cover observed practical decisions without inserting irrelevant apartment,
  // general licensing or consumer terms into every form of the same family.
  if(t.slug==='dogovor-predvaritelnoy-kupli-prodazhi'){
   specialize('semantic_prelim_object','Какое имущество предполагается продать?',[
    ['Недвижимость','Предварительное соглашение относится к указанному недвижимому имуществу.'],
    ['Движимое имущество','Предварительное соглашение относится к указанному движимому имуществу.'],
    ['Иное согласованное имущество','Предмет будущего договора определён описанием имущества в данном документе.']
   ],'Выберите вид будущего объекта, чтобы вопросы о регистрации и выписке не появлялись для неподходящего вида имущества.',{custom:false});
   reorder('special_preliminary_checks','semantic_prelim_object',true);
   specialize('semantic_prelim_extract','Указать сведения о зарегистрированном объекте?',[
    D('Указать выписку и данные объекта','semantic_prelim_extract_terms','Кадастровый номер, дата и сведения выписки','Сведения об объекте недвижимости подтверждаются следующими документами:')
   ],'Отразите актуальные документы о конкретном объекте недвижимости, не подменяя ими проверку прав и ограничений.',{omit:true,custom:false});
   restrict('semantic_prelim_extract',a=>a.semantic_prelim_object==='Недвижимость');
   reorder('semantic_prelim_object','semantic_prelim_extract');
   for(const id of ['review_prelim_registration_fee','final_preliminary_registration'])restrict(id,a=>a.semantic_prelim_object!=='Движимое имущество');
   for(const side of [1,2] as const){
    const party=side===1?'Продавец':'Покупатель', id='semantic_prelim_proxy_'+side;
    specialize(id,party+' действует через представителя?',[
     ['Без отдельного представителя',party+' подписывает документ самостоятельно или через установленного органами управления подписанта.'],
     D('Представитель по доверенности',id+'_terms','ФИО представителя, реквизиты и полномочия','Полномочия представителя подтверждаются следующими сведениями:')
    ],'Уточните наличие отдельного представителя и объём полномочий, если соглашение подписывает не сам участник.',{custom:false});
    reorder('review_prelim_seller_docs',id);
   }
   expandPrimary('review_prelim_registration_fee',[
    ['Расходы покупателя','Расходы на согласованное оформление перехода права несёт покупатель.'],
    ['Расходы продавца','Расходы на согласованное оформление перехода права несёт продавец.'],
    ['Поровну','Согласованные расходы на оформление распределяются поровну.']
   ]);
   specialize('semantic_prelim_main_payment','Как планируется расчёт по основному договору?',[
    D('Полный аванс','semantic_prelim_advance_terms','Размер, срок и условие полного аванса','В основном договоре стороны планируют согласовать полную предварительную оплату:'),
    D('Частичный аванс и остаток','semantic_prelim_split_terms','Аванс, срок и остаток','В основном договоре стороны планируют частичную предоплату с окончательным расчётом:'),
    D('После передачи или оформления','semantic_prelim_post_terms','Событие, сумма и срок платежа','Стороны планируют предусмотреть окончательный расчёт после согласованного события:'),
    D('Аккредитив или иной безопасный банковский расчёт','semantic_prelim_bank_terms','Банк, условия раскрытия и срок','Стороны планируют использовать согласованный банковский порядок расчётов:')
   ],'Укажите согласованные существенные параметры будущего основного договора отдельно от задатка или аванса по предварительному соглашению.',{omit:true});
   reorder('advance','semantic_prelim_main_payment');
  }
  if(t.slug==='tovarny-znak'){
   expandPrimary('assignment_materials',[
    D('Документы на бумаге и материальных носителях','semantic_mark_paper','Перечень документов, носитель и порядок выдачи','Правообладатель передаёт согласованные документы и материалы на бумаге либо материальном носителе:'),
    D('Электронный комплект','semantic_mark_electronic','Формат, канал, состав и подтверждение передачи','Документы и материалы передаются электронно следующим образом:'),
    D('Часть на бумаге, часть электронно','semantic_mark_hybrid','Какие документы и каким способом передаются','Стороны согласовали комбинированную передачу комплекта документов:')
   ]);
   expandPrimary('rights_transfer',[
    ['По завершении государственной регистрации перехода','Исключительное право на товарный знак переходит к приобретателю с момента государственной регистрации перехода, когда такая регистрация требуется законом.']
   ],{primaryCustom:false});
   expandPrimary('review_copies',[
    ['Три экземпляра для участников и оформления','Документ оформляется в трёх экземплярах: по одному каждой стороне и один для согласованных регистрационных действий.']
   ]);
   if(get('review_copies'))get('review_copies')!.advanced=false;
  }
  if(t.slug==='dostavka-tovarov'){
   specialize('semantic_cargo_authority','На каком основании заказчик распоряжается грузом?',[
    ['Груз принадлежит заказчику','Заказчик подтверждает наличие права распоряжаться передаваемым грузом.'],
    D('Уполномоченный отправитель','semantic_cargo_auth_doc','Собственник, документ и объём полномочий','Заказчик организует доставку на основании следующих полномочий:')
   ],'Уточните, является ли заказчик владельцем груза либо действует по поручению или иному основанию.');
   reorder('final_cargo_carrier','semantic_cargo_authority',true);
   expandPrimary('cargo_accept',[
    ['После погрузки и оформления акта','Груз считается принятым после его погрузки и оформления согласованного документа приёма.'],
    ['При завершении погрузки','Момент принятия груза соответствует завершению погрузки с оформлением необходимых перевозочных документов.']
   ]);
   specialize('semantic_delivery_vehicle_breakdown','Что делать при неисправности транспорта в пути?',[
    D('Устранение неисправности на месте','semantic_breakdown_repair','Срок восстановления, информирование и сохранность груза','В случае неисправности перевозчик организует безопасное восстановление возможности перевозки и информирует заказчика:'),
    D('Замена транспорта','semantic_breakdown_replacement','Срок замены, перегрузка и уведомление','Перевозчик организует согласованную замену транспорта с обеспечением сохранности груза:')
   ],'Определите действия именно при поломке в пути, отдельно от неподачи подходящего транспорта.',{omit:true});
   reorder('cargo_accept','semantic_delivery_vehicle_breakdown');
   const deliveryPrice=detachFixed('price')||money('price','Стоимость, ₽');
   specialize('semantic_cargo_price_mode','По какому принципу рассчитывается стоимость доставки?',[
    ['Фиксированная цена','Согласованная фиксированная стоимость доставки составляет '+f('price')+' руб.',[deliveryPrice]],
    D('По продолжительности перевозки','semantic_cargo_rate_time','Тариф, единица времени и подтверждение длительности','Стоимость рассчитывается по согласованному времени перевозки:')
   ],'Разделите тариф за доставку и порядок перечисления денег, чтобы не смешивать цену с моментом оплаты.');
   reorder('payment','semantic_cargo_price_mode',true);
   specialize('semantic_cargo_integrity','Нужно ли согласовать антикоррупционное условие?',[
    ['Согласовать соблюдение применимых запретов','Стороны обязуются при исполнении договора соблюдать применимые антикоррупционные запреты и не предлагать неправомерное вознаграждение.']
   ],'Дополнительное условие может явно закрепить обязанность делового взаимодействия без неправомерного вознаграждения.',{omit:true,custom:false});
   reorder('contract_force','semantic_cargo_integrity',true);
  }
  if(t.slug==='arenda-reklamnogo-mesta'){
   expandPrimary('rent_interval',[
    D('Месячный аванс','semantic_ad_month_advance','Число и период авансирования','Плата за согласованный календарный месяц перечисляется заранее:'),
    D('По факту за месяц','semantic_ad_month_actual','Срок и документ подтверждения','Плата перечисляется за завершившийся месяц размещения:'),
    D('Полная предоплата','semantic_ad_full_advance','Сумма и дата предварительной оплаты','Согласованная плата за срок договора перечисляется предварительно:'),
    D('Частичная предоплата','semantic_ad_partial_advance','Аванс, остаток и сроки','Плата перечисляется частично до начала размещения и частично после:'),
    D('После окончания размещения','semantic_ad_pay_end','Срок окончательного расчёта','Окончательный расчёт производится после завершения размещения:')
   ],{primaryCustom:true});
   expandPrimary('deposit',[
    ['Возврат после завершения аренды','Обеспечение '+f('semantic_ad_deposit_return')+' руб. возвращается по окончании аренды после расчёта по обеспеченным требованиям.',[money('semantic_ad_deposit_return','Размер обеспечения, ₽')]],
    ['Зачёт в плату','Обеспечение '+f('semantic_ad_deposit_credit')+' руб. засчитывается в арендную плату на согласованных условиях: '+f('semantic_ad_deposit_rule')+'.',[money('semantic_ad_deposit_credit','Размер обеспечения, ₽'),text('semantic_ad_deposit_rule','Правила зачёта')]]
   ]);
  }
  if(t.slug==='repetitorstvo'){
   specialize('semantic_tutor_lesson_place','Как подтверждается место или способ занятия?',[
    D('Адрес занятий','semantic_tutor_place','Адрес, доступ в помещение и контакты','Очные занятия проходят по согласованному адресу:'),
    D('Ссылка и платформа','semantic_tutor_platform','Платформа, ссылка и правила подключения','Дистанционные занятия проходят с использованием согласованной платформы:'),
    D('Условия смешанного формата','semantic_tutor_mixed','Адрес, платформа и распределение занятий','Место и способ занятий определяются согласованным графиком:')
   ],'Конкретизируйте, где проходит индивидуальное обучение и как обеспечивается подключение.',{custom:false});
   restrict('semantic_tutor_lesson_place',a=>!!a.education_format);
   get('semantic_tutor_lesson_place')!.optionWhen=(o,a)=>a.education_format==='Очно'?o==='Адрес занятий':['Сочетание очных и дистанционных занятий','Свой вариант'].includes(a.education_format)?true:o==='Ссылка и платформа';
   reorder('education_format','semantic_tutor_lesson_place');
  }
  if(t.slug==='pretenziya-vozvrat-deneg'){
   specialize('semantic_claim_consumer','Для каких целей был произведён исходный платёж?',[
    ['Для личных нужд','Заявитель указывает, что приобретение предназначалось для личных, семейных или иных не связанных с предпринимательством нужд.'],
    ['Для деятельности или иных целей','Заявитель не основывает настоящую претензию на специальном статусе потребителя.']
   ],'Выберите только фактически применимый статус: от него может зависеть правовой режим требований.',{custom:false});
   reorder('review_claim_breach','semantic_claim_consumer');
   specialize('semantic_claim_extra_demand','Добавить ещё одно самостоятельное требование?',[
    D('Возмещение расходов','semantic_claim_expenses','Состав, подтверждение и сумма','Дополнительно заявитель требует возмещения следующих документально подтверждённых расходов:'),
    D('Неустойка или проценты','semantic_claim_interest','Основание, период и расчёт','Дополнительно заявитель приводит следующее требование о денежных начислениях:'),
    D('Прекращение договора и расчёты','semantic_claim_end','Основание и требуемый порядок расчёта','Дополнительно заявитель требует прекращения договора и урегулирования расчётов в следующем порядке:')
   ],'При необходимости сформулируйте отдельное требование, не дублируя сумму основного возврата и уже заявленные начисления.',{omit:true});
   reorder('review_claim_additional','semantic_claim_extra_demand');
   specialize('semantic_claim_term','Какой срок отводится для исполнения требований?',[
    D('Срок из договора или закона','semantic_claim_term_contract','Срок и применимое основание','Требования предлагается исполнить в следующий применимый срок:'),
    ['Указать конкретную дату','Заявитель просит исполнить требования не позднее '+f('semantic_claim_deadline')+'.',[FDate('semantic_claim_deadline','Крайняя дата исполнения')]]
   ],'Укажите подходящий срок с учётом основания претензии; он не отменяет обязательный срок и иные нормы, если они применимы.',{omit:true});
   reorder('review_claim_reply','semantic_claim_term',true);
   expandPrimary('notice_delivery',[
    D('Заказное письмо с описью','semantic_claim_post','Адрес и сведения о подтверждении','Претензия направляется заказным почтовым отправлением с фиксацией вложения и отправки:'),
    ['Несколькими допустимыми каналами','Претензия направляется по нескольким согласованным допустимым каналам с сохранением подтверждений отправки.']
   ]);
  }
  if(['partnerstvo','dogovor-sovmestnoy-deyatelnosti'].includes(t.slug)){
   specialize('semantic_coop_goal','Какова основная цель совместного проекта?',[
    ['Производство и продажа продукции','Цель совместной деятельности — согласованные производство и реализация продукции.'],
    ['Совместное продвижение услуг','Цель совместной деятельности — согласованное продвижение услуг участников.'],
    ['Создание и коммерциализация цифрового результата','Цель совместной деятельности — создание и согласованная коммерциализация цифрового продукта.']
   ],'Определите общий результат проекта; конкретные показатели, обязанности и вклады участников фиксируются отдельно.');
   reorder('final_coop_territory','semantic_coop_goal',true);
   expandPrimary('final_coop_ip',[
    D('Права передаются определённому партнёру','semantic_coop_ip_transfer','Результаты, получатель, порядок передачи и вознаграждение','Стороны согласовали передачу прав на охраняемые результаты определённому участнику:'),
    D('Совместное согласованное использование','semantic_coop_ip_shared','Участники, правила согласования использования и распоряжения','Участники согласовали режим совместного использования охраняемых результатов:')
   ]);
   specialize('semantic_coop_losses','Как соотносятся убытки и установленная договором неустойка?',[
    ['Убытки в непокрытой части','При наличии оснований ответственности убытки возмещаются в части, не покрытой договорной неустойкой.'],
    ['Дополнительно к неустойке','В допустимых законом пределах убытки возмещаются дополнительно к согласованной неустойке.'],
    ['Альтернативное требование','В допустимых законом пределах сторона выбирает между взысканием договорной неустойки и соответствующих убытков.']
   ],'Отдельно согласуйте соотношение договорной санкции и доказанных убытков, не ограничивая обязательную ответственность.',{omit:true,custom:false});
   reorder('penalty','semantic_coop_losses');
   specialize('semantic_coop_limit','Установить согласованный предел ответственности?',[
    D('Лимит в денежной сумме','semantic_coop_limit_money','Сумма, основания и исключения','В той мере, в какой допускается законом, предел договорной ответственности определяется следующим образом:'),
    D('Лимит по финансовому показателю','semantic_coop_limit_profit','Показатель, период и исключения','Допустимый законом предел определяется по следующему финансовому показателю:')
   ],'Оговорка о пределе должна определять конкретную основу расчёта и не распространяться на случаи, где ограничение запрещено.',{omit:true,custom:false});
   reorder('semantic_coop_losses','semantic_coop_limit');
   specialize('semantic_coop_amend','Как согласовываются изменения проекта?',[
    ['Подписанное дополнительное соглашение','Изменения согласовываются в требуемой форме путём подписания дополнительного соглашения всеми необходимыми участниками.'],
    D('Согласованное электронное подписание','semantic_coop_amend_method','Вид электронной подписи и канал','Изменения согласовываются электронно в допустимой форме:')
   ],'Установите форму подтверждения согласованных изменений, с учётом формы основного соглашения.',{custom:false});
   reorder('contract_notice','semantic_coop_amend',true);
  }

  // Direct observations of opening decisions. These choices use our own
  // wording and contract clauses, rather than importing another form's text.
  const first=(id:string,items:[string,string,Variant[] ,string][])=>{
   let previous=id;
   for(const [question,name,opts,guide] of items){
    specialize(question,name,opts,guide);
    reorder(previous,question,previous===id);previous=question;
   }
  };
  const simple=(label:string,body:string):Variant=>[label,body];
  // Specialist documents: distinguish the actual object, payment structure
  // and delivery decisions instead of opening with generic boilerplate.
  if(t.slug==='dogovor-zaloga'){
   first('catalog_pledge_basis',[
    ['opening_pledge_kind','Какой объект предоставляется в обеспечение?',[
     D('Движимое имущество','opening_pledge_movable','Вид, признаки, индивидуальный номер и документы','В залог предоставляется движимое имущество со следующими идентифицирующими сведениями:'),
     D('Недвижимое имущество','opening_pledge_realty','Адрес, кадастровый номер, права и документы','В обеспечение передаётся недвижимость со следующими идентифицирующими сведениями; требования к оформлению ипотеки сохраняются:')
    ],'Определите категорию предмета и его индивидуальные признаки, не заменяя необходимое описание объекта или регистрацию права.']
   ]);
   specialize('pledge_possession','Где будет находиться предмет залога?',[
    simple('У залогодателя','Предмет залога находится у залогодателя, если иной порядок не согласован в необходимых документах.'),
    simple('У залогодержателя','Передача предмета залогодержателю производится в согласованном порядке.'),
    D('В другом согласованном месте','opening_pledge_site','Адрес, хранитель и порядок доступа','Согласован следующий порядок размещения предмета залога:')
   ],'Выберите место фактического нахождения предмета. Для недвижимости применяются соответствующие правила.',{omit:true});
   specialize('final_pledge_substitute','Разрешается ли заменить предмет обеспечения?',[
    simple('Не согласовывать замену','Договор не предусматривает самостоятельного права замены предмета залога; применяются обязательные правила.'),
    D('По согласованию с другой стороной','opening_pledge_replacement','Требования к замене и оформлению','Согласован следующий порядок замены с согласия другой стороны:'),
    D('В согласованных заранее пределах','opening_pledge_replace_limit','Допустимые объекты, стоимость и уведомление','В допустимых законом пределах замена согласована при соблюдении следующих условий:')
   ],'Если стороны разрешают замену, зафиксируйте условия и требования к новому обеспечению.');
   specialize('final_pledge_scope','Какие требования покрываются обеспечением?',[
    simple('Все обеспечиваемые требования','Залог обеспечивает определённое договором основное обязательство и связанные с ним требования в предусмотренном законом и договором объёме.'),
    simple('Только основная задолженность','Стороны ограничивают объём согласованного обеспечения основной суммой долга в допустимых законом пределах.'),
    D('Отдельно определить состав','opening_pledge_scope_details','Состав требований и предельные суммы','Согласован следующий объём обеспечиваемых требований:')
   ],'Уточните, какие денежные требования и пределы обеспечения согласованы сторонами.');
   specialize('final_pledge_other_rights','Есть ли известные права других лиц на предмет?',[
    simple('Не выявлены','Залогодатель сообщает, что ему не известны нераскрытые права других лиц на предмет залога.'),
    D('Есть ограничения или права','opening_pledge_rights','Правообладатели, ограничения и подтверждение','Залогодатель раскрыл следующие известные права и ограничения:')
   ],'Укажите известные ограничения, существующие залоги и права других лиц, если они имеются.');
  }
  if(t.slug==='dogovor-rassrochki'){
   first('review_debt_basis',[
    ['opening_debt_origin','Как возникла задолженность?',[
     ...['Займ или расписка','Купля-продажа или поставка','Выполненные работы или услуги','Аренда имущества','Возмещение ущерба'].map(label=>simple(label,'Согласованное основание задолженности относится к категории: '+label.toLowerCase()+'.'))
    ],'Выберите основание долга и укажите конкретный документ, дату и реквизиты в описании обязательства.'],
    ['opening_debt_past_charges','Как урегулировать ранее начисленные проценты и санкции?',[
     D('Условное освобождение при соблюдении графика','opening_debt_waiver_terms','Сумма, условия и момент прекращения требований','Стороны согласовали допустимое законом освобождение от ранее начисленных сумм при соблюдении следующих условий:'),
     D('Учтены в общей задолженности','opening_debt_accrued','Состав и сумма начислений','В общей задолженности отдельно учтены следующие начисления:'),
     D('Согласованное освобождение','opening_debt_release','Какие требования прекращаются','В допустимых законом пределах кредитор освобождает должника от следующих ранее возникших требований:')
    ],'Не смешивайте старые начисления с платой за будущий период рассрочки; определите состав задолженности и последствия исполнения графика.']
   ]);
   get('opening_debt_past_charges')!.omit=true;get('opening_debt_past_charges')!.primaryOmit=true;
   advanced('review_debt_basis','review_debt_documents');
   specialize('review_debt_term','На какой период предоставляется рассрочка?',[
    ...[3,6,12].map(n=>simple(n===3?'Три месяца':n===6?'Шесть месяцев':'Двенадцать месяцев','Окончательный срок погашения наступает через '+(n===3?'три месяца':n===6?'шесть месяцев':'двенадцать месяцев')+' с даты подписания соглашения.')),
    detail('До установленной даты','review_debt_end_date','Дата полного возврата','Полное погашение предусмотрено не позднее','date'),
    detail('В течение согласованного периода','review_debt_end_period','Период с даты заключения','Срок рассрочки составляет следующий период с даты заключения соглашения:')
   ],'Срок полного погашения должен соответствовать последнему платежу по согласованному графику.');
   const oldTable=get('installment_table')!,tableVariant:Variant=['Таблица',oldTable.texts[oldTable.options.indexOf('Таблица')],oldTable.details?.['Таблица']];
   specialize('installment_table','Как распределить платежи в течение срока рассрочки?',[
    D('Равные ежемесячные суммы','opening_debt_equal','Размер каждого платежа и день месяца','Задолженность погашается равными ежемесячными платежами по следующим условиям:'),
    tableVariant,
    D('Первый взнос, далее равные платежи','opening_debt_first','Размер первого платежа, остаток, регулярность и даты','Первоначальный взнос и последующие равные платежи согласованы следующим образом:')
   ],'Согласуйте размер, сроки и порядок каждого платежа; суммы графика должны соответствовать общему долгу.');
   reorder('review_debt_term','installment_table');
   reorder('installment_table','final_debt_interest');
   reorder('final_debt_interest','payment_method');
   reorder('payment_method','final_debt_allocation');
   reorder('final_debt_allocation','review_debt_overdue');
  }
  if(['remont-avtomobilya','remont-tehniki'].includes(t.slug)){
   advanced('catalog_work_permit','materials');
   specialize('opening_work_materials','Где согласован перечень запчастей и расходных материалов?',[
    simple('Без отдельного перечня','Отдельный перечень расходных материалов не включается; согласованные требования к работам и качеству сохраняются.'),
    D('Перечень в договоре','opening_work_materials_text','Запчасти, количество и характеристики','Стороны согласовали следующие запчасти и материалы:'),
    D('Перечень в приложении','opening_work_materials_annex','Название и реквизиты перечня','Перечень запасных частей и материалов определяется приложением:')
   ],'Зафиксируйте необходимость и способ оформления перечня запчастей, не подменяя порядок их оплаты.');
   if(t.slug==='remont-tehniki'){
    reorder('third','opening_work_materials'); 
   }else{
    first('adapt_digital_stages',[
     ['opening_auto_repair_kind','Какая категория ремонта заказана?',[
      ...['Кузовные работы','Капитальное восстановление','Ремонт двигателя','Ремонт коробки передач','Электрика и электроника','Замена расходных деталей','Другие ремонтные работы'].map((label,index)=>D(label,'opening_auto_repair_details_'+index,'Объём работ, неисправности и требования','Согласованный вид работ — '+label.toLowerCase()+':'))
     ],'Выберите вид ремонта и письменно определите операции, неисправности и ожидаемый результат.']
    ]);
    advanced('adapt_digital_stages');
    main('third',['Исполнитель лично','С привлечением третьих лиц','С согласия заказчика']);
    specialize('opening_auto_repair_site','Где будут выполняться работы?',[
     D('У заказчика','opening_auto_site_customer','Место, адрес и условия допуска','Работы выполняются на территории заказчика:'),
     D('У подрядчика','opening_auto_site_provider','Адрес ремонтной площадки','Работы выполняются на территории подрядчика:'),
     D('В ином согласованном месте','opening_auto_site_other','Адрес и порядок организации работ','Место выполнения работ согласовано следующим образом:')
    ],'Укажите место, куда передаётся автомобиль, и условия доступа к ремонтной площадке.');
    specialize('opening_auto_repair_transfer','Когда автомобиль передаётся для работ?',[
     simple('При подписании договора','Автомобиль передаётся подрядчику для выполнения работ при подписании договора.'),
     detail('В согласованную дату','opening_auto_transfer_date','Дата передачи','Автомобиль передаётся для работ','date'),
     D('По предварительной договорённости','opening_auto_transfer_arrangement','Как согласовать дату передачи','Передача автомобиля производится по предварительной договорённости сторон на следующих условиях:')
    ],'Согласуйте фактический момент передачи транспортного средства, ключей и необходимых документов.');
    reorder('opening_auto_repair_kind','third');
    reorder('third','opening_auto_repair_site');
    reorder('opening_auto_repair_site','opening_auto_repair_transfer');
    reorder('opening_auto_repair_transfer','term');
    reorder('term','opening_work_materials');
   }
  }
  if(['podryad','remont-kvartiry'].includes(t.slug)){
   expandPrimary('adapt_digital_stages',[
    ['По перечню работ','Состав и сроки отдельных работ устанавливаются в таблице: '+f('start_work_table')+'.',[tableField('start_work_table','Перечень работ',[{label:'Работа'},{label:'Объём'},{label:'Срок'}])]]
   ],{primaryCustom:t.slug==='podryad'});
   main('adapt_digital_stages',['Единая сдача','По этапам','Регулярное исполнение',...(t.slug==='podryad'?['По перечню работ']:[])],{primaryCustom:t.slug==='podryad'});
   main('third',['С привлечением третьих лиц','С согласия заказчика','Исполнитель лично'],{primaryCustom:t.slug==='podryad'});
   specialize('opening_work_materials','Как оформляется перечень материалов подрядчика?',[
    simple('Без отдельного перечня','Отдельный перечень материалов подрядчика не включается; требования к качеству сохраняются.'),
    D('Перечень в договоре','opening_work_materials_text','Материалы, количество, качество и характеристики','При производстве работ подрядчик использует следующие материалы:'),
    D('Перечень в приложении','opening_work_materials_annex','Наименование и реквизиты приложения','Перечень материалов подрядчика согласован в приложении:')
   ],'Уточните, требуется ли отдельный перечень расходных материалов. Это не отменяет согласованного распределения затрат.');
   reorder('materials','opening_work_materials',true);
   advanced('materials');
  }
  if(t.slug==='dogovor-montazha'){
   first('adapt_digital_stages',[
    ['opening_build_object','Каков характер строительного или монтажного объекта?',[
     D('Новое строительство','opening_build_new','Объект строительства и состав работ','Работы относятся к новому строительству:'),
     D('Реконструкция или капитальный ремонт','opening_build_reconstruct','Существующий объект и планируемые изменения','Переданный объект подлежит реконструкции или капитальному ремонту:'),
     D('Отделочные работы','opening_build_finish','Помещения и перечень отделки','Подрядчик выполняет согласованную отделку:'),
     D('Монтаж','opening_build_install','Монтируемые системы и оборудование','Подрядчик выполняет монтаж:'),
     D('Совмещённые работы','opening_build_mixed','Перечень отделочных и монтажных задач','Предмет включает следующие отделочные и монтажные работы:')
    ],'Определите конкретный характер работ; состав и требования подтверждаются заданием.'],
    ['opening_build_scope','Согласован весь комплекс или отдельные этапы?',[
     D('Комплексный результат','opening_build_turnkey','Границы комплекса, готовность и результат','Задание предусматривает комплексный результат со следующими границами:'),
     D('Отдельные этапы','opening_build_partial','Этапы и исключения','Подрядчик отвечает за следующие отдельные этапы:')
    ],'Уточните объём ответственности подрядчика за весь объект или отдельные части.']
   ]);
   advanced('adapt_digital_stages');
  }
  if(t.slug==='dogovor-remonta-pomeshcheniya'){
   first('adapt_digital_stages',[
    ['opening_repair_object','Какое помещение предстоит ремонтировать?',[
     D('Жилой объект','opening_repair_home','Описание помещения и его адрес','Работы выполняются в жилом помещении:'),
     D('Часть жилого помещения','opening_repair_part','Комната или часть объекта','Ремонту подлежит следующая часть жилого объекта:'),
     D('Коммерческое помещение','opening_repair_business','Назначение и описание помещения','Ремонту подлежит коммерческий объект:'),
     D('Техническое помещение','opening_repair_technical','Функция помещения и доступ','Ремонт относится к техническому помещению:')
    ],'Укажите назначение объекта, площадь, доступ и ограничения выполнения работ.'],
    ['opening_repair_scope','Какой объём ремонтных работ согласован?',[
     D('Косметическое обновление','opening_repair_surface','Перечень отделочных работ','Ремонт включает косметическое обновление:'),
     D('Капитальный ремонт','opening_repair_major','Перечень капитальных работ','Согласован капитальный ремонт:'),
     D('Частичная модернизация','opening_repair_upgrade','Элементы, подлежащие замене','Согласована частичная модернизация:'),
     D('Инженерные сети','opening_repair_systems','Системы и технические требования','Работы относятся к инженерным системам:')
    ],'Уточните границы ремонта, не смешивая отделку и изменение конструкций.']
   ]);
   advanced('adapt_digital_stages');
  }
  if(['dogovor-konsultacii','dogovor-konsultacionnyh-uslug'].includes(t.slug)){
   advanced('adapt_digital_stages');
   main('third',['С привлечением третьих лиц','С согласия заказчика','Исполнитель лично'],{primaryCustom:false});
  }
  if(t.slug==='yuridicheskie-uslugi'){
   // This form has its own end-to-end journey, not the generic paid services
   // questionnaire. Keep previous option IDs available for older documents.
   const days=(id:string,label:string)=>({...field(id+'_days',label),numeric:{min:1,integer:true}});
   const dayUnit=(id:string)=>({...field(id+'_unit','Вид дней','select'),options:['календарных дней','рабочих дней']});
   const periodFields=(id:string,label:string)=>[days(id,label),dayUnit(id)];
   const period=(id:string)=>f(id+'_days')+' '+f(id+'_unit');
   const pos=(id:string,label:string)=>({...field(id,label),numeric:{min:0}});
   const law=' При этом сохраняются права и ограничения, которые нельзя изменить соглашением сторон.';
   const set=(id:string,name:string,items:Variant[],help:string,custom=false)=>{
    specialize(id,name,items,help,{custom});
    const c=get(id)!;
    // Existing shared variants can have different fields. Replace only
    // variants that are explicitly part of the specialist route.
    for(const [label,body,fields] of items)replaceVariant(id,label,body,fields||[]);
    c.when=undefined;c.standardWhen=undefined;c.optionWhen=undefined;c.projectOption=undefined;
    c.primaryOmit=false;c.omitFirst=false;
    c.optionLabels={...c.optionLabels,...Object.fromEntries(c.options.filter(o=>!c.primaryOptions?.includes(o)).map(o=>[o,'Дополнительный вариант: '+o]))};
   };
   set('opening_legal_task','Какие юридические услуги поручаются исполнителю?',[
    D('Подготовка документов','opening_legal_docs','Перечень и содержание документов','Исполнитель по поручению Заказчика составляет следующие документы:'),
    ['Представление интересов в суде','Исполнитель представляет интересы Заказчика в суде или судебной инстанции '+f('legal_court_instance')+' по следующему делу: '+f('opening_legal_court')+'.',[field('legal_court_instance','Суд или судебная инстанция'),text('opening_legal_court','Предмет спора и его участники')]],
    D('Участие в переговорах','opening_legal_talks','Предмет переговоров, участники и поручение','Исполнитель оказывает юридическое сопровождение следующих переговоров:'),
    D('Другие юридические услуги','opening_legal_other','Описание и объём юридической помощи','Исполнитель оказывает следующие согласованные юридические услуги:')
   ],'Выберите характер юридического поручения. В зависимости от услуги изменятся данные, необходимые для точного определения задания.');
   set('opening_legal_credentials','Какая квалификация необходима для оказания услуг?',[
    ['Высшее юридическое образование','Исполнитель подтверждает наличие высшего юридического образования.'],
    ['Статус адвоката','Исполнитель подтверждает, что обладает действующим статусом адвоката на дату заключения договора.'],
    ['Дополнительное подтверждение не требуется','']
   ],'Определите, требуется ли специально подтвердить квалификацию исполнителя. Обязательные требования к конкретному виду представительства сохраняются.');
   const authFields=[FDate('legal_authority_date','Крайняя дата выдачи доверенности'),text('legal_authority_scope','Полномочия представителя'),field('legal_authority_duration','Срок действия доверенности')];
   set('legal_authority','Выдаётся ли исполнителю доверенность?',[
    ['Нет',''],
    ['Да, нотариальная','Заказчик оформляет у нотариуса доверенность на Исполнителя не позднее '+f('legal_authority_date')+'. Полномочия представителя: '+f('legal_authority_scope')+'. Срок доверенности: '+f('legal_authority_duration')+'. Нотариальные расходы оплачивает Заказчик.',authFields],
    ['Да, в простой письменной форме','Заказчик выдаёт Исполнителю письменную доверенность не позднее '+f('legal_authority_date')+'. Перечень полномочий: '+f('legal_authority_scope')+'. Срок доверенности: '+f('legal_authority_duration')+'.',authFields]
   ],'Выберите форму документа о полномочиях. При выдаче доверенности укажите срок, конкретные полномочия и дату оформления.');
   set('third','Допускается ли участие других исполнителей?',[
    ['С привлечением третьих лиц','Исполнитель вправе поручать отдельные действия привлечённым лицам без предварительного согласования с Заказчиком, оставаясь ответственным за исполнение договора.'],
    ['С согласия заказчика','Привлечение других лиц к выполнению поручения допускается только с предварительного согласия Заказчика.'],
    ['Исполнитель лично','Все предусмотренные договором услуги Исполнитель оказывает лично.']
   ],'Определите, может ли исполнитель использовать помощь других специалистов самостоятельно, по согласованию или должен выполнить поручение лично.');
   set('term','Как определяется срок оказания юридических услуг?',[
    ['Даты начала и окончания','Услуги оказываются с '+f('legal_start_date')+' по '+f('legal_end_date')+' включительно.',[FDate('legal_start_date','Дата начала услуг'),FDate('legal_end_date','Дата завершения услуг')]],
    ['После частичной предоплаты','Исполнитель оказывает услуги в течение '+period('legal_term')+' со дня поступления согласованного аванса.',periodFields('legal_term','Срок после поступления аванса')],
    ['После полной предоплаты','Длительность оказания услуг составляет '+period('legal_term')+' с даты поступления полной предварительной оплаты.',periodFields('legal_term','Срок после полной оплаты')],
    ['После подписания договора','Исполнитель завершает оказание услуг в течение '+period('legal_term')+' после подписания договора.',periodFields('legal_term','Срок после подписания')]
   ],'Установите конкретные даты или продолжительность исполнения, отсчитываемую от указанного события. Срок договора определяется отдельно.',true);
   set('price_calculation','В какой валюте определяется стоимость услуг?',[
    ['В рублях','Вознаграждение за весь согласованный объём услуг составляет '+f('legal_price_rub')+' руб.',[pos('legal_price_rub','Стоимость услуг, ₽')]],
    ['В долларах США — фиксированный рублёвый эквивалент','Стоимость услуг определена в размере '+f('legal_price_usd')+' долларов США ('+f('legal_price_words')+' долларов США прописью); стороны фиксируют сумму оплаты в рублях — '+f('legal_price_rub')+' руб.',[pos('legal_price_usd','Сумма, USD'),field('legal_price_words','Сумма в долларах прописью'),pos('legal_price_rub','Фиксированная сумма, ₽')]],
    ['В долларах США — курс на дату платежа','Вознаграждение составляет эквивалент '+f('legal_price_usd')+' долларов США ('+f('legal_price_words')+' долларов США прописью). Платёж осуществляется в рублях по официальному курсу Банка России на дату соответствующего платежа.',[pos('legal_price_usd','Сумма, USD'),field('legal_price_words','Сумма в долларах прописью')]]
   ],'Согласуйте сумму в рублях либо валютную основу и правило пересчёта. Стоимость услуги и порядок внесения отдельных платежей следует различать.',true);
   set('payment','Когда заказчик оплачивает юридические услуги?',[
    ['При приёмке услуг','Полная согласованная стоимость перечисляется Заказчиком одновременно с приёмкой оказанных услуг.'],
    ['Частичный аванс','До начала оказания услуг Заказчик перечисляет аванс в размере '+f('structured_advance_amount')+' руб.\nОставшуюся часть цены, '+f('structured_balance_amount')+' руб., Заказчик оплачивает в течение '+period('legal_payment_balance')+' со дня подписания акта приёмки.',[pos('structured_advance_amount','Сумма аванса, ₽'),pos('structured_balance_amount','Окончательный платёж, ₽'),...periodFields('legal_payment_balance','Срок окончательного платежа')]],
    ['Полная предварительная оплата','Заказчик вносит всю согласованную стоимость до начала выполнения юридического поручения.'],
    ['После оказания услуг','Полная согласованная стоимость оплачивается в течение '+period('legal_payment_after')+' после подписания акта приёмки.',periodFields('legal_payment_after','Срок оплаты после приёмки')]
   ],'Определите момент оплаты, а при частичном авансе — сумму каждого платежа и срок окончательного расчёта. Учитывайте выбранную валюту цены.',true);
   // Dynamic-currency partial payments retain an amount in currency units and
   // convert on the individual payment dates, avoiding a contradictory fixed RUB split.
   get('payment')!.projectOption=(option,a)=>option==='Частичный аванс'&&a.price_calculation==='В долларах США — курс на дату платежа'?{
    text:'До начала оказания услуг Заказчик вносит рублёвый эквивалент аванса в размере '+f('legal_advance_usd')+' USD по согласованному правилу пересчёта.\nОстаток — рублёвый эквивалент '+f('legal_balance_usd')+' USD — оплачивается в течение '+period('legal_payment_balance')+' после подписания акта приёмки.',
    details:[pos('legal_advance_usd','Сумма аванса, USD'),pos('legal_balance_usd','Остаток, USD'),...periodFields('legal_payment_balance','Срок окончательного платежа')]
   }:undefined;
   set('payment_method','Каким способом производится оплата?',[
    ['Наличными','При допустимом расчёте наличными в рублях Исполнитель подтверждает получение платежа документом, где указаны сумма и дата.'],
    ['Перевод на банковскую карту','Оплата производится перечислением рублей на карту Исполнителя; платёжное подтверждение сохраняется Заказчиком.'],
    ['Платёжным поручением','Заказчик направляет рублёвый платёж на банковский счёт Исполнителя посредством платёжного поручения.'],
    ['По выставленному счёту','Заказчик перечисляет рубли на счёт Исполнителя на основании выставленного им счёта.'],
    ['Перевод на банковский счёт','Заказчик перечисляет рубли на банковский счёт по реквизитам Исполнителя.'],
    ['Способ выбирает заказчик','Заказчик выбирает допустимый расчёт наличными с подтверждением либо безналичный платёж по реквизитам Исполнителя.'],
    ['Способ выбирает исполнитель','Исполнитель сообщает Заказчику допустимый способ оплаты: наличные с подтверждением либо перечисление на банковский счёт.']
   ],'Определите способ передачи денег и документ, подтверждающий расчёт. Доступные способы должны соответствовать статусу участников.',true);
   function legalDelay(id:string,name:string,who:string,breach:string,reverse=false){
    const base='Если '+who+' допустил просрочку '+breach+' более чем на '+period(id+'_grace')+', ';
    const grace=periodFields(id+'_grace','Просрочка, после которой применяется санкция');
    const fine:Variant=['Фиксированный штраф',base+'при наличии оснований ответственности уплачивается штраф '+f(id+'_fine')+' руб.'+law,[...grace,pos(id+'_fine','Размер штрафа, ₽')]];
    const daily:Variant=['Пени за каждый день просрочки',base+'при наличии оснований ответственности начисляются пени по ставке '+f(id+'_percent')+'% от согласованной цены услуг за каждый день просрочки, в пределах '+f(id+'_cap')+'% этой цены.'+law,[...grace,amount(id+'_percent','Размер пени за день, %',100),amount(id+'_cap','Максимальный размер пени, %',100)]];
    set(id,name,[['Отдельное условие не включается',''],...(reverse?[daily,fine]:[fine,daily])],'Согласуйте последствия нарушения срока, период допустимой задержки и количественные параметры санкции. Обязательная ответственность сохраняется.');
   }
   legalDelay('final_delay_performer','Ответственность исполнителя за нарушение срока оказания услуг','Исполнитель','оказания услуг');
   const repeat='Исполнитель устраняет недостатки повторным безвозмездным оказанием услуг в согласованный договором срок, исчисляемый со дня получения обоснованного требования Заказчика.';
   set('final_quality_remedy','Что должен сделать исполнитель при недостатках услуг?',[
    ['Отдельное условие не включается',''],
    ['Устранить недостатки','Исполнитель исправляет выявленные недостатки в течение '+period('legal_fix')+' после получения обоснованного требования Заказчика.'+law,periodFields('legal_fix','Срок устранения недостатков')],
    ['Повторно оказать услуги',repeat+law],
    ['Вернуть оплату','При наличии оснований для возврата Исполнитель возвращает полученную за услуги оплату в течение '+period('legal_refund')+' после получения обоснованного требования.'+law,periodFields('legal_refund','Срок возврата оплаты')],
    ['Способ восстановления выбирает заказчик','Заказчик сообщает выбранный способ устранения недостатков в течение '+period('legal_remedy_select')+' после их обнаружения.\nИсполнитель исправляет недостатки в течение '+period('legal_fix')+' после получения требования, если выбран этот способ.\n'+repeat+'\nПри выборе возврата оплаты Исполнитель перечисляет причитающуюся сумму в течение '+period('legal_refund')+' после получения требования.'+law,[...periodFields('legal_remedy_select','Срок выбора способа'),...periodFields('legal_fix','Срок исправления'),...periodFields('legal_refund','Срок возврата')]]
   ],'Уточните способ восстановления нарушенного права и срок его выполнения. Выбранный пункт не исключает предусмотренные законом требования заказчика.');
   legalDelay('final_delay_customer','Ответственность заказчика за задержку оплаты','Заказчик','оплаты услуг',true);
   set('contract_force','Как описать обстоятельства непреодолимой силы?',[
    ['Общая оговорка','Сторона освобождается от ответственности в той мере, в какой нарушение вызвано чрезвычайными и непредотвратимыми при данных условиях обстоятельствами. После прекращения препятствия исполнение возобновляется, если это возможно.'],
    ['Отдельное условие не включается',''],
    ['Перечислить конкретные обстоятельства','Стороны учитывают следующие обстоятельства, если они отвечают признакам непреодолимой силы и препятствуют исполнению: '+f('legal_force_events')+'.\nСторона возобновляет исполнение после прекращения препятствия, если исполнение остаётся возможным.',[text('legal_force_events','Перечень обстоятельств')]]
   ],'Можно оставить общую оговорку, перечислить характерные препятствия или не включать специальный пункт. Не каждое перечисленное событие автоматически освобождает от ответственности.');
   set('contract_end','Какие основания одностороннего отказа от договора указать?',[
    ['Отдельное условие не включается',''],
    ['По предусмотренным законом основаниям','Отказ от договора и взаиморасчёты при его прекращении осуществляются в соответствии с применимым законодательством, включая статью 782 ГК РФ.'],
    ['Уточнить основания и сроки','Исполнитель вправе направить уведомление об отказе в допустимом законом порядке, если просрочка оплаты превышает '+period('legal_end_pay')+' или Заказчик не передаёт необходимую информацию в течение '+period('legal_end_info')+' после запроса.\nЗаказчик вправе заявить отказ, в том числе при просрочке услуг более '+period('legal_end_service')+'.\nДанные условия не ограничивают императивные права на отказ и не исключают предусмотренные законом взаиморасчёты, компенсацию расходов или убытков.',[...periodFields('legal_end_pay','Просрочка оплаты'),...periodFields('legal_end_info','Срок предоставления информации'),...periodFields('legal_end_service','Просрочка оказания услуг')]]
   ],'Выберите, следует ли описать порядок отказа отдельно и какие нарушения будут поводом для уведомления. Законные права сторон на отказ не ограничиваются.');
   const claimFields=periodFields('legal_claim','Срок рассмотрения претензии');
   const claim='Сторона направляет письменную претензию; срок для ответа составляет '+period('legal_claim')+' со дня получения. Если разногласие не урегулировано, ';
   set('disputes','Как определяется суд для разрешения спора?',[
    ['По установленным законом правилам',claim+'спор рассматривает компетентный суд по правилам применимого законодательства.',claimFields],
    ['Суд согласован сторонами',claim+'спор передаётся в '+f('legal_court_name')+' (адрес: '+f('legal_court_address')+'), если такое соглашение о подсудности допустимо законом.'+law,[...claimFields,field('legal_court_name','Наименование суда'),field('legal_court_address','Адрес суда')]]
   ],'Укажите срок ответа на претензию и правило определения компетентного суда. Договорная подсудность допустима только в границах закона.');
   const email='По запросу получателя оригиналы электронно направленных документов предоставляются в течение '+period('legal_originals')+'.';
   set('contract_notice','Как стороны передают документы, акты и претензии?',[
    ['Личное вручение','Документы передаются непосредственно получателю с подтверждением вручения.'],
    ['Почтовое отправление','Документы направляются по адресу из реквизитов почтой с доступным подтверждением доставки.'],
    ['Курьерская доставка','Документы доставляются курьером со сведениями, подтверждающими вручение получателю.'],
    ['По электронной почте','Документы и сообщения направляются на электронные адреса сторон, указанные в реквизитах. '+email,periodFields('legal_originals','Срок предоставления оригиналов')],
    ['Любой из перечисленных способов','Документы могут вручаться лично, доставляться почтой или курьером либо направляться на согласованные электронные адреса. '+email,periodFields('legal_originals','Срок предоставления оригиналов')]
   ],'Согласуйте канал юридически значимых сообщений и способ подтверждения получения; при электронном обмене уточните срок выдачи оригиналов.',true);
   set('final_validity','Как долго действует договор?',[
    ['До исполнения всех обязательств','Договор вступает в силу после его подписания сторонами и действует вплоть до исполнения всех предусмотренных обязательств.'],
    ['До установленной даты','Договор вступает в силу при подписании и действует по '+f('legal_valid_until')+' включительно.',[FDate('legal_valid_until','Дата окончания действия')]],
    ['В течение согласованного периода','Договор действует с '+f('legal_valid_from')+' по '+f('legal_valid_to')+' включительно.',[FDate('legal_valid_from','Начало действия'),FDate('legal_valid_to','Окончание действия')]]
   ],'Определите предел действия договора. Он не должен противоречить согласованному сроку услуг и обязанности завершить расчёты.');
   // Replace generic fixed fields, which duplicated the selected subject.
   // Their data is still stored in old drafts and can be restored explicitly.
   const older=m.fields.filter(x=>['subject','case_materials','result'].includes(x.id));
   set('legal_scope_details','Дополнить поручение материалами и результатом?',[
    ['Уточнить задание','Дополнительное описание поручения: '+f('subject')+'. Передаваемые материалы: '+f('case_materials')+'. Согласованный результат: '+f('result')+'.',older]
   ],'При необходимости уточните исходные материалы и результат исполнения. Это дополнение не заменяет выбранный вид юридических услуг.',true);
   const fixed=[field('legal_place','Адрес или населённый пункт оказания услуг'),...periodFields('legal_accept','Срок подписания акта'),...periodFields('legal_silence','Срок для возражений')];
   m.fields=[...fixed,...m.fields.filter(x=>x.id==='extra')];
   const route=[
    {title:'Предмет договора',text:[
     'Исполнитель обязуется выполнить указанное ниже юридическое поручение, а Заказчик — принять и оплатить услуги.',
     q('opening_legal_task'),q('opening_legal_credentials'),q('legal_authority'),q('third'),
     'Согласованное место оказания услуг: '+f('legal_place')+'.',q('term')].join('\n')},
    {title:'Стоимость услуг и расчёты',text:[q('price_calculation'),q('payment'),q('payment_method')].join('\n')},
    {title:'Сдача и приёмка услуг',text:[
     'После завершения поручения Исполнитель передаёт Заказчику на подпись два экземпляра акта оказанных услуг по форме, приложенной к договору.',
     'В течение '+period('legal_accept')+' с получения акта Заказчик возвращает Исполнителю один подписанный экземпляр или направляет мотивированные письменные замечания к результату.',
     'Подписанный сторонами акт подтверждает приёмку оказанных услуг.',
     'Если в течение '+period('legal_silence')+' со дня получения акта Заказчик не вернул его и не направил мотивированные замечания, услуги считаются принятыми в той мере, в какой это допускается законом; обязательные права при недостатках сохраняются.'
    ].join('\n')},
    {title:'Ответственность сторон',text:['За нарушение обязательств стороны отвечают по условиям договора и применимому законодательству.',q('final_delay_performer'),q('final_quality_remedy'),q('final_delay_customer')].join('\n')},
    {title:'Непреодолимая сила',text:q('contract_force')},
    {title:'Отказ от договора',text:q('contract_end')},
    {title:'Урегулирование споров',text:q('disputes')},
    {title:'Заключительные положения',text:[q('contract_notice'),q('final_validity'),'Договор составляется в двух экземплярах на русском языке; каждый участник получает один экземпляр.'].join('\n')},
    {title:'Приложения к договору',text:'Приложение: форма акта сдачи и приёмки юридических услуг.'},
   ];
   const mainIds=new Set(route.flatMap(s=>Array.from(s.text.matchAll(/\[\[choice:([\w-]+)\]\]/g),x=>x[1])));
   const others=m.choices.filter(c=>!mainIds.has(c.id));
   const additional=new Set(['legal_scope_details','final_fee_confidential','final_fee_expenses','final_result_warranty','tax','specific_condition']);
   for(const c of others){c.advanced=true;if(!additional.has(c.id))c.legacyOnly=true;if(c.id==='legal_scope_details'){c.omit=true;c.primaryOmit=true;}}
   m.sections=[...route,{title:'Дополнительные условия',text:[...others.map(c=>q(c.id)),f('extra')].join('\n')}];
   const order=Array.from(m.sections.map(s=>s.text).join('\n').matchAll(/\[\[choice:([\w-]+)\]\]/g),x=>x[1]);
   m.choices.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
  }
  if(t.slug==='prokat'){
   first('final_rent_ownership',[
    ['opening_rental_asset','Что именно предоставляется напрокат?',[
     ...['Спортивный инвентарь','Одежда','Музыкальный инструмент','Транспортное средство','Оборудование','Бытовой прибор','Другое движимое имущество'].map(label=>simple(label,'В прокат предоставляется согласованное имущество категории «'+label.toLowerCase()+'».'))
    ],'Выберите категорию движимого имущества и укажите его индивидуальные признаки, состояние и комплектацию.'],
    ['opening_rental_title','Нужно ли отразить основание прав на вещь?',[
     simple('Не указывать отдельный документ','Отдельное указание реквизитов правоустанавливающего документа сторонами не согласовано.'),
     D('Указать документ','opening_rental_title_doc','Наименование, дата и номер документа','Право предоставлять вещь подтверждается следующим документом:')
    ],'Согласуйте, какой документ подтверждает полномочия лица, предоставляющего имущество.']
   ]);
   advanced('final_rent_ownership');
  }
  if(t.slug==='arenda-parkinga'){
   first('final_rent_ownership',[
    ['opening_parking_type','Как устроено парковочное место?',[
     simple('Под крышей','В пользование передаётся крытое парковочное место.'),
     simple('На открытой площадке','В пользование передаётся открытое парковочное место.')
    ],'Укажите фактическое устройство парковочного места, чтобы условия пользования соответствовали объекту и его расположению.'],
    ['opening_parking_limits','Есть ли ограничения для транспорта?',[
     D('По виду транспорта','opening_parking_vehicle','Допустимые виды транспорта','Пользование местом ограничено следующими видами транспорта:'),
     D('По размеру','opening_parking_size','Предельные габариты и масса','Для размещения транспорта согласованы следующие габаритные ограничения:'),
     D('По виду и размерам','opening_parking_both','Виды, размеры и масса','Размещать транспорт можно при соответствии следующим требованиям:'),
     simple('Дополнительных ограничений нет','Дополнительные договорные ограничения по виду и габаритам не устанавливаются; обязательные правила эксплуатации сохраняются.')
    ],'Ограничения должны соответствовать фактическим параметрам места и правилам эксплуатации.']
   ]);
  }
  if(t.slug==='subarenda-pomeshcheniya')advanced('final_rent_ownership');
  if(t.slug==='arenda-zemelnogo-uchastka'){
   first('final_rent_ownership',[
    ['opening_land_scope','Что передаётся вместе с участком?',[
     simple('Только участок','В аренду передаётся только описанный земельный участок, без предоставления самостоятельного права пользования строениями.'),
     D('Участок и жилой дом','opening_land_home','Сведения о доме и основаниях предоставления','В состав предоставляемых объектов также входит жилой дом:'),
     D('Участок и другое строение','opening_land_building','Наименование, признаки и права на строение','В состав предоставляемых объектов дополнительно входит следующее строение:')
    ],'Разграничьте участок и расположенные на нём объекты, указав их признаки и права на них.']
   ]);
  }
  if(t.slug==='naym-zhilya'){
   first('final_rent_ownership',[
    ['opening_housing_kind','Какой жилой объект предоставляется?',[
     ...['Квартира','Комната','Жилой дом','Иное жилое помещение'].map(label=>simple(label,'Предмет пользования относится к виду «'+label.toLowerCase()+'».'))
    ],'Категория определяет, какие сведения об объекте требуется указать.']
   ]);
  }
  if(t.slug==='arenda-oborudovaniya'){
   first('final_rent_ownership',[
    ['opening_equipment_format','Где зафиксированы характеристики оборудования?',[
     simple('Непосредственно в договоре','Индивидуальные характеристики оборудования указываются в описании предмета договора.'),
     ['В перечне позиций','Дополнительно согласована следующая таблица оборудования: '+f('opening_equipment_rows')+'.',[tableField('opening_equipment_rows','Оборудование',[{label:'Наименование'},{label:'Идентификатор'},{label:'Количество'}])]]
    ],'Выберите способ фиксации состава оборудования; каждая позиция должна быть индивидуально определена.']
   ]);
   specialize('opening_equipment_period','Какой формат пользования оборудованием согласован?',[
    D('Почасовой','opening_equipment_hours','Порядок учёта часов, дата и время','Время предоставления оборудования учитывается по часам:'),
    D('Посуточный','opening_equipment_days','Порядок учёта суток','Время предоставления оборудования учитывается посуточно:'),
    D('На длительный срок','opening_equipment_long','Период пользования и условия','Оборудование предоставляется на длительный период:')
   ],'Определите формат учёта времени, не подменяя им точные даты и стоимость.');
   reorder('final_rent_ownership','opening_equipment_period');
  }
  if(t.slug==='trudovoy'){
   first('final_job_duties',[
    ['opening_job_position','Как определяется должность работника?',[
     D('По штатному расписанию','opening_job_staff','Должность и подразделение','Должность работника определяется штатным расписанием:'),
     D('Без штатного расписания','opening_job_direct','Должность или трудовая функция','Трудовая функция работника определена следующим образом:')
    ],'Укажите трудовую функцию с учётом требований к наименованию должности, если они применимы.']
   ]);
  }
  if(t.slug==='nda'){
   reorder('nda_direction','final_nda_basis',true);
   reorder('catalog_nda_categories','nda_direction');
   advanced('nda_direction');
  }
  if(t.slug==='agentskiy-dogovor'){
   specialize('opening_agent_instructions','Как принципал передаёт указания?',[
    simple('В тексте договора','Исходные указания принципала определяются настоящим договором.'),
    D('Устно с письменным подтверждением','opening_agent_oral','Срок и способ подтверждения','Устные указания подтверждаются письменно следующим образом:'),
    D('Письменные задания или электронный обмен','opening_agent_written','Форма, каналы и порядок согласования','Поручения и согласования передаются в следующей документированной форме:')
   ],'Укажите способ передачи поручений и подтверждения их содержания, включая порядок согласования изменений.');
   reorder('agency_name','final_agency_frequency',true);
   reorder('final_agency_frequency','opening_agent_instructions');
  }
  if(t.slug==='dogovor-porucheniya'){
   reorder('catalog_mandate_authority','final_agency_frequency',true);
   advanced('agency_name');
   specialize('opening_mandate_area','Определяется ли территория поручения?',[
    simple('Без отдельной территории','Территория исполнения отдельно не ограничена договором; обязательные требования сохраняются.'),
    D('Согласовать территорию','opening_mandate_area_terms','Места, объекты и пределы поручения','Поверенный исполняет поручение на следующей согласованной территории:')
   ],'Уточните территориальные пределы поручения, если это необходимо для его исполнения.');
   reorder('catalog_mandate_authority','opening_mandate_area');
  }
  if(t.slug==='dogovor-komissii'){
   first('agency_name',[
    ['opening_commission_subject','Какие действия по реализации поручены комиссионеру?',[
     ...['Сделка с недвижимостью','Реализация транспорта','Реализация товарных партий','Продажа отдельной вещи','Продажа авторских изделий','Продажа потребительских товаров'].map(label=>simple(label,'Согласованная категория поручения комиссионеру: '+label.toLowerCase()+'.'))
    ],'Конкретное имущество, существенные условия сделок и пределы поручения указываются отдельно.'],
    ['opening_commission_channel','По каким каналам допускается реализация?',[
     D('Торговая точка','opening_commission_shop','Место и условия реализации','Комиссионер вправе реализовывать имущество в согласованной торговой точке:'),
     D('Собственный интернет-магазин','opening_commission_web','Сайт и условия','Реализация допускается через следующий интернет-магазин:'),
     D('Электронная торговая площадка','opening_commission_market','Площадка и правила','Реализация осуществляется через согласованные электронные площадки:'),
     simple('Без отдельного ограничения места','Договор не устанавливает самостоятельного ограничения канала реализации.')
    ],'Определите допустимые каналы продажи. Их правила не отменяют условия договора комиссии.']
   ]);
   advanced('agency_name','review_commission_exclusive','review_commission_territory');
  }
  if(t.slug==='raspiska-dolga'){
   specialize('opening_receipt_basis','На каком основании переданы деньги?',[
    simple('Устная договорённость','Получение денежной суммы связано с устной договорённостью сторон.'),
    D('Договор','opening_receipt_contract','Название, номер и дата','Денежные средства получены в связи с договором:'),
    D('Иной подтверждающий документ','opening_receipt_document','Название и реквизиты','Основанием денежной передачи является документ:')
   ],'Укажите действительное основание получения средств, чтобы расписка подтверждала именно согласованную передачу.',{omit:true});
   reorder('receipt_purpose','opening_receipt_basis');
  }
  if(t.slug==='okazanie-uslug'){
   main('service_frequency',['Разовая услуга','Регулярное обслуживание','Несколько этапов','Отдельные заявки'],{primaryCustom:false});
   const start=get('service_start')!;
   variants('service_start',[
    ['Даты начала и завершения','Исполнение начинается '+f('service_start_date')+' и завершается '+f('service_end_date')+'.',[FDate('service_start_date','Дата начала'),FDate('service_end_date','Дата завершения')]],
    simple('В течение действия договора','Услуги оказываются в пределах срока действия договора в согласованном объёме.'),
    D('По этапам услуг','opening_service_stage_schedule','Этапы, сроки и результаты','Периоды оказания отдельных этапов услуг согласованы следующим образом:')
   ]);
   title('service_start','Как устанавливается период оказания услуг?');
   main('service_start',['По согласованному решению сторон','Даты начала и завершения','С даты подписания','После аванса','После полной оплаты','В течение действия договора','По этапам услуг'],{primaryCustom:true});
   const end=get('service_end')!;
   const prior=end.when;
   end.when=(a,v)=>(!prior||prior(a,v))&&!!a.service_start&&!['Даты начала и завершения','В течение действия договора','По этапам услуг'].includes(a.service_start);
   main('service_payment_method',['По выставленному счёту','Банковским переводом','СБП','Наличными','Наличные или перевод по выбору заказчика','На банковскую карту','Наличные или перевод по выбору исполнителя'],{omit:true,omitFirst:true});
   main('payment',['После исполнения','Полностью заранее','Частичный аванс','В момент оказания','Приёмка результата','По ежемесячному графику','Абонентская оплата','По этапам или периодам','На установленную дату','Не устанавливать отдельный срок'],{omit:true,omitFirst:true});
   // Keep taxation available as a separate supplementary condition, but place
   // expenses immediately after payment in the ordinary questionnaire.
   reorder('service_payment_method','final_service_expenses');
   advanced('service_tax');
  }
  if(t.slug==='partnerstvo'){
   // Separate representation, territorial, financial and voting decisions.
   reorder('semantic_coop_goal','final_coop_contributions');
   reorder('final_coop_contributions','coop_decisions');
   reorder('coop_decisions','final_coop_authority');
   reorder('final_coop_authority','final_coop_territory');
   reorder('final_coop_territory','coop_profit');
   reorder('coop_profit','final_coop_cost_limit');
   reorder('final_coop_cost_limit','final_coop_marketing');
   reorder('final_coop_marketing','final_coop_admin');
   reorder('final_coop_admin','final_coop_distribution');
   expandPrimary('coop_decisions',[
    D('Функции распределены между двумя участниками','opening_coop_roles_two','Функции и пределы полномочий каждого','Функциональные обязанности двух участников согласованы следующим образом:'),
    D('Функции распределены между тремя участниками','opening_coop_roles_three','Функции и пределы полномочий трёх участников','Функциональные обязанности трёх участников согласованы следующим образом:'),
    simple('Каждый в пределах общих полномочий','В допустимых законом пределах каждый участник вправе вести согласованные общие дела; предусмотренные законом согласования сохраняются.')
   ]);
   main('coop_decisions',['Функции распределены между двумя участниками','Функции распределены между тремя участниками','Уполномоченный участник','Каждый в пределах общих полномочий']);
   specialize('opening_coop_governance','Как утверждаются общие решения?',[
    D('Коллегиальный орган','opening_coop_board','Состав, компетенция и правила голосования','Общие решения утверждаются коллегиальным органом согласно следующим правилам:'),
    D('Единогласие по ключевым вопросам','opening_coop_vote','Ключевые вопросы и порядок оформления','Следующие ключевые решения требуют единогласия:')
   ],'Уточните порядок принятия решений отдельно от полномочий по исполнению.');
   reorder('final_coop_distribution','opening_coop_governance');
  }
  // Present the extra supply-list choice only on demand. A specific table
  // selection still reveals it; old answers remain active.
  if(['dogovor-postavki','postavka'].includes(t.slug)){
   const list=get('supply_list')!;
   list.standardWhen=a=>a.supply_goods_kind==='Ассортимент в спецификации';
  }

  if(t.slug==='mena'){
   for(const side of [1,2]){
    specialize('exchange_object_'+side,'Какого вида имущество передаёт сторона '+side+'?',[
     ['Автомобиль','В отношении стороны '+side+' предметом передачи является указанный автомобиль.'],
     ['Мотоцикл или другой транспорт','В отношении стороны '+side+' предметом передачи является указанный мотоцикл или другое транспортное средство.'],
     ['Машина или оборудование','Сторона '+side+' передаёт указанное оборудование или технику.'],
     ['Животное','Сторона '+side+' передаёт указанное животное с соблюдением требований законодательства.'],
     ['Другая движимая вещь','Сторона '+side+' передаёт иное описанное движимое имущество.']
    ],'Выберите вид имущества, которое отдаёт эта сторона, и приведите индивидуальные признаки, документы и иные сведения в его описании.',{custom:false});
   }
   specialize('difference','Согласована ли равноценность обмена?',[
    ['Без доплаты','Стороны признают обмениваемое имущество равноценным; денежная доплата не предусмотрена.'],
    ['Доплату вносит первая сторона','Первая сторона доплачивает второй '+f('exchange_diff1')+' руб. Срок платежа: '+f('exchange_due1')+'.',[money('exchange_diff1','Доплата первой стороны, ₽'),FDate('exchange_due1','Срок оплаты')]],
    ['Доплату вносит вторая сторона','Вторая сторона доплачивает первой '+f('exchange_diff2')+' руб. Срок платежа: '+f('exchange_due2')+'.',[money('exchange_diff2','Доплата второй стороны, ₽'),FDate('exchange_due2','Срок оплаты')]]
   ],'Если стороны считают имущество неравноценным, укажите конкретного плательщика, сумму доплаты и срок её внесения.',{custom:false});
   specialize('transfer','Когда передаются вещи по договору мены?',[
    ['Одновременная передача по акту','Обе стороны передают имущество одновременно по согласованному акту в дату '+f('exchange_same_date')+'.',[FDate('exchange_same_date','Дата одновременной передачи')]],
    ['Раздельные даты передачи','Первая сторона передаёт имущество до '+f('exchange_first_date')+', вторая — до '+f('exchange_second_date')+'.',[FDate('exchange_first_date','Дата первой передачи'),FDate('exchange_second_date','Дата второй передачи')]]
   ],'Раздельная передача и обмен в один день имеют разные последствия для исполнения и момента возникновения права собственности.');
   specialize('transfer_docs','Передаются ли относящиеся к вещам документы?',[
    D('Передаются вместе с имуществом','exchange_documents','Документы и принадлежности каждого объекта','Одновременно с вещами стороны передают следующие документы и принадлежности:')
   ],'Укажите документы сопутствующие каждой вещи, например регистрационные сведения, инструкции и иные необходимые принадлежности.',{omit:true,custom:false});
   specialize('final_property_title','Когда возникает право собственности на полученное имущество?',[
    ['После выполнения передачи обеими сторонами','Если законом не предусмотрено иное, право собственности на обмениваемые вещи переходит после исполнения обеими сторонами обязательств по передаче.'],
    ['При передаче каждой вещи','Если это допустимо законом, право собственности на соответствующую вещь переходит при её фактической передаче приобретателю.']
   ],'Момент возникновения права на каждую вещь можно согласовать отдельно с учётом обязательных требований закона и фактической передачи.',{custom:false});
   specialize('final_exchange_condition','Состояние передаваемых вещей',[
    ['Осмотрены, явных замечаний нет','Стороны осмотрели описанное имущество; по результатам обычного осмотра явные замечания не заявлены. Это не исключает предусмотренные законом требования по скрытым недостаткам.'],
    D('Известные недостатки перечислены','exchange_defects_known','Недостатки и состояние каждой вещи','Стороны раскрыли и согласовали следующие сведения о состоянии имущества:')
   ],'Зафиксируйте фактическое состояние обеих вещей и известные недостатки. Осмотр не лишает участников обязательных прав при скрытых дефектах.');
   specialize('exchange_hidden_defects','Что предусмотрено при обнаружении скрытого недостатка?',[
    ['Денежное возмещение','При наличии предусмотренных законом оснований виновная сторона возмещает согласованные или установленные убытки, связанные с недостатком.'],
    ['Устранение за счёт передавшего','При наличии предусмотренного законом основания сторона, передавшая вещь, организует устранение недостатка либо возмещает обоснованные расходы на него.'],
    ['Возврат при существенном недостатке','При существенном недостатке заинтересованная сторона вправе заявить применимые по закону требования о прекращении договора и возврате исполненного.']
   ],'Выберите договорную процедуру защиты при скрытых дефектах с учётом предусмотренных законом требований к качеству имущества.',{omit:true,custom:false});
   specialize('final_exchange_third_rights','Есть ли обременения или права других лиц?',[
    ['Не известны, стороны заверяют','Стороны заверяют, что не имеют сведений о нераскрытых ограничениях, правах третьих лиц или обременениях, препятствующих согласованной передаче.'],
    D('Раскрыты в перечне','exchange_encumbrance_list','Ограничения для каждой вещи','Стороны раскрыли следующие обременения и права третьих лиц:')
   ],'Раскройте известные залоги, ограничения и права третьих лиц в отношении обоих объектов. При необходимости проверьте регистрационные сведения.',{omit:true,custom:false});
   specialize('penalty','Последствия задержки передачи имущества',[
    D('Пени за день просрочки','exchange_delay_rate','Размер, база и предел начисления','При наличии оснований ответственности за просрочку передачи начисляется согласованная неустойка:'),
    D('Неустойка и возможное прекращение','exchange_delay_exit','Размер, срок просрочки и основания отказа','При просрочке передачи применяется договорная неустойка и допускается прекращение договора в предусмотренных законом случаях:')
   ],'Разграничьте договорную неустойку за нарушение срока передачи и законные основания прекращения сделки.',{omit:true});
   specialize('exchange_eviction','Если полученное имущество изъято третьим лицом',[
    ['Возврат переданного и убытки','При изъятии имущества третьим лицом по обстоятельствам, возникшим до исполнения, заинтересованная сторона может требовать возврата переданного имущества и возмещения убытков при наличии предусмотренных законом оснований.'],
    ['Стоимость полученного и убытки','Если возврат в натуре невозможен и существуют законные основания, стороны производят денежное возмещение стоимости имущества и подлежащих возмещению убытков.']
   ],'Согласуйте последствия изъятия вещи по ранее возникшим правам третьих лиц, не ограничивая обязательные средства защиты по закону.',{omit:true,custom:false});
   specialize('final_property_expenses','Распределение расходов по оформлению обмена',[
    ['Каждый оплачивает свои расходы','Каждая сторона несёт собственные расходы на согласованную передачу и оформление.'],
    ['Поровну между сторонами','Согласованные общие расходы на оформление распределяются поровну между сторонами.']
   ],'Уточните распределение расходов на оформление, документы и передачу, отдельно от возможной доплаты за неравноценное имущество.');
   // Asset-specific branches keep the two participants entirely independent.
   for(const side of [1,2] as const){
    const prefix='exchange_'+side+'_', object='exchange_object_'+side;
    const transport=(a:Answers)=>['Автомобиль','Мотоцикл или другой транспорт'].includes(a[object]);
    const animal=(a:Answers)=>a[object]==='Животное';
    const equipment=(a:Answers)=>a[object]==='Машина или оборудование';
    const val=money(prefix+'value','Оценка имущества стороны '+side+', ₽');
    const thing=get(object)!;
    for(const label of thing.primaryOptions||thing.options){
     const i=thing.options.indexOf(label);
     const common=[val];
     const attrs:Field[]=label==='Автомобиль'||label==='Мотоцикл или другой транспорт'?
      [field(prefix+'make','Марка и модель'),field(prefix+'vin','VIN или иной идентификатор'),field(prefix+'reg_doc','Документ и регистрационные сведения')]:
      label==='Машина или оборудование'?[field(prefix+'serial','Модель и серийный номер')]:
      label==='Животное'?[field(prefix+'animal','Вид, порода, кличка и индивидуальные признаки')]:[text(prefix+'other','Индивидуальные признаки вещи')];
     thing.texts[i]+=' Согласованная оценка: '+f(val.id)+' руб. Идентифицирующие сведения: '+attrs.map(x=>f(x.id)).join('; ')+'.';
     thing.details={...thing.details,[label]:[...(thing.details?.[label]||[]),...common,...attrs]};
    }
    specialize(prefix+'vehicle_kit','Комплектность транспорта стороны '+side,[
     ['Передаётся со всеми согласованными принадлежностями','Транспорт стороны '+side+' передаётся в согласованной комплектности вместе с имеющимися ключами, обязательными документами и принадлежностями.'],
     D('Указать комплект и документы',prefix+'kit_terms','Ключи, документы, принадлежности и исключения','Комплектность транспорта стороны '+side+' согласована следующим образом:')
    ],'Укажите передаваемые документы и принадлежности конкретного транспортного средства.',{omit:true,custom:false});
    restrict(prefix+'vehicle_kit',transport);
    specialize(prefix+'registration','Как оформляется смена владельца транспорта стороны '+side+'?',[
     ['По установленным правилам','Получатель транспорта стороны '+side+' выполняет применимые регистрационные действия в предусмотренные сроки.'],
     D('С отдельной договорённостью',prefix+'registration_terms','Сроки, документы и содействие','Стороны согласовали следующий порядок содействия при регистрационных действиях:')
    ],'Выберите порядок регистрационных действий после передачи транспорта; публичные требования сохраняются.',{omit:true,custom:false});
    restrict(prefix+'registration',transport);
    specialize(prefix+'warranty','Есть ли гарантия на оборудование стороны '+side+'?',[
     ['Отдельная гарантия отсутствует','Дополнительная договорная гарантия на оборудование стороны '+side+' не устанавливается; обязательные права сторон сохраняются.'],
     D('Согласованная гарантия',prefix+'warranty_terms','Срок, документ и покрываемые недостатки','Гарантийные условия для оборудования стороны '+side+':')
    ],'Уточните передаваемые гарантийные документы и согласованные условия, если они применимы к конкретному оборудованию.',{custom:false});
    restrict(prefix+'warranty',equipment);
    specialize(prefix+'animal_docs','Документы на животное стороны '+side,[
     D('Ветеринарный документ',prefix+'vet_pass','Номер и сведения документа','Животное стороны '+side+' передаётся с ветеринарными документами:'),
     D('Ветеринарные документы и родословная',prefix+'vet_pedigree','Реквизиты паспорта и родословной','Вместе с животным стороны '+side+' передаются ветеринарные документы и сведения о происхождении:')
    ],'Отразите сведения о ветеринарных документах, происхождении и индивидуальных признаках животного.',{omit:true});
    restrict(prefix+'animal_docs',animal);
    specialize(prefix+'marital','Уточнить семейное положение передающей стороны '+side+'?',[
     ['Имущество не является общим','Сторона '+side+' заверяет, что передаваемое ею имущество не находится в общей собственности супругов.'],
     D('Согласие супруга подтверждено',prefix+'spouse_terms','Сведения о согласии и документе','Сторона '+side+' подтверждает согласие супруга на обмен на следующих условиях:'),
     D('Иной режим собственности',prefix+'spouse_basis','Режим имущества и основание','Сторона '+side+' указывает следующий режим прав на передаваемое имущество:')
    ],'Отразите применимые сведения о режиме имущества супругов, не заменяя проверку необходимых согласий и документов.',{omit:true,custom:false});
    restrict(prefix+'marital',(_a,v)=>['Физическое лицо','Индивидуальный предприниматель'].includes(v?.['status'+side]||''));
    specialize(prefix+'tax','Как отражается НДС в оценке вещи стороны '+side+'?',[
     ['Налог отдельно не предъявляется','Сторона '+side+' не предъявляет НДС другой стороне по данной вещи.'],
     D('Основание неприменения налога',prefix+'tax_basis','Применимое основание','Сторона '+side+' указывает следующее основание неприменения налога:'),
     ['Налог включён в оценку','В оценку вещи стороны '+side+' включён НДС по применимой ставке '+f(prefix+'tax_rate')+'%, сумма '+f(prefix+'tax_sum')+' руб.',[amount(prefix+'tax_rate','Ставка, %',100),money(prefix+'tax_sum','НДС, ₽')]]
    ],'Стороны учитывают применимый налоговый статус отдельно для каждой передаваемой вещи.',{omit:true,custom:false});
    restrict(prefix+'tax',(_a,v)=>['Юридическое лицо','Индивидуальный предприниматель'].includes(v?.['status'+side]||''));
   }
   const hasDifference=(a:Answers)=>['Доплату вносит первая сторона','Доплату вносит вторая сторона','С доплатой'].includes(a.difference);
   specialize('exchange_difference_timing','Когда должна быть внесена доплата?',[
    ['При подписании договора','Доплата вносится при подписании договора.'],
    ['При передаче имущества','Доплата перечисляется одновременно с согласованной передачей имущества.'],
    ['К согласованной дате','Доплата перечисляется не позднее '+f('exchange_difference_date')+'.',[FDate('exchange_difference_date','Дата доплаты')]]
   ],'Условие появляется только при неравноценном обмене. Согласуйте срок независимо от суммы доплаты.');
   restrict('exchange_difference_timing',hasDifference);
   specialize('exchange_difference_method','Каким способом вносится доплата?',[
    D('Безналичный перевод','exchange_difference_account','Реквизиты получателя','Денежная доплата перечисляется по согласованным банковским реквизитам:'),
    ['Наличными с подтверждением','Доплата передаётся наличными с письменным подтверждением получения, если такой расчёт допустим.']
   ],'Выберите допустимый способ платежа и зафиксируйте подтверждение исполнения.',{custom:false});
   restrict('exchange_difference_method',hasDifference);
   // Avoid contradictory terms: the date from the old draft is retained for
   // older answers but included only when the new date-based choice is active.
   for(const side of [1,2] as const){
    const label=side===1?'Доплату вносит первая сторона':'Доплату вносит вторая сторона';
    const c=get('difference')!,i=c.options.indexOf(label);
    c.texts[i]=(side===1?'Первая сторона доплачивает второй ':'Вторая сторона доплачивает первой ')+f('exchange_diff'+side)+' руб.';
    c.details={...c.details,[label]:[money('exchange_diff'+side,'Доплата стороны '+side+', ₽')]};
   }

   finishSpecial(steps(['Предмет обмена и равноценность','exchange_object_1 exchange_1_vehicle_kit exchange_1_registration exchange_1_warranty exchange_1_animal_docs exchange_1_marital exchange_1_tax exchange_object_2 exchange_2_vehicle_kit exchange_2_registration exchange_2_warranty exchange_2_animal_docs exchange_2_marital exchange_2_tax difference exchange_difference_timing exchange_difference_method'],['Передача, документы и переход права','transfer transfer_docs final_property_title'],['Качество, обременения и ответственность','final_exchange_condition exchange_hidden_defects final_exchange_third_rights penalty exchange_eviction'],['Расходы и оформление','final_property_expenses']),['property_identification','acceptance']);
  }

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
 if(['После частичной предоплаты','После полной предоплаты'].includes(term)&&['При приёмке услуг','После оказания услуг'].includes(payment))return 'Проверьте последовательность: начало услуг зависит от предварительной оплаты, а расчёт выбран после оказания услуг.';
 if(answers.storage_paid==='Безвозмездное'&&transfer==='После оплаты')return 'Проверьте условия хранения: выбран безвозмездный договор, но передача вещи привязана к оплате.';
 if((answers.price_calculation==='Безвозмездно'&&term==='После полной оплаты')||(answers.service_price_kind==='Безвозмездно'&&['После аванса','После полной оплаты'].includes(answers.service_start)))return 'Проверьте срок начала: выбран безвозмездный договор, но начало исполнения зависит от оплаты.';
 if(later&&requiresPayment)return 'Проверьте порядок расчётов: передача зависит от поступления оплаты, но оплата выбрана при передаче или после исполнения. Укажите согласованное событие, с которого начнётся исполнение.';
 if(simultaneous&&payment==='После исполнения')return 'Проверьте условия сделки: передача выбрана одновременно с расчётом, а оплата — после исполнения.';
 return '';
}
