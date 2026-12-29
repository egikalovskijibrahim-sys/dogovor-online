import type {DocumentContent,Template,Values} from './templates';
import type {EditorChoice} from './service-editor';
import {partyRoster} from './party-roster';
import {contractKind} from './contract-models';

type Attachment=NonNullable<DocumentContent['attachments']>[number];
/** Create draft annexes only from the active choices in this document.
 * Never assert that an actual payment, handover or acceptance has taken place. */
export function generatedAttachments(t:Template,answers:Values,choices:EditorChoice[],values:Values,value:(id:string)=>string,isActiveField:(id:string)=>boolean):Attachment[]{
 const active=new Set(choices.map(c=>c.id));
 const selected=(id:string,...allowed:string[])=>active.has(id)&&allowed.includes(answers[id]);
 const result:Attachment[]=[];
 const line=(label:string,id:string)=>label+': '+(values[id]?.trim()?value(id):'________________')+'.';
 const fieldLine=(label:string,id:string)=>isActiveField(id)?[line(label,id)]:[];
 const filledLine=(label:string,id:string)=>isActiveField(id)&&values[id]?.trim()?[line(label,id)]:[];
 const roster=partyRoster(t,values);
 const head=['К документу: '+t.title+(values.number?' № '+values.number:'')+' от '+value('date')+'.',roster.map(({side,label})=>label+': '+value('party'+side)+'.').join(' ')];
 const make=(id:string,title:string,lines:string[],signers=roster)=>result.push({id,title,lines:[...head,...lines,'Подписи:',...signers.map(({label})=>label+': __________________')]});
 const vehicle=isActiveField('vehicle_model');
 const kind=contractKind(t);
 const cargo=kind==='cargo';
 const rights=kind==='assignment';
 const service=['work','service','serviceBase','digital','education','cargo'].includes(kind);
 const explicitVehicleAnnex=t.slug==='kuplya-prodazha-avto'&&selected('final_appendix','Указать условия');
 const handover=(explicitVehicleAnnex&&selected('vehicle_appendix_act','Да'))||selected('acceptance','По акту','По подробному акту','Двусторонний акт')||selected('supply_transfer_doc','Передаточный акт')||selected('housing_inventory','Отдельным актом')||selected('transfer_docs','По акту')||selected('final_attachment_mode','Проект акта передачи','Проект акта оказанных услуг');
 // A standalone act is already the relevant document; do not append a second
 // draft act merely because the parties describe its evidence.
 if(t.slug==='yuridicheskie-uslugi'){
  make('handover-act','Приложение — форма акта сдачи и приёмки юридических услуг',[
   'Дата составления акта: __________________. Место составления: __________________.',
   ...filledLine('Документы по поручению','opening_legal_docs'),
   ...filledLine('Суд или инстанция','legal_court_instance'),
   ...filledLine('Спор и участники','opening_legal_court'),
   ...filledLine('Переговоры','opening_legal_talks'),
   ...filledLine('Иное юридическое поручение','opening_legal_other'),
   'Фактически выполненные работы или оказанные услуги, переданные результаты: __________________.',
   'Период оказания услуг: __________________. Стоимость принятых услуг: __________________ руб.',
   'Замечания к объёму, срокам и качеству либо отсутствие замечаний: __________________.',
   'Остаток оплаты и иные сведения о расчётах: __________________.',
   'Акт заполняется при фактическом оказании и приёмке услуг; настоящая форма сама по себе не подтверждает их выполнение.'
  ]);
 }else if(kind==='exchange'&&t.slug==='mena'&&selected('transfer','Одновременная передача по акту','Раздельные даты передачи')){
  make('exchange-handover','Приложение — проект двустороннего акта передачи',[
   ...filledLine('Имущество стороны 1','object1'),
   ...filledLine('Согласованная оценка стороны 1, ₽','exchange_1_value'),
   'Дата, состояние, комплект и замечания при фактической передаче первой вещи: __________________.',
   ...filledLine('Имущество стороны 2','object2'),
   ...filledLine('Согласованная оценка стороны 2, ₽','exchange_2_value'),
   'Дата, состояние, комплект и замечания при фактической передаче второй вещи: __________________.',
   'Документы и принадлежности, фактически переданные каждой стороной: __________________.',
   'Проект заполняется и подписывается только при фактическом исполнении.'
  ]);
 }else if(handover&&!['akt-uslug','akt-priema-peredachi','akt-sverki'].includes(t.slug)){
  const title=cargo?'Приложение — проект акта о выполнении перевозки':rights?'Приложение — проект акта передачи документов и материалов':service?'Приложение — проект акта сдачи и приёмки результата':'Приложение — проект акта приёма-передачи';
  make('handover-act',title,[
   cargo?'Дата фактического завершения перевозки: __________________.':service?'Дата фактической сдачи и приёмки результата: __________________.':rights?'Дата фактической передачи документов и материалов: __________________.':'Дата фактической передачи: __________________. Место передачи: __________________.',
   ...fieldLine('Марка и модель','vehicle_model'),...fieldLine('VIN','vin'),...fieldLine('Регистрационный номер','vehicle_plate'),...fieldLine('ПТС / ЭПТС','pts'),...fieldLine('СТС','sts'),
   ...filledLine('Адрес объекта','object_address'),
   ...filledLine(service?'Согласованное задание':rights?'Объект права':'Предмет','subject'),
   ...filledLine('Груз','cargo_name'),...filledLine('Место отправления','cargo_from'),...filledLine('Место доставки','cargo_to'),...filledLine('Получатель','recipient'),
   ...filledLine('Регистрация или идентификатор права','registration'),
   ...filledLine('Согласованный перечень товаров','goods_name'),
   ...filledLine('Согласованное место передачи','vehicle_act_place'),
   ...filledLine('Согласованная комплектность','vehicle_act_notes'),
   ...filledLine('Согласованные документы','vehicle_act_documents'),
   ...(cargo?[
    'Фактически выполненная перевозка и сведения о доставке: __________________.',
    'Состояние и количество груза, замечания и расхождения: __________________.',
    'Транспортные и сопроводительные документы: __________________.'
   ]:rights?[
    'Фактически переданные документы и материалы, сведения об объекте: __________________.',
    'Переданные носители, доступы и подтверждающие документы (при наличии): __________________.',
    'Замечания сторон: __________________.'
   ]:service?[
    'Фактически выполненные работы или оказанные услуги: __________________.',
    'Результат, качество и замечания при приёмке: __________________.',
    'Переданные результаты и подтверждающие документы: __________________.'
   ]:vehicle?[
    'Фактический пробег и состояние транспортного средства: __________________.',
    'Переданные ключи, принадлежности, комплектность и замечания: __________________.',
    'Переданные документы на транспортное средство: __________________.'
   ]:[
    'Фактически переданное имущество, количество и комплектность: __________________.',
    'Состояние имущества и замечания при передаче: __________________.',
    'Переданные вместе с имуществом документы и принадлежности: __________________.'
   ]),
   'Настоящий проект заполняется при фактическом исполнении.'
  ]);
 }
 // The installment table already produces its own annex. Do not duplicate it.
 if(explicitVehicleAnnex&&selected('vehicle_appendix_schedule','Да')&&!isActiveField('installment_rows'))make('vehicle-payment-draft','Приложение — проект графика платежей',[
  'Согласованная цена автомобиля: '+value('price')+' руб.',
  'Дата платежа: __________________. Сумма: __________________ руб.',
  'Дата платежа: __________________. Сумма: __________________ руб.',
  'Стороны заполняют и подписывают проект в соответствии с согласованными условиями оплаты.'
 ]);
 if(selected('vehicle_cash_receipt','Отдельная расписка'))make('cash-receipt','Приложение — проект расписки о получении денег',[
  'Я, '+value('party1')+', подтверждаю получение от '+value('party2')+' денежных средств в сумме __________________ (__________________) руб.',
  'Основание фактического платежа: __________________. Дата получения: __________________.',
  'Остаток к уплате (если имеется): __________________.',
  'Заполняется и подписывается получателем только после фактического расчёта.'
 ],roster.slice(0,1));
 if(selected('loan_issue_receipt','Подготовить расписку'))make('loan-issue-receipt','Приложение — проект расписки заёмщика о получении денег',[
  'Получатель: '+value('party2')+'. Лицо, передающее деньги: '+value('party1')+'.',
  'Фактически полученная сумма: __________________ руб. (прописью: __________________).',
  'Дата и место фактической передачи: __________________.',
  'Основание получения: указанный договор займа.',
  'Проект заполняется и подписывается заёмщиком только после получения соответствующей суммы.'
 ],roster.slice(1,2));
 if(selected('loan_return_receipt','Подготовить расписку'))make('loan-return-receipt','Приложение — проект расписки займодавца о возврате денег',[
  'Получатель платежа: '+value('party1')+'. Лицо, возвращающее деньги: '+value('party2')+'.',
  'Фактически полученная сумма: __________________ руб. (прописью: __________________).',
  'Дата и место фактического платежа: __________________.',
  'Из них основной долг: __________________; проценты (если предусмотрены): __________________.',
  'Остаток обязательств: __________________.',
  'Проект заполняется и подписывается займодавцем только после фактического получения денег.'
 ],roster.slice(0,1));
 if(selected('final_attachment_mode','Подтверждение исполнения'))make('performance-note','Приложение — проект подтверждения исполнения',[
  'Исполненное обязательство: __________________. Дата исполнения: __________________.',
  'Подтверждающие документы: __________________.',
  'Замечания участников: __________________.'
 ]);
 // The structured annex table is already an appendix in both export formats.
 // Do not generate a second blank list when the list table is active.
 if(selected('final_attachment_mode','Перечень приложений')&&!isActiveField('review_annex_rows'))make('attachment-index','Приложение — перечень сопроводительных документов',[
  selected('final_appendix','Указать условия')?line('Согласованный перечень','final_appendix_terms'):'Наименования, номера и даты документов: __________________.',
  'Количество листов и экземпляров: __________________.'
 ]);
 if(selected('termination_final_act','Да'))make('settlement-note','Приложение — проект акта взаиморасчётов',[
  'Дата сверки: __________________. Обязательства на дату сверки: __________________.',
  'Фактически уплачено: __________________. Согласованный остаток: __________________.'
 ]);
 return result;
}
