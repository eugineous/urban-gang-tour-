// Strict client-only validation for the Payments desk.
type Result={status:number;data:any};
export const confirmed=(r:Result)=>r.status>=200&&r.status<300&&r.data?.ok===true&&!r.data.error;
export const validId=(x:unknown)=>(typeof x==='number'||typeof x==='string'&&/^\d+$/.test(x))&&Number.isSafeInteger(Number(x))&&Number(x)>0;
export const validAmount=(x:unknown)=>(typeof x==='number'||typeof x==='string'&&/^\d+(\.\d+)?$/.test(x))&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=Number.MAX_SAFE_INTEGER;
export const eventList=(r:Result)=>confirmed(r)&&Array.isArray(r.data.rows)&&r.data.rows.every((e:any)=>e&&validId(e.id)&&typeof e.name==='string'&&e.name.trim())&&new Set(r.data.rows.map((e:any)=>Number(e.id))).size===r.data.rows.length?r.data.rows:null;
export const verifiedPaymentDetail=(r:Result,id:number)=>{
 const d=r.data;
 if(!confirmed(r)||!d?.event||Number(d.event.id)!==id||d.access?.payments!==true||!Array.isArray(d.payments)||!d.payments.every((p:any)=>p&&validId(p.id)&&Number(p.event_id)===id&&validAmount(p.amount)&&typeof p.reference==='string'&&typeof p.method==='string'&&validDate(p.paid_on))||new Set(d.payments.map((p:any)=>Number(p.id))).size!==d.payments.length||!validAmount(d.payments.reduce((sum:number,p:any)=>sum+Number(p.amount),0))||!(d.event.agreed_amount===null||validAmount(d.event.agreed_amount)))return null;
 if(d.access.payouts===true&&(!Array.isArray(d.payouts)||!d.payouts.every((p:any)=>validAmount(p.amount)&&typeof p.paid==='boolean')))return null;
 if(d.access.budgets===true&&!(d.latestBudget===null||(d.latestBudget&&typeof d.latestBudget.data==='object'&&d.latestBudget.data!==null)))return null;
 return d;
};
export const sameEventHeader=(a:any,b:any)=>['id','name','school','event_date','distance_band','agreed_amount','next_due_date','status','updated_at'].every(k=>String(a?.[k]??'')===String(b?.[k]??''));
export const acknowledgedRow=(r:Result,id?:number)=>confirmed(r)&&validId(r.data.row?.id)&&(id===undefined||Number(r.data.row.id)===id)?r.data.row:null;

export const PAYMENT_LOCK_KEY='ugt:event-finance:pending:payments';
type StorageLike=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export function pendingPaymentEvent(storage:StorageLike):number|null{
  const value=storage.getItem(PAYMENT_LOCK_KEY);
  if(value===null)return null;
  if(!validId(value))throw Error('invalid payment safety marker');
  return Number(value);
}
export function writePaymentLock(storage:StorageLike,id:number|null):boolean{
  if(id===null)storage.removeItem(PAYMENT_LOCK_KEY);
  else{if(!validId(id))return false;storage.setItem(PAYMENT_LOCK_KEY,String(id));}
  return pendingPaymentEvent(storage)===id;
}
const date=(v:unknown)=>String(v??'').slice(0,10);
const validDate=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date(v))&&Number.isFinite(Date.parse(date(v)))&&new Date(Date.parse(date(v))).toISOString().slice(0,10)===date(v);
const norm=(x:unknown)=>String(x??'').trim().toLowerCase();
export const duplicateReference=(rows:any[],reference:string)=>!!norm(reference)&&rows.some(p=>norm(p.reference)===norm(reference));
export function paymentMatches(row:any,submitted:{eventId:number;amount:number;method:string;reference:string;paidOn:string}){
 return !!row&&validId(row.id)&&validId(row.event_id)&&Number(row.event_id)===submitted.eventId&&validAmount(row.amount)&&Number(row.amount)===submitted.amount&&row.method===submitted.method&&row.reference===submitted.reference&&validDate(row.paid_on)&&(!submitted.paidOn||date(row.paid_on)===submitted.paidOn)&&row.invoice_id==null;
}

