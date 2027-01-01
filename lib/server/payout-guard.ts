// Guarded payout recording: no transfers, no schema bootstrap, no historical rewriting.
export class PayoutError extends Error {code:string;status:number;constructor(code:string,status=409){super(code);this.code=code;this.status=status}}
type Q={query<T=any>(sql:string,args?:any[]):Promise<{rows:T[]}>};
const kinds=new Set(['payout.save','payout.togglePaid','payout.delete']);
export const payoutKind=(kind:string)=>kinds.has(kind);
function fail(code:string,status=409):never{throw new PayoutError(code,status)}
function id(v:unknown){if(!(typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v))||!Number.isSafeInteger(Number(v))||Number(v)<1||Number(v)>2147483647)fail('invalid_payout_target',400);return Number(v)}
function rate(v:unknown){if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1||v>2147483647)fail('invalid_payout_amount',400);return v}
function field(v:unknown,max:number,required=false){if(typeof v!=='string'||v.length>max||/[\u0000-\u001f\u007f]/.test(v)||v!==v.trim()||required&&!v)fail('invalid_payout_field',400);return v}
function day(v:unknown,now:Date){const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const today=['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-');
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(Date.parse(v)).toISOString().slice(0,10)!==v||v>today)fail('invalid_payout_evidence_date',400);return v;}
function observed(v:any,eventId:number,rowId:number){if(!v||id(v.id)!==rowId||id(v.event_id)!==eventId||v.paid!==false||v.paid_on!==null)fail('expected_unpaid_payout_required',400);
 return {id:rowId,event_id:eventId,person:field(v.person,200,true),phone:v.phone===null?null:field(v.phone,40),role:v.role===null?null:field(v.role,100),amount:rate(v.amount),paid:false,paid_on:null};}
