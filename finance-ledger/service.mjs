import {createHash,timingSafeEqual} from 'node:crypto';
import {mac,seal,unseal} from '../control-approval.mjs';
import {metadataPatch,validateMetadata,validateEvent,receiptConflict,groupRows,financialYear} from './accounting.mjs';

export const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
export const json=(data,status=200)=>Response.json(data,{status,headers});
export const origin='https://urbangangtour.co.ke', prefix='/admin/finance-ledger';
export const KINDS=['cash-in','cash-out','contract','allocation','opening','transfer'];
export const STATUSES=['confirmed','unresolved'];
export const LIMITS={requestBytes:262144,batch:100,enrichBatch:40,records:1000,history:3000,events:200,auditDetails:5000};
class LedgerError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(message,status)=>{throw new LedgerError(message,status)};
const text=(v,max,label,required=true)=>{
 if(typeof v!=='string'||v.length>max||(/[\u0000-\u001f\u007f]/.test(v)))fail('Invalid '+label+'.');
 const t=v.trim();if(required&&!t)fail(label+' is required.');return t;
};
const idPattern=/^[A-Za-z0-9._:-]{1,140}$/;
const accounting=fn=>{try{return fn()}catch(e){fail(e.message)}};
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
 const record={id,event,date,amountMinor:v.amountMinor,kind:v.kind,status:v.status,source,description,note};
 if(v.metadata!==undefined){const metadata=accounting(()=>validateMetadata(v.metadata,record));if(Object.keys(metadata).length)record.metadata=metadata;}
 return record;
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
const basic=r=>{const {metadata,...base}=strip(r);return base};
const eventKey=(key,id)=>'ledger:event:'+mac(key,'event:'+id);
const auditDetailKey=(sequence,index)=>'ledger:history-detail:'+String(sequence).padStart(8,'0')+':'+String(index).padStart(4,'0');
const eventValue=e=>accounting(()=>validateEvent(e));
function summarize(records,events){
 const years=[...new Set(records.filter(r=>!r.archived).map(financialYear))].sort((a,b)=>b.localeCompare(a));
 const summaries=groupRows(records,events).map(g=>({eventId:g.eventId,name:g.name,company:g.company,sector:g.sector,eventDate:g.eventDate,totals:totals(g.records),recordCount:g.records.length}));
 return{years,summaries}
}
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
 const readEvents=async(tx)=>[...(await tx.list({prefix:'ledger:event:',limit:LIMITS.events+1})).values()].map(x=>unseal(key,x));
 const readRows=async(tx)=>[...(await tx.list({prefix:'ledger:record:',limit:LIMITS.records+1})).values()].map(x=>unseal(key,x));
 return storage.transaction(async tx=>{
  const meta=await get(tx,'ledger:meta')??{revision:0,count:0,auditCount:0};
  if(p.action==='state'){
   const records=await readRows(tx);
   if(records.length!==meta.count||records.length>LIMITS.records)fail('Ledger integrity check failed. Contact support before writing.',503);
   records.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
   const events=await readEvents(tx);if(events.length>LIMITS.events)fail('Event register integrity check failed.',503);
   return {records,events,accounting:summarize(records,events),totals:totals(records),revision:meta.revision,limits:LIMITS,storage:'private-history'};
  }
  if(p.action==='history'){
   const before=p.before===undefined?meta.auditCount+1:p.before;
   if(!Number.isSafeInteger(before)||before<1||before>meta.auditCount+1)fail('Invalid history cursor.');
   const entries=[];
   for(let i=before-1;i>Math.max(0,before-51);i--){const item=await get(tx,historyKey(i));if(!item)fail('Audit integrity check failed.',503);entries.push(item)}
   return{entries,nextBefore:entries.length&&entries.at(-1).sequence>1?entries.at(-1).sequence:null};
  }
  if(p.action==='history-detail'){
   if(!Number.isSafeInteger(p.sequence)||p.sequence<1||p.sequence>meta.auditCount)fail('Invalid audit sequence.');
   const manifest=await get(tx,historyKey(p.sequence));const count=manifest?.detailCount??0;
   const offset=p.offset??0;if(!Number.isSafeInteger(offset)||offset<0||offset>count)fail('Invalid audit offset.');
   const entries=[];for(let i=offset;i<Math.min(count,offset+10);i++){const v=await get(tx,auditDetailKey(p.sequence,i));if(!v)fail('Audit integrity check failed.',503);entries.push(v)}
   return{entries,nextOffset:offset+entries.length<count?offset+entries.length:null};
  }
  const saveAudit=async(entry)=>{
   if(meta.auditCount>=LIMITS.history)fail('Audit archive is full. Export and contact support before further changes.',409);
   meta.revision++;meta.auditCount++;
   await put(tx,historyKey(meta.auditCount),{...entry,sequence:meta.auditCount,revision:meta.revision,at:now});
   await put(tx,'ledger:meta',meta);
  };
  if(p.action==='enrich-preview'||p.action==='enrich'){
   const reason=text(p.reason,500,'Accounting evidence update reason');
   const input=p.patches??[],eventInput=p.events??[];
   if(!Array.isArray(input)||!Array.isArray(eventInput)||input.length+eventInput.length<1||input.length+eventInput.length>LIMITS.enrichBatch)fail('Review 1–'+LIMITS.enrichBatch+' combined record metadata and event profile updates per batch.');
   const patches=input.map(x=>{assertObject(x);const id=text(x.id,140,'Reference ID');if(!idPattern.test(id))fail('Invalid ID.');return{id,metadata:accounting(()=>metadataPatch(x.metadata))}}).sort((a,b)=>a.id.localeCompare(b.id));
   const eventRows=eventInput.map(eventValue).sort((a,b)=>a.eventId.localeCompare(b.eventId));
   if(new Set(patches.map(x=>x.id)).size!==patches.length||new Set(eventRows.map(x=>x.eventId)).size!==eventRows.length)fail('Duplicate update ID in batch.');
   const current=await readRows(tx),events=await readEvents(tx);
   if(current.length!==meta.count)fail('Ledger integrity check failed before update.',503);
   const recordIndex=new Map(current.map(r=>[r.id,r])),eventIndex=new Map(events.map(e=>[e.eventId,e]));
   const changes=[],eventChanges=[],conflicts=[];let unchanged=0;
   for(const e of eventRows){
    const old=eventIndex.get(e.eventId),oldValue=old?eventValue(old):null;
    if(oldValue&&eq(oldValue,e)){unchanged++;continue}
    const next={...e,version:(old?.version??0)+1,createdAt:old?.createdAt??now,updatedAt:now};
    eventChanges.push({id:e.eventId,action:'event-profile',before:old??null,after:next});eventIndex.set(e.eventId,next)
   }
   for(const x of patches){
    const old=recordIndex.get(x.id);if(!old){conflicts.push({id:x.id,reason:'Existing record ID not found.'});continue}
    let metadata;try{metadata=validateMetadata({...old.metadata,...x.metadata},old)}catch(e){conflicts.push({id:x.id,reason:e.message});continue}
    if(eq(old.metadata??{},metadata)){unchanged++;continue}
    const next={...old,metadata,version:old.version+1,updatedAt:now};changes.push({id:x.id,action:'metadata',before:old,after:next});recordIndex.set(x.id,next)
   }
   if(eventIndex.size>LIMITS.events)fail('Event register capacity reached.',409);
   // Stable profiles are authoritative. Any linked metadata disagreement requires review.
   for(const r of recordIndex.values()){
    const m=r.metadata;if(!m?.eventId)continue;const e=eventIndex.get(m.eventId);
    if(e&&((m.company&&e.company&&m.company!==e.company)||(m.sector&&m.sector!==e.sector)||(m.eventDate&&e.eventDate&&m.eventDate!==e.eventDate)))conflicts.push({id:r.id,reason:'Company, sector or event date conflicts with stable event profile.'});
   }
   const codeConflict=receiptConflict([...recordIndex.values()]);if(codeConflict)conflicts.push(codeConflict);
   for(const e of eventIndex.values())if(e.profitMinor!==null&&e.profitMinor!==undefined&&[...recordIndex.values()].some(r=>!r.archived&&r.metadata?.eventId===e.eventId&&r.status==='unresolved'&&['cash-in','cash-out'].includes(r.kind)))conflicts.push({id:e.eventId,reason:'Unresolved cash candidates remain in this event; cannot mark profit as verified.'});
   const safeBeforeAfter=change=>({id:change.id,action:change.action,before:change.action==='metadata'?change.before.metadata??{}:change.before?eventValue(change.before):null,after:change.action==='metadata'?change.after.metadata??{}:eventValue(change.after)});
   const result={digest:digest([{patches,eventRows,reason}]),revision:meta.revision,changed:changes.length,eventsChanged:eventChanges.length,unchanged,conflicts,updates:[...changes,...eventChanges].map(safeBeforeAfter)};
   if(p.action==='enrich-preview')return result;
   if(p.digest!==result.digest)fail('Metadata update differs from preview. Review again.',409);
   if(conflicts.length)fail('Resolve accounting evidence conflicts before saving.',409);
   if(!changes.length&&!eventChanges.length)return{...result,saved:true,updates:[]};
   checkExpected(p,meta);
   const details=[...changes,...eventChanges];
   if((meta.detailCount??0)+details.length>LIMITS.auditDetails||meta.auditCount>=LIMITS.history)fail('Accounting audit capacity reached. Export and contact support.',409);
   for(const c of changes)await put(tx,rowKey(key,c.id),c.after);
   for(const e of eventChanges)await put(tx,eventKey(key,e.id),e.after);
   const sequence=meta.auditCount+1;
   // Separate immutable encrypted snapshots avoid the DO maximum per-value size.
   for(const [i,c] of details.entries())await put(tx,auditDetailKey(sequence,i),c);
   meta.detailCount=(meta.detailCount??0)+details.length;
   await saveAudit({action:'bulk-enrich',reason,count:changes.length,eventCount:eventChanges.length,detailCount:details.length});
   return{...result,saved:true,revision:meta.revision,updates:[]}
  }
  if(p.action==='preview'||p.action==='import'){
   const rows=validateBatch(p.records);
   const current=await readRows(tx);
   if(meta.count!==current.length)fail('Ledger integrity check failed. Contact support before writing.',503);
   const index=new Map(current.map(x=>[x.id,x]));
   const add=[],existing=[],conflicts=[];
   // A differently named exact copy should not inflate a confirmed cash total.
   const fingerprint=r=>digest([{...basic(r),id:''}]);
   const fingerprints=new Map(current.map(r=>[fingerprint(r),r.id]));
   for(const row of rows){
    const old=index.get(row.id);
    if(old){if(eq(basic(old),basic(row))&&(!row.metadata||eq(old.metadata??{},row.metadata)))existing.push(row.id);else conflicts.push({id:row.id,reason:'Existing ID has different values. Use the correction workflow.'});continue}
    const fingerprintId=fingerprints.get(fingerprint(row));
    if(fingerprintId){conflicts.push({id:row.id,reason:'Same record already appears under ID '+fingerprintId+'. Review duplicate before importing.'});continue}
    fingerprints.set(fingerprint(row),row.id);add.push(row);
   }
   const receiptDuplicate=receiptConflict([...current,...add]);if(receiptDuplicate)conflicts.push(receiptDuplicate);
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
    const updated=validateRecord({...p.record,metadata:p.record?.metadata??old.metadata});if(updated.id!==id)fail('Record ID cannot change.');
    if(eq(strip(old),updated))return {saved:true,revision:meta.revision};
    for(const r of await readRows(tx))if(r.id!==id&&eq({...basic(r),id:''},{...basic(updated),id:''}))fail('Correction would duplicate record '+r.id+'.',409);
    next={...old,...updated,version:old.version+1,updatedAt:now};if(!updated.metadata)delete next.metadata;
   }else{
    if(typeof p.archived!=='boolean')fail('Choose archive or restore explicitly.');
    if(old.archived===p.archived)return {saved:true,revision:meta.revision};
    next={...old,archived:p.archived,version:old.version+1,updatedAt:now};
   }
   const profile=next.metadata?.eventId?await get(tx,eventKey(key,next.metadata.eventId)):null,m=next.metadata??{};
   if(profile&&((m.company&&profile.company&&m.company!==profile.company)||(m.sector&&m.sector!==profile.sector)||(m.eventDate&&profile.eventDate&&m.eventDate!==profile.eventDate)))fail('Company, sector or event date conflicts with stable event profile.',409);
   if(!next.archived&&profile?.profitMinor!==null&&profile?.profitMinor!==undefined&&next.status==='unresolved'&&['cash-in','cash-out'].includes(next.kind))fail('Reopen the event reconciliation first; verified profit conflicts with unresolved cash evidence.',409);
   const candidateRows=(await readRows(tx)).map(r=>r.id===id?next:r);const duplicate=receiptConflict(candidateRows);if(duplicate)fail(duplicate.reason,409);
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
