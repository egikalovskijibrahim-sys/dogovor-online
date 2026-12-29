import type {Field,Clause} from './templates';

export type EditorChoice={
 id:string; title:string; options:string[]; texts:string[];
 advanced?:boolean; specialized?:boolean; primaryOptions?:string[]; primaryOmit?:boolean; primaryCustom?:boolean; omitFirst?:boolean;
 guide?:{summary:string; explanation:string; options?:Record<string,string>};
 hint?:string; omit?:boolean; custom?:boolean; legacyOnly?:boolean; optionLabels?:Record<string,string>;
 when?:(answers:Record<string,string>,values?:Record<string,string>)=>boolean;
 /** A basic-flow question may be revealed by a prior answer while remaining available in extended settings. */
 standardWhen?:(answers:Record<string,string>,values?:Record<string,string>)=>boolean;
 optionWhen?:(option:string,answers:Record<string,string>,values:Record<string,string>)=>boolean;
 details?:Record<string,Field[]>;
 /** An option can adapt its legal text and fields to other active answers. */
 projectOption?:(option:string,answers:Record<string,string>)=>{text:string;details:Field[]}|undefined;
};

/** Resolve conditional groups against answers to currently reachable questions.
 * Draft values remain intact, but a hidden parent cannot activate a child or
 * insert a stale clause/attachment into the exported document. */
export function activeEditorChoices(choices:EditorChoice[],answers:Record<string,string>,values:Record<string,string>={},standard=false):EditorChoice[]{
 const retained=(q:EditorChoice)=>!!answers[q.id]&&answers[q.id]!=='Не включать условие';
 const available=choices.filter(q=>(!q.legacyOnly||retained(q))&&(!standard||!q.advanced||retained(q)));
 const basicVisible=(q:EditorChoice,a:Record<string,string>)=>!standard||!q.standardWhen||retained(q)||q.standardWhen(a,values);
 let active=available.filter(q=>!q.when&&basicVisible(q,{}));
 let effective:Record<string,string>={};
 const allowed=(q:EditorChoice,a:string,live:Record<string,string>)=>(!standard||!q.primaryOptions||q.primaryOptions.includes(a)||answers[q.id]===a)&&(!q.optionWhen||q.optionWhen(a,live,values));
 const visibleOptions=(q:EditorChoice,live:Record<string,string>)=>{
  const omit=standard&&q.primaryOmit===false&&answers[q.id]!=='Не включать условие'?false:q.omit;
  const custom=standard&&q.primaryCustom===false&&answers[q.id]!=='Свой вариант'?false:q.custom;
  const flagsChanged=omit!==q.omit||custom!==q.custom;
  if(!flagsChanged&&!q.optionWhen&&!q.projectOption&&(!standard||!q.primaryOptions))return q;
  const options=q.options.filter(a=>allowed(q,a,live));
  const projected=options.map(a=>q.projectOption?.(a,live));
  if(!flagsChanged&&options.length===q.options.length&&!projected.some(Boolean))return q;
  // Only reachable options and their projected fields reach rendering/exports.
  return {...q,omit,custom,options,texts:options.map((a,i)=>projected[i]?.text??q.texts[q.options.indexOf(a)]),details:Object.fromEntries(options.map((a,i)=>[a,projected[i]?.details??q.details?.[a]??[]]))};
 };
 for(let i=0;i<=choices.length*2+2;i++){
  const nextEffective:Record<string,string>={};
  // Resolve mutually exclusive saved answers in a stable model order.
  // Simultaneously testing against the previous snapshot can repeatedly
  // accept and reject both values, eventually exposing contradictory options.
  const working={...effective};
  for(const q of active){
   const a=answers[q.id];
   if((q.options.includes(a)&&allowed(q,a,working))||(q.omit&&a==='Не включать условие')||(q.custom!==false&&a==='Свой вариант')){
    nextEffective[q.id]=a;working[q.id]=a;
   }else delete working[q.id];
  }
  const next=available.filter(q=>(!q.when||q.when(nextEffective,values))&&basicVisible(q,nextEffective));
  if(next.length===active.length&&next.every((q,j)=>q===active[j])&&Object.keys(nextEffective).length===Object.keys(effective).length&&Object.entries(nextEffective).every(([id,a])=>effective[id]===a))return next.map(q=>visibleOptions(q,nextEffective));
  active=next;effective=nextEffective;
 }
 // Cycles cannot make the editor hang or emit contradictory branches.
 return available.filter(q=>!q.when&&basicVisible(q,{})).map(q=>visibleOptions(q,{}));
}

