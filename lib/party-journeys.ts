import type {Template} from './templates';
import {expansionBySlug} from './expanded-templates';

// Role options are based on the actual contracting parties, not on a category
// heuristic. Values remain stable for previously saved drafts.
const status = {
 F:'Физическое лицо', I:'Индивидуальный предприниматель',
 L:'Юридическое лицо', S:'Самозанятый', X:'Иностранный гражданин',
 U:'Учредитель организации', O:'Иной правовой статус'
} as const;
type Key=keyof typeof status;
type Profile={options:[string,string];order?:[number,number]};
const profiles:Record<string,Profile>={};
function register(slugs:string,a:string,b:string,order?:[number,number]){
 for(const slug of slugs.split(' '))profiles[slug]={options:[a,b],order};
}
register('zaim procentny-zaim besprocentny-zaim','FLIU','FLI');
register('kuplya-prodazha-avto kuplya-prodazha dareniye darenie-avtomobilya dogovor-arendy-komnaty dogovor-arendy-doma naym-zhilya arenda-parkinga arenda-zemelnogo-uchastka arenda-oborudovaniya','FLI','FLI');
register('dogovor-postavki postavka','LIF','LIF');
register('dogovor-hraneniya hranenie dogovor-hraneniya-platnogo','LIF','LIF');
register('podryad remont-kvartiry dogovor-stroitelstva dogovor-podryada-stroitelstvo','FLI','FSXIL');
register('dogovor-montazha','LIFX','LIFSX');
register('dogovor-remonta-pomeshcheniya','LIFX','LISX');
register('dogovor-uborki-pomeshcheniya kliningovye-uslugi','LIF','LIFSX');
register('dogovor-konsultacii dogovor-konsultacionnyh-uslug yuridicheskie-uslugi buhgalterskie-uslugi','FIL','FISL');
register('okazanie-uslug','FIL','FISLX');
register('dogovor-fotosyomki fotograf-uslugi dogovor-videosemki videosemka','FIL','FISLX');
register('arenda subarenda-pomeshcheniya arenda-sklada arenda-ofisa','FSLI','FSLI');
register('arenda-garazha','FLI','FXLI');
register('arenda-avtomobilya','FLI','FLIX');
register('dogovor-arendy-kvartiry','FSLI','FXLI');
register('franshiza','LI','LI');
register('obuchenie','FIL','FISL',[2,1]);
register('repetitorstvo','FIL','FISL',[2,1]);
register('dogovor-perevozki-gruza perevozka-gruza','FIL','IL',[2,1]);
register('prokat','SIL','FIL',[2,1]);
register('bezvozmezdnoe-polzovanie polzovanie-avtomobilem','LIFX','LIFX',[2,1]);
register('ustupka-trebovaniya dogovor-porucheniya agentskiy-dogovor mena','FIL','FIL');
register('dogovor-komissii','LIFX','LIFX');
register('nda licenzionny-dogovor','FILX','FILX');
register('avtorskiy-zakaz','LIFX','IFX');
register('trudovoy','LIF','FX');
// Remote employment has a natural-person employee; retain the foreign worker
// option, even though its reference does not expose a separate status selector.
register('distancionny-trudovoy','IL','FX');
register('dogovor-zaloga dogovor-rassrochki','FIL','FIL');
register('remont-avtomobilya','FIL','FSIL');
register('remont-tehniki','FLI','FSIL');
register('dopolnitelnoe-soglashenie rastorzhenie-dogovora','LIFSO','LIFSO');
export const partyProfileSlugs=Object.keys(profiles);
export function partyQuestionOrder(t:Template):number[] {
 return profiles[t.slug]?.order||[1,2];
}
export function primaryPartyStatuses(t:Template,side:number,legacy:string[],selected?:string):string[]{
 const expanded=expansionBySlug.get(t.slug);
 const expansionProfile:Profile|undefined=expanded?.kind==='supply'?{options:['IL','IL']}:expanded?.kind==='cargo'?{options:['FIL','IL']}:undefined;
 const profile=profiles[t.slug]||expansionProfile;
 if(!profile||side>2)return legacy;
 const options:string[]=Array.from(profile.options[side-1]||'').map(k=>status[k as Key]);
 // A selected older value can still be edited and exported; don't silently
 // change saved identity when the basic menu changes.
 if(selected&&legacy.includes(selected)&&!options.includes(selected))options.push(selected);
 return options;
}
export function statusOptionText(t:Template,side:number,value:string):string{
 if(['arenda','arenda-ofisa','subarenda-pomeshcheniya'].includes(t.slug)&&value==='Самозанятый')return 'Самозанятый гражданин';
 if(t.slug==='trudovoy'&&side===2&&value==='Физическое лицо')return 'Гражданин России';
 return value;
}
