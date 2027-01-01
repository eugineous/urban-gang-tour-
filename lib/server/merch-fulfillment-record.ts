// Staff-reported fulfillment only. No receipt edits, refunds, emails, stock or provider calls.
import {validateMerchFulfillment,isCompletedMerchFulfillment} from '../shared/merch-fulfillment';
export class FulfillmentError extends Error{code:string;status:number;constructor(code:string,status=409){super(code);this.code=code;this.status=status}}
type Q={query<T=any>(sql:string,args?:any[]):Promise<{rows:T[]}>};
const fail=(code:string,status=409):never=>{throw new FulfillmentError(code,status)};
const uuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const hash=/^[\da-f]{64}$/;
const field=(v:any,max:number,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim()||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v))fail('invalid_fulfillment_field',400);return v as string};
const digest=async(x:any)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),n=>n.toString(16).padStart(2,'0')).join('');
const keyFields=(d:any)=>{if(!d||typeof d!=='object'||Array.isArray(d)||!uuid.test(d.requestId??'')||typeof d.requestId!=='string')fail('fulfillment_operation_key_required',400);return {requestId:d.requestId as string,orderId:field(d.orderId,60,true)}};
export function parseFulfillmentKey(d:any){const key=keyFields(d);if(typeof d.digest!=='string'||!hash.test(d.digest))fail('fulfillment_operation_key_required',400);return {...key,digest:d.digest as string}}
function evidenceDate(v:any){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(Date.parse(v)).toISOString().slice(0,10)!==v||v.startsWith('0000'))fail('actual_handoff_date_required',400);return v as string}
const substantial=(status:string)=>['dispatched','delivered','collected','cancelled'].includes(status);
export function parseFulfillment(d:any){
 const key=keyFields(d),status=field(d.status,30,true),assignee=field(d.assignee,120),handoffMethod=field(d.handoffMethod,30),reference=field(d.reference,160),note=field(d.note,2000);
 try{validateMerchFulfillment(status,handoffMethod)}catch(e){return fail(e instanceof Error?e.message:'invalid_fulfillment',400)}
 const reportedOn=substantial(status)?evidenceDate(d.reportedOn):null;
 if(substantial(status)&&(!assignee.trim()||!reference.trim()||status==='cancelled'&&!note.trim()))fail('actual_handoff_evidence_required',400);
 if(typeof d.expectedFingerprint!=='string'||!hash.test(d.expectedFingerprint))fail('observed_fulfillment_required',400);
 return {...key,status,assignee,handoffMethod,reference,note,reportedOn,expectedFingerprint:d.expectedFingerprint as string};
}
type Input=ReturnType<typeof parseFulfillment>;
type Key=ReturnType<typeof parseFulfillmentKey>;
const action='ops.merch.fulfillment.save';
export const fulfillmentDigest=digest;
const rowFields='order_id,status,assignee,handoff_method,reference,note,updated_at';
const revisionSql=`to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

function snapshot(orderStatus:string,f:any){
 return {orderStatus,status:f?.status??'new',assignee:f?.assignee??'',handoffMethod:f?.handoff_method??'',reference:f?.reference??'',note:f?.note??'',updatedAt:f?f.fulfillment_revision:null};
}
export function parseFulfillmentSnapshotOrder(id:unknown){return field(id,60,true)}
export async function readFulfillmentSnapshot(client:Q,orderId:string){
 const rows=(await client.query("SELECT o.id,o.status AS order_status,o.items,f.order_id,f.status,f.assignee,f.handoff_method,f.reference,f.note,to_char(f.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS fulfillment_revision FROM orders o LEFT JOIN merch_fulfillments f ON f.order_id=o.id WHERE o.id=$1",[orderId])).rows;
 if(rows.length!==1||rows[0].id!==orderId||!['paid','fulfilled'].includes(rows[0].order_status))fail('paid_merch_order_not_found',404);
 const r=rows[0],items=typeof r.items==='string'?JSON.parse(r.items):r.items;
 if(!Array.isArray(items)||!items.length||items.some((i:any)=>typeof i?.id!=='string'||!i.id.trim())||!items.some((i:any)=>!i.id.startsWith('ticket:')))fail('paid_merch_order_not_found',404);
 if(r.order_id!==null&&(r.order_id!==orderId||typeof r.fulfillment_revision!=='string'))fail('fulfillment_revision_unverified',503);
 const observed=snapshot(r.order_status,r.order_id===null?null:r);
 return {ok:true,fulfillmentSnapshotVersion:1,orderId,snapshot:observed,fingerprint:await digest(observed)};
}
const terminal=(s:string)=>['delivered','collected','cancelled'].includes(s);
function who(actor:string){if(typeof actor!=='string'||!actor.trim()||actor==='admin')fail('fulfillment_actor_unverified',503);return actor.trim().toLowerCase()}
async function lookup(client:Q,k:Key,actor:string){
 const rows=(await client.query("SELECT actor,detail FROM audit_log WHERE action=$1 AND detail->>'fulfillmentVersion'='1' AND detail->>'requestId'=$2 LIMIT 2",[action,k.requestId])).rows;
 if(!rows.length)return null;
 const row=rows[0],a=typeof row.detail==='string'?JSON.parse(row.detail):row.detail;
 if(rows.length!==1||row.actor!==actor||a.orderId!==k.orderId||a.digest!==k.digest)fail('fulfillment_operation_conflict');
 if(a.result==='rejected'){
  if(!['fulfillment_stale_review','paid_merch_order_not_found','fulfillment_terminal_review','fulfillment_regression_review','handoff_preference_mismatch','fulfillment_date_in_future','invalid_merch_items'].includes(a.reason))fail('fulfillment_history_unverified');
  return {ok:true,fulfillmentOperationVersion:1,requestId:k.requestId,digest:k.digest,result:'rejected',reason:a.reason,replayed:true};
 }
 if(a.result!=='recorded'||!a.eventId||!['paid','fulfilled'].includes(a.orderStatus)||a.evidenceVerification!=='operator_reported_not_provider_verified')fail('fulfillment_history_unverified');
 const event=(await client.query('SELECT id,order_id,status,note,actor FROM merch_fulfillment_events WHERE id=$1 AND order_id=$2',[a.eventId,k.orderId])).rows;
 if(event.length!==1||event[0].actor!==actor||event[0].status!==a.status)fail('fulfillment_history_unverified');
 let input:Input;
 try{input=parseFulfillment({requestId:k.requestId,orderId:k.orderId,status:a.status,assignee:a.assignee,handoffMethod:a.handoffMethod,reference:a.reference,reportedOn:a.reportedOn,note:event[0].note,expectedFingerprint:a.expectedFingerprint})}catch{return fail('fulfillment_history_unverified')}
 if(await digest(input)!==k.digest)fail('fulfillment_history_unverified');
 return {ok:true,fulfillmentOperationVersion:1,requestId:k.requestId,digest:k.digest,result:'recorded',status:input.status,orderStatus:a.orderStatus,eventId:String(a.eventId),replayed:true};
}
async function locked<T>(client:Q,f:()=>Promise<T>){
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 try{await client.query("SET LOCAL lock_timeout='3s'");await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:merch-fulfillment:v1'))");const result=await f();await client.query('COMMIT');return result}
 catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}
}
export async function reconcileFulfillment(client:Q,k:Key,actor:string){
 actor=who(actor);return locked(client,async()=>{const r=await lookup(client,k,actor);if(!r)return fail('fulfillment_not_recorded_retry_same_key',404);return r});
}
export async function recordFulfillment(client:Q,x:Input,actor:string){
 actor=who(actor);const k={requestId:x.requestId,orderId:x.orderId,digest:await digest(x)};
 return locked(client,async()=>{
  const prior=await lookup(client,k,actor);if(prior)return prior;
  const witness=async(detail:any)=>{
   const audit=(await client.query('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb) RETURNING id',[actor,action,JSON.stringify(detail)])).rows;
   if(audit.length!==1)fail('fulfillment_audit_unverified',503);
   const read=(await client.query('SELECT id FROM audit_log WHERE id=$1 AND actor=$2 AND action=$3 AND detail=$4::jsonb',[audit[0].id,actor,action,JSON.stringify(detail)])).rows;
   if(read.length!==1)fail('fulfillment_audit_unverified',503);
   const result=await lookup(client,k,actor);if(!result)fail('fulfillment_history_unverified',503);return {...result,replayed:false};
  };
  const base={fulfillmentVersion:1,...k};
  const reject=(reason:string)=>witness({...base,result:'rejected',reason});
  const order=(await client.query('SELECT id,status,items FROM orders WHERE id=$1 FOR UPDATE',[x.orderId])).rows[0];
  if(!order||!['paid','fulfilled'].includes(order.status))return reject('paid_merch_order_not_found');
  const items=typeof order.items==='string'?JSON.parse(order.items):order.items;
  if(!Array.isArray(items)||!items.length||items.some((i:any)=>typeof i?.id!=='string'||!i.id.trim()))return reject('invalid_merch_items');
  if(!items.some((i:any)=>!i.id.startsWith('ticket:')))return reject('paid_merch_order_not_found');
  const existing=(await client.query('SELECT '+rowFields+','+revisionSql+' AS fulfillment_revision FROM merch_fulfillments WHERE order_id=$1 FOR UPDATE',[x.orderId])).rows[0];
  const before=snapshot(order.status,existing);
  if(await digest(before)!==x.expectedFingerprint)return reject('fulfillment_stale_review');
  if(order.status==='fulfilled'||terminal(before.status))return reject('fulfillment_terminal_review');
  const progress=['new','in_production','picking','packed','dispatch_ready','dispatched'];
  if(before.status==='dispatched'&&!['dispatched','delivered'].includes(x.status)||progress.includes(x.status)&&progress.indexOf(x.status)<progress.indexOf(before.status))return reject('fulfillment_regression_review');
  const preference=(await client.query('SELECT method FROM order_delivery_preferences WHERE order_id=$1',[x.orderId])).rows[0]?.method;
  if(['dispatched','delivered','collected'].includes(x.status)&&((['pickup','collection'].includes(preference)&&x.handoffMethod!=='collection')||(preference==='delivery'&&x.handoffMethod==='collection')))return reject('handoff_preference_mismatch');
  if(x.reportedOn){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const today=['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');if(x.reportedOn>today)return reject('fulfillment_date_in_future')}
  const saved=(await client.query("INSERT INTO merch_fulfillments(order_id,status,assignee,handoff_method,reference,note) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(order_id) DO UPDATE SET status=EXCLUDED.status,assignee=EXCLUDED.assignee,handoff_method=EXCLUDED.handoff_method,reference=EXCLUDED.reference,note=EXCLUDED.note,updated_at=now() RETURNING "+rowFields,[x.orderId,x.status,x.assignee,x.handoffMethod,x.reference,x.note])).rows;
  if(saved.length!==1)fail('fulfillment_write_unverified',503);
  const event=(await client.query('INSERT INTO merch_fulfillment_events(order_id,status,note,actor) VALUES($1,$2,$3,$4) RETURNING id',[x.orderId,x.status,x.note,actor])).rows;
  if(event.length!==1)fail('fulfillment_history_unverified',503);
  // A mixed ticket/merch order retains payment status; no ticket fulfillment inferred.
  const completed=isCompletedMerchFulfillment(x.status)&&items.every((i:any)=>!i.id.startsWith('ticket:'));
  if(completed){const changed=(await client.query("UPDATE orders SET status='fulfilled' WHERE id=$1 AND status='paid' RETURNING id",[x.orderId])).rows;if(changed.length!==1)fail('fulfillment_order_update_unverified',503)}
  const actual=(await client.query('SELECT '+rowFields+' FROM merch_fulfillments WHERE order_id=$1',[x.orderId])).rows[0];
  if(!actual||actual.status!==x.status||actual.assignee!==x.assignee||actual.handoff_method!==x.handoffMethod||actual.reference!==x.reference||actual.note!==x.note)fail('fulfillment_readback_unverified',503);
  const orderStatus=(await client.query('SELECT status FROM orders WHERE id=$1',[x.orderId])).rows[0]?.status;
  if(orderStatus!==(completed?'fulfilled':'paid'))fail('fulfillment_order_update_unverified',503);
  return witness({...base,result:'recorded',eventId:String(event[0].id),status:x.status,orderStatus,assignee:x.assignee,handoffMethod:x.handoffMethod,reference:x.reference,reportedOn:x.reportedOn,expectedFingerprint:x.expectedFingerprint,evidenceVerification:'operator_reported_not_provider_verified'});
 });
}
