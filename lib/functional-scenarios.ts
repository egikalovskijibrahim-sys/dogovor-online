import type {Field,Template} from './templates';
import type {ContractModel} from './contract-models';
import {fieldRef as f,choiceRef as q,type EditorChoice} from './service-editor';
import {tableField} from './document-tables';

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
 const sanction=(id:string,title:string,subject:string,extra:Partial<EditorChoice>={})=>choice(id,title,[
  detail('Пени за просрочку',id+'_rate','Ставка и база расчёта',subject+': неустойка за период просрочки рассчитывается по следующим параметрам:','textarea'),
  detail('Разовый штраф',id+'_sum','Сумма и основание',subject+': стороны согласовали размер и основание штрафа:','textarea')
 ],{omit:true,...extra});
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
  ['Личное вручение','Сообщения передаются уполномоченному получателю с фиксацией вручения.']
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
 m.sections=m.sections.filter(s=>s.text.trim());
 return m;
}
