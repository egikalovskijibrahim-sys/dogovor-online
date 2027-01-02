import type {ContractModel} from './contract-models';
import type {Field,Template} from './templates';
import {choiceRef as q,fieldRef as f,type EditorChoice} from './service-editor';

type Answers=Record<string,string>;
type Variant=[string,string,Field[]?];
const input=(id:string,label:string,type:Field['type']='textarea'):Field=>({id,label,placeholder:label,type,required:true});
const number=(id:string,label:string):Field=>({...input(id,label,'text'),numeric:{min:0}});
const detail=(label:string,id:string,prompt:string,prefix:string):Variant=>[label,prefix+' '+f(id)+'.',[input(id,prompt)]];
const professional=(v?:Answers,side=2)=>['Юридическое лицо','Индивидуальный предприниматель'].includes(v?.['status'+side]||'');
const paid=(label?:string)=>label!=='Безвозмездно';

/** Follow-up catalog review: decision coverage, not copied questionnaires.
 * Keep stored answer IDs and fixed document content; every new choice renders
 * through the same clause stream as existing editor controls and both exports. */
export function completeCatalogJourney(t:Template,kind:string,m:ContractModel):ContractModel{
 let reordered=false;
 const get=(id:string)=>m.choices.find(c=>c.id===id);
 const add=(anchor:string,id:string,title:string,help:string,variants:Variant[],extra:Partial<EditorChoice>={})=>{
  if(get(id))return;
  const section=m.sections.find(s=>s.text.includes(q(anchor)));
  if(!section)throw Error(t.slug+': missing catalog anchor '+anchor);
  const c:EditorChoice={id,title,options:variants.map(v=>v[0]),texts:variants.map(v=>v[1]),details:Object.fromEntries(variants.map(v=>[v[0],v[2]||[]])),guide:{summary:help,explanation:'Укажите только применимое к конкретным обстоятельствам соглашение сторон. Обязательные требования закона сохраняются.'},omit:true,omitFirst:true,custom:true,...extra};
  section.text=section.text.replace(q(anchor),q(anchor)+'\n'+q(id));
  m.choices.push(c);reordered=true;
 };
 const append=(id:string,variants:Variant[])=>{
  const c=get(id);if(!c)return;
  for(const [name,body,fields] of variants)if(!c.options.includes(name)){
   c.options.push(name);c.texts.push(body);c.details={...c.details,[name]:fields||[]};
   if(c.primaryOptions)c.primaryOptions.push(name);
  }
 };
 const moveAfter=(anchor:string,id:string)=>{
  if(!get(id)||!get(anchor)||id===anchor)return;
  const target=m.sections.find(s=>s.text.includes(q(anchor)));
  if(!target)return;
  for(const s of m.sections)s.text=s.text.split('\n').filter(line=>line.trim()!==q(id)).join('\n');
  target.text=target.text.replace(q(anchor),q(anchor)+'\n'+q(id));reordered=true;
 };
 const reveal=(id:string)=>{const c=get(id);if(c&&!c.legacyOnly)c.advanced=false;};
 const fee=['service','work','digital'].includes(kind);
 const specialist=['yuridicheskie-uslugi','dogovor-uborki-pomeshcheniya','kliningovye-uslugi'].includes(t.slug);
 // A user can consider the terms of a paid transaction before selecting a
 // pricing method. An explicitly gratuitous answer still hides all paid terms.
 if(fee&&!specialist){
  const first=get('price_calculation')?.options.find(p=>paid(p));
  if(first)for(const id of ['payment','payment_method','tax','final_delay_customer','final_fee_expenses']){
   const c=get(id);if(!c||c.legacyOnly)continue;
   const prior=c.when;c.when=(a,v)=>(paid(a.price_calculation)&&(!prior||prior(a.price_calculation?a:new Proxy(a,{get:(target,key)=>key==='price_calculation'?first:Reflect.get(target,key)}),v)));
  }
  // Keep the payment block immediately after the pricing decision.
  if(get('price_calculation')&&get('payment')){
   moveAfter('price_calculation','payment');
   if(get('tax'))moveAfter('payment','tax');
   moveAfter(get('tax')?'tax':'payment','payment_method');
  }
 }
 // The tax decision is relevant in the basic flow when a professional is the
 // supplier of services. It is also available in additional settings.
 if(t.slug==='yuridicheskie-uslugi'||kind==='serviceBase'){
  const id=kind==='serviceBase'?'service_tax':'tax',c=get(id);
  if(c){
   reveal(id);
   const priceId=kind==='serviceBase'?'service_price_kind':'price_calculation';
   const first=get(priceId)?.options.find(p=>paid(p)),prior=c.when;
   if(first)c.when=(a,v)=>paid(a[priceId])&&(!prior||prior(a[priceId]?a:new Proxy(a,{get:(target,key)=>key===priceId?first:Reflect.get(target,key)}),v));
   c.standardWhen=(a,v)=>professional(v)&&paid(a.service_price_kind)&&paid(a.price_calculation);
   moveAfter('payment',id);
  }
 }
 if(kind==='supply'){
  append('payment',[
   detail('Оплата по заявкам и приложению','journey_supply_pay_schedule','Номер приложения, сроки по партиям и порядок сверки','Порядок расчётов по согласованным заявкам установлен в приложении:')
  ]);
  append('supply_transfer_doc',[
   detail('Согласованный комплект документов','journey_supply_transfer_set','Накладная, документы о качестве и сертификаты','Передача партии подтверждается следующими согласованными документами:')
  ]);
 }
 if(kind==='work'&&!['remont-avtomobilya','remont-tehniki'].includes(t.slug)){
  add('payment_method','journey_work_change','Как согласуются дополнительные работы и изменение задания?','Определите, каким образом утверждаются изменения объёма, срока и цены до начала дополнительных работ, включая срочные ситуации.',[
   ['Отдельное письменное согласование','До начала дополнительных работ стороны согласуют их содержание, цену и изменение срока в письменном виде.'],
   ['Уточнённая смета','Изменение объёма работ допускается после утверждения сторонами уточнённой сметы и сроков.'],
   detail('Согласованный лимит и процедура','journey_work_change_limit','Предел стоимости, порядок подтверждения и исключения','Дополнительные работы согласуются в следующем порядке:')
  ]);
  if(['dogovor-montazha','dogovor-remonta-pomeshcheniya','dogovor-stroitelstva','dogovor-podryada-stroitelstvo','remont-kvartiry','landshaftnye-raboty'].includes(t.slug)){
   add('journey_work_change','journey_site_access','Кто обеспечивает доступ, технические условия и коммуникации?','Разграничьте обязанности по доступу к месту работ, электроснабжению, воде и необходимой исходной документации; укажите сроки и порядок уведомления.',[
    ['Заказчик обеспечивает доступ и доступные коммуникации','Заказчик предоставляет подрядчику необходимый доступ к объекту и имеющимся пригодным коммуникациям в согласованные сроки.'],
    ['Подрядчик организует необходимые ресурсы','Подрядчик самостоятельно организует необходимые для исполнения согласованные временные ресурсы, не освобождая заказчика от обязанности предоставить доступ к объекту.'],
    detail('Распределить обязанности отдельно','journey_site_access_terms','Ответственные, даты доступа, ресурсы и ограничения','Обязанности по обеспечению доступа и ресурсов распределяются следующим образом:')
   ]);
   add('work_warranty','journey_work_inspection','Как контролируется ход работ?','Согласуйте осмотры и фиксацию скрываемых этапов без вмешательства заказчика в оперативную деятельность подрядчика.',[
    ['Осмотр по согласованию','Заказчик вправе проверять ход и качество работ, согласуя посещение объекта и не вмешиваясь в деятельность подрядчика.'],
    detail('Промежуточные осмотры с актами','journey_work_inspection_steps','Этапы, сроки уведомления и форма актов','Стороны оформляют результаты промежуточного контроля в согласованном порядке:')
   ]);
  }
 }
 if(['tehnicheskaya-podderzhka','dogovor-podpiski-servis','dogovor-soprovozhdeniya'].includes(t.slug)){
  add('term','journey_support_requests','Как принимаются и обрабатываются заявки?','Укажите канал регистрации обращения, приоритеты, подтверждение получения и правила измерения времени реакции, чтобы не путать реакцию с устранением.',[
   detail('Единый журнал заявок','journey_support_log','Сервис, доступ, обязательные сведения и статус заявки','Обращения регистрируются в согласованном журнале:'),
   detail('По электронной почте','journey_support_email','Адреса, рабочие часы и подтверждение получения','Заявки направляются по следующему регламенту:'),
   detail('По согласованным уровням обслуживания','journey_support_sla','Категории приоритета, сроки реакции и исключения','Стороны согласовали уровни обслуживания:')
  ]);
  reveal('acceptance');moveAfter('payment_method','acceptance');
 }
 if(kind==='cargo'){
  add('payment','journey_cargo_fee','Как определяется провозная плата?','Уточните, за какой объём перевозки установлен тариф и как согласуются доплаты за дополнительные операции и ожидание.',[
   ['Указанная сумма за перевозку','Согласованная сумма относится к перевозке указанного груза по установленному маршруту.'],
   detail('По расстоянию или фактическому объёму','journey_cargo_tariff','Единица расчёта, тариф и подтверждение объёма','Провозная плата определяется по согласованному тарифу:'),
   detail('По согласованным заявкам','journey_cargo_order_fee','Как согласуются тариф и дополнительные услуги','Стоимость каждой перевозки устанавливается в согласованной заявке:')
  ]);moveAfter('final_cargo_refusal','journey_cargo_fee');
 }
 if(kind==='freeUse'){
  add('final_rent_ownership','journey_free_purpose','Для каких целей предоставляется имущество?','Согласованное назначение определяет допустимое использование имущества, а при наличии ограничений — предел предоставленной возможности.',[
   ['По обычному назначению','Имущество предоставляется для использования по его обычному назначению.'],
   detail('Только для указанной цели','journey_free_purpose_terms','Цель использования и ограничения','Имущество предоставляется для следующего согласованного использования:')
  ]);
  add('maintenance','journey_free_insurance','Предусмотреть страхование передаваемого имущества?','Распределите обязанность организовать страхование и оплатить его; сама оговорка не подтверждает наличие действующего страхового покрытия.',[
   detail('Страхует передающая сторона','journey_free_owner_insurance','Объект, риски, срок и выгодоприобретатель','Передающая сторона обеспечивает страхование на следующих условиях:'),
   detail('Страхует получатель','journey_free_user_insurance','Объект, риски, срок и выгодоприобретатель','Получатель обеспечивает страхование на следующих условиях:')
  ]);
  reveal('final_execution');reveal('review_copies');
 }
 if(['arenda-oborudovaniya','dogovor-arendy-instrumenta','prokat'].includes(t.slug)){
  add('final_rent_damage','journey_rent_total_loss','Какие действия предусмотрены при гибели или полной утрате вещи?','Отличайте случайную утрату от нарушения обязанностей арендатора; укажите уведомление, подтверждение обстоятельств и согласование размера убытков.',[
   ['По применимым правилам ответственности','При полной утрате вещи стороны устанавливают обстоятельства утраты и размер подлежащих возмещению убытков по применимому законодательству.'],
   detail('Отдельный порядок фиксации и расчёта','journey_rent_loss_terms','Срок уведомления, доказательства и расчёт действительных убытков','При полной утрате вещи применяется следующий согласованный порядок:')
  ]);
 }
 if(t.slug==='prokat'){
  add('transfer_docs','journey_hire_pickup','Как организована выдача и обратная доставка вещи?','Определите, кто доставляет вещь, несёт согласованные расходы и подтверждает её фактический возврат. Правила проката, установленные законом, сохраняются.',[
   ['Самостоятельное получение и возврат','Арендатор самостоятельно получает вещь и возвращает её в согласованный пункт проката.'],
   detail('Выдача или возврат с доставкой','journey_hire_delivery','Адреса, сторона, срок и стоимость перевозки','Выдача и возврат вещи производятся в следующем порядке:')
  ]);
 }
 if(kind==='agency'){
  const price=get('final_agency_price');
  add('payment','journey_agency_method','Каким способом выплачивается вознаграждение?','Способ выплаты вознаграждения должен соответствовать согласованному основанию и не смешиваться с передачей денег, полученных в рамках поручения.',[
   ['Банковский перевод','Вознаграждение перечисляется на согласованный банковский счёт получателя.'],
   ['Наличными с подтверждением','Вознаграждение передаётся наличными с оформлением требуемых подтверждений в допустимых законом случаях.'],
   detail('Согласованный допустимый способ','journey_agency_setoff','Способ, реквизиты, документы подтверждения и срок','Стороны согласовали следующий допустимый способ выплаты вознаграждения:')
  ],{when:a=>!price?.options.some(o=>a.final_agency_price===o&&/безвозмезд|без отдельн|не предусматр/i.test(o))});
  if(t.slug==='agentskiy-dogovor'){
   add('agency_report','journey_agent_customer_returns','Кто организует расчёты с покупателями и возвраты?','Определите распределение обязанностей по получению денежных средств, документам расчёта и возврату покупателю с учётом того, от чьего имени заключена сделка.',[
    ['Принципал','Принципал организует расчёты и оформление требуемых документов покупателю по сделкам, в которых на него возложены указанные обязанности.'],
    ['Агент в пределах полномочий','Агент организует расчёты и обработку возвратов в пределах предоставленных полномочий и требований законодательства.'],
    detail('Распределить операции','journey_agent_receipts','Приём, чек, возврат, отчётность и ответственность','Стороны распределили операции по расчётам и возвратам следующим образом:')
   ]);
  }
 }
 if(kind==='cession'){
  reveal('final_execution');reveal('review_copies');
  add('review_copies','journey_cession_form','Требуется ли специальная форма оформления уступки?','Проверьте форму исходной сделки и применимые требования к уступке, в том числе необходимость нотариального удостоверения или регистрации.',[
   ['В форме, требуемой для исходной сделки','Стороны оформляют уступку с соблюдением требований к форме и регистрации применительно к уступаемому требованию.'],
   detail('Согласовано нотариальное оформление или регистрация','journey_cession_form_terms','Нотариус или орган регистрации, документы, сроки, расходы','Стороны согласовали следующий порядок оформления уступки:')
  ]);
 }
 if(kind==='license'){
  add('rights_price','journey_license_fee_report','Как подтверждается расчёт переменной части вознаграждения?','Если вознаграждение зависит от использования или дохода, уточните документы и способ проверки уже согласованной расчётной базы без введения отдельного платежа.',[
   detail('Сведения о выручке','journey_license_royalty_terms','Документы о доходе, периоды и порядок сверки','Сведения, подтверждающие согласованный расчёт вознаграждения по выручке, предоставляются в следующем порядке:'),
   detail('Данные о фактическом использовании','journey_license_unit_terms','Документы учёта использования, сроки и порядок проверки','Сведения, подтверждающие согласованный расчёт по фактическому использованию, предоставляются в следующем порядке:')
  ],{when:a=>!!a.rights_price&&!/без отдельн|без отдельной|безвозмезд|фиксированн|установленная сумма/i.test(a.rights_price)});
 }
 if(kind==='confidential'){
  add('final_nda_channel','journey_nda_oral','Как защищаются сведения, сообщённые устно?','Режим устной информации должен позволять получателю распознать защищаемые сведения и определить, требуется ли последующее письменное подтверждение.',[
   ['Уведомление при раскрытии','Сторона, раскрывающая конфиденциальные сведения устно, уведомляет другую сторону об их конфиденциальном характере при раскрытии.'],
   detail('Подтверждение в письменном виде','journey_nda_oral_terms','Срок и способ письменного подтверждения','Режим устно раскрываемых сведений подтверждается следующим образом:')
  ]);
  reveal('final_execution');reveal('review_copies');
 }
 if(kind==='cooperation'&&t.slug!=='partnerstvo'&&t.slug!=='dogovor-sovmestnoy-deyatelnosti'){
  add('coop_decisions','journey_coop_reporting','Как стороны обмениваются отчётами и проверяют выполнение совместных планов?','Укажите периодичность отчётов, ответственных, критерии выполнения и порядок согласования корректировок без одностороннего изменения обязательств.',[
   detail('Регулярный отчёт','journey_coop_report_schedule','Форма, периодичность, сведения и получатели','Стороны обмениваются отчётами в согласованном порядке:'),
   detail('По итогам этапов','journey_coop_report_stages','Этапы, критерии и документы подтверждения','Стороны подтверждают выполнение совместных этапов следующим образом:')
  ]);
  add('final_coop_confidentiality','journey_coop_data','Нужно отдельно урегулировать обмен персональными данными?','При обработке персональных данных определите цели, полномочия, меры защиты и основания обработки; договор сам по себе не заменяет требуемые законом основания.',[
   detail('Согласовать порядок обработки','journey_coop_data_terms','Цели, категории данных, роли и меры защиты','Стороны устанавливают следующий порядок обмена и обработки персональных данных:')
  ]);
 }
 if(t.slug==='akt-uslug'){
  append('review_act_volume',[
   detail('Исполнение не завершено на дату акта','journey_act_remaining_scope','Оказанные услуги и оставшийся объём','На дату акта оказаны не все согласованные услуги. Фактический и оставшийся объём:')
  ]);
  append('review_act_timing',[
   detail('Срок изменён соглашением сторон','journey_act_revised_term','Реквизиты соглашения, новый срок и фактическая дата','Срок оказания услуг изменён соглашением сторон:')
  ]);
  const remedy=get('review_act_remedy');
  if(remedy){const prior=remedy.when;remedy.when=(a,v)=>a.act_claims==='Замечания по отдельной части услуг'||(!prior||prior(a,v));}
  append('act_claims',[
   detail('Замечания по отдельной части услуг','journey_act_partial_claim','Принятая часть, спорная часть, конкретные замечания','Заказчик принимает бесспорную часть услуг и заявляет следующие замечания:')
  ]);
 }
 if(t.slug==='akt-priema-peredachi'){
  add('review_handover_condition','journey_handover_tax','Нужно отразить сведения о налоге из основного договора?','Акт отражает фактическую передачу и согласованные в основном договоре налоговые сведения, но не устанавливает новый налоговый режим самостоятельно.',[
   ['НДС отдельно не указан','В акте НДС отдельно не выделяется в соответствии с основным договором и применимым налоговым режимом.'],
   ['Отразить ставку и сумму','В соответствии с основным договором ставка НДС составляет '+f('journey_handover_vat_rate')+'%, сумма '+f('journey_handover_vat_sum')+' руб.',[number('journey_handover_vat_rate','Ставка, %'),number('journey_handover_vat_sum','НДС, ₽')]],
   detail('Указать основание неприменения','journey_handover_vat_basis','Основание и реквизиты основного договора','НДС не предъявляется по следующему основанию:')
  ]);
 }

 if(t.slug==='kuplya-prodazha')moveAfter('sale_rights','transfer');
 if(t.slug==='arenda'){
  add('final_rent_ownership','journey_rent_asset_type','Какой объект передаётся во временное пользование?','Уточните тип объекта; его индивидуальные признаки, адрес и состав остаются в описании предмета договора.',[
   ['Коммерческое помещение','Объект аренды используется в пределах согласованного назначения коммерческого помещения.'],
   ['Складское помещение','Объект аренды используется для согласованных складских операций.'],
   ['Офисное помещение','Объект аренды предназначен для согласованной офисной деятельности.'],
   ['Земельный участок','Объект аренды представляет собой указанный в договоре земельный участок. Допустимое использование определяется применимыми требованиями и договором.'],
   detail('Другое имущество','journey_rent_asset_desc','Вид объекта и его назначение','Объект аренды относится к следующему виду имущества:')
  ],{omit:true});
 }
 if(['arenda-garazha','arenda-zemelnogo-uchastka','arenda-sklada','arenda-ofisa'].includes(t.slug)){
  add('transfer_docs','journey_rent_inventory','Передаётся ли вместе с объектом дополнительное имущество?','При передаче мебели, оборудования, ключей или иных вещей необходимо описать их состояние и порядок возврата в договоре либо приложении.',[
   ['Без дополнительного имущества','Отдельное движимое имущество одновременно с объектом не передаётся, если иное не указано в передаточном документе.'],
   detail('Согласованный перечень','journey_rent_inventory_list','Наименование, количество, состояние и принадлежности','Вместе с объектом передаётся следующее имущество:'),
   detail('Перечень в передаточном акте','journey_rent_inventory_act','Номер и дата документа или порядок его оформления','Состав и состояние передаваемых вместе с объектом вещей фиксируются в акте:')
  ]);
 }
 if(t.slug==='razdel-imushchestva'){
  append('final_settlement_status',[
   ['Состоят в зарегистрированном браке','Стороны заключают соглашение, находясь в зарегистрированном браке.'],
   ['Брак прекращён','Стороны заключают соглашение после прекращения зарегистрированного брака.']
  ]);
  add('final_settlement_status','journey_settlement_marriage_contract','Существуют ли ранее заключённые соглашения об имущественном режиме?','Проверьте брачный договор и прежние соглашения: новый раздел не должен противоречить действующим условиям и правам третьих лиц.',[
   ['Брачный договор не заключался','Стороны подтверждают отсутствие ранее заключённого брачного договора.'],
   detail('Есть брачный договор или соглашение','journey_settlement_previous_terms','Реквизиты и применимые условия прежнего документа','При разделе стороны учитывают ранее установленный имущественный режим:')
  ]);
  append('review_settlement_debt',[
   ['Общие обязательства в рамках соглашения не распределяются','Настоящее соглашение не изменяет обязательства сторон перед кредиторами.'],
   detail('Распределение расходов между супругами','journey_settlement_debt_terms','Обязательство, сумма, платежи и согласие кредитора при необходимости','Стороны согласовали внутреннее распределение расходов по обязательствам; права кредиторов без требуемого согласия не изменяются:')
  ]);
  add('review_settlement_debt','journey_settlement_mortgage','Есть ли имущество, обременённое ипотекой?','Раздел имущества не освобождает автоматически от кредитного обязательства и не прекращает ипотеку. Укажите залогодержателя и согласование, когда оно необходимо.',[
   ['Нет сведений об ипотеке','По сведениям сторон, распределяемое имущество не обременено ипотекой.'],
   detail('Ипотека сохраняется','journey_settlement_mortgage_terms','Объект, банк, договор, остаток и согласование','Стороны учитывают следующие действующие ипотечные обязательства и права залогодержателя:')
  ]);
 }
 if(t.slug==='raspiska-dolga'){
  append('receipt_purpose',[
   detail('Возврат ранее выданной суммы','journey_receipt_return_basis','Реквизиты обязательства, возвращённая сумма или её часть','Денежные средства получены в счёт возврата по следующему обязательству:'),
   detail('Аванс по договору','journey_receipt_advance_basis','Реквизиты договора и назначение аванса','Денежные средства получены в качестве аванса по следующему основанию:'),
   detail('Возмещение расходов','journey_receipt_expense_basis','Документы и основание возмещения','Денежные средства получены в счёт возмещения следующих расходов:')
  ]);
  add('final_receipt_witness','journey_receipt_identity','Как подтверждена личность получателя денежных средств?','Укажите способ проверки личности без публикации лишних персональных данных; расписка удостоверяет факт получения денег, а не подменяет документ, удостоверяющий личность.',[
   ['Документ предъявлен при подписании','Личность получателя денежных средств проверена другой стороной по предъявленному документу.'],
   detail('Иной согласованный способ проверки','journey_receipt_identity_terms','Способ проверки и необходимые сведения','Личность получателя проверена следующим способом:')
  ]);
 }
 if(t.slug==='doverennost-predstavitelstvo'){
  append('authority_doc',[
   detail('Представительство перед организациями','journey_authority_org','Организации, предмет и разрешённые действия','Представитель уполномочивается на следующие действия перед указанными организациями:'),
   detail('Представительство в государственных органах','journey_authority_state','Органы, услуги и разрешённые действия','Представитель уполномочивается на следующие действия в указанных государственных органах:'),
   detail('Получение и подача документов','journey_authority_docs','Перечень документов, получатели и пределы','Представителю поручаются следующие действия с документами:')
  ]);
 }
 if(t.slug==='akt-uslug'){
  add('review_act_volume','journey_act_service_type','По какому виду услуг составляется акт?','Вид услуги определяет, какие результаты и материалы описываются в акте; основные обязательства следуют из исходного договора.',[
   ['Консультационные услуги','Акт относится к фактически оказанным консультационным услугам по указанному договору.'],
   ['Информационные услуги','Акт относится к фактически оказанным информационным услугам по указанному договору.'],
   ['Техническое обслуживание','Акт относится к фактически выполненному техническому обслуживанию по указанному договору.'],
   detail('Иные услуги','journey_act_service_type_other','Вид услуги и описание результата','Акт относится к следующим оказанным услугам:')
  ]);
 }
 if(t.slug==='dogovor-komissii'){
  append('final_agency_price',[
   ['Фиксированное вознаграждение','Согласованное комиссионное вознаграждение составляет '+f('journey_commission_fixed')+' руб.',[number('journey_commission_fixed','Вознаграждение, ₽')]],
   ['Доля согласованной выручки','Комиссионное вознаграждение составляет '+f('journey_commission_rate')+'% от согласованной расчётной базы. База расчёта: '+f('journey_commission_basis')+'.',[{...number('journey_commission_rate','Доля, %'),numeric:{min:0,max:100}},input('journey_commission_basis','База расчёта')]],
   detail('Комбинированная модель','journey_commission_combined','Фиксированная часть, переменная часть, база и сроки','Комиссионное вознаграждение определяется следующим способом:')
  ]);
  append('review_commission_proceeds',[
   detail('По каждому исполненному поручению','journey_commission_proceeds_deal','Срок перечисления, отчёт и допустимые удержания','Выручка по каждой исполненной сделке перечисляется в согласованном порядке:'),
   detail('По итогам отчётного периода','journey_commission_proceeds_period','Период, срок перечисления и сверка','Выручка перечисляется по итогам отчётного периода:')
  ]);
 }
 if(kind==='freeUse'){
  append('final_free_inspection',[
   ['По предварительному согласованию','Передающая сторона вправе проверять сохранность имущества по предварительному согласованию, не препятствуя его разрешённому использованию.'],
   detail('По установленному графику','journey_free_check_schedule','Периодичность, порядок доступа и уведомления','Проверка состояния имущества осуществляется по согласованному графику:')
  ]);
  append('final_free_third_use',[
   ['Только с предварительного согласия','Передача имущества третьему лицу допускается только с предварительного согласия передающей стороны и в пределах закона.'],
   ['Передача третьим лицам не согласована','Получатель не вправе предоставлять имущество третьим лицам без необходимого согласия передающей стороны.']
  ]);
 }
 // Premises templates use one dedicated set of clauses. Remove legacy
 // rent choices that repeat the same decisions under generic wording.
 if(['arenda','arenda-ofisa','subarenda-pomeshcheniya'].includes(t.slug)){
  const legacy=new Set([
   'final_rent_ownership','final_rent_extension','final_rent_utilities','final_rent_meter','final_rent_internet',
   'catalog_rent_broker','catalog_subrent_consent','maintenance','rent_improvements','adapt_rent_return',
   'final_rent_transfer_delay','final_rent_pay_delay','final_rent_damage','final_rent_return_delay',
   'contract_end','contract_notice'
  ]);
  // Only the generic "arenda" template has a separately reviewed, redesigned
  // opening flow and omits six duplicated shared prompts. Office lease and
  // sublease retain the observed reference order and full question set.
  // Acceptance counts for the redesigned generic route are tracked separately.
  if(t.slug==='arenda')for(const id of ['transfer','transfer_docs','specific_condition','contract_force','final_validity','final_appendix'])legacy.add(id);
  m.choices=m.choices.filter(choice=>!legacy.has(choice.id));
  for(const section of m.sections){
   section.text=section.text.split('\n').filter(line=>!Array.from(legacy).some(id=>line.trim()===q(id))).join('\n');
   section.text=section.text.split('\n').filter(line=>line.trim()!==q('premises_disputes')).join('\n');
  }
  const noticeSection=m.sections.find(section=>section.text.includes(q('premises_notices')));
  if(noticeSection)noticeSection.text+='\\n'+q('premises_disputes');
 }
 // Added and moved tokens must be reflected in the model order too. This also
 // keeps advanced settings and conditional groups deterministic on reload.
 const order=Array.from(m.sections.map(s=>s.text).join('\n').matchAll(/\[\[choice:([\w-]+)\]\]/g),r=>r[1]);
 if(reordered)m.choices.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 m.sections=m.sections.filter(s=>s.text.trim());
 return m;
}
