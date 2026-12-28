import type {DocumentContent,Template,Values} from './templates';
import type {EditorChoice} from './service-editor';
import {partyRoster} from './party-roster';

type Attachment=NonNullable<DocumentContent['attachments']>[number];
/** Create draft annexes only from the active choices in this document.
 * Never assert that an actual payment, handover or acceptance has taken place. */
export function generatedAttachments(t:Template,answers:Values,choices:EditorChoice[],values:Values,value:(id:string)=>string):Attachment[]{
 const active=new Set(choices.map(c=>c.id));
 const selected=(id:string,...allowed:string[])=>active.has(id)&&allowed.includes(answers[id]);
 const result:Attachment[]=[];
 const line=(label:string,id:string)=>label+': '+(values[id]?.trim()?value(id):'________________')+'.';
 const roster=partyRoster(t,values);
 const head=['К документу: '+t.title+(values.number?' № '+values.number:'')+' от '+value('date')+'.',roster.map(({side,label})=>label+': '+value('party'+side)+'.').join(' ')];
 const make=(id:string,title:string,lines:string[],signers=roster)=>result.push({id,title,lines:[...head,...lines,'Подписи: '+signers.map(({label})=>label+' __________________').join('; ')+'.']});
 const vehicle=!!values.vehicle_model||/автомобил|мотоцикл|транспортн/i.test(t.title);
 const service=/подряд|работ|услуг|ремонт|разработк|обслуживан|перевод|съёмк|съемк|обучени/i.test(t.title)&&!/хранени|аренд|прокат/i.test(t.title);
 const handover=selected('acceptance','По акту','По подробному акту','Двусторонний акт')||selected('supply_transfer_doc','Передаточный акт')||selected('housing_inventory','Отдельным актом')||selected('transfer_docs','По акту')||selected('final_attachment_mode','Проект акта передачи','Проект акта оказанных услуг');
 if(handover){
  const title=service?'Приложение — проект акта сдачи и приёмки результата':'Приложение — проект акта приёма-передачи';
  make('handover-act',title,[
   'Дата фактической передачи или приёмки: __________________. Место: __________________.',
   ...(vehicle?[line('Марка и модель','vehicle_model'),line('VIN','vin'),line('Регистрационный номер','vehicle_plate'),line('ПТС / ЭПТС','pts'),line('СТС','sts')]:[]),
   ...(values.object_address?[line('Адрес объекта','object_address')]:[]),
   ...(values.subject?[line(service?'Согласованное задание':'Предмет','subject')]:[]),
   ...(values.goods_name?[line('Согласованный перечень товаров','goods_name')]:[]),
   ...(values.vehicle_act_place?[line('Согласованное место передачи','vehicle_act_place')]:[]),
   ...(values.vehicle_act_notes?[line('Согласованная комплектность','vehicle_act_notes')]:[]),
   'Объём фактически переданного имущества / принятых работ: __________________.',
   'Состояние, комплектность и замечания в момент передачи: __________________.',
   'Документы и принадлежности, переданные при оформлении акта: __________________.',
   'Настоящий проект заполняется при фактическом исполнении.'
  ]);
 }
 if(selected('vehicle_cash_receipt','Отдельная расписка'))make('cash-receipt','Приложение — проект расписки о получении денег',[
  'Я, '+value('party1')+', подтверждаю получение от '+value('party2')+' денежных средств в сумме __________________ (__________________) руб.',
  'Основание фактического платежа: __________________. Дата получения: __________________.',
  'Остаток к уплате (если имеется): __________________.',
  'Заполняется и подписывается получателем только после фактического расчёта.'
 ],roster.slice(0,1));
 if(selected('final_attachment_mode','Подтверждение исполнения'))make('performance-note','Приложение — проект подтверждения исполнения',[
  'Исполненное обязательство: __________________. Дата исполнения: __________________.',
  'Подтверждающие документы: __________________.',
  'Замечания участников: __________________.'
 ]);
 if(selected('final_attachment_mode','Перечень приложений'))make('attachment-index','Приложение — перечень сопроводительных документов',[
  selected('final_appendix','Указать условия')?line('Согласованный перечень','final_appendix_terms'):'Наименования, номера и даты документов: __________________.',
  'Количество листов и экземпляров: __________________.'
 ]);
 if(selected('termination_final_act','Да'))make('settlement-note','Приложение — проект акта взаиморасчётов',[
  'Дата сверки: __________________. Обязательства на дату сверки: __________________.',
  'Фактически уплачено: __________________. Согласованный остаток: __________________.'
 ]);
 return result;
}
