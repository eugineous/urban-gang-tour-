export const SECTORS=['campus','high-school','corporate','public','other','unclassified'];
export const PROOFS=['mpesa-statement','mpesa-message','bank','paystack','invoice','contract','user-confirmed','other','unverified'];
export const ROLES=['principal','fee','reversal','unverified'];
export const PAYMENT_STATES=['received','paid','unresolved','not-payment'];
export const SETTLEMENT_STATES=['unverified','open','settled','partial'];
export const RECONCILIATION_STATES=['incomplete','closed-verified'];
export const receiptPattern=/^[A-Z0-9]{10}$/;
const idPattern=/^[A-Za-z0-9._:-]{1,140}$/;
const metadataKeys=['company','eventId','sector','eventDate','service','counterparty','receiptCode','receiptRole','proofType','proofRef','paymentStatus'];
const bad=s=>{throw new Error(s)};
const text=(v,max,label)=>{if(typeof v!=='string'||v.length>max||/[\u0000-\u001f\u007f]/.test(v))bad('Invalid '+label+'.');return v.trim()};
function date(v,label){const d=text(v,10,label);if(d&&(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d+'T00:00:00Z'))||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d||d<'2000-01-01'||d>'2100-12-31'))bad('Use a valid date or leave it empty.');return d}
function choice(value,choices,label){const v=text(value,30,label);if(v&&!choices.includes(v))bad('Invalid '+label+'.');return v}
function inputObject(v){if(!v||typeof v!=='object'||Array.isArray(v))bad('Metadata must be an object.')}
export function metadataPatch(v){
 inputObject(v);for(const k of Object.keys(v))if(!metadataKeys.includes(k))bad('Unknown metadata field: '+k);
 const m={};for(const k of metadataKeys){if(!Object.hasOwn(v,k))continue;
  const x=v[k];
  if(k==='company'||k==='counterparty')m[k]=text(x,160,k);
  else if(k==='service')m[k]=text(x,300,k);
  else if(k==='eventId'){m[k]=text(x,140,k);if(m[k]&&!idPattern.test(m[k]))bad('Invalid stable event ID.')}
  else if(k==='eventDate')m[k]=date(x,'Event date');
  else if(k==='sector')m[k]=choice(x,SECTORS,'sector');
  else if(k==='receiptCode'){m[k]=text(x,10,'M-Pesa receipt code');if(m[k]&&!receiptPattern.test(m[k]))bad('M-Pesa code must be the exact 10-character uppercase alphanumeric receipt number.')}
  else if(k==='receiptRole')m[k]=choice(x,ROLES,'receipt role');
  else if(k==='proofType')m[k]=choice(x,PROOFS,'proof type');
  else if(k==='proofRef')m[k]=text(x,600,'proof reference');
  else if(k==='paymentStatus')m[k]=choice(x,PAYMENT_STATES,'payment status');
 }
 return m
}
export function validateMetadata(v,record){
 const m=metadataPatch(v);
 if(m.receiptCode){
  if(!['mpesa-statement','mpesa-message'].includes(m.proofType)||!m.proofRef||!['principal','fee','reversal'].includes(m.receiptRole))bad('Exact M-Pesa receipt code requires statement/message evidence, source reference and receipt role.');
  if(!['cash-in','cash-out','transfer'].includes(record.kind))bad('M-Pesa receipt code can only be linked to an actual or candidate monetary movement.');
 }
 if(m.proofType&&m.proofType!=='unverified'&&!m.proofRef)bad('A proof reference is required for a stated evidence type.');
 if(m.paymentStatus==='received'&&(record.kind!=='cash-in'||record.status!=='confirmed'))bad('Received status requires confirmed cash-in.');
 if(m.paymentStatus==='paid'&&(record.kind!=='cash-out'||record.status!=='confirmed'))bad('Paid status requires confirmed cash-out.');
 if(m.paymentStatus==='not-payment'&&['cash-in','cash-out'].includes(record.kind))bad('Cash candidates must use a payment or unresolved status.');
 return Object.fromEntries(metadataKeys.filter(k=>m[k]).map(k=>[k,m[k]]))
}
export function validateEvent(v){
 inputObject(v);
 const eventId=text(v.eventId,140,'Event ID');if(!idPattern.test(eventId))bad('A stable event ID is required.');
 const name=text(v.name,160,'Event name');if(!name)bad('Event name is required.');
 const company=text(v.company??'',160,'Company');
 const sector=choice(v.sector??'unclassified',SECTORS,'sector')||'unclassified';
 const eventDate=date(v.eventDate??'','Event date');
 const services=text(v.services??'',800,'Contracted services');
 const client=text(v.client??'',160,'Client or contracting party');
 const contractSource=text(v.contractSource??'',600,'Contract source');
 const settlementSource=text(v.settlementSource??'',600,'Settlement source');
 const receivableSource=text(v.receivableSource??'',600,'Receivable source');
 const reconciliationSource=text(v.reconciliationSource??'',600,'Reconciliation source');
 const profitSource=text(v.profitSource??'',600,'Profit source');
 const budgetSource=text(v.budgetSource??'',600,'Budget source'),budgetNote=text(v.budgetNote??'',800,'Budget note');
 const reportedSource=text(v.reportedSource??'',600,'Reported figures source'),reportedNote=text(v.reportedNote??'',800,'Reported figures note');
 const parseAmount=(x,label,signed=false)=>{if(x===undefined||x===null)return null;if(!Number.isSafeInteger(x)||(!signed&&x<0)||Math.abs(x)>1_000_000_000_000)bad('Invalid '+label+'.');return x};
 const contractMinor=parseAmount(v.contractMinor,'contract value'),receivableMinor=parseAmount(v.receivableMinor,'receivable'),profitMinor=parseAmount(v.profitMinor,'verified profit',true);
 const budgetMinor=parseAmount(v.budgetMinor,'budget'),reportedRevenueMinor=parseAmount(v.reportedRevenueMinor,'reported revenue'),reportedExpenseMinor=parseAmount(v.reportedExpenseMinor,'reported costs');
 const settlementStatus=choice(v.settlementStatus??'unverified',SETTLEMENT_STATES,'settlement status')||'unverified';
 const reconciliationStatus=choice(v.reconciliationStatus??'incomplete',RECONCILIATION_STATES,'reconciliation status')||'incomplete';
 if(budgetMinor!==null&&!budgetSource)bad('Budget amount requires a source.');
 if((reportedRevenueMinor!==null||reportedExpenseMinor!==null)&&(!reportedSource||!reportedNote))bad('Reported financial amounts require evidence and an uncertainty note.');
 if(contractMinor!==null&&!contractSource)bad('Contract amount requires source evidence.');
 if(settlementStatus!=='unverified'&&!settlementSource)bad('Reported settlement status requires source evidence.');
 if(receivableMinor!==null&&(!receivableSource||settlementStatus==='unverified'))bad('Receivable requires explicit source evidence and known settlement status.');
 if(settlementStatus==='settled'&&receivableMinor!==null&&receivableMinor!==0)bad('A settled contract cannot have a nonzero receivable.');
 if(reconciliationStatus==='closed-verified'&&!reconciliationSource)bad('Closed reconciliation requires specific independent evidence.');
 if(profitMinor!==null&&(reconciliationStatus!=='closed-verified'||!profitSource))bad('Verified profit requires closed reconciliation and explicit profit evidence.');
 return{eventId,name,company,sector,eventDate,services,client,contractMinor,contractSource,settlementStatus,settlementSource,receivableMinor,receivableSource,reconciliationStatus,reconciliationSource,profitMinor,profitSource,budgetMinor,budgetSource,budgetNote,reportedRevenueMinor,reportedExpenseMinor,reportedSource,reportedNote}
}
export function receiptConflict(records){
 const codes=new Map();for(const r of records){
  const m=r.metadata??{};if(r.archived||r.status!=='confirmed'||!['cash-in','cash-out'].includes(r.kind)||!m.receiptCode)continue;
  const key=m.receiptCode+':'+m.receiptRole;
  if(codes.has(key)&&codes.get(key)!==r.id)return {id:r.id,other:codes.get(key),reason:'Duplicate confirmed M-Pesa '+m.receiptRole+' component for an existing receipt. Reconcile the source before saving.'};
  codes.set(key,r.id)
 }
 return null
}
// YYYY of actual transaction date. Missing dates stay unclassified; event dates are not substituted for cash dates.
export const financialYear=r=>r.date?.slice(0,4)||'unknown';
export function groupRows(rows,events){
 const index=new Map(events.map(e=>[e.eventId,e])),groups=new Map();
 for(const r of rows){
  const m=r.metadata??{},profile=index.get(m.eventId),group=m.eventId||'legacy:'+r.event,company=profile?.company||m.company||'Unclassified company';
  const k=JSON.stringify([company,group]);
  if(!groups.has(k))groups.set(k,{key:k,eventId:m.eventId||'',profile,name:profile?.name||r.event,company,sector:profile?.sector||m.sector||'unclassified',eventDate:profile?.eventDate||m.eventDate||'',records:[]});
  groups.get(k).records.push(r)
 }
 for(const profile of events){const company=profile.company||'Unclassified company',k=JSON.stringify([company,profile.eventId]);if(!groups.has(k))groups.set(k,{key:k,eventId:profile.eventId,profile,name:profile.name,company,sector:profile.sector,eventDate:profile.eventDate,records:[]})}
 return[...groups.values()]
}
