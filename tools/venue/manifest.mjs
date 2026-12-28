import {createHash,verify} from 'node:crypto';
const digest=value=>createHash('sha256').update(value).digest('hex');
const id=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const integer=value=>Number.isSafeInteger(value)&&value>0;
function requireValue(ok,error){if(!ok)throw Error(error)}
function keys(value,names){
 requireValue(value&&typeof value==='object'&&!Array.isArray(value)&&
  JSON.stringify(Object.keys(value).sort())===JSON.stringify(names.split(' ').sort()),'unexpected_fields');
}
export function ticketDigest(event,code){
 requireValue(id(event)&&typeof code==='string'&&/^TKT-(?:[A-HJ-NP-Z2-9]{22}-[A-HJ-NP-Z2-9]{12}|[A-HJ-NP-Z2-9]{10}-[A-HJ-NP-Z2-9]{4})$/.test(code),'invalid_code');
 return digest('tour-venue-ticket-v1\0'+event+'\0'+code);
}
export function authenticate({payload,signature},config){
 const {cloudKey,hub,event,epoch,maxStaleMs}=config;
 requireValue(cloudKey?.type==='public'&&cloudKey.asymmetricKeyType==='ed25519','untrusted_key');
 requireValue(typeof payload==='string'&&Buffer.byteLength(payload)<=16*1024*1024&&
  typeof signature==='string'&&/^[A-Za-z0-9_-]{86}$/.test(signature)&&
  verify(null,Buffer.from(payload),cloudKey,Buffer.from(signature,'base64url')),'bad_signature');
 const m=JSON.parse(payload);
 keys(m,'version phase manifest event hub epoch watermark issued expires records recordDigest');
 requireValue(m.version===1&&m.phase==='local'&&id(m.manifest)&&id(event)&&id(hub)&&integer(epoch)&&
  m.hub===hub&&m.event===event&&m.epoch===epoch&&id(m.watermark),'wrong_authority');
 requireValue(integer(maxStaleMs)&&integer(m.issued)&&integer(m.expires)&&
  m.expires>m.issued&&m.expires-m.issued<=maxStaleMs,'invalid_window');
 requireValue(Array.isArray(m.records)&&m.records.length<=100000&&
  digest(JSON.stringify(m.records))===m.recordDigest,'invalid_records');
 const seen=new Set();
 for(const row of m.records){
  keys(row,'ticket state');
  requireValue(hex(row.ticket)&&!seen.has(row.ticket)&&['eligible','used','void'].includes(row.state),'invalid_ticket');
  seen.add(row.ticket);
 }
 return m;
}
export {digest,id,requireValue,replay};
// Bound the signed report to the receiver's 64 MiB limit.
export const maxScans=150000;

// Verify before reconciliation. Validation alone must never reopen cloud gates.
export function verifyClosure(closure,envelope,config,hubPublicKey){
 const m=authenticate(envelope,config);
 const {payload,signature}=closure;
 requireValue(hubPublicKey?.type==='public'&&hubPublicKey.asymmetricKeyType==='ed25519'&&
  typeof payload==='string'&&Buffer.byteLength(payload)<=64*1024*1024&&typeof signature==='string'&&
  /^[A-Za-z0-9_-]{86}$/.test(signature)&&verify(null,Buffer.from(payload),hubPublicKey,Buffer.from(signature,'base64url')),'bad_closure_signature');
 const data=JSON.parse(payload);
 keys(data,'version phase manifest manifestHash hub event epoch watermark count records');
 requireValue(data.version===1&&data.phase==='closed'&&data.manifestHash===digest(envelope.payload)&&
  ['manifest','hub','event','epoch','watermark'].every(key=>data[key]===m[key])&&
  Array.isArray(data.records)&&data.count<=maxScans&&data.count===data.records.length,'wrong_closure');
 replay(m,data.records);
 return data;
}
function replay(m,records){
 const roster=new Map(m.records.map(row=>[row.ticket,row.state]));
 const seen=new Set();
 let last=m.issued;
 for(const [i,row] of records.entries()){
  keys(row,'seq request scanner ticket at outcome');
  requireValue(row.seq===i+1&&id(row.scanner)&&hex(row.ticket)&&typeof row.request==='string'&&
   /^[a-f0-9]{32}$/.test(row.request)&&!seen.has(row.request)&&integer(row.at)&&row.at>=last&&row.at<m.expires,'invalid_sequence');
  const state=roster.get(row.ticket)??'unknown';
  requireValue(row.outcome===(state==='eligible'?'admitted':state),'conflicting_outcome');
  if(state==='eligible')roster.set(row.ticket,'used');
  last=row.at;seen.add(row.request);
 }
 return roster;
}