export const genuinePaymentReference=(value:string)=>value.trim().length>0&&value.trim().length<=100&&!/[\u0000-\u001f\u007f]/.test(value.trim());
export function manualPaymentAck(r:Result,input:{eventId:number;invoiceId?:number|null;amount:number;method:string;reference:string;paidOn?:string}){
 const d=r.data,p=d?.row;
 if(!confirmed(r)||d.paymentRecordVersion!==1||typeof d.replayed!=='boolean'||!p||!validId(p.id)||Number(p.event_id)!==input.eventId||Number(p.amount)!==input.amount||p.method!==input.method||!validDate(p.paid_on)||(input.paidOn&&date(p.paid_on)!==input.paidOn))return null;
 if(d.replayed?norm(p.reference)!==norm(input.reference):p.reference!==input.reference)return null;
 if(input.invoiceId==null){if(p.invoice_id!=null||d.invoiceStatus!==null||d.receipt!==null)return null;}
 else if(Number(p.invoice_id)!==input.invoiceId||!['part-paid','paid'].includes(d.invoiceStatus)|| (d.invoiceStatus==='paid'?(!validId(d.receipt?.id)||typeof d.receipt?.doc_number!=='string'||!d.receipt.doc_number):d.receipt!==null))return null;
 return d;
}

const parseLines=(value:any)=>{try{return typeof value==='string'?JSON.parse(value):value}catch{return null}};
function checkedTotal(value:any){
 const lines=parseLines(value);
 if(!Array.isArray(lines)||!lines.length||!lines.every(l=>l&&Number.isSafeInteger(l.qty)&&l.qty>0&&Number.isSafeInteger(l.amount)&&l.amount>=0))return null;
 const total=lines.reduce((sum:number,l:any)=>sum+l.qty*l.amount,0);
 return Number.isSafeInteger(total)&&total>0?total:null;
}
export function verifiedInvoiceSnapshot(result:Result,invoiceId:number,eventId?:number){
 if(!confirmed(result)||!Array.isArray(result.data.rows))return null;
 const rows=result.data.rows;
 const matches=rows.filter((r:any)=>r&&Number(r.id)===invoiceId);
 if(matches.length!==1)return null;
 const row=matches[0],total=checkedTotal(row.lines);
 if(row.doc_type!=='invoice'||!validId(row.event_id)||(eventId!==undefined&&Number(row.event_id)!==eventId)||typeof row.doc_number!=='string'||total===null||!validAmount(row.paid)||!Number.isSafeInteger(Number(row.paid))||Number(row.paid)>total)return null;
 const paid=Number(row.paid),status=paid===total?'paid':paid>0?'part-paid':'sent';
 if(row.status!==status)return null;
 const receipts=rows.filter((r:any)=>r?.doc_type==='receipt'&&Number(r.invoice_id)===invoiceId);
 if(status==='paid'){
  if(receipts.length!==1||!validId(receipts[0].id)||receipts[0].status!=='issued'||Number(receipts[0].event_id)!==Number(row.event_id)||checkedTotal(receipts[0].lines)!==total||typeof receipts[0].doc_number!=='string')return null;
 }else if(receipts.length)return null;
 return {row,total,paid,status,receipt:receipts[0]??null};
}
export const verifiedInvoiceReadback=(result:Result,submitted:{invoiceId:number;eventId:number;amount:number},before:any,ack:any)=>{
 const snap=verifiedInvoiceSnapshot(result,submitted.invoiceId,submitted.eventId);
 if(!snap||snap.row.doc_number!==before.row.doc_number||snap.total!==before.total||snap.status!==ack.invoiceStatus||(!ack.replayed&&snap.paid!==before.paid+submitted.amount)||snap.paid<submitted.amount)return null;
 if(ack.receipt&&(Number(snap.receipt?.id)!==Number(ack.receipt.id)||snap.receipt?.doc_number!==ack.receipt.doc_number))return null;
 return snap;
}