export const fieldRef=(id:string)=>'[[field:'+id+']]';
export const choiceRef=(id:string)=>'[[choice:'+id+']]';
const f=(id:string,label:string,placeholder:string,type:Field['type']='text',required=true):Field=>({id,label,placeholder,type,required});
const choose=(id:string,title:string,variants:[string,string][],config:Partial<EditorChoice>={}):EditorChoice=>({
 id,title,options:variants.map(v=>v[0]),texts:variants.map(v=>v[1]),...config
});
const has=(id:string,option:string)=>(a:Record<string,string>)=>a[id]===option;

// Original clauses and question structure, independent of any third-party template.
export const serviceFields:Field[]=[
 f('subject','Перечень услуг','Опишите действия исполнителя и объём услуг','textarea'),
 f('extra','Дополнительные договорённости','Другие согласованные условия','textarea',false)
];
export const serviceChoices:EditorChoice[]=[
 choose('service_frequency','Как организовано оказание услуг?',[
  ['Разовая услуга','Услуги предоставляются в рамках одного задания.'],
  ['Несколько этапов','Услуги разделены на этапы: '+fieldRef('service_stages')+'.'],
  ['Регулярное обслуживание','Услуги предоставляются с периодичностью: '+fieldRef('service_interval')+'.'],
  ['Отдельные заявки','Объём и сроки каждой услуги согласуются в заявке заказчика. Способ подачи заявки: '+fieldRef('service_request')+'.']
 ],{hint:'Выберите, как будут определяться объём и периодичность работы.',details:{
  'Несколько этапов':[f('service_stages','Этапы и результат','Укажите этапы, сроки и результат','textarea')],
  'Регулярное обслуживание':[f('service_interval','Периодичность','Например, каждую неделю')],
  'Отдельные заявки':[f('service_request','Способ согласования заявки','Например, электронная почта')]
 }}),
 choose('service_location','Где оказываются услуги?',[
  ['Дистанционно','Взаимодействие и передача результата осуществляются дистанционно.'],
  ['На месте','Место оказания услуг: '+fieldRef('service_address')+'.'],
  ['Смешанный формат','Место и способ оказания каждой части услуг определяются по согласованию сторон.']
 ],{omit:true,details:{'На месте':[f('service_address','Адрес оказания услуг','Город, улица, помещение')]}}),
 choose('third','Кто непосредственно выполняет задание?',[
  ['Исполнитель лично','Исполнитель выполняет задание лично.'],
  ['Исполнитель и привлечённые лица','Исполнитель может привлекать помощников, оставаясь ответственным за их работу перед заказчиком.'],
  ['Третьи лица с разрешения заказчика','Участие третьих лиц предварительно согласуется с заказчиком в письменной форме.']
 ],{hint:'При привлечении помощников определите, требуется ли разрешение заказчика.'}),
 choose('service_start','С какого момента начинается исполнение?',[
  ['С даты подписания','Исполнитель приступает к оказанию услуг после подписания договора.'],
  ['С указанной даты','Начальная дата оказания услуг — '+fieldRef('service_start_date')+'.'],
  ['После аванса','Обязанность приступить к оказанию услуг возникает после поступления согласованной предоплаты.'],
  ['После получения задания','Исполнитель приступает к оказанию услуг после получения необходимых исходных данных и согласованного задания.']
 ],{details:{'С указанной даты':[f('service_start_date','Дата начала','','date')]}}),
 choose('service_end','Когда услуги должны быть завершены?',[
  ['К определённой дате','Услуги должны быть завершены не позднее '+fieldRef('service_end_date')+'.'],
  ['Через согласованный период','Срок выполнения составляет '+fieldRef('service_duration')+' с начала оказания услуг.'],
  ['В соответствии с заявками или этапами','Сроки отдельных услуг определяются согласованным графиком либо заявками.'],
  ['По мере исполнения согласованного объёма','Исполнение завершается после предоставления всего согласованного объёма услуг.']
 ],{details:{
  'К определённой дате':[f('service_end_date','Дата завершения','','date')],
  'Через согласованный период':[f('service_duration','Продолжительность','Например, 20 рабочих дней')]
 }}),
 choose('service_materials','Кто предоставляет необходимые ресурсы?',[
  ['Исполнитель','Исполнитель использует собственные оборудование и материалы, если иное не согласовано сторонами.'],
  ['Заказчик','Заказчик предоставляет ресурсы по следующему перечню: '+fieldRef('service_material_list')+'.'],
  ['Обе стороны','Распределение обязанностей по предоставлению ресурсов: '+fieldRef('service_material_list')+'.']
 ],{omit:true,details:{
  'Заказчик':[f('service_material_list','Перечень ресурсов','Перечислите материалы, доступы и оборудование','textarea')],
  'Обе стороны':[f('service_material_list','Распределение ресурсов','Кто что предоставляет','textarea')]
 }}),
 choose('service_info','Установить срок предоставления сведений заказчиком?',[
  ['По запросу исполнителя','Заказчик передаёт необходимую для исполнения информацию в течение '+fieldRef('service_info_days')+' с получения запроса.'],
  ['По согласованному графику','Заказчик предоставляет информацию по согласованному графику.']
 ],{omit:true,details:{'По запросу исполнителя':[f('service_info_days','Срок ответа','Например, 3 рабочих дня')]}}),
 choose('service_price_kind','Как рассчитывается вознаграждение?',[
  ['Фиксированная цена','Стоимость всего согласованного объёма услуг — '+fieldRef('price')+' руб.'],
  ['По времени работы','Вознаграждение составляет '+fieldRef('service_hour_rate')+' руб. за час фактически оказанных услуг.'],
  ['Периодический платёж','Вознаграждение составляет '+fieldRef('service_period_price')+' руб. за '+fieldRef('service_price_period')+'.'],
  ['По тарифам / спецификации','Стоимость определяется по согласованным тарифам: '+fieldRef('service_price_list')+'.']
 ],{hint:'Порядок расчёта определяет, какие поля появятся ниже.',details:{
  'Фиксированная цена':[f('price','Стоимость услуг, ₽','30 000')],
  'По времени работы':[f('service_hour_rate','Ставка в час, ₽','1 500')],
  'Периодический платёж':[f('service_period_price','Плата за период, ₽','30 000'),f('service_price_period','Расчётный период','Месяц')],
  'По тарифам / спецификации':[f('service_price_list','Тарифы или приложение','Перечислите тарифы или укажите приложение','textarea')]
 }}),
 choose('service_tax','Как указать налоги в цене?',[
  ['НДС входит в цену','В согласованную стоимость включён НДС по ставке '+fieldRef('service_tax_rate')+'.'],
  ['НДС не предъявляется','НДС в составе цены не предъявляется.'],
  ['Налог отдельно','Налог начисляется сверх согласованной стоимости в соответствии с применимыми правилами.']
 ],{omit:true,details:{'НДС входит в цену':[f('service_tax_rate','Ставка НДС','Укажите применимую ставку')]}}),
 choose('payment','В какой момент заказчик оплачивает услуги?',[
  ['Полностью заранее','Заказчик перечисляет полную стоимость до начала оказания услуг, не позднее '+fieldRef('service_payment_when')+'.'],
  ['Частичный аванс','Аванс составляет '+fieldRef('service_advance')+'; оставшаяся сумма уплачивается '+fieldRef('service_payment_when')+'.'],
  ['После исполнения','Заказчик оплачивает услуги в течение '+fieldRef('service_payment_when')+' после их приёмки.'],
  ['По этапам или периодам','Платежи осуществляются по следующему графику: '+fieldRef('service_payment_schedule')+'.']
 ],{details:{
  'Полностью заранее':[f('service_payment_when','Срок предоплаты','Дата или событие')],
  'Частичный аванс':[f('service_advance','Размер и срок аванса','Например, 50% до 10 февраля'),f('service_payment_when','Срок окончательного платежа','Например, в течение 5 дней после акта')],
  'После исполнения':[f('service_payment_when','Срок оплаты','Например, 5 рабочих дней')],
  'По этапам или периодам':[f('service_payment_schedule','График расчётов','Даты, суммы и этапы','textarea')]
 }}),
 choose('service_payment_method','Каким способом производятся расчёты?',[
  ['Банковским переводом','Расчёты производятся перечислением денег на счёт, указанный исполнителем.'],
  ['Наличными','Расчёты осуществляются наличными с оформлением необходимых платёжных документов в установленном порядке.'],
  ['Любым согласованным способом','Способ расчётов согласуется сторонами с соблюдением применимых требований.']
 ]),
 choose('acceptance','Как заказчик подтверждает получение услуг?',[
  ['Двусторонний акт','По завершении услуг исполнитель передаёт заказчику акт для подписания.'],
  ['Письменный отчёт','Исполнитель направляет отчёт с перечнем оказанных услуг. Заказчик подтверждает приёмку письменно.'],
  ['По факту получения','Оказание услуг подтверждается фактом получения результата и относящимися к нему документами.']
 ],{hint:'Подтверждение пригодится для расчётов и фиксации замечаний.'}),
 choose('service_acceptance_period','Сколько времени даётся на проверку?',[
  ['Установить срок','Заказчик в течение '+fieldRef('service_review_days')+' после получения результата сообщает о приёмке либо направляет обоснованные замечания.'],
  ['Не устанавливать отдельный срок','Проверка осуществляется в порядке, согласованном сторонами и предусмотренном применимым законодательством.']
 ],{details:{'Установить срок':[f('service_review_days','Срок рассмотрения','Например, 5 рабочих дней')]}}),
 choose('service_silence','Как действовать при отсутствии ответа заказчика?',[
  ['Запросить подтверждение','При отсутствии ответа исполнитель повторно запрашивает подтверждение приёмки.'],
  ['Считать результат принятым при подтверждённой передаче','Если передача подтверждена и согласованный срок истёк без обоснованных замечаний, результат считается принятым в той мере, в какой это допускается законом.']
 ],{omit:true,when:has('service_acceptance_period','Установить срок')}),
 choose('service_defects','Как согласовать устранение недостатков?',[
  ['В установленный срок','Исполнитель устраняет относящиеся к заданию недостатки в течение '+fieldRef('service_fix_days')+' после получения обоснованных замечаний.'],
  ['По дополнительному соглашению','Срок устранения недостатков согласуется сторонами с учётом характера замечаний.']
 ],{omit:true,details:{'В установленный срок':[f('service_fix_days','Срок исправления','Например, 5 рабочих дней')]}}),
 choose('service_delay','Установить договорную неустойку за просрочку?',[
  ['За нарушение срока исполнения','При просрочке по вине исполнителя заказчик вправе потребовать неустойку: '+fieldRef('service_delay_amount')+'.'],
  ['За нарушение срока оплаты','При просрочке по вине заказчика исполнитель вправе потребовать неустойку: '+fieldRef('service_delay_amount')+'.'],
  ['Для обеих сторон','За нарушение согласованных сроков виновная сторона уплачивает неустойку: '+fieldRef('service_delay_amount')+'.']
 ],{omit:true,details:Object.fromEntries(['За нарушение срока исполнения','За нарушение срока оплаты','Для обеих сторон'].map(v=>[v,[f('service_delay_amount','Размер и предел неустойки','Например, 0,1% за день, не более 10%')]]))}),
 choose('service_confidential','Нужна ли отдельная договорённость о конфиденциальности?',[
  ['Да','Стороны не раскрывают полученную при исполнении непубличную информацию без разрешения другой стороны, кроме случаев, когда раскрытие требуется законом.']
 ],{omit:true}),
 choose('force','Нужно ли прописать уведомление о чрезвычайных обстоятельствах?',[
  ['Да','Сторона, столкнувшаяся с обстоятельствами непреодолимой силы, незамедлительно сообщает об этом другой стороне и принимает разумные меры по уменьшению последствий.']
 ],{omit:true}),
 choose('disputes','Как стороны будут урегулировать разногласия?',[
  ['Претензия и дальнейшее обращение в суд','До обращения в суд стороны направляют письменную претензию. Срок для ответа — '+fieldRef('service_claim_days')+'. Обращение в суд производится в установленном порядке.'],
  ['Переговоры и установленный законом порядок','Стороны стремятся урегулировать разногласия переговорами; при недостижении соглашения применяют установленный законом порядок.']
 ],{details:{'Претензия и дальнейшее обращение в суд':[f('service_claim_days','Срок ответа на претензию','Например, 10 рабочих дней')]}}),
 choose('service_validity','Как определить срок действия договора?',[
  ['До исполнения обязательств','Договор вступает в силу с подписания и действует до исполнения обязательств сторон.'],
  ['До установленной даты','Договор действует до '+fieldRef('service_valid_until')+'. Прекращение срока действия не освобождает стороны от возникших обязательств.']
 ],{details:{'До установленной даты':[f('service_valid_until','Дата окончания действия','','date')]}}),
 choose('service_termination','Определить способ направления уведомлений о прекращении?',[
  ['По электронной почте','Уведомления направляются по согласованным электронным адресам с возможностью подтверждения их отправки.'],
  ['Письменно по адресу стороны','Уведомления направляются по адресу стороны с подтверждением вручения.']
 ],{omit:true}),
];
export const serviceSections:Clause[]=[
 {title:'Предмет и организация услуг',text:'Исполнитель обязуется оказать по заданию заказчика следующие услуги: '+fieldRef('subject')+'. Заказчик обязуется принять и оплатить оказанные услуги.\n'+['service_frequency','service_location','third'].map(choiceRef).join('\n')},
 {title:'Сроки оказания услуг',text:['service_start','service_end'].map(choiceRef).join('\n')},
 {title:'Обязанности и взаимодействие сторон',text:'Исполнитель соблюдает согласованные требования к услугам и сообщает заказчику об обстоятельствах, препятствующих исполнению. Заказчик предоставляет необходимое содействие и принимает результат в установленном порядке.\n'+['service_materials','service_info'].map(choiceRef).join('\n')},
 {title:'Вознаграждение и расчёты',text:['service_price_kind','service_tax','payment','service_payment_method'].map(choiceRef).join('\n')},
 {title:'Подтверждение и качество услуг',text:['acceptance','service_acceptance_period','service_silence','service_defects'].map(choiceRef).join('\n')},
 {title:'Ответственность и конфиденциальность',text:'Стороны отвечают за нарушение принятых обязательств в соответствии с договором и применимыми нормами законодательства.\n'+['service_delay','service_confidential','force'].map(choiceRef).join('\n')},
 {title:'Разногласия и прекращение договора',text:'Договор изменяется или прекращается в порядке, предусмотренном законом и соглашением сторон.\n'+['disputes','service_validity','service_termination'].map(choiceRef).join('\n')},
 {title:'Дополнительные условия',text:fieldRef('extra')}
];
