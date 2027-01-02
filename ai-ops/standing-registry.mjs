import {createHash} from 'node:crypto';
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const fail=()=>{throw Error('Trusted standing evidence unavailable.');};
const token=/^[A-Za-z0-9_-]{43}$/;
const recipientShape=/^[a-z0-9][a-z0-9._-]{0,63}@[a-z0-9.-]{3,189}$/;
const encoder=new TextEncoder();
const hash=s=>createHash('sha256').update(s).digest('hex');
const keyFor=s=>'evidence:'+hash(s);
const MAX=16384,TTL=7*86400000;
function decoded(s){try{return Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-s.length%4)%4)),x=>x.charCodeAt(0))}catch{fail()}}
export async function checkSignedEvidence(envelope,pub,now=Date.now()){
 if(!exact(envelope,['payload','signature'])||typeof envelope.payload!=='string'||encoder.encode(envelope.payload).length>MAX||typeof envelope.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(envelope.signature)||typeof pub!=='string'||!token.test(pub))fail();
 let publicKey,ok;try{publicKey=await crypto.subtle.importKey('raw',decoded(pub),{name:'Ed25519'},false,['verify']);ok=await crypto.subtle.verify({name:'Ed25519'},publicKey,decoded(envelope.signature),encoder.encode(envelope.payload))}catch{fail()}if(!ok)fail();
 let p;try{p=JSON.parse(envelope.payload)}catch{fail()}
 if(!exact(p,['namespace','operation','recipient','revision','issuedAt','record'])||p.namespace!=='ugt-standing-visible-v1'||!['upsert','revoke'].includes(p.operation)||typeof p.recipient!=='string'||!recipientShape.test(p.recipient)||!Number.isSafeInteger(p.revision)||p.revision<=0||!Number.isSafeInteger(p.issuedAt)||p.issuedAt>now||p.issuedAt<=0)fail();
 if(p.operation==='revoke'){if(p.record!==null)fail();return p;}
 const r=p.record;if(!exact(r,['kind','organization','recipient','contact_url','qualification_url','focus','contactHash','qualificationHash','verifiedAt','expires','visibleVerified'])||r.recipient!==p.recipient||!['company','international-school'].includes(r.kind)||typeof r.organization!=='string'||!r.organization||typeof r.contact_url!=='string'||typeof r.qualification_url!=='string'||typeof r.focus!=='string'||!/^([a-f0-9]{64})$/.test(r.contactHash)||!/^([a-f0-9]{64})$/.test(r.qualificationHash)||r.visibleVerified!==true||!Number.isSafeInteger(r.verifiedAt)||!Number.isSafeInteger(r.expires)||r.verifiedAt>p.issuedAt||p.issuedAt-r.verifiedAt>TTL||r.expires<=now||r.expires<=p.issuedAt||r.expires-r.verifiedAt>TTL)fail();
 return p;
}
async function boundedJSON(req){const len=req.headers.get('content-length');if(len&&(!/^\d+$/.test(len)||Number(len)>MAX))fail();if(!req.body)fail();const reader=req.body.getReader(),chunks=[];let size=0;try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>MAX){await reader.cancel();fail()}chunks.push(x.value)}}finally{reader.releaseLock()}const all=new Uint8Array(size);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length}try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all))}catch{fail()}}
const res=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
// Dedicated durable registry service. Only independently signed envelopes can mutate records.
// Never forwards requests, fetches sources, sends email or possesses a sender credential.
export class StandingEvidenceRegistry {
 constructor(ctx,env){this.storage=ctx.storage;this.env=env;}
 async fetch(req){
  try{
   const url=new URL(req.url);if(req.method!=='POST'||url.search||url.hash||!['/lookup','/ingest'].includes(url.pathname)||!String(req.headers.get('content-type')||'').startsWith('application/json'))return res({error:'denied'},404);
   const data=await boundedJSON(req),pub=this.env.UGT_STANDING_EVIDENCE_PUBLIC_KEY;
   if(url.pathname==='/ingest'){
    const p=await checkSignedEvidence(data,pub);if(p.issuedAt<Date.now()-300000)fail();
    const result=await this.storage.transaction(async tx=>{const key=keyFor(p.recipient),prior=await tx.get(key);if(prior&&prior.revision>=p.revision){if(prior.revision===p.revision&&prior.envelope.payload===data.payload&&prior.envelope.signature===data.signature)return {status:'recorded',revision:p.revision};fail();}
      await tx.put(key,{revision:p.revision,envelope:data});return {status:'recorded',revision:p.revision};});
    return res(result);
   }
   if(!exact(data,['recipient'])||typeof data.recipient!=='string'||!recipientShape.test(data.recipient))fail();
   const saved=await this.storage.get(keyFor(data.recipient));if(!saved)return res({error:'not_found'},404);
   const p=await checkSignedEvidence(saved.envelope,pub);if(p.recipient!==data.recipient||p.revision!==saved.revision||p.operation!=='upsert')return res({error:'not_found'},404);
   return res(saved.envelope);
  }catch{return res({error:'denied'},400)}
 }
}
// This Worker is intended to have no public route. A separately authorized verifier ingress
// may forward signed envelopes only; the sender gets a private service binding.
export default {async fetch(req,env){const url=new URL(req.url);if(!['/lookup','/ingest'].includes(url.pathname)||!env.UGT_STANDING_EVIDENCE_DO)return res({error:'not_found'},404);return env.UGT_STANDING_EVIDENCE_DO.get(env.UGT_STANDING_EVIDENCE_DO.idFromName('v1')).fetch(req)}};
export async function lookupStandingEvidence(env,recipient){
 const service=env.UGT_STANDING_EVIDENCE_SERVICE;
 if(!service||typeof service.fetch!=='function'||typeof env.UGT_STANDING_EVIDENCE_PUBLIC_KEY!=='string'||!recipientShape.test(recipient))fail();
 const r=await service.fetch(new Request('https://standing-registry.internal/lookup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recipient})}));
 if(!r.ok||r.status!==200||!String(r.headers.get('content-type')||'').startsWith('application/json'))fail();
 const envelope=await boundedJSON(r),p=await checkSignedEvidence(envelope,env.UGT_STANDING_EVIDENCE_PUBLIC_KEY);if(p.operation!=='upsert'||p.recipient!==recipient)fail();
 return {registry:JSON.stringify({version:'verified-visible-v1',entries:[p.record]}),signatureHash:hash(envelope.payload+'\n'+envelope.signature)};
}
