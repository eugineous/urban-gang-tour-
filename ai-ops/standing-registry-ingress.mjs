import {checkSignedEvidence} from './standing-registry.mjs';
// Optional separately routed ingress. No lookup endpoint. Signature is the sole
// narrowly scoped mutation credential; protect this route with an independent
// owner-approved private network access policy before deployment.
const response=(status)=>Response.json({error:'denied'},{status,headers:{'Cache-Control':'no-store'}});
export default {async fetch(req,env){
 try{
  const u=new URL(req.url);if(u.pathname!=='/ingest'||u.search||u.hash||req.method!=='POST'||!String(req.headers.get('content-type')||'').startsWith('application/json')||!env.UGT_STANDING_EVIDENCE_SERVICE)return response(404);
  // Bound streaming body; no redirects, external fetches, or raw source URLs.
  const reader=req.body?.getReader();if(!reader)return response(400);const chunks=[];let size=0;try{for(;;){const x=await reader.read();if(x.done)break;if((size+=x.value.length)>16384){await reader.cancel();return response(400)}chunks.push(x.value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length}const envelope=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  await checkSignedEvidence(envelope,env.UGT_STANDING_EVIDENCE_PUBLIC_KEY);
  return env.UGT_STANDING_EVIDENCE_SERVICE.fetch(new Request('https://standing-registry.internal/ingest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(envelope)}));
 }catch{return response(400)}
}};
