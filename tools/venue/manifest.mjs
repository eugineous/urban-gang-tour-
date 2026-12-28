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
export {digest,id,hex,integer,requireValue,keys};
