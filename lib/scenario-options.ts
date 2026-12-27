import type {Field,Template} from './templates';
import {fieldRef as f,choiceRef as q,type EditorChoice} from './service-editor';
import type {ContractModel} from './contract-models';
import {tableField} from './document-tables';

type Branch=[string,string,Field[]?];
const input=(id:string,label:string,type:Field['type']='text'):Field=>({id,label,placeholder:label,type,required:true});
const ask=(id:string,title:string,branches:Branch[],config:Partial<EditorChoice>={}):EditorChoice=>({id,title,options:branches.map(b=>b[0]),texts:branches.map(b=>b[1]),details:Object.fromEntries(branches.map(b=>[b[0],b[2]||[]])),...config});
const when=(id:string,...options:string[])=>(answers:Record<string,string>)=>options.includes(answers[id]);
const commercial=(_a:Record<string,string>,v?:Record<string,string>)=>!!v&&['Юридическое лицо','Индивидуальный предприниматель'].includes(v.status1);
const text=(id:string,label:string)=>input(id,label,'textarea');
const money=(id:string,label:string)=>input(id,label);
const date=(id:string,label:string)=>input(id,label,'date');
const pair=(id:string,label:string,subject:string,first:string,second:string)=>ask(id,label,[[first,subject+': '+first.toLowerCase()+'.'],[second,subject+': '+second.toLowerCase()+'.']],{omit:true});
const table=(id:string,title:string,labels:string[],numeric:number[]=[],calculate?:{quantity:number;price:number})=>tableField(id,title,labels.map((label,i)=>({label,numeric:numeric.includes(i)})),calculate);
const schedule=(id:string,title:string)=>table(id,title,['Дата / срок','Сумма, ₽','Назначение'],[1]);
export function enhanceModel(t:Template,kind:string,base:ContractModel):ContractModel{
 const m:ContractModel={fields:base.fields.map(x=>({...x})),choices:base.choices.map(x=>({...x,options:[...x.options],texts:[...x.texts],details:{...x.details}})),sections:base.sections.map(x=>({...x}))};
 const replace=(id:string,next:EditorChoice)=>{const i=m.choices.findIndex(c=>c.id===id);if(i>=0)m.choices[i]={...next,id};};
 const add=(anchor:string,...items:EditorChoice[])=>{
  const index=m.sections.findIndex(s=>s.text.includes(q(anchor)));
  let section=m.sections[index];
  if(!section){section=m.sections.find(s=>s.title===anchor)||m.sections[m.sections.length-2]||m.sections[0];}
  const refs=items.filter(x=>!m.choices.some(old=>old.id===x.id));
  if(refs.length){section.text+='\n'+refs.map(x=>q(x.id)).join('\n');m.choices.push(...refs);}
 };
 const insertBefore=(anchor:string,item:EditorChoice)=>{
  const s=m.sections.find(s=>s.text.includes(q(anchor)));if(!s){add(anchor,item);return;}
  s.text=s.text.replace(q(anchor),q(item.id)+'\n'+q(anchor));m.choices.push(item);
 };
 const addVariants=(id:string,branches:Branch[])=>{const o=m.choices.find(c=>c.id===id);if(!o)return;for(const [label,body,fs] of branches){if(o.options.includes(label))continue;o.options.push(label);o.texts.push(body);o.details={...o.details,[label]:fs||[]};}};
 const vehicle=['vehicleSale','vehicleGift','vehicleRent'].includes(kind)||t.slug==='polzovanie-avtomobilem';
 const isService=['work','service','digital','education','cargo'].includes(kind);
 const isRent=['rent','housing','vehicleRent','freeUse','storage'].includes(kind);
 const isLoan=['loan','interestLoan','freeLoan'].includes(kind);
 const forms=['claim','act','receipt','authority','amendment','termination','installment','settlement'].includes(kind);
 // Payment and payment evidence are independent choices. These variants are
 // reusable only in contracts for which the original model has the question.
 addVariants('payment_method',[
  ['Перевод на карту','Денежные средства перечисляются по согласованным реквизитам карты.'],
  ['По счёту','Оплата выполняется по счёту, выставленному получателем средств.'],
  ['Выбор плательщика','Способ оплаты из допустимых вариантов определяет плательщик.']
 ]);
 addVariants('payment',[
  ['При подписании','Согласованная сумма уплачивается при подписании документа.'],
  ['В рассрочку','Сроки и размеры платежей приведены в графике: '+f('installment_rows')+'.',[schedule('installment_rows','График платежей')]]
 ]);
 if(vehicle){
  add('vehicle_encumbrance',ask('vehicle_title_basis','На каком основании транспорт принадлежит передающей стороне?',[
   ['По имеющимся документам','Основание владения подтверждается документами на транспорт.'],
   ['Указать документ','Правоустанавливающий документ: '+f('vehicle_basis')+'.',[input('vehicle_basis','Документ, номер и дата')]]
  ],{omit:true}),ask('vehicle_equipment','Как учесть ключи и дополнительное оборудование?',[
   ['По списку в документе','Вместе с транспортом предусмотрена передача: '+f('vehicle_equipment_list')+'.',[text('vehicle_equipment_list','Ключи, шины, оборудование и иные принадлежности')]],
   ['В акте передачи','Комплектность отражается сторонами в акте при фактической передаче.']
  ],{omit:true}));
 }
 if(kind==='vehicleSale'){
  // Information about transfer precedes price, while payment-related fields
  // remain linked to the relevant chosen condition.
  const from=m.sections.findIndex(s=>s.title==='Передача имущества'),to=m.sections.findIndex(s=>s.title==='Цена и расчёты');
  if(from>=0&&to>=0&&from>to)m.sections.splice(to,0,m.sections.splice(from,1)[0]);
  addVariants('transfer',[['После внесения аванса','Автомобиль передаётся в срок '+f('vehicle_advance_transfer')+' после согласованного аванса.',[input('vehicle_advance_transfer','Срок передачи после аванса')]]]);
  replace('acceptance',ask('acceptance','Как зафиксировать передачу автомобиля?',[
   ['По акту','Стороны подписывают отдельный акт, подтверждающий фактическую передачу автомобиля.'],
   ['По подробному акту','В акте отражаются место передачи '+f('vehicle_act_place')+', комплектность и замечания: '+f('vehicle_act_notes')+'.',[input('vehicle_act_place','Место передачи'),text('vehicle_act_notes','Комплектность и замечания')]],
   ['Самим договором','Если передача происходит при подписании, стороны отдельно подтверждают факт вручения автомобиля, ключей и предусмотренных документов.']
  ]));
  add('acceptance',ask('vehicle_risk','Как определить момент перехода риска?',[
   ['При фактической передаче','Момент фактической передачи фиксируется согласованным сторонами способом.'],
   ['Особое условие','Согласованное условие перехода риска: '+f('vehicle_risk_terms')+'.',[text('vehicle_risk_terms','Момент и условия перехода риска')]]
  ],{omit:true}));
  const vat=m.choices.find(x=>x.id==='tax');if(vat)vat.when=commercial;
  addVariants('payment_method',[
   ['Аккредитив','Расчёт выполняется через аккредитив со следующими параметрами: '+f('vehicle_lc')+'.',[text('vehicle_lc','Банк, сумма, срок и условия раскрытия')]],
   ['Нотариальный депозит','Согласованный порядок внесения и перечисления средств: '+f('vehicle_deposit')+'.',[text('vehicle_deposit','Условия внесения и перечисления средств')]]
  ]);
  add('payment_method',ask('vehicle_cash_receipt','Как подтвердить передачу наличных?',[
   ['Отдельная расписка','Получатель денежных средств выдаёт расписку о фактически полученной сумме.'],
   ['Отметка при передаче','Получение денег фиксируется отдельной подписанной отметкой при фактическом расчёте.']
  ],{when:when('payment_method','Наличными')}));
  add('payment',ask('vehicle_installment_security','Обеспечение исполнения при рассрочке',[
   ['Согласованный залог','Стороны отдельно согласуют оформление обеспечения и условия его прекращения: '+f('vehicle_security')+'.',[text('vehicle_security','Обеспечение и порядок прекращения')]],
   ['Отдельное обеспечение не согласовано','Иные условия обеспечения применяются в соответствии с договором и обязательными требованиями.']
  ],{when:when('payment','В рассрочку','По графику')}));
 }
 if(kind==='housing'){
  // Residents are a genuinely conditional field rather than a mandatory list.
  const residents=m.fields.find(x=>x.id==='occupants');
  if(residents){m.fields=m.fields.filter(x=>x.id!=='occupants');const s=m.sections.find(x=>x.text.includes(f('occupants')));if(s){s.text=s.text.split('\n').filter(l=>!l.includes(f('occupants'))).join('\n')+'\n'+q('housing_residents');m.choices.push(ask('housing_residents','Кто может проживать в помещении?',[
   ['Только наниматель','Помещение предназначено для проживания нанимателя.'],
   ['Наниматель и перечисленные лица','Совместно с нанимателем могут проживать следующие лица: '+f('occupants')+'.',[{...residents,required:true}]],
   ['Иные лица по согласованию','Проживание иных лиц согласуется в установленном сторонами порядке.']
  ]));}}
  add('term',ask('housing_extension','Продлевается ли наём автоматически?',[
   ['Отдельное соглашение','Продление срока оформляется согласованием сторон.'],
   ['Согласованное продление','Продление производится на условиях: '+f('extension_terms')+'.',[text('extension_terms','Срок продления и порядок уведомления')]]
  ]));
  addVariants('rent_interval',[['Оплата по завершении месяца','Оплата за истекший месяц производится до '+f('housing_due')+'.',[input('housing_due','Срок оплаты')]],['За весь срок предварительно','Плата за согласованный период вносится до '+f('housing_due')+'.',[input('housing_due','Срок оплаты')]]]);
  addVariants('deposit',[
   ['Зачёт за последний месяц','Обеспечительная сумма '+f('deposit_sum')+' руб. учитывается при окончательном расчёте за последний месяц на условиях '+f('deposit_rules')+'.',[money('deposit_sum','Обеспечительная сумма, ₽'),text('deposit_rules','Условия зачёта')]]
  ]);
  addVariants('utilities',[['Оплачивает наймодатель','Согласованные коммунальные расходы оплачивает наймодатель.'],['По показаниям счётчиков','Наниматель оплачивает согласованные расходы по показаниям приборов учёта: '+f('meter_utilities')+'.',[text('meter_utilities','Виды расходов и порядок передачи показаний')]]]);
  addVariants('pets',[['Не допускается','Содержание домашних животных в помещении не согласовано.']]);
  add('pets',ask('housing_smoking','Правила курения в помещении',[['Не допускается','Курение в помещении не согласовано.'],['Допускается в определённых местах','Согласованные места: '+f('smoking_places')+'.',[input('smoking_places','Места и ограничения')]]],{omit:true}),
   ask('housing_internet','Кто оплачивает доступ в интернет?',[['Наниматель','Платежи за подключение и пользование интернетом производит наниматель.'],['Наймодатель','Плату за согласованное интернет-подключение вносит наймодатель.']],{omit:true}),
   ask('housing_meters','Кто снимает показания счётчиков?',[['Наймодатель','Наймодатель самостоятельно фиксирует показания.'],['Наниматель','Наниматель направляет показания в срок '+f('meter_date')+'.',[input('meter_date','День и способ передачи')]]],{when:when('utilities','По показаниям счётчиков','Отдельно')}));
  add('adapt_rent_return',ask('housing_inventory','Как оформить опись имущества?',[
   ['Перечень в тексте','Имущество указано в согласованном описании помещения.'],
   ['Таблицей к договору','Подробная опись оформляется в таблице: '+f('housing_inventory_rows')+'.',[table('housing_inventory_rows','Опись имущества',['Наименование','Количество','Состояние'],[1])]],
   ['Отдельным актом','Перечень имущества будет отражён при приёме-передаче в отдельном акте.']
  ]));
  add('deposit',ask('housing_broker','Согласовано ли вознаграждение посредника?',[['Произвольная сумма','Размер, получатель и порядок оплаты посредника: '+f('broker_fee')+'.',[text('broker_fee','Сумма, получатель, срок')]]],{omit:true}));
 }
 if(kind==='supply'){
  // A repeatable table is optional, not a replacement for the existing single-item
  // form. When selected the summary is synchronized with the edited line items.
  const detail=ask('supply_list','Как указать ассортимент?',[
   ['В основных полях','Ассортимент, количество и цена указываются в тексте договора.'],
   ['Таблица нескольких позиций','Перечень, количество и цены приведены в приложенной таблице: '+f('supply_rows')+'.',[table('supply_rows','Спецификация поставки',['Наименование','Количество','Ед. изм.','Цена за ед., ₽'],[1,3],{quantity:1,price:3})]]
  ]);
  m.sections[0].text=q(detail.id)+'\n'+m.sections[0].text;m.choices.push(detail);
  addVariants('payment_method',[['Аккредитив','Оплата осуществляется через аккредитив на условиях: '+f('supply_lc')+'.',[text('supply_lc','Банк, срок и условия раскрытия')]]]);
  addVariants('delivery',[['По этапам поставки','Места и сроки поставки определяются графиком: '+f('delivery_rows')+'.',[table('delivery_rows','График партий',['Дата / срок','Партия','Адрес'])]]]);
  add('delivery',ask('supply_unload','Кто отвечает за разгрузку?',[
   ['Поставщик','Разгрузку организует поставщик.'],['Покупатель','Разгрузку организует покупатель.'],['Перевозчик','Разгрузку выполняет согласованный перевозчик.']
  ],{omit:true}),ask('supply_transfer_doc','Какой первичный документ применяется?',[
   ['Передаточный акт','Стороны оформляют акт передачи.'],['УПД','Передача фиксируется универсальным передаточным документом.'],['Накладная','Передача подтверждается товарной накладной.']
  ]),ask('supply_warranty','Условия гарантии товара',[['За счёт поставщика','Согласованная гарантия поставщика: '+f('supply_guarantee')+'.',[text('supply_guarantee','Срок и условия гарантии')]],['Гарантия производителя','Согласованные сведения о гарантии производителя: '+f('supply_guarantee')+'.',[text('supply_guarantee','Срок и документы')]]],{omit:true}));
 }
 if(isService&&kind!=='serviceBase'){
  if(kind==='work'){
   addVariants('term',[['Даты начала и окончания','Работы начинаются '+f('work_start')+' и завершаются '+f('work_finish')+'.',[date('work_start','Начало работ'),date('work_finish','Окончание работ')]],['После аванса','Начало работ связано с поступлением аванса; продолжительность '+f('work_duration')+'.',[input('work_duration','Срок выполнения')]]]);
   add('materials',ask('work_itemization','Как оформить перечень работ и смету?',[
    ['В описании задания','Перечень работ и требования к результату приведены в тексте.'],
    ['Таблицей','Смета работ оформляется в таблице: '+f('work_rows')+'.',[table('work_rows','Смета работ',['Работа','Объём','Ед. изм.','Цена за ед., ₽'],[1,3],{quantity:1,price:3})]]
   ]),ask('work_warranty','Устанавливается ли дополнительная гарантия?',[
    ['На результат в целом','Согласованный гарантийный срок: '+f('work_warranty_term')+'.',[input('work_warranty_term','Гарантийный срок')]],
    ['На отдельные работы','Перечень работ и сроки гарантии: '+f('work_warranty_scope')+'.',[text('work_warranty_scope','Перечень и сроки')]]
   ],{omit:true}));
  }
  if(['work','service','digital','education'].includes(kind)){
   const idx=m.sections.findIndex(s=>s.text.includes(q('payment')));
   const pf=m.fields.find(x=>x.id==='price');
   if(idx>=0&&pf){
    m.fields=m.fields.filter(x=>x.id!=='price');
    m.sections[idx].text=m.sections[idx].text.split('\n').filter(l=>!l.includes(f('price'))).join('\n');
    insertBefore('payment',ask('price_calculation','Как определяется вознаграждение?',[
     ['Фиксированная сумма','Согласованная стоимость составляет '+f('price')+' руб.',[pf]],
     ['Почасовая ставка','Стоимость рассчитывается по ставке '+f('hour_price')+' руб. за час. Учёт времени: '+f('hour_tracking')+'.',[money('hour_price','Ставка за час, ₽'),text('hour_tracking','Правила учёта времени')]],
     ['Регулярная абонентская плата','Плата за согласованный расчётный период составляет '+f('subscription_price')+' руб.; период: '+f('subscription_period')+'.',[money('subscription_price','Плата за период, ₽'),input('subscription_period','Расчётный период')]],
     ['Безвозмездно','Отдельная плата за согласованные действия не предусмотрена.']
    ]));
    for(const id of ['payment','payment_method']){const c=m.choices.find(x=>x.id===id);if(c)c.when=a=>!!a.price_calculation&&a.price_calculation!=='Безвозмездно';}
   }
   add('acceptance',ask('service_delivery_form','Как передаётся результат?',
    [['Электронно','Результат передаётся по согласованному каналу: '+f('result_email')+'.',[input('result_email','Канал передачи')]],['На материальном носителе','Результат передаётся по адресу: '+f('result_location')+'.',[input('result_location','Адрес передачи')]],['Лично','Результат передаётся при личной встрече сторон.']],{omit:true}));
  }
  if(kind==='cargo')add('cargo_loading',ask('cargo_unloading','Кто выполняет разгрузку?', [['Получатель','Разгрузку организует получатель.'],['Перевозчик','Разгрузку организует перевозчик.'],['Отправитель','Разгрузку организует отправитель.']],{omit:true}),ask('cargo_delay','Как учитывать простой транспорта?', [['По согласованному тарифу','Согласованный тариф и период бесплатного ожидания: '+f('waiting_terms')+'.',[text('waiting_terms','Тариф, период и порядок подтверждения')]]],{omit:true}));
 }
 if(kind==='serviceBase'){
  add('service_frequency',ask('service_tasks_table','Как подробно перечислить услуги?',[['В тексте задания','Объём услуг указан в описании задания.'],['Таблицей','Перечень услуг согласуется в таблице: '+f('service_rows')+'.',[table('service_rows','Перечень услуг',['Услуга','Количество','Ед. изм.','Цена за ед., ₽'],[1,3],{quantity:1,price:3})]]]));
  add('acceptance',ask('service_originals','В каком виде передаются документы?', [['Электронно','Документы передаются по согласованному электронному каналу.'],['На бумаге','Согласованные оригиналы документов передаются на бумаге.']],{omit:true}));
 }
 if(isLoan){
  addVariants('loan_transfer',[['Частями по графику','Сумма предоставляется частями по таблице: '+f('loan_issue_rows')+'.',[schedule('loan_issue_rows','График предоставления займа')]]]);
  addVariants('adapt_interest',[['Годовая ставка','Проценты начисляются по годовой ставке '+f('annual_rate')+'%.',[money('annual_rate','Годовая ставка, %')]],['Месячная ставка','Проценты начисляются по месячной ставке '+f('monthly_rate')+'%.',[money('monthly_rate','Месячная ставка, %')]]]);
  addVariants('adapt_loan_repayment',[
   ['В конкретную дату','Сумма возвращается не позднее '+f('repayment_date')+'.',[date('repayment_date','Дата возврата')]],
   ['Регулярными платежами','Размер и периодичность возврата: '+f('repayment_period')+'.',[text('repayment_period','Сумма платежа и периодичность')]],
   ['Табличный график','Согласованный график возврата: '+f('loan_return_rows')+'.',[schedule('loan_return_rows','График возврата займа')]]
  ]);
  add('adapt_loan_repayment',ask('loan_purpose','Как определяется цель займа?',[
   ['Без отдельной цели','Целевое назначение средств отдельно не согласовано.'],
   ['Целевой заём','Цель использования: '+f('loan_use')+'.',[text('loan_use','Согласованная цель и подтверждение использования')]]
  ]),ask('loan_collateral','Согласовано ли обеспечение возврата?',[
   ['Отдельное обеспечение','Описание и порядок оформления обеспечения: '+f('loan_collateral_terms')+'.',[text('loan_collateral_terms','Объект и условия обеспечения')]]
  ],{omit:true}));
 }
 if(isRent&&kind!=='storage'&&kind!=='housing')add('adapt_rent_return',ask('rent_improvements','Как согласовывать улучшения имущества?',[['Только с предварительным согласием','Изменения имущества требуют предварительного согласования.'],['Особый порядок','Согласованные условия улучшений и расчётов: '+f('rent_improvements_terms')+'.',[text('rent_improvements_terms','Порядок и расходы')]]],{omit:true}));
 if(kind==='storage')add('storage_access',ask('storage_conditions','Специальные требования к условиям хранения?', [['Установлены','Согласованные требования: '+f('storage_conditions_text')+'.',[text('storage_conditions_text','Температура, влажность, режим доступа и ограничения')]]],{omit:true}),ask('storage_costs','Дополнительные расходы при хранении',[['По согласованию','Порядок подтверждения и возмещения дополнительных расходов: '+f('storage_costs_text')+'.',[text('storage_costs_text','Расходы и подтверждающие документы')]]],{omit:true}));
 if(['employment','remoteEmployment'].includes(kind))add('probation',ask('employment_worktime','Режим рабочего времени',[['По графику','Согласованный режим: '+f('worktime_rules')+'.',[text('worktime_rules','Рабочие дни, часы и перерывы')]],['Гибкий режим','Согласованный порядок учёта времени: '+f('worktime_rules')+'.',[text('worktime_rules','Порядок установления графика')]]]),ask('employment_remote_equipment','Как обеспечивается рабочее оборудование?', [['Работодатель предоставляет','Работодатель обеспечивает согласованное оборудование и средства работы.'],['Используются средства работника','Порядок использования средств и возмещения расходов: '+f('equipment_compensation')+'.',[text('equipment_compensation','Оборудование и компенсация')]]],{omit:true}));
 if(kind==='license')add('license_type',ask('license_report','Как подтверждается использование прав?', [['Отчёт правообладателю','Периодичность и содержание отчётов: '+f('license_report_terms')+'.',[text('license_report_terms','Период, состав и порядок отчётов')]]],{omit:true}));
 if(kind==='assignment')add('rights_transfer',ask('assignment_materials','Передаются ли материалы, необходимые для использования объекта?', [['Да','Передаваемые материалы и сроки: '+f('assignment_files')+'.',[text('assignment_files','Документы, файлы и сроки')]]],{omit:true}));
 if(kind==='agency')add('agency_report',ask('agency_approval','Как согласуются расходы и отчёты?', [['Предварительное согласование','Расходы сверх согласованного лимита предварительно утверждаются.'],['По документам','Порядок проверки расходов и возражений: '+f('agency_approval_terms')+'.',[text('agency_approval_terms','Срок проверки, лимиты, документы')]]],{omit:true}));
 if(kind==='confidential')add('nda_direction',ask('nda_exclusions','Как определить исключения из режима конфиденциальности?', [['Согласованные исключения','Категории сведений, не относящихся к конфиденциальным: '+f('nda_exclusion_text')+'.',[text('nda_exclusion_text','Категории исключений')]]],{omit:true}));
 if(kind==='cooperation')add('coop_decisions',ask('coop_exit','Как урегулировать прекращение участия?', [['Порядок выхода','Условия уведомления, взаиморасчётов и передачи результатов: '+f('coop_exit_terms')+'.',[text('coop_exit_terms','Согласованный порядок')]]],{omit:true}));
 if(kind==='pledge')add('pledge_possession',ask('pledge_insurance','Согласованы ли условия страхования предмета залога?', [['Да','Условия страхования: '+f('pledge_insurance_text')+'.',[text('pledge_insurance_text','Сторона, сумма, срок')]]],{omit:true}));
 if(kind==='cession')add('debtor_notice',ask('cession_evidence','Какими документами подтверждается требование?', [['Перечень документов','Перечень: '+f('cession_docs')+'.',[text('cession_docs','Основания и подтверждающие документы')]]],{omit:true}));
 if(kind==='preliminary')add('advance',ask('preliminary_notice','Как согласовать заключение основного договора?', [['Уведомление','Срок и канал направления предложения: '+f('preliminary_notice_text')+'.',[text('preliminary_notice_text','Срок и канал')]]],{omit:true}));
 if(['sale','gift','exchange'].includes(kind))add('transfer',ask('property_identification','Нужна ли дополнительная опись передаваемого имущества?', [['Таблица','Дополнительный перечень: '+f('property_rows')+'.',[table('property_rows','Опись имущества',['Наименование','Количество','Состояние'],[1])]]],{omit:true}));
 if(kind==='act')add('act_claims',ask('act_items','Подробный перечень переданного / исполненного?', [['Таблица','Согласованный перечень приложен: '+f('act_rows')+'.',[table('act_rows','Перечень исполненного или переданного',['Наименование','Количество / объём','Примечание'],[1])]]],{omit:true}));
 if(kind==='claim')add('notice_delivery',ask('claim_attachments','Добавить перечень доказательств и приложений?', [['Да','Приложения к обращению: '+f('claim_files')+'.',[text('claim_files','Документы и приложения')]]],{omit:true}));
 if(kind==='receipt')add('receipt_purpose',ask('receipt_currency','Как указать денежную единицу расчёта?', [['Рубли','Согласованная сумма указывается в рублях.'],['Иной порядок','Согласованные сведения о валюте и порядке расчёта: '+f('receipt_currency_terms')+'.',[text('receipt_currency_terms','Валюта и условия расчёта')]]]));
 if(kind==='authority')add('substitution',ask('authority_termination','Способ уведомления о прекращении полномочий?', [['Указать','Согласованный канал уведомления: '+f('authority_notice')+'.',[input('authority_notice','Канал уведомления')]]],{omit:true}));
 if(kind==='amendment')add('effective',ask('amend_copies','Как оформляются экземпляры соглашения?', [['Отдельный экземпляр каждой стороне','Каждая сторона получает экземпляр подписанного соглашения.'],['Электронный обмен','Согласован электронный обмен оформленными экземплярами.']]));
 if(kind==='termination')add('claims',ask('termination_final_act','Предусмотрен отдельный акт взаиморасчётов?', [['Да','Стороны оформляют согласованный акт взаиморасчётов.'] ],{omit:true}));
 if(kind==='installment')add('early_payment',ask('installment_table','Детализировать график платежей?', [['Таблица','График платежей оформлен таблицей: '+f('installment_detail_rows')+'.',[schedule('installment_detail_rows','График погашения задолженности')]]],{omit:true}));
 if(kind==='settlement')add('compensation',ask('settlement_inventory','Оформить отдельную опись имущества?', [['Таблица','Имущество перечислено в описи: '+f('settlement_rows')+'.',[table('settlement_rows','Опись разделяемого имущества',['Имущество','Стоимость, ₽','Кому передаётся'],[1])]]],{omit:true}));
 // General questions placed only in actual agreements, not in receipts,
 // powers of attorney, claims, acts, or employment forms.
 if(!forms&&!['employment','remoteEmployment','serviceBase','authority'].includes(kind)){
  add('disputes',ask('contract_notice','Как направляются уведомления?', [['Электронно','Уведомления направляются по согласованным адресам: '+f('notice_channels')+'.',[text('notice_channels','Адреса и каналы уведомлений')]],['Письменно','Уведомления направляются по согласованным адресам с подтверждением вручения.']],{omit:true}),
   ask('contract_end','Как согласовать прекращение договора?', [['По установленному законом порядку','Прекращение оформляется на предусмотренных законом и договором основаниях.'],['Дополнительный порядок','Согласованные основания, сроки уведомления и расчёты: '+f('end_rules')+'.',[text('end_rules','Основания, уведомление, взаиморасчёты')]]],{omit:true}),
   ask('contract_force','Условия о непредвиденных обстоятельствах',[['С уведомлением','Сторона уведомляет другую сторону о возникновении обстоятельств, препятствующих исполнению.'],['Подробный порядок','Согласованный порядок уведомления и подтверждения: '+f('force_rules')+'.',[text('force_rules','Срок и подтверждающие документы')]]],{omit:true}));
 }
 if(kind==='work'||kind==='supply'||isLoan){
  const title=kind==='work'?'Ответственность за сроки работ':kind==='supply'?'Ответственность за сроки поставки':'Ответственность за сроки выдачи и возврата займа';
  add('penalty',ask('delay_terms',title,[['Отдельные условия для каждой стороны','Ответственность первой стороны: '+f('delay_first')+'. Ответственность второй стороны: '+f('delay_second')+'.',[text('delay_first','Основание и размер ответственности первой стороны'),text('delay_second','Основание и размер ответственности второй стороны')]]],{omit:true}));
 }
 return m;
}
