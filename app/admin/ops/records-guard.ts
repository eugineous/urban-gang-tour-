// Strict client-only validation for the Payments and Suppliers desks.
type Result={status:number;data:any};
export const confirmed=(r:Result)=>r.status>=200&&r.status<300&&r.data?.ok===true&&!r.data.error;
export const validId=(x:unknown)=>Number.isSafeInteger(Number(x))&&Number(x)>0;
export const validAmount=(x:unknown)=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x))&&Number(x)>=0;
export const eventList=(r:Result)=>confirmed(r)&&Array.isArray(r.data.rows)&&r.data.rows.every((e:any)=>validId(e.id)&&typeof e.name==='string')?r.data.rows:null;
export const verifiedPaymentDetail=(r:Result,id:number)=>{
 const d=r.data;
 if(!confirmed(r)||!d?.event||Number(d.event.id)!==id||d.access?.payments!==true||!Array.isArray(d.payments)||!d.payments.every((p:any)=>validId(p.id)&&Number(p.event_id)===id&&validAmount(p.amount))||!(d.event.agreed_amount===null||validAmount(d.event.agreed_amount)))return null;
 if(d.access.payouts===true&&(!Array.isArray(d.payouts)||!d.payouts.every((p:any)=>validAmount(p.amount)&&typeof p.paid==='boolean')))return null;
 if(d.access.budgets===true&&!(d.latestBudget===null||(d.latestBudget&&typeof d.latestBudget.data==='object'&&d.latestBudget.data!==null)))return null;
 return d;
};
export const sameEventHeader=(a:any,b:any)=>['id','name','school','event_date','distance_band','agreed_amount','next_due_date','status','updated_at'].every(k=>String(a?.[k]??'')===String(b?.[k]??''));
export const acknowledgedRow=(r:Result,id?:number)=>confirmed(r)&&validId(r.data.row?.id)&&(id===undefined||Number(r.data.row.id)===id)?r.data.row:null;
export const supplierList=(r:Result)=>confirmed(r)&&Array.isArray(r.data.rows)&&r.data.rows.every((s:any)=>validId(s.id)&&typeof s.name==='string'&&typeof s.category==='string'&&validAmount(s.default_rate))?r.data.rows:null;
export const sameSupplier=(a:any,b:any)=>['id','name','category','phone','email','address','default_rate','notes','last_used_at'].every(k=>String(a?.[k]??'')===String(b?.[k]??''));
