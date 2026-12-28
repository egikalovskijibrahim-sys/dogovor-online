// Monetary calculations for the vehicle sale editor. The explicitly selected
// price treatment determines the result; no tax rate is assumed.
export const VAT_INCLUDED='Включён в указанную стоимость';
export const VAT_ON_TOP='Начисляется сверх указанной стоимости';

function nonnegativeDecimal(value:string|undefined):number|null{
 const normalized=(value||'').replace(/\s/g,'').replace(',','.');
 if(!/^\d+(?:\.\d+)?$/.test(normalized))return null;
 const n=Number(normalized);
 return Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER/100?n:null;
}

export function vehicleTaxTotals(values:Record<string,string>):Record<string,string>{
 const empty={vehicle_tax_amount:'',vehicle_total_due:''};
 const price=nonnegativeDecimal(values.price),rate=nonnegativeDecimal(values.vehicle_tax_rate);
 const mode=values.vehicle_tax_price_mode;
 if(price===null||rate===null||rate>100||![VAT_INCLUDED,VAT_ON_TOP].includes(mode))return empty;
 const amount=mode===VAT_INCLUDED?price*rate/(100+rate):price*rate/100;
 const tax=Math.round((amount+Number.EPSILON)*100)/100;
 const total=mode===VAT_INCLUDED?price:price+tax;
 if(total>Number.MAX_SAFE_INTEGER/100)return empty;
 return {vehicle_tax_amount:tax.toFixed(2),vehicle_total_due:total.toFixed(2)};
}
