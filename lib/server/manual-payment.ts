// Atomic manual finance recording. Does not initiate a transfer or charge.
// No schema rewrite: historical ambiguous references are preserved and blocked
// for reconciliation. The advisory lock serializes writers using this routine
// within ONE PostgreSQL database, not independent providers or direct SQL.
export class PaymentRecordError extends Error {
  code:string; status:number;
  constructor(code:string,status=400){super(code);this.code=code;this.status=status;}
}
type QueryClient={query<T=any>(sql:string,params?:any[]):Promise<{rows:T[]}>};
type PaymentInput={eventId:number|null;invoiceId:number|null;amount:number;method:string;reference:string;paidOn:string;hasDate:boolean};
function fail(code:string,status=409):never{throw new PaymentRecordError(code,status)}
const methods=new Set(['mpesa','bank','cash','cheque','other']);
function nullableId(value:unknown):number|null{
  if(value===null||value===undefined||value==='')return null;
  if(!(typeof value==='number'||typeof value==='string'&&/^\d+$/.test(value)))throw new PaymentRecordError('invalid_payment_target');
  const n=Number(value);
  if(!Number.isInteger(n)||n<1||n>2147483647)throw new PaymentRecordError('invalid_payment_target');
  return n;
}
function validDay(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(Date.parse(value)).toISOString().slice(0,10)===value;}
function dateText(value:any){return value instanceof Date?value.toISOString().slice(0,10):String(value??'').slice(0,10);}
function nairobiDay(now:Date){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');
}
export function parseManualPayment(raw:any,now=new Date()):PaymentInput{
  const eventId=nullableId(raw?.eventId),invoiceId=nullableId(raw?.invoiceId);
  if(eventId===null&&invoiceId===null)throw new PaymentRecordError('missing_eventId');
  const amount=raw?.amount;
  if(typeof amount!=='number'||!Number.isInteger(amount)||amount<1||amount>2147483647)throw new PaymentRecordError('bad_amount');
  const method=typeof raw?.method==='string'?raw.method.trim().toLowerCase():'mpesa';
  if(!methods.has(method))throw new PaymentRecordError('invalid_payment_method');
  const reference=typeof raw?.reference==='string'?raw.reference.trim():'';
  // A recorded cash receipt or other genuine evidence reference is also
  // required. Never fabricate references or infer a historic receipt.
  if(!reference||reference.length>100||/[\u0000-\u001f\u007f]/.test(reference))throw new PaymentRecordError('verified_payment_reference_required');
  const hasDate=raw?.paidOn!==undefined&&raw?.paidOn!==null&&raw?.paidOn!=='';
  const paidOn=hasDate&&typeof raw.paidOn==='string'?raw.paidOn:hasDate?'':nairobiDay(now);
  if(!validDay(paidOn))throw new PaymentRecordError('invalid_payment_date');
  return {eventId,invoiceId,amount,method,reference,paidOn,hasDate};
}
function json(value:any){return typeof value==='string'?JSON.parse(value):value;}
function invoiceTotal(lines:any){
  const parsed=json(lines);
  if(!Array.isArray(parsed)||!parsed.length||!parsed.every(l=>l&&Number.isSafeInteger(l.qty)&&l.qty>0&&Number.isSafeInteger(l.amount)&&l.amount>=0))fail('invoice_amount_unverified');
  const total=parsed.reduce((sum:number,l:any)=>sum+l.qty*l.amount,0);
  if(!Number.isSafeInteger(total)||total<=0)fail('invoice_amount_unverified');
  return total;
}
const equalId=(a:any,b:any)=>a==null?b==null:b!=null&&Number(a)===Number(b);
const samePayment=(row:any,input:PaymentInput,eventId:number,explicitDate:boolean)=>
  !!row&&Number(row.event_id)===eventId&&equalId(row.invoice_id,input.invoiceId)&&Number(row.amount)===input.amount&&row.method===input.method&&
  String(row.reference??'').trim().toLowerCase()===input.reference.toLowerCase()&&(!explicitDate||dateText(row.paid_on)===input.paidOn);
