// School document persistence candidate. No endpoint, default database, schema
// application, role grant, signature handling or final certificate issuance.
// All stored payloads and audit rows are private. The caller supplies a trusted
// server-side session resolver, not an actor identity from a request body.
import {createHash,randomUUID} from 'node:crypto';
import {createVerificationToken,verificationTokenDigest,validateProgrammeDraft} from './trust.mjs';
import {SchoolDocumentError} from './repository-errors.mjs';
import {loadPrivateTemplateManifest,validateTemplateDraft} from './templates.mjs';
export {SchoolDocumentError} from './repository-errors.mjs';
const fail=code=>{throw new SchoolDocumentError(code)};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const idOk=(v,max=80)=>typeof v==='string'&&v.length>0&&v.length<=max&&/^[A-Za-z0-9_-]+$/.test(v);
const digestOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const dateOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const textOk=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const kinds=new Set(['school_pack','agreement','programme','award_certificate']);
const categories=new Set(['modelling','dance','spoken_word','public_speaking','comedy','singing','drama','news_reading','rap','acrobatics','painting','drawing']);
const placements=new Set(['winner','first_runner_up','second_runner_up','most_innovative','participation']);
const awardClasses=new Set(['participation','achievement','excellence']);
const configurablePlacements=new Set([...placements,'school_title','custom','none']);
const placementLabels={winner:'Winner / 1st place',first_runner_up:'First runner-up / 2nd place',second_runner_up:'Second runner-up / 3rd place',most_innovative:'Most Innovative Student',participation:'Participation',none:''};
function prepare(kind,p){
 if(!kinds.has(kind))fail('invalid_payload');
 let prepared;
 if(kind==='programme'){try{prepared=validateProgrammeDraft(p)}catch{fail('invalid_payload')}}
 else if(kind==='school_pack'){
  if(!exact(p,['title','date','body'])||!textOk(p.title,120)||!dateOk(p.date)||!textOk(p.body,6000))fail('invalid_payload');
  prepared={title:p.title,date:p.date,body:p.body};
 }else if(kind==='agreement'){
  if(!exact(p,['title','date','body','amountMinor','currency'])||!textOk(p.title,120)||!dateOk(p.date)||!textOk(p.body,6000)||p.currency!=='KES'||!Number.isSafeInteger(p.amountMinor)||p.amountMinor<0||p.amountMinor>1_000_000_000_000)fail('invalid_payload');
  prepared={title:p.title,date:p.date,body:p.body,amountMinor:p.amountMinor,currency:p.currency};
 }else{
  const baseKeys=['title','date','participantRef','category','placement'],legacy=exact(p,baseKeys),structured=exact(p,[...baseKeys,'certificateClass','distinctionTitle']);
  if((!legacy&&!structured)||!textOk(p.title,120)||!dateOk(p.date)||!idOk(p.participantRef)||!categories.has(p.category)||
     !(legacy?placements:configurablePlacements).has(p.placement))fail('invalid_payload');
  prepared={title:p.title,date:p.date,participantRef:p.participantRef,category:p.category,placement:p.placement};
  if(structured){
   if(!awardClasses.has(p.certificateClass)||!textOk(p.distinctionTitle,100)||
      (p.certificateClass==='participation')!==(p.placement==='participation')||
      p.placement==='most_innovative'&&p.distinctionTitle.toLowerCase()!=='most innovative student')fail('invalid_payload');
   const placementLabel=Object.hasOwn(placementLabels,p.placement)?placementLabels[p.placement]:p.distinctionTitle;
   prepared={...prepared,certificateClass:p.certificateClass,distinctionTitle:p.distinctionTitle,placementLabel};
  }
 }
 if(Buffer.byteLength(JSON.stringify(prepared))>20000)fail('invalid_payload');
 return prepared;
}
function splitPayload(kind,p){
 if(p&&typeof p==='object'&&!Array.isArray(p)&&Object.hasOwn(p,'templateDraft')){
  const {templateDraft,...base}=p;
  if(!templateDraft||typeof templateDraft!=='object'||Array.isArray(templateDraft))fail('template_invalid');
  return {base:prepare(kind,base),template:templateDraft};
 }
 return {base:prepare(kind,p),template:null};
}
async function attachTemplate(kind,parts,resolveManifest){
 if(!parts.template)return parts.base;
 const manifest=await loadPrivateTemplateManifest(resolveManifest,parts.template.manifestSha256);
 const templateDraft=validateTemplateDraft(kind,parts.template,manifest,parts.base),payload={...parts.base,templateDraft};
 if(Buffer.byteLength(JSON.stringify(payload))>20000)fail('invalid_payload');
 return payload;
}
function hash(id,eventId,kind,revision,payload){
 return createHash('sha256').update('ugt-school-document:v1\0').update(JSON.stringify({id,eventId,kind,revision,payload})).digest('hex');
}
function createInput(input){
 if(!exact(input,['eventId','kind','payload'])||!idOk(input.eventId)||!kinds.has(input.kind))fail('invalid_input');
 return input;
}
function refInput(input,extras=[]){
 const basic=['eventId','id','expectedRevision','expectedDigest'];
 if(!exact(input,[...basic,...extras])||!idOk(input.eventId)||!idOk(input.id)||!Number.isInteger(input.expectedRevision)||input.expectedRevision<1||input.expectedRevision>10000||!digestOk(input.expectedDigest))fail('invalid_input');
 return input;
}
function reasonOk(v){return textOk(v,350)}
const allowed=(role,kind,category,action)=>{
 if(role==='owner')return true;
 if(role==='school_liaison')return ['school_pack','programme'].includes(kind)&&['read','create','edit','submit'].includes(action);
 if(role==='synapse_judge')return kind==='award_certificate'&&category==='modelling'&&['read','create','edit','submit'].includes(action);
 if(role==='certificate_preparer')return kind==='award_certificate'&&['read','create','edit','submit'].includes(action);
 if(role==='authorised_issuer')return kind==='award_certificate'&&['read','reserve'].includes(action);
 return false;
};
// Role predicate filters rows before they leave PostgreSQL. Issuers can see
// approved/revoked awards, never the other programme, finance or vault data.
const visible=`($3='owner' OR ($3='school_liaison' AND d.kind IN ('school_pack','programme'))
 OR ($3='synapse_judge' AND d.kind='award_certificate' AND d.category='modelling')
 OR ($3='certificate_preparer' AND d.kind='award_certificate')
 OR ($3='authorised_issuer' AND d.kind='award_certificate' AND d.state IN ('approved','revoked')))`;
