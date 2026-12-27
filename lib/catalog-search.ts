import type {Template} from './templates';

/** Search title, category and description by individual words, independently of punctuation. */
export function normalizeCatalogText(value:string):string{
 return value.toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
const aliases:Record<string,string>={
 'kuplya-prodazha-avto':'дкп авто автомобиль купля продажа машины',
 'okazanie-uslug':'услуга исполнитель заказчик',
 'trudovoy':'работа найм сотрудника',
 'dogovor-arendy-kvartiry':'квартира жилье найм аренда',
 'raspiska-dolga':'расписка заем возврат денег'
};
export function matchesCatalogQuery(template:Template,query:string):boolean{
 const terms=normalizeCatalogText(query).split(' ').filter(Boolean);
 const text=normalizeCatalogText([template.title,template.short,template.description,template.category,aliases[template.slug]||''].join(' '));
 return terms.every(term=>text.includes(term));
}
