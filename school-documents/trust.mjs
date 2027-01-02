// Pure trust policy for future school document services. This module does not
// authenticate requests, write records, mint issued documents or expose routes.
// All actors and memberships MUST come from freshly verified server authority.
import {createHash,randomBytes} from 'node:crypto';
const roles={
 owner:new Set(['award.read','award.submit','award.review','certificate.prepare','certificate.issue','certificate.download','programme.prepare','programme.publish','agreement.read']),
 school_liaison:new Set(['award.read','programme.prepare']),
 synapse_judge:new Set(['award.read','award.submit']),
 certificate_preparer:new Set(['award.read','certificate.prepare']),
 authorised_issuer:new Set(['certificate.issue','certificate.download']),
};
const own=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.hasOwn(v,k);
export function canSchoolDocumentAction(actor,membership,eventId,action,category){
 if(!actor||actor.active!==true||typeof actor.accountId!=='string'||!actor.accountId||
    !membership||membership.active!==true||membership.accountId!==actor.accountId||
    typeof eventId!=='string'||!eventId||membership.eventId!==eventId||!Object.hasOwn(roles,membership.role))return false;
 if(membership.role==='synapse_judge'&&category!=='modelling')return false;
 return roles[membership.role].has(action);
}
export const createVerificationToken=()=>randomBytes(16).toString('base64url');
export function verificationTokenDigest(token){
 if(typeof token!=='string'||! /^[A-Za-z0-9_-]{22}$/.test(token))return null;
 const decoded=Buffer.from(token,'base64url');
 if(decoded.byteLength!==16||decoded.toString('base64url')!==token)return null;
 return createHash('sha256').update('ugt-school-certificate:v1:').update(decoded).digest('hex');
}
// Projection is not authentication. Call only on a lookup authorized by the
// exact opaque token digest and authenticated issuance/void record.
export function publicCertificateProjection(record){
 if(record===undefined)return {status:'unavailable'};
 if(record===null)return {status:'not_found'};
 const type=record.type,serial=record.serial;
 if(!['winner','participation','modelling_award','innovation'].includes(type)||
    typeof serial!=='string'||!/^UGT-AWD-\d{2}-\d{4,8}$/.test(serial))return {status:'not_issued'};
 const base={issuer:'Urban Gang Tour Africa',type,serial};
 if(record.status==='void')return {status:'void',...base};
 if(record.status!=='issued'||typeof record.pdfSha256!=='string'||! /^[a-f0-9]{64}$/.test(record.pdfSha256)||
    typeof record.approvedAt!=='string'||!Number.isFinite(Date.parse(record.approvedAt)))return {status:'not_issued'};
 return {status:'valid',...base};
}
const clock=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)?Number(t.slice(0,2))*60+Number(t.slice(3)):-1;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const printable=(v,max)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
function exactKeys(v,keys){return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k))}
export function validateProgrammeDraft(input){
 if(!exactKeys(input,['title','date','segments'])||!printable(input.title,120)||!validDate(input.date)||
    !Array.isArray(input.segments)||!input.segments.length||input.segments.length>40)throw Error('invalid_programme');
 let until=510; // 08:30 Nairobi local time; no unapproved night extension
 const segments=input.segments.map((r,i)=>{
  if(!exactKeys(r,['start','end','label'])||!printable(r.label,120))throw Error('invalid_segment');
  const start=clock(r.start),end=clock(r.end);
  if(i===0&&start!==510||start<until||end<=start||end>1020)throw Error('invalid_time_or_overlap');
  until=end;return {start:r.start,end:r.end,label:r.label};
 });
 return {title:input.title,date:input.date,segments};
}
