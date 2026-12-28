// Venue-only Node process. Never import this module into a phone or Worker.
// Provision a private directory and a pinned cloud key outside the journal.
import {DatabaseSync} from 'node:sqlite';
import {createHash,verify,sign} from 'node:crypto';
import {closeSync,openSync} from 'node:fs';

// Limit rows so a full signed report always fits the receiver's 64 MiB limit.
const maxScans=150000;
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
function transaction(db,fn){
 db.exec('BEGIN IMMEDIATE');
 try{const result=fn();db.exec('COMMIT');return result}
 catch(error){db.exec('ROLLBACK');throw error}
}
function open(file){
 const db=new DatabaseSync(file,{open:false});
 // Open via an existing file only. Losing a journal must not silently
 // recreate empty admission history on resume.
 closeSync(openSync(file,'r+'));
 db.open();
 db.exec('PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
 return db;
}
function authenticate({payload,signature},config){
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

// Commission once only. An existing file, even from a failed install, is
// never erased. This does not itself grant or transfer cloud authority.
export function installJournal(file,envelope,config){
 const m=authenticate(envelope,config);
 const now=Date.now();
 requireValue(m.issued<=now&&now<m.expires,'outside_window');
 closeSync(openSync(file,'wx',0o600));
 const db=open(file);
 try{
  transaction(db,()=>{
   db.exec(`
    CREATE TABLE authority(singleton INTEGER PRIMARY KEY CHECK(singleton=1),manifest_hash TEXT NOT NULL,
     last_time INTEGER NOT NULL,high_water INTEGER NOT NULL DEFAULT 0,closed INTEGER NOT NULL DEFAULT 0) STRICT;
    CREATE TABLE roster(ticket TEXT PRIMARY KEY,state TEXT NOT NULL) STRICT;
    CREATE TABLE journal(seq INTEGER PRIMARY KEY,request TEXT UNIQUE NOT NULL,scanner TEXT NOT NULL,
     ticket TEXT NOT NULL,at INTEGER NOT NULL,outcome TEXT NOT NULL) STRICT;`);
   db.prepare('INSERT INTO authority VALUES(1,?,?,0,0)').run(digest(envelope.payload),now);
   const insert=db.prepare('INSERT INTO roster VALUES(?,?)');
   for(const row of m.records)insert.run(row.ticket,row.state);
  });
 }finally{db.close()}
}

export function resumeJournal(file,envelope,config){
 const m=authenticate(envelope,config);
 const hash=digest(envelope.payload);
 const db=open(file);
 function authority(){
  const current=db.prepare('SELECT * FROM authority WHERE singleton=1').get();
  requireValue(current?.manifest_hash===hash,'journal_mismatch');
  return current;
 }
 function verifyLog(){
  const active=authority();
  const records=db.prepare('SELECT * FROM journal ORDER BY seq').all();
  requireValue(records.length===active.high_water,'incomplete_journal');
  const expected=replay(m,records);
  for(const row of db.prepare('SELECT * FROM roster').iterate()){
   requireValue(expected.get(row.ticket)===row.state,'roster_mismatch');
   expected.delete(row.ticket);
  }
  requireValue(!expected.size,'incomplete_roster');
  return records;
 }
 try{transaction(db,verifyLog)}catch(error){db.close();throw error}
 // scanner must come from an authenticated device session, never a form field.
 function scan(scanner,{request,event,epoch,code}){
  requireValue(id(scanner)&&typeof request==='string'&&/^[a-f0-9]{32}$/.test(request),'invalid_request');
  requireValue(event===m.event&&epoch===m.epoch,'wrong_authority');
  const ticket=ticketDigest(event,code);
  const result=transaction(db,()=>{
   const active=authority(),at=Date.now();
   requireValue(!active.closed,'closed');
   if(at<active.last_time||at<m.issued||at>=m.expires){
    // Commit the stop before reporting it. A later clock correction must
    // never let an expired or rolled-back authority admit another person.
    db.prepare('UPDATE authority SET closed=1').run();
    return null;
   }
   db.prepare('UPDATE authority SET last_time=?').run(at);
   const previous=db.prepare('SELECT * FROM journal WHERE request=?').get(request);
   if(previous){
    requireValue(previous.scanner===scanner&&previous.ticket===ticket,'request_conflict');
    return {admit:false,recovered:true,outcome:previous.outcome,at:previous.at,seq:previous.seq};
   }
   requireValue(active.high_water<maxScans,'journal_full');
   const changed=db.prepare("UPDATE roster SET state='used' WHERE ticket=? AND state='eligible'").run(ticket);
   const outcome=changed.changes===1?'admitted':db.prepare('SELECT state FROM roster WHERE ticket=?').get(ticket)?.state??'unknown';
   const seq=db.prepare('INSERT INTO journal(request,scanner,ticket,at,outcome) VALUES(?,?,?,?,?)').run(request,scanner,ticket,at,outcome).lastInsertRowid;
   requireValue(seq===active.high_water+1,'incomplete_journal');
   db.prepare('UPDATE authority SET high_water=?').run(seq);
   return {admit:outcome==='admitted',recovered:false,outcome,at,seq};
  });
  requireValue(result,'outside_window');
  return result;
 }
 function seal(hubKey){
  requireValue(hubKey?.type==='private'&&hubKey.asymmetricKeyType==='ed25519','invalid_hub_key');
  // Commit closure first. Even an export failure must stop other connections.
  transaction(db,()=>{
   authority();
   db.prepare('UPDATE authority SET closed=1').run();
  });
  return transaction(db,()=>{
   const records=verifyLog();
   const payload=JSON.stringify({version:1,phase:'closed',manifest:m.manifest,manifestHash:hash,
    hub:m.hub,event:m.event,epoch:m.epoch,watermark:m.watermark,count:records.length,records});
   return {payload,signature:sign(null,Buffer.from(payload),hubKey).toString('base64url')};
  });
 }
 return {scan,seal,close:()=>db.close()};
}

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
