// Actual recorded expense, not independent settlement verification.
// No schema DDL or historical record rewriting. Same-database guarded writers
// serialize on a stable operation UUID; arbitrary SQL or another DB is outside
// this guarantee. Audit witness preserves provenance without changing schema.
import {createHash} from 'node:crypto';
export class ExpenseRecordError extends Error{
 code:string;status:number;
 constructor(code:string,status=400){super(code);this.code=code;this.status=status;}
}
type QueryClient={query<T=any>(sql:string,params?:any[]):Promise<{rows:T[]}>};
type Evidence='mpesa_reference'|'bank_reference'|'cash_receipt'|'invoice_receipt'|'manual_report';
type Key={eventId:number;operationId:string};
type Input=Key & {label:string;category:string;amount:number;spentOn:string;note:string;evidenceType:Evidence;evidenceReference:string};
const kinds=new Set(['mpesa_reference','bank_reference','cash_receipt','invoice_receipt','manual_report']);
const fail=(code:string,status=409):never=>{throw new ExpenseRecordError(code,status)};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function id(v:unknown):number{
 if(!(typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v)))return fail('invalid_event_id',400);
 const n=Number(v);if(!Number.isSafeInteger(n)||n<1||n>2147483647)return fail('invalid_event_id',400);return n;
}
function strictText(v:unknown,max:number,required=true):string{
 if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)||required&&!v.trim())return fail('invalid_expense_text',400);
 return v;
}
function date(v:unknown):string{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(Date.parse(v)).toISOString().slice(0,10)!==v||v.startsWith('0000'))return fail('actual_expense_date_required',400);
 return v;
}
export function parseExpenseKey(raw:any):Key{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.operationId!=='string'||!uuid.test(raw.operationId))return fail('expense_operation_id_required',400);
 return {eventId:id(raw.eventId),operationId:raw.operationId};
}
export function parseExpense(raw:any):Input{
 const key=parseExpenseKey(raw);
 if(raw.id!==undefined&&raw.id!==null)return fail('expense_records_are_immutable',409);
 if(typeof raw.amount!=='number'||!Number.isSafeInteger(raw.amount)||raw.amount<1||raw.amount>2147483647)return fail('invalid_expense_amount',400);
 if(typeof raw.evidenceType!=='string'||!kinds.has(raw.evidenceType))return fail('expense_evidence_type_required',400);
 const evidenceReference=strictText(raw.evidenceReference,200).trim();
 return {...key,label:strictText(raw.label,300).trim(),category:strictText(raw.category,100).trim(),amount:raw.amount,spentOn:date(raw.spentOn),note:strictText(raw.note??'',500,false),evidenceType:raw.evidenceType as Evidence,evidenceReference};
}
function digest(input:Input):string{
 return createHash('sha256').update(JSON.stringify(['ugt-expense-record-v1',input.operationId,input.eventId,input.label,input.category,input.amount,input.spentOn,input.note,input.evidenceType,input.evidenceReference])).digest('hex');
}
function actorEmail(actor:string){if(typeof actor!=='string'||!actor.trim()||actor==='admin')return fail('expense_actor_unverified',503);return actor.trim().toLowerCase();}
const rowSql='SELECT id,event_id,label,category,amount,spent_on::text AS spent_on,note,created_at FROM ops_expenses';
async function lookup(client:QueryClient,key:Key,actor:string,input?:Input){
 const prior=(await client.query("SELECT id,actor,detail FROM audit_log WHERE action='ops.expense.save' AND detail->>'operationId'=$1 ORDER BY id LIMIT 2",[key.operationId])).rows;
 if(!prior.length)return null;
 if(prior.length!==1||prior[0].actor!==actor)return fail('expense_operation_requires_reconciliation');
 const a=prior[0].detail;
 if(a?.expenseRecordVersion!==1||a.operationId!==key.operationId||Number(a.eventId)!==key.eventId||typeof a.digest!=='string'||!/^[0-9a-f]{64}$/.test(a.digest))return fail('expense_operation_requires_reconciliation');
 const recordId=id(a.id);
 const rows=(await client.query(rowSql+' WHERE id=$1 AND event_id=$2',[recordId,key.eventId])).rows;
 if(rows.length!==1)return fail('expense_operation_requires_reconciliation');
 const r=rows[0];
 let replay:Input;
 try{replay=parseExpense({...key,label:r.label,category:r.category,amount:Number(r.amount),spentOn:r.spent_on,note:r.note,evidenceType:a.evidenceType,evidenceReference:a.evidenceReference})}catch{return fail('expense_operation_requires_reconciliation')}
 if(Number(r.id)!==recordId||Number(r.event_id)!==key.eventId||r.label!==replay.label||r.category!==replay.category||r.note!==replay.note||r.spent_on!==replay.spentOn||a.evidenceReference!==replay.evidenceReference||digest(replay)!==a.digest||input&&digest(input)!==a.digest)return fail('expense_operation_requires_reconciliation');
 return {ok:true,expenseRecordVersion:1,operationId:key.operationId,digest:a.digest,replayed:true,row:r,evidence:{type:replay.evidenceType,reference:replay.evidenceReference,independentlyVerified:false}};
}
async function locked<T>(client:QueryClient,key:Key,action:()=>Promise<T>):Promise<T>{
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 try{
  await client.query("SET LOCAL lock_timeout = '5s'");
  // Separate statement: fresh snapshot after any waiting lock.
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt-expense-v1'),hashtext($1))",[key.operationId]);
  const result=await action();
  await client.query('COMMIT');
  return result;
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
}
export async function reconcileExpense(client:QueryClient,key:Key,actor:string){
 const verifiedActor=actorEmail(actor);
 return locked(client,key,async()=>{
  const result=await lookup(client,key,verifiedActor);
  // This is not proof that an earlier in-flight request cannot arrive later.
  // Reuse the same key for an explicitly reviewed retry, never a new key.
  if(!result)return fail('expense_operation_not_recorded_retry_same_key',404);
  return result;
 });
}
export async function recordExpense(client:QueryClient,input:Input,actor:string){
 const verifiedActor=actorEmail(actor);
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const today=['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');
 if(input.spentOn>today)return fail('expense_date_in_future',400);
 return locked(client,input,async()=>{
  const previous=await lookup(client,input,verifiedActor,input);
  if(previous)return previous;
  const event=(await client.query('SELECT id FROM ops_events WHERE id=$1 FOR KEY SHARE',[input.eventId])).rows;
  if(event.length!==1||Number(event[0].id)!==input.eventId)return fail('expense_event_not_found',404);
  const inserted=(await client.query('INSERT INTO ops_expenses (event_id,label,category,amount,spent_on,note) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',[input.eventId,input.label,input.category,input.amount,input.spentOn,input.note])).rows;
  if(inserted.length!==1)return fail('expense_write_unverified',503);
  const recordId=id(inserted[0].id);
  const detail={expenseRecordVersion:1,operationId:input.operationId,id:recordId,eventId:input.eventId,digest:digest(input),evidenceType:input.evidenceType,evidenceReference:input.evidenceReference};
  const audit=(await client.query("INSERT INTO audit_log (actor,action,detail) VALUES ($1,'ops.expense.save',$2::jsonb) RETURNING id",[verifiedActor,JSON.stringify(detail)])).rows;
  if(audit.length!==1)return fail('expense_audit_unverified',503);
  const result=await lookup(client,input,verifiedActor,input);
  if(!result||Number(result.row.id)!==recordId)return fail('expense_readback_unverified',503);
  return {...result,replayed:false};
 });
}
