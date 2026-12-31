import {createHash,timingSafeEqual} from 'node:crypto';
import {mac,seal,unseal} from '../control-approval.mjs';

export const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
export const json=(data,status=200)=>Response.json(data,{status,headers});
export const origin='https://urbangangtour.co.ke', prefix='/admin/finance-ledger';
export const KINDS=['cash-in','cash-out','contract','allocation','opening','transfer'];
export const STATUSES=['confirmed','unresolved'];
export const LIMITS={requestBytes:262144,batch:100,records:1000,history:3000};
class LedgerError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(message,status)=>{throw new LedgerError(message,status)};
const text=(v,max,label,required=true)=>{
 if(typeof v!=='string'||v.length>max||(/[\u0000-\u001f\u007f]/.test(v)))fail('Invalid '+label+'.');
 const t=v.trim();if(required&&!t)fail(label+' is required.');return t;
};
const idPattern=/^[A-Za-z0-9._:-]{1,140}$/;
function assertObject(v){if(!v||typeof v!=='object'||Array.isArray(v))fail('A record object is required.')}
export function validateRecord(v){
 assertObject(v);
 const id=text(v.id,140,'Reference ID');
 if(!idPattern.test(id))fail('Reference ID may contain letters, numbers, period, colon, underscore and hyphen only.');
 if(!Number.isSafeInteger(v.amountMinor)||v.amountMinor<0||v.amountMinor>1_000_000_000_000)fail('Amount must be an integer number of KES cents, non-negative, up to KES 10 billion.');
 const date=text(v.date??'',10,'Date',false);
 if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||date<'2000-01-01'||date>'2100-12-31'))fail('Use a valid YYYY-MM-DD date or leave it empty.');
 if(!KINDS.includes(v.kind))fail('Choose a valid record kind.');
 if(!STATUSES.includes(v.status))fail('Choose a valid record status.');
 if(v.status==='confirmed'&&['cash-in','cash-out'].includes(v.kind)&&!v.amountMinor)fail('Confirmed cash movement cannot be zero.');
 const event=text(v.event,160,'Event or business activity');
 const source=text(v.source,400,'Source reference');
 const description=text(v.description,300,'Description');
 const note=text(v.note??'',800,'Note',false);
 return{id,event,date,amountMinor:v.amountMinor,kind:v.kind,status:v.status,source,description,note};
}
export function totals(rows){
 const result={cashInMinor:0,cashOutMinor:0,netMinor:0,openingMinor:0,contractMinor:0,allocationMinor:0,transferMinor:0,unresolved:0,active:0,archived:0};
 for(const r of rows){
  if(r.archived){result.archived++;continue}result.active++;
  if(r.status!=='confirmed'){result.unresolved++;continue}
  if(r.kind==='cash-in')result.cashInMinor+=r.amountMinor;
  else if(r.kind==='cash-out')result.cashOutMinor+=r.amountMinor;
  else if(r.kind==='contract')result.contractMinor+=r.amountMinor;
  else if(r.kind==='allocation')result.allocationMinor+=r.amountMinor;
  else if(r.kind==='opening')result.openingMinor+=r.amountMinor;
  else if(r.kind==='transfer')result.transferMinor+=r.amountMinor;
 }
 result.netMinor=result.cashInMinor-result.cashOutMinor;return result;
}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function digest(rows){return createHash('sha256').update(JSON.stringify(rows)).digest('hex')}
const strip=r=>validateRecord(r);
const ownerKey=env=>mac(env.SESSION_SECRET,'finance-ledger:v1');
const rowKey=(key,id)=>'ledger:record:'+mac(key,'row:'+id);
const historyKey=seq=>'ledger:history:'+String(seq).padStart(8,'0');
function validateBatch(v){
 if(!Array.isArray(v)||!v.length||v.length>LIMITS.batch)fail('Import 1–'+LIMITS.batch+' records per batch.');
 const rows=v.map(validateRecord),seen=new Set();
 for(const r of rows){if(seen.has(r.id))fail('Duplicate ID inside batch: '+r.id);seen.add(r.id)}
 return rows.sort((a,b)=>a.id.localeCompare(b.id));
}
function checkExpected(p,meta){if(!Number.isSafeInteger(p.expectedRevision)||p.expectedRevision!==meta.revision)fail('Ledger changed. Refresh and review again before saving.',409)}
function sanitizedError(e){return e instanceof LedgerError?json({error:e.message},e.status):json({error:'Finance ledger storage is currently unavailable. No successful save has been confirmed; refresh before retrying.'},503)}
export async function financeAction(storage,env,p,now=Date.now()){
 if(!env.SESSION_SECRET)fail('Finance ledger storage is unavailable.',503);
 assertObject(p);
 const key=ownerKey(env);
 const get=async(tx,k)=>{const value=await tx.get(k);return value===undefined?null:unseal(key,value)};
 const put=(tx,k,v)=>tx.put(k,seal(key,v));
 const readRows=async(tx)=>[...(await tx.list({prefix:'ledger:record:',limit:LIMITS.records+1})).values()].map(x=>unseal(key,x));
 return storage.transaction(async tx=>{
  const meta=await get(tx,'ledger:meta')??{revision:0,count:0,auditCount:0};
  if(p.action==='state'){
   const records=await readRows(tx);
   if(records.length!==meta.count||records.length>LIMITS.records)fail('Ledger integrity check failed. Contact support before writing.',503);
   records.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
   return {records,totals:totals(records),revision:meta.revision,limits:LIMITS,storage:'private-history'};
  }
  if(p.action==='history'){
   const before=p.before===undefined?meta.auditCount+1:p.before;
   if(!Number.isSafeInteger(before)||before<1||before>meta.auditCount+1)fail('Invalid history cursor.');
   const entries=[];
   for(let i=before-1;i>Math.max(0,before-51);i--){const item=await get(tx,historyKey(i));if(!item)fail('Audit integrity check failed.',503);entries.push(item)}
   return{entries,nextBefore:entries.length&&entries.at(-1).sequence>1?entries.at(-1).sequence:null};
  }
  const saveAudit=async(entry)=>{
   if(meta.auditCount>=LIMITS.history)fail('Audit archive is full. Export and contact support before further changes.',409);
   meta.revision++;meta.auditCount++;
   await put(tx,historyKey(meta.auditCount),{...entry,sequence:meta.auditCount,revision:meta.revision,at:now});
   await put(tx,'ledger:meta',meta);
  };
  if(p.action==='preview'||p.action==='import'){
   const rows=validateBatch(p.records);
   const current=await readRows(tx);
   if(meta.count!==current.length)fail('Ledger integrity check failed. Contact support before writing.',503);
   const index=new Map(current.map(x=>[x.id,x]));
   const add=[],existing=[],conflicts=[];
   // A differently named exact copy should not inflate a confirmed cash total.
   const fingerprint=r=>digest([{...strip(r),id:''}]);
   const fingerprints=new Map(current.map(r=>[fingerprint(r),r.id]));
   for(const row of rows){
    const old=index.get(row.id);
    if(old){if(eq(strip(old),row))existing.push(row.id);else conflicts.push({id:row.id,reason:'Existing ID has different values. Use the correction workflow.'});continue}
    const fingerprintId=fingerprints.get(fingerprint(row));
    if(fingerprintId){conflicts.push({id:row.id,reason:'Same record already appears under ID '+fingerprintId+'. Review duplicate before importing.'});continue}
    fingerprints.set(fingerprint(row),row.id);add.push(row);
   }
   if(meta.count+add.length>LIMITS.records)fail('Ledger record capacity reached. Export before adding more.',409);
   const result={digest:digest(rows),revision:meta.revision,added:add.length,existing:existing.length,conflicts,totals:totals(add),records:add};
   if(p.action==='preview')return result;
   // An exact retry after a committed import is safe even with an earlier revision.
   if(p.digest!==result.digest)fail('Import differs from preview. Review again.',409);
   if(conflicts.length)fail('Resolve conflicting IDs before importing.',409);
   if(!add.length)return {...result,records:[],saved:true};
   checkExpected(p,meta);
   for(const r of add)await put(tx,rowKey(key,r.id),{...r,archived:false,version:1,createdAt:now,updatedAt:now});
   meta.count+=add.length;
   await saveAudit({action:'import',ids:add.map(r=>r.id),count:add.length});
   return {...result,records:[],saved:true,revision:meta.revision};
  }
  if(['correct','archive'].includes(p.action)){
   checkExpected(p,meta);
   const id=text(p.id,140,'Reference ID');
   if(!idPattern.test(id))fail('Invalid ID.');
   const old=await get(tx,rowKey(key,id));if(!old)fail('Record not found.',404);
   if(!Number.isSafeInteger(p.expectedVersion)||p.expectedVersion!==old.version)fail('Record changed. Refresh before saving.',409);
   const reason=text(p.reason,500,'Correction or archive reason');
   let next;
   if(p.action==='correct'){
    const updated=validateRecord(p.record);if(updated.id!==id)fail('Record ID cannot change.');
    if(eq(strip(old),updated))return {saved:true,revision:meta.revision};
    for(const r of await readRows(tx))if(r.id!==id&&eq({...strip(r),id:''},{...updated,id:''}))fail('Correction would duplicate record '+r.id+'.',409);
    next={...old,...updated,version:old.version+1,updatedAt:now};
   }else{
    if(typeof p.archived!=='boolean')fail('Choose archive or restore explicitly.');
    if(old.archived===p.archived)return {saved:true,revision:meta.revision};
    next={...old,archived:p.archived,version:old.version+1,updatedAt:now};
   }
   await put(tx,rowKey(key,id),next);
   await saveAudit({action:p.action==='correct'?'correct':next.archived?'archive':'restore',id,reason,before:old,after:next});
   return {saved:true,revision:meta.revision,record:next};
  }
  fail('Unknown ledger action.');
 });
}
function equal(a,b){return typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))}
export async function readBody(req,max=LIMITS.requestBytes){
 if(!req.body||!req.headers.get('content-type')?.startsWith('application/json'))fail('JSON is required.');
 const reader=req.body.getReader(),chunks=[];let size=0;
 try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>max){await reader.cancel();fail('Request too large.',413)}chunks.push(x.value)}}finally{reader.releaseLock()}
 return Buffer.concat(chunks).toString('utf8');
}
export async function financeStorage(storage,req,env){
 // No public route forwards to this host. Authenticate the exact body as defense in depth.
 if(req.method!=='POST'||new URL(req.url).hostname!=='finance-ledger.internal'||new URL(req.url).pathname!=='/action'||!env.SESSION_SECRET)return json({error:'Forbidden.'},403);
 try{const raw=await readBody(req);if(!equal(req.headers.get('X-UGT-Ledger-Internal'),mac(env.SESSION_SECRET,'finance-ledger-request:'+raw)))return json({error:'Forbidden.'},403);
  let p;try{p=JSON.parse(raw)}catch{fail('Invalid JSON.')}return json(await financeAction(storage,env,p));
 }catch(e){return sanitizedError(e)}
}
export {sanitizedError};
