// Guarded supplier reference-record writes; never bootstrap schema or infer
// purchase/payment evidence. ops_suppliers is distinct from merch_suppliers.
// Unknown free-text/dependency history prevents destructive deletion.
import {createHash} from 'node:crypto';
export class SupplierRecordError extends Error{
 code:string;status:number;
 constructor(code:string,status=400){super(code);this.code=code;this.status=status;}
}
type QueryClient={query<T=any>(sql:string,params?:any[]):Promise<{rows:T[]}>};
type Input={operationId:string;id:number|null;expectedRevision:string|null;name:string;category:string;phone:string;email:string;address:string;defaultRate:number;notes:string;lastUsedAt:string|null};
const categories=new Set(['PA','Printing','Catering','Staging','Security','Other']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const revision=/^[0-9a-f]{64}$/;
const fail=(code:string,status=409):never=>{throw new SupplierRecordError(code,status)};
const hash=(v:any)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function id(v:unknown):number{
 if(!(typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v)))return fail('invalid_supplier_id',400);
 const n=Number(v);if(!Number.isSafeInteger(n)||n<1||n>2147483647)return fail('invalid_supplier_id',400);return n;
}
function strictText(v:unknown,max:number,required=false):string{
 if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)||required&&!v.trim())return fail('invalid_supplier_text',400);
 return v;
}
function validDate(v:string){return /^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v&&!v.startsWith('0000');}
export function parseSupplierKey(raw:any):string{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.operationId!=='string'||!uuid.test(raw.operationId))return fail('supplier_operation_id_required',400);
 return raw.operationId;
}
export function parseSupplier(raw:any):Input{
 const operationId=parseSupplierKey(raw),rowId=raw.id===null?null:id(raw.id);
 if(rowId===null?raw.expectedRevision!==null:typeof raw.expectedRevision!=='string'||!revision.test(raw.expectedRevision))return fail('supplier_revision_required',409);
 if(typeof raw.category!=='string'||!categories.has(raw.category))return fail('invalid_supplier_category',400);
 if(typeof raw.defaultRate!=='number'||!Number.isSafeInteger(raw.defaultRate)||raw.defaultRate<0||raw.defaultRate>2147483647)return fail('invalid_supplier_rate',400);
 if(raw.lastUsedAt!==null&&(typeof raw.lastUsedAt!=='string'||!validDate(raw.lastUsedAt)))return fail('invalid_supplier_date',400);
 return {operationId,id:rowId,expectedRevision:raw.expectedRevision,name:strictText(raw.name,200,true).trim(),category:raw.category,phone:strictText(raw.phone,40),email:strictText(raw.email,200),address:strictText(raw.address,300),defaultRate:raw.defaultRate,notes:strictText(raw.notes,2000),lastUsedAt:raw.lastUsedAt};
}
const fields=['id','name','category','phone','email','address','default_rate','notes','last_used_at','created_at'] as const;
const rowSql="SELECT id,name,category,phone,email,address,default_rate,notes,last_used_at::text AS last_used_at,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS created_at FROM ops_suppliers";
function withRevision(r:any){
 if(!r||typeof r.name!=='string'||!r.name.trim()||typeof r.category!=='string'||typeof r.default_rate!=='number'||!Number.isSafeInteger(r.default_rate)||r.default_rate<0||typeof r.created_at!=='string'||!r.created_at||!['phone','email','address','notes'].every(k=>r[k]===null||typeof r[k]==='string')||!(r.last_used_at===null||typeof r.last_used_at==='string'&&validDate(r.last_used_at)))return fail('supplier_row_unverified',503);
 id(r.id);
 return {...r,revision:hash(['ugt-supplier-row-v1',...fields.map(k=>r[k])])};
}
function digest(input:Input){
 return hash(['ugt-supplier-save-v1',input.operationId,input.id,input.expectedRevision,input.name,input.category,input.phone,input.email,input.address,input.defaultRate,input.notes,input.lastUsedAt]);
}
function exactWrite(row:any,input:Input){return (input.id===null||row.id===input.id)&&row.name===input.name&&row.category===input.category&&row.phone===input.phone&&row.email===input.email&&row.address===input.address&&row.default_rate===input.defaultRate&&row.notes===input.notes&&row.last_used_at===input.lastUsedAt;}
function actorEmail(actor:string){if(typeof actor!=='string'||!actor.trim()||actor==='admin')return fail('supplier_actor_unverified',503);return actor.trim().toLowerCase();}
export async function readSuppliers(client:QueryClient){
 const rows=(await client.query(rowSql+' ORDER BY category,name,id LIMIT 1001')).rows;
 if(rows.length>1000)return fail('supplier_records_exceed_safe_limit',409);
 const verified=rows.map(withRevision);
 if(new Set(verified.map(r=>Number(r.id))).size!==verified.length)return fail('supplier_rows_unverified',503);
 return {ok:true,supplierRecordVersion:1,rows:verified};
}
async function lookup(client:QueryClient,operationId:string,actor:string,input?:Input){
 const prior=(await client.query("SELECT id,actor,detail FROM audit_log WHERE action='ops.supplier.save' AND detail->>'operationId'=$1 ORDER BY id LIMIT 2",[operationId])).rows;
 if(!prior.length)return null;
 if(prior.length!==1||prior[0].actor!==actor)return fail('supplier_operation_requires_reconciliation');
 const a=prior[0].detail;
 if(a?.supplierRecordVersion!==1||a.operationId!==operationId||typeof a.digest!=='string'||!revision.test(a.digest)||input&&digest(input)!==a.digest)return fail('supplier_operation_requires_reconciliation');
 if(a.outcome==='rejected'){
  if(a.reason!=='supplier_changed_or_missing'||!Number.isSafeInteger(Number(a.id))||Number(a.id)<1||input&&input.id!==Number(a.id))return fail('supplier_operation_requires_reconciliation');
  return {ok:false as const,supplierRecordVersion:1,operationId,digest:a.digest,rejected:true as const,reason:'supplier_changed_or_missing',id:Number(a.id)};
 }
 if(a.outcome!=='saved'||typeof a.rowRevision!=='string'||!revision.test(a.rowRevision))return fail('supplier_operation_requires_reconciliation');
 const savedId=id(a.id);
 const rows=(await client.query(rowSql+' WHERE id=$1 FOR SHARE',[savedId])).rows;
 if(rows.length!==1)return fail('supplier_operation_requires_reconciliation');
 const row=withRevision(rows[0]);
 if(Number(row.id)!==savedId||row.revision!==a.rowRevision||input&&!exactWrite(row,input))return fail('supplier_operation_requires_reconciliation');
 return {ok:true as const,supplierRecordVersion:1,operationId,digest:a.digest,replayed:true,row};
}
async function locked<T>(client:QueryClient,operationId:string,action:()=>Promise<T>):Promise<T>{
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 try{
  await client.query("SET LOCAL lock_timeout = '5s'");
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt-supplier-v1'),hashtext($1))",[operationId]);
  const response=await action();
  await client.query('COMMIT');
  return response;
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
}
export async function reconcileSupplier(client:QueryClient,operationId:string,actor:string){
 const verifiedActor=actorEmail(actor);
 return locked(client,operationId,async()=>{
  const found=await lookup(client,operationId,verifiedActor);
  if(!found)return fail('supplier_operation_not_recorded_retry_same_key',404);
  return found;
 });
}
export async function recordSupplier(client:QueryClient,input:Input,actor:string){
 const verifiedActor=actorEmail(actor);
 return locked(client,input.operationId,async()=>{
  const previous=await lookup(client,input.operationId,verifiedActor,input);
  if(previous)return previous;
  if(input.id!==null){
   const existing=(await client.query(rowSql+' WHERE id=$1 FOR UPDATE',[input.id])).rows;
   if(existing.length!==1||withRevision(existing[0]).revision!==input.expectedRevision){
    // A definitive stale refusal gets its own durable, terminal audit witness.
    // It cannot be mistaken for transport failure or reused to write a new row.
    const refusal={supplierRecordVersion:1,operationId:input.operationId,id:input.id,digest:digest(input),outcome:'rejected',reason:'supplier_changed_or_missing'};
    const saved=(await client.query("INSERT INTO audit_log(actor,action,detail) VALUES ($1,'ops.supplier.save',$2::jsonb) RETURNING id",[verifiedActor,JSON.stringify(refusal)])).rows;
    if(saved.length!==1)return fail('supplier_audit_unverified',503);
    const verified=await lookup(client,input.operationId,verifiedActor,input);
    if(!verified||verified.ok)return fail('supplier_audit_unverified',503);
    return verified;
   }
  }
  const values=[input.name,input.category,input.phone,input.email,input.address,input.defaultRate,input.notes,input.lastUsedAt];
  const written=input.id===null
   ?(await client.query('INSERT INTO ops_suppliers(name,category,phone,email,address,default_rate,notes,last_used_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',values)).rows
   :(await client.query('UPDATE ops_suppliers SET name=$1,category=$2,phone=$3,email=$4,address=$5,default_rate=$6,notes=$7,last_used_at=$8 WHERE id=$9 RETURNING id',[...values,input.id])).rows;
  if(written.length!==1)return fail('supplier_write_unverified',503);
  const writtenId=id(written[0].id);
  const readback=(await client.query(rowSql+' WHERE id=$1',[writtenId])).rows;
  if(readback.length!==1)return fail('supplier_readback_unverified',503);
  const row=withRevision(readback[0]);
  if(row.id!==writtenId||!exactWrite(row,input))return fail('supplier_readback_unverified',503);
  // Audit only operation identity and hashes, never raw contact details.
  const audit={supplierRecordVersion:1,operationId:input.operationId,id:writtenId,digest:digest(input),outcome:'saved',rowRevision:row.revision};
  const saved=(await client.query("INSERT INTO audit_log(actor,action,detail) VALUES ($1,'ops.supplier.save',$2::jsonb) RETURNING id",[verifiedActor,JSON.stringify(audit)])).rows;
  if(saved.length!==1)return fail('supplier_audit_unverified',503);
  const verified=await lookup(client,input.operationId,verifiedActor,input);
  if(!verified||!verified.ok||verified.row.id!==writtenId)return fail('supplier_audit_unverified',503);
  return {...verified,replayed:false};
 });
}