const projection=`SELECT d.document_id,d.event_id,d.kind,d.category,d.state,d.current_revision,v.digest,v.payload
 FROM ugt_school_documents d JOIN ugt_school_doc_versions v ON v.document_id=d.document_id AND v.revision=d.current_revision`;
function dto(r){return {id:r.document_id,eventId:r.event_id,kind:r.kind,category:r.category,state:r.state,revision:r.current_revision,digest:r.digest,payload:r.payload}}
function checkExpected(d,i){if(d.revision!==i.expectedRevision||d.digest!==i.expectedDigest)fail('conflict')}
async function log(client,d,actor,action,before,after,reason=''){
 await client.query(`INSERT INTO ugt_school_doc_audit(document_id,event_id,revision,snapshot_digest,actor_account_id,action,state_before,state_after,reason)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[d.id,d.eventId,d.revision,d.digest,actor,action,before,after,reason]);
}
async function version(client,d,actor){
 await client.query(`INSERT INTO ugt_school_doc_versions(document_id,event_id,revision,digest,payload,created_by)
 VALUES($1,$2,$3,$4,$5::jsonb,$6)`,[d.id,d.eventId,d.revision,d.digest,JSON.stringify(d.payload),actor]);
}
async function changeState(client,d,state){
 const r=await client.query(`UPDATE ugt_school_documents SET state=$1,updated_at=now()
 WHERE document_id=$2 AND event_id=$3 AND current_revision=$4 AND state=$5`,[state,d.id,d.eventId,d.revision,d.state]);
 if(r.rowCount!==1)fail('conflict');
}
export function createSchoolDocumentRepository({pool,resolveActor,resolveManifest=undefined}={}){
 if(!pool||typeof pool.connect!=='function'||typeof pool.query!=='function'||typeof resolveActor!=='function')throw new SchoolDocumentError('configuration_required');
 async function actor(session){
  let a;try{a=await resolveActor(session)}catch{fail('unavailable')}
  if(!a||a.active!==true||!idOk(a.accountId,128))fail('unauthorized');
  return a.accountId;
 }
 async function transaction(session,eventId,fn){
  const who=await actor(session);
  let client,started=false;
  try{
   client=await pool.connect();await client.query('BEGIN');started=true;
   // Current per-event membership is authoritative and held shared through
   // each transaction, so revocation cannot race an authorized commit.
   const r=await client.query(`SELECT role FROM ugt_school_doc_members
    WHERE event_id=$1 AND account_id=$2 AND active=true
      AND (expires_at IS NULL OR expires_at>clock_timestamp()) FOR SHARE`,[eventId,who]);
   if(!r.rows.length)fail('forbidden');
   const out=await fn(client,who,r.rows[0].role);await client.query('COMMIT');started=false;return out;
  }catch(e){if(started&&client)try{await client.query('ROLLBACK')}catch{};if(e instanceof SchoolDocumentError)throw e;fail('unavailable')}
  finally{client?.release()}
 }
 async function find(client,input,role,lock=false,reservation=false){
  const predicate=reservation?"d.kind='award_certificate'":visible;
  const values=reservation?[input.eventId,input.id]:[input.eventId,input.id,role];
  const r=await client.query(projection+` WHERE d.event_id=$1 AND d.document_id=$2 AND ${predicate}`+(lock?' FOR UPDATE OF d':''),values);
  if(!r.rows.length)fail('not_found');
  return dto(r.rows[0]);
 }
 const access=(role,d,action)=>{if(!allowed(role,d.kind,d.category,action))fail('forbidden')};
 return {
  async create(session,input){
   createInput(input);const parts=splitPayload(input.kind,input.payload),category=input.kind==='award_certificate'?parts.base.category:null;
   return transaction(session,input.eventId,async(client,who,role)=>{
    access(role,{kind:input.kind,category},'create');
    const p=await attachTemplate(input.kind,parts,resolveManifest);
    const id=randomUUID(),revision=1,d={id,eventId:input.eventId,kind:input.kind,category,state:'draft',revision,digest:hash(id,input.eventId,input.kind,revision,p),payload:p};
    await client.query(`INSERT INTO ugt_school_documents(document_id,event_id,kind,category,current_revision,created_by)
     VALUES($1,$2,$3,$4,$5,$6)`,[id,d.eventId,d.kind,d.category,revision,who]);
    await version(client,d,who);await log(client,d,who,'create',null,'draft');return d;
   });
  },
  async read(session,input){
   if(!exact(input,['eventId','id'])||!idOk(input.eventId)||!idOk(input.id))fail('invalid_input');
   return transaction(session,input.eventId,async(client,_who,role)=>{const d=await find(client,input,role);access(role,d,'read');return d});
  },
  async list(session,input){
   if(!exact(input,['eventId'])||!idOk(input.eventId))fail('invalid_input');
   // Bounded latest private drafts; an unavailable read throws, never empty.
   return transaction(session,input.eventId,async(client,_who,role)=>{
    const r=await client.query(projection+` WHERE d.event_id=$1 AND ${visible.replaceAll('$3','$2')} ORDER BY d.updated_at DESC,d.document_id LIMIT 100`,[input.eventId,role]);
    return r.rows.map(dto);
   });
  },
  async edit(session,input){
   refInput(input,['payload']);
   return transaction(session,input.eventId,async(client,who,role)=>{
    const old=await find(client,input,role,true);access(role,old,'edit');checkExpected(old,input);
    if(!['draft','rejected'].includes(old.state)||old.revision>=10000)fail('conflict');
    const parts=splitPayload(old.kind,input.payload);if(old.kind==='award_certificate'&&parts.base.category!==old.category)fail('invalid_payload');
    const p=await attachTemplate(old.kind,parts,resolveManifest);
    const revision=old.revision+1,d={...old,state:'draft',revision,digest:hash(old.id,old.eventId,old.kind,revision,p),payload:p};
    await version(client,d,who);
    const r=await client.query(`UPDATE ugt_school_documents SET state='draft',current_revision=$1,updated_at=now()
     WHERE document_id=$2 AND event_id=$3 AND current_revision=$4 AND state=$5`,[revision,d.id,d.eventId,old.revision,old.state]);
    if(r.rowCount!==1)fail('conflict');
    await log(client,d,who,'edit',old.state,'draft');return d;
   });
  },
  async submit(session,input){
   refInput(input);
   return transaction(session,input.eventId,async(client,who,role)=>{
    const d=await find(client,input,role,true);access(role,d,'submit');checkExpected(d,input);
    if(d.state!=='draft')fail('conflict');
    await changeState(client,d,'submitted');await log(client,d,who,'submit','draft','submitted');return {...d,state:'submitted'};
   });
  },
  async review(session,input){
   refInput(input,['decision','reason']);if(!['approve','reject'].includes(input.decision)||!reasonOk(input.reason))fail('invalid_input');
   return transaction(session,input.eventId,async(client,who,role)=>{
    if(role!=='owner')fail('forbidden');
    const d=await find(client,input,role,true);checkExpected(d,input);
    if(d.state!=='submitted')fail('conflict');
    const next=input.decision==='approve'?'approved':'rejected';
    await changeState(client,d,next);await log(client,d,who,input.decision,'submitted',next,input.reason);return {...d,state:next};
   });
  },
  async auditHistory(session,input){
   if(!exact(input,['eventId','id'])||!idOk(input.eventId)||!idOk(input.id))fail('invalid_input');
   return transaction(session,input.eventId,async(client,_who,role)=>{
    if(role!=='owner')fail('forbidden');await find(client,input,role);
    const rows=await client.query('SELECT action,revision,snapshot_digest,actor_account_id,state_before,state_after,reason,created_at FROM ugt_school_doc_audit WHERE event_id=$1 AND document_id=$2 ORDER BY audit_id',[input.eventId,input.id]);
    return rows.rows.map(a=>({action:a.action,revision:a.revision,digest:a.snapshot_digest,actorAccountId:a.actor_account_id,fromState:a.state_before,toState:a.state_after,reason:a.reason,createdAt:a.created_at}));
   });
  },
  async reserveCertificate(session,input){
   refInput(input);
   return transaction(session,input.eventId,async(client,who,role)=>{
    if(!['owner','authorised_issuer'].includes(role))fail('forbidden');
    const d=await find(client,input,role,true,true);access(role,d,'reserve');checkExpected(d,input);
    if(d.state!=='approved')fail('conflict');
    if((await client.query('SELECT 1 FROM ugt_school_doc_credentials WHERE document_id=$1 AND revision=$2',[d.id,d.revision])).rows.length)fail('proof_exists');
    const token=createVerificationToken(),tokenDigest=verificationTokenDigest(token);
    await client.query(`INSERT INTO ugt_school_doc_credentials(token_digest,document_id,event_id,revision,snapshot_digest,reserved_by)
      VALUES($1,$2,$3,$4,$5,$6)`,[tokenDigest,d.id,d.eventId,d.revision,d.digest,who]);
    await log(client,d,who,'credential.reserve','approved','approved');
    // One-time private return of a PENDING credential. Never log or publish it.
    return {state:'pending',token,revision:d.revision,digest:d.digest};
   });
  },
  async revoke(session,input){
   refInput(input,['reason']);if(!reasonOk(input.reason))fail('invalid_input');
   return transaction(session,input.eventId,async(client,who,role)=>{
    if(role!=='owner')fail('forbidden');const d=await find(client,input,role,true);checkExpected(d,input);
    if(d.state!=='approved')fail('conflict');
    await changeState(client,d,'revoked');
    const credential=await client.query(`UPDATE ugt_school_doc_credentials SET state='void',revoked_at=now()
      WHERE document_id=$1 AND event_id=$2 AND revision=$3 AND state='pending'`,[d.id,d.eventId,d.revision]);
    await log(client,d,who,'revoke','approved','revoked',input.reason);
    if(credential.rowCount)await log(client,d,who,'credential.void','revoked','revoked');
    return {...d,state:'revoked'};
   });
  },
  async lookupCertificate(token){
   const key=verificationTokenDigest(token);if(!key)return {status:'not_found'};
   try{
    const r=await pool.query(`SELECT c.state,d.state AS document_state FROM ugt_school_doc_credentials c
      JOIN ugt_school_documents d ON d.document_id=c.document_id AND d.event_id=c.event_id AND d.current_revision=c.revision
      JOIN ugt_school_doc_versions v ON v.document_id=c.document_id AND v.revision=c.revision AND v.digest=c.snapshot_digest WHERE c.token_digest=$1`,[key]);
    if(!r.rows.length)return {status:'not_found'};
    const row=r.rows[0];
    if(row.state==='pending'&&row.document_state==='approved')return {status:'not_issued'};
    if(row.state==='void'&&row.document_state==='revoked')return {status:'void'};
    return {status:'unavailable'};
   }catch{return {status:'unavailable'}}
  },
  // No genuine signer, canonical PDF, completed source recovery, migration
  // approval or issuance authorization adapter exists. This candidate has
  // deliberately no success path for final issue, even with forged evidence.
  async finalizeCertificate(){fail('issuance_disabled')},
 };
}
