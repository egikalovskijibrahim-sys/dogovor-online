import type {Template} from './templates';

/** Normalize punctuation, case and Russian ё/е without losing word boundaries. */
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
// Conservative Russian inflection normalization (not a full linguistic parser).
// Strip the longest noun/adjective ending only if at least three letters remain.
// Keep short words, acronyms and numbers unchanged.
const endings=['иями','ями','ами','ией','ию','ия','ие','ии','ий','ием','иям','иях',
 'ого','ему','ому','ыми','ими','его','ая','яя','ое','ее','ый','ой','ые','их','ых','ую','юю',
 'ев','ов','ей','ью','ам','ям','ах','ях','ом','ем','ою','ею','а','я','у','ю','е','и','ы','о','ь','й']
 .sort((a,b)=>b.length-a.length);
function searchStem(word:string):string{
 if(!/^[а-я]{4,}$/.test(word))return word;
 for(const ending of endings){
  if(word.endsWith(ending)&&word.length-ending.length>=3)return word.slice(0,-ending.length);
 }
 return word;
}
function words(value:string):string[]{return normalizeCatalogText(value).split(' ').filter(Boolean);}
export function matchesCatalogQuery(template:Template,query:string):boolean{
 const terms=words(query);
 if(!terms.length)return true;
 const tokens=words([template.title,template.short,template.description,template.category,aliases[template.slug]||''].join(' '));
 const stems=new Set(tokens.map(searchStem));
 return terms.every(term=>tokens.some(token=>token.startsWith(term))||stems.has(searchStem(term)));
}