export function parsePayout(kind:string,d:any,now=new Date()){
 if(!payoutKind(kind)||!d||typeof d!=='object'||Array.isArray(d))fail('invalid_payout_request',400);
 const requestId=typeof d.requestId==='string'?d.requestId.toLowerCase():'';
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId))fail('payout_operation_key_required',400);
 const eventId=id(d.eventId),rowId=d.id==null?null:id(d.id);
 const expected=rowId===null?null:observed(d.expected,eventId,rowId);
 if(kind!=='payout.save'&&rowId===null)fail('missing_payout_id',400);
 const fields=kind==='payout.save'?{person:field(d.person,200,true),phone:field(d.phone,40),role:field(d.role,100),amount:rate(d.amount)}:null;
 let evidence=null;
 if(kind==='payout.togglePaid'){
  const method=field(d.method,20,true);if(!['mpesa','bank','cash','cheque','other'].includes(method))fail('invalid_payout_method',400);
  const reference=field(d.reference,100,true);const paidOn=day(d.paidOn,now);
  evidence={method,reference,paidOn,verification:'operator_reported_not_provider_verified'};
 }
 return {kind,eventId,id:rowId,expected,fields,evidence,requestId};
}
type Input=ReturnType<typeof parsePayout>;
const select='SELECT id,event_id,person,phone,role,amount,paid,paid_on::text AS paid_on FROM ops_crew_payouts';
function snapshot(r:any){return r?{id:Number(r.id),event_id:Number(r.event_id),person:r.person,phone:r.phone,role:r.role,amount:Number(r.amount),paid:r.paid,paid_on:r.paid_on}:null}
const exact=(a:any,b:any)=>JSON.stringify(a)===JSON.stringify(b);
async function digest(input:Input){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)))),n=>n.toString(16).padStart(2,'0')).join('')}
const action=(kind:string)=>'ops.'+kind;
export async function applyPayout(client:Q,input:Input,actor:string){
 if(!actor||actor==='admin')fail('payout_actor_unverified',503);
 const fingerprint=await digest(input);
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 try{
  await client.query("SET LOCAL lock_timeout = '3s'");
  // Serialize guarded payout operations in this database; separate statement obtains fresh snapshot.
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:ops-payout:v1'))");
  const ev=(await client.query('SELECT id FROM ops_events WHERE id=$1 FOR SHARE',[input.eventId])).rows;
  if(ev.length!==1)fail('payout_event_not_found',404);
  const previous=(await client.query("SELECT id,actor,action,detail FROM audit_log WHERE detail->>'payout_operation_version'='1' AND detail->>'requestId'=$1 ORDER BY id LIMIT 2",[input.requestId])).rows;
  const verifyRow=async(rid:number,wanted:any)=>{
   if(wanted===null){const existing=(await client.query('SELECT id FROM ops_crew_payouts WHERE id=$1',[rid])).rows;if(existing.length!==0)fail('payout_replay_requires_review');return null;}
   const r=(await client.query(select+' WHERE id=$1 AND event_id=$2',[rid,input.eventId])).rows;
   if(r.length!==1||!exact(snapshot(r[0]),wanted))fail('payout_replay_requires_review');
   return snapshot(r[0]);
  };
  const desired=(rid:number)=>{
   if(input.kind==='payout.delete')return null;
   if(input.kind==='payout.save')return {id:rid,event_id:input.eventId,...input.fields,paid:false,paid_on:null};
   return {...input.expected,paid:true,paid_on:input.evidence!.paidOn};
  };
  if(previous.length){
   const a=previous[0],d=typeof a.detail==='string'?JSON.parse(a.detail):a.detail;
   if(previous.length!==1||a.actor!==actor||a.action!==action(input.kind)||d?.fingerprint!==fingerprint||d.eventId!==input.eventId||!Number.isSafeInteger(d.id)||d.id<1||input.id!==null&&d.id!==input.id)fail('payout_operation_conflict');
   const row=await verifyRow(d.id,desired(d.id));
   await client.query('COMMIT');return {ok:true,payoutOperationVersion:1,requestId:input.requestId,id:d.id,row,replayed:true};
  }
  let rid=input.id;
  if(rid!==null){const r=(await client.query(select+' WHERE id=$1 AND event_id=$2 FOR UPDATE',[rid,input.eventId])).rows;if(r.length!==1||!exact(snapshot(r[0]),input.expected))fail('payout_changed_review_required');}
  if(input.kind==='payout.togglePaid'){
   // Legacy paid rows are retained; only new evidence-backed audit records may be checked for reuse.
   const used=(await client.query("SELECT id FROM audit_log WHERE action='ops.payout.togglePaid' AND detail->>'payout_operation_version'='1' AND detail->'evidence'->>'method'=$1 AND lower(detail->'evidence'->>'reference')=lower($2) LIMIT 1",[input.evidence!.method,input.evidence!.reference])).rows;
   if(used.length)fail('payout_evidence_reference_requires_review');
  }
  let result:any[];
  if(input.kind==='payout.save'){const f=input.fields!;result=rid===null?(await client.query('INSERT INTO ops_crew_payouts(event_id,person,phone,role,amount) VALUES($1,$2,$3,$4,$5) RETURNING id',[input.eventId,f.person,f.phone,f.role,f.amount])).rows:(await client.query('UPDATE ops_crew_payouts SET person=$1,phone=$2,role=$3,amount=$4 WHERE id=$5 AND event_id=$6 AND paid=false AND paid_on IS NULL RETURNING id',[f.person,f.phone,f.role,f.amount,rid,input.eventId])).rows;}
  else if(input.kind==='payout.togglePaid')result=(await client.query('UPDATE ops_crew_payouts SET paid=true,paid_on=$1 WHERE id=$2 AND event_id=$3 AND paid=false AND paid_on IS NULL RETURNING id',[input.evidence!.paidOn,rid,input.eventId])).rows;
  else result=(await client.query('DELETE FROM ops_crew_payouts WHERE id=$1 AND event_id=$2 AND paid=false AND paid_on IS NULL RETURNING id',[rid,input.eventId])).rows;
  if(result.length!==1||!Number.isSafeInteger(Number(result[0].id))||Number(result[0].id)<1||rid!==null&&Number(result[0].id)!==rid)fail('payout_write_unverified');
  rid=Number(result[0].id);
  const detail={payout_operation_version:1,requestId:input.requestId,fingerprint,eventId:input.eventId,id:rid,evidence:input.evidence};
  const audit=(await client.query('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb) RETURNING id',[actor,action(input.kind),JSON.stringify(detail)])).rows;
  if(audit.length!==1)fail('payout_audit_unverified',503);
  const read=(await client.query('SELECT id FROM audit_log WHERE id=$1 AND actor=$2 AND action=$3 AND detail=$4::jsonb',[audit[0].id,actor,action(input.kind),JSON.stringify(detail)])).rows;
  if(read.length!==1)fail('payout_audit_unverified',503);
  const row=await verifyRow(rid,desired(rid));
  await client.query('COMMIT');return {ok:true,payoutOperationVersion:1,requestId:input.requestId,id:rid,row,replayed:false};
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
}
