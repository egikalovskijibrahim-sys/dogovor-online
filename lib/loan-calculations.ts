// Contractual interest, not a recommendation of interest rates. Calculations
// assume one full disbursement and no principal payments until the end date.
export const ANNUAL_365='Годовая ставка с базой 365 дней';
export const ANNUAL_ACTUAL='Годовая ставка';
export const BASIS_365='Годовая (365 дней)';
export const BASIS_ACTUAL='Годовая';
type Values=Record<string,string>;
export type LoanBasis='365'|'actual'|'30'|'day';
export function annualBasis(answers:Values):'365'|'actual'|null{
 if(answers.adapt_interest===ANNUAL_365||answers.loan_interest_basis===BASIS_365)return '365';
 if(answers.adapt_interest===ANNUAL_ACTUAL||answers.loan_interest_basis===BASIS_ACTUAL)return 'actual';
 return null;
}
export function loanBasis(answers:Values):LoanBasis|null{
 return annualBasis(answers)||(answers.adapt_interest==='Месячная ставка'||answers.loan_interest_basis==='Месячная'?'30':answers.adapt_interest==='Дневная ставка'||answers.loan_interest_basis==='Дневная'?'day':null);
}
export function loanRateId(answers:Values):string{
 return answers.loan_interest_basis?'rate':answers.adapt_interest==='Месячная ставка'?'monthly_rate':answers.adapt_interest==='Дневная ставка'?'daily_rate':'annual_rate';
}
export function singleLoanTerm(a:Values):boolean{
 return a.loan_transfer!=='Частями по графику'
  &&(!a.final_loan_disbursement||['К определённой дате','При заключении договора'].includes(a.final_loan_disbursement))
  &&(!a.adapt_loan_repayment||a.adapt_loan_repayment==='В конкретную дату');
}
function decimal(raw:string|undefined,scale:number,percent=false){
 const s=(raw||'').replace(/\s/g,'').replace(',','.').replace(percent?/%$/:/$^/,'');
 if(!/^\d+(?:\.\d+)?$/.test(s))return null;
 const [whole,fraction='']=s.split('.');
 if(fraction.length>scale||whole.length>12)return null;
 const denominator=10n**BigInt(fraction.length);
 return {numerator:BigInt(whole)*denominator+BigInt(fraction||'0'),denominator,whole:Number(whole),fraction};
}
const units=['','один','два','три','четыре','пять','шесть','семь','восемь','девять'];
const teens=['десять','одиннадцать','двенадцать','тринадцать','четырнадцать','пятнадцать','шестнадцать','семнадцать','восемнадцать','девятнадцать'];
const tens=['','','двадцать','тридцать','сорок','пятьдесят','шестьдесят','семьдесят','восемьдесят','девяносто'];
const hundreds=['','сто','двести','триста','четыреста','пятьсот','шестьсот','семьсот','восемьсот','девятьсот'];
function form(n:number,one:string,few:string,many:string){return n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many;}
function group(n:number,feminine=false):string{
 const parts=[hundreds[Math.floor(n/100)]];
 n%=100;
 if(n>=10&&n<20)parts.push(teens[n-10]);
 else {parts.push(tens[Math.floor(n/10)]);const u=n%10;parts.push(feminine&&u===1?'одна':feminine&&u===2?'две':units[u]);}
 return parts.filter(Boolean).join(' ');
}
function integerWords(n:number,feminine=false):string{
 if(n===0)return 'ноль';
 const levels=[['',''],['тысяча','тысячи','тысяч'],['миллион','миллиона','миллионов'],['миллиард','миллиарда','миллиардов']];
 const parts:string[]=[];
 for(let i=0;n>0&&i<levels.length;i++){const g=n%1000;n=Math.floor(n/1000);if(g)parts.unshift(group(g,i===1||(i===0&&feminine))+(i?' '+form(g,levels[i][0],levels[i][1],levels[i][2]):''));}
 return parts.join(' ');
}
export function loanRateWords(raw:string|undefined):string{
 const rate=decimal(raw,6,true);if(!rate)return '';
 const fraction=rate.fraction.replace(/0+$/,'');
 if(!fraction)return integerWords(rate.whole);
 const denominatorNames=[['десятая','десятых'],['сотая','сотых'],['тысячная','тысячных'],['десятитысячная','десятитысячных'],['стотысячная','стотысячных'],['миллионная','миллионных']];
 const num=Number(fraction),[one,many]=denominatorNames[fraction.length-1];
 return integerWords(rate.whole,true)+' '+form(rate.whole,'целая','целых','целых')+' '+integerWords(num,true)+' '+form(num,one,many,many);
}
const DAY=86400000;
function day(raw:string|undefined):number|null{
 if(!raw||!/^\d{4}-\d{2}-\d{2}$/.test(raw))return null;
 const n=Date.parse(raw+'T00:00:00Z');
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===raw&&Number(raw.slice(0,4))>=1900?n:null;
}
function cents(n:bigint){return (n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');}
const round=(n:bigint,d:bigint)=>(n*2n+d)/(d*2n);
const leap=(y:number)=>y%4===0&&(y%100!==0||y%400===0);
export function loanInterestTotals(values:Values,rateInput:string|undefined,basis:LoanBasis):Values{
 const empty={loan_calc_days:'',loan_calc_interest:'',loan_calc_total:''};
 const principal=decimal(values.price,2),rate=decimal(rateInput,6,true);
 const start=day(values.loan_issue_date),end=day(values.repayment_date);
 if(start===null||end===null||end<start)return empty;
 const days=BigInt((end-start)/DAY);
 if(!principal||principal.numerator<=0n||!rate)return {...empty,loan_calc_days:days.toString()};
 const principalCents=principal.numerator*100n/principal.denominator;
 // The issuing date is excluded; the repayment date is included.
 let weight=days,den=basis==='30'?30n:basis==='day'?1n:365n;
 if(basis==='actual'){
  weight=0n;den=365n*366n;
  let cursor=start+DAY;
  while(cursor<=end){
   const year=new Date(cursor).getUTCFullYear();
   const next=Date.UTC(year+1,0,1);
   const count=BigInt((Math.min(next,end+DAY)-cursor)/DAY);
   weight+=count*(leap(year)?365n:366n);
   cursor+=Number(count)*DAY;
  }
 }
 const interest=round(principalCents*rate.numerator*weight,rate.denominator*100n*den);
 return {loan_calc_days:days.toString(),loan_calc_interest:cents(interest),loan_calc_total:cents(principalCents+interest)};
}