const selectPayment='SELECT id,event_id,invoice_id,amount,paid_on::text AS paid_on,method,reference,created_at FROM ops_payments';
async function invoiceSnapshot(client:QueryClient,id:number,invoice:any,total:number){
  const paidRows=(await client.query('SELECT COALESCE(SUM(amount),0) AS paid, COUNT(*) FILTER (WHERE amount<=0 OR amount IS NULL) AS invalid FROM ops_payments WHERE invoice_id=$1',[id])).rows;
  const paid=Number(paidRows[0]?.paid);
  if(!Number.isSafeInteger(paid)||paid<0||paid>total||Number(paidRows[0]?.invalid)!==0)fail('invoice_ledger_requires_reconciliation');
  const status=paid===total?'paid':paid>0?'part-paid':'sent';
  if(invoice.status!==status)fail('invoice_ledger_requires_reconciliation');
  const receipts=(await client.query("SELECT id,doc_number,event_id,invoice_id,bill_to,lines,status FROM ops_documents WHERE invoice_id=$1 AND doc_type='receipt' ORDER BY id LIMIT 2",[id])).rows;
  if(status==='paid'){
    if(receipts.length!==1||receipts[0].status!=='issued'||!equalId(receipts[0].event_id,invoice.event_id)||invoiceTotal(receipts[0].lines)!==total)fail('invoice_receipt_requires_reconciliation');
  }else if(receipts.length!==0)fail('invoice_receipt_requires_reconciliation');
  return {paid,status,receipt:receipts[0]?{id:Number(receipts[0].id),doc_number:receipts[0].doc_number}:null};
}
async function createReceipt(client:QueryClient,invoice:any,total:number,eventId:number,year:number){
  await client.query("INSERT INTO ops_doc_counters (doc_type,year,counter) VALUES ('receipt',$1,0) ON CONFLICT (doc_type,year) DO NOTHING",[year]);
  const counter=(await client.query("UPDATE ops_doc_counters SET counter=counter+1 WHERE doc_type='receipt' AND year=$1 RETURNING counter",[year])).rows[0]?.counter;
  if(!Number.isSafeInteger(Number(counter))||Number(counter)<1)fail('receipt_counter_unverified');
  const number='UGT-RCT-'+year+'-'+String(counter).padStart(3,'0');
  const rows=(await client.query("INSERT INTO ops_documents (doc_type,doc_number,event_id,source_budget_id,invoice_id,bill_to,lines,payment_terms,due_date,pay_details,notes,status) VALUES ('receipt',$1,$2,NULL,$3,$4,$5,'',NULL,'',$6,'issued') RETURNING id,doc_number",[
    number,eventId,Number(invoice.id),JSON.stringify(json(invoice.bill_to)??{}),JSON.stringify([{label:'Payment received - invoice '+invoice.doc_number,qty:1,amount:total}]),'Settles invoice '+invoice.doc_number+' in full.'
  ])).rows;
  if(rows.length!==1||rows[0].doc_number!==number)fail('receipt_insert_unverified');
  return {id:Number(rows[0].id),doc_number:number};
}
async function verifiedAudit(client:QueryClient,row:any){
  const rows=(await client.query("SELECT id,detail FROM audit_log WHERE action='ops.payment.record' AND detail->>'payment_record_version'='1' AND detail->>'id'=$1 ORDER BY id LIMIT 2",[String(row.id)])).rows;
  if(rows.length!==1)fail('payment_reference_requires_reconciliation');
  const d=json(rows[0].detail);
  if(Number(d.amount)!==Number(row.amount)||!equalId(d.invoiceId,row.invoice_id)||!equalId(d.eventId,row.event_id))fail('payment_reference_requires_reconciliation');
  return d;
}
export async function recordManualPayment(client:QueryClient,input:PaymentInput,actor:string,now=new Date()){
  await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
  try{
    // Use a separate SQL statement before any reference lookup. The next
    // statement gets a new READ COMMITTED snapshot after a waiting lock.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:ops-payment-record:v1'))");
    let eventId=input.eventId,invoice:any=null,total=0;
    if(input.invoiceId!==null){
      invoice=(await client.query("SELECT * FROM ops_documents WHERE id=$1 AND doc_type='invoice' FOR UPDATE",[input.invoiceId])).rows[0];
      if(!invoice)fail('invoice_not_found',404);
      if(invoice.status==='draft')fail('issue_invoice_before_recording_payment');
      if(!['sent','part-paid','paid'].includes(invoice.status))fail('invoice_ledger_requires_reconciliation');
      if(eventId!==null&&!equalId(eventId,invoice.event_id))fail('invoice_event_mismatch');
      eventId=invoice.event_id==null?null:Number(invoice.event_id);
      total=invoiceTotal(invoice.lines);
    }
    if(eventId===null)fail('missing_eventId',400);
    const event=(await client.query('SELECT id FROM ops_events WHERE id=$1 FOR SHARE',[eventId])).rows;
    if(event.length!==1)fail('event_not_found',404);
    const prior=(await client.query(selectPayment+" WHERE lower(regexp_replace(reference,'^[[:space:]]+|[[:space:]]+$','','g'))=lower($1) ORDER BY id LIMIT 2",[input.reference])).rows;
    const snapshot=invoice?await invoiceSnapshot(client,input.invoiceId!,invoice,total):null;
    if(prior.length){
      // Do not expose another event, amount, payer or invoice when a
      // conflicting reference exists. Old duplicate clusters are untouched.
      if(prior.length!==1||!samePayment(prior[0],input,eventId,input.hasDate))fail('payment_reference_requires_reconciliation');
      const evidence=await verifiedAudit(client,prior[0]); // legacy references must be reviewed, never silently adopted
      if(evidence.receipt!=null&&evidence.receipt!==snapshot?.receipt?.doc_number)fail('payment_reference_requires_reconciliation');
      const result={ok:true,paymentRecordVersion:1,row:prior[0],invoiceStatus:snapshot?.status??null,receipt:snapshot?.receipt??null,replayed:true};
      await client.query('COMMIT');
      return result;
    }
    if(snapshot&&input.amount>total-snapshot.paid)fail('payment_exceeds_invoice_balance');
    const inserted=(await client.query('INSERT INTO ops_payments (event_id,invoice_id,amount,paid_on,method,reference) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',[eventId,input.invoiceId,input.amount,input.paidOn,input.method,input.reference])).rows;
    if(inserted.length!==1)fail('payment_insert_unverified');
    let receipt:{id:number;doc_number:string}|null=null,newStatus:string|null=null;
    if(snapshot&&invoice){
      newStatus=snapshot.paid+input.amount===total?'paid':'part-paid';
      const update=(await client.query("UPDATE ops_documents SET status=$1,updated_at=now() WHERE id=$2 AND status=$3 RETURNING id",[newStatus,input.invoiceId,invoice.status])).rows;
      if(update.length!==1)fail('invoice_changed_retry');
      if(newStatus==='paid')receipt=await createReceipt(client,invoice,total,eventId,Number(nairobiDay(now).slice(0,4)));
    }
    const audit=await client.query("INSERT INTO audit_log (actor,action,detail) VALUES ($1,'ops.payment.record',$2) RETURNING id",[actor,JSON.stringify({id:inserted[0].id,eventId,amount:input.amount,invoiceId:input.invoiceId,receipt:receipt?.doc_number??null,payment_record_version:1})]);
    if(audit.rows.length!==1)fail('payment_audit_unverified');
    const readback=(await client.query(selectPayment+' WHERE id=$1',[inserted[0].id])).rows;
    if(readback.length!==1||!samePayment(readback[0],input,eventId,true)||readback[0].reference!==input.reference)fail('payment_readback_unverified');
    const savedAudit=await verifiedAudit(client,readback[0]);
    if(savedAudit.receipt!==(receipt?.doc_number??null))fail('payment_audit_unverified');
    if(invoice){
      const saved=(await client.query('SELECT * FROM ops_documents WHERE id=$1',[input.invoiceId])).rows[0];
      if(!saved)fail('invoice_readback_unverified');
      const check=await invoiceSnapshot(client,input.invoiceId!,saved,total);
      if(check.status!==newStatus||check.paid!==snapshot!.paid+input.amount||check.receipt?.id!==receipt?.id||check.receipt?.doc_number!==receipt?.doc_number)fail('invoice_readback_unverified');
    }
    await client.query('COMMIT');
    return {ok:true,paymentRecordVersion:1,row:readback[0],invoiceStatus:newStatus,receipt,replayed:false};
  }catch(error){
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  }
}
