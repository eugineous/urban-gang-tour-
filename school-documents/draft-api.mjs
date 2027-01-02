// Private API contract, no public verification/issuance or schema actions.
// Production supplies only verified named admin authority and a private
// hash-pinned geometry provider. The caller controls neither actor nor source.
import {createHash} from 'node:crypto';
import {createSchoolDocumentRepository,SchoolDocumentError} from './repository.mjs';
import {loadPrivateTemplateManifest,renderSyntheticTemplatePreview} from './templates.mjs';
const common={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const json=(data,status=200)=>Response.json(data,{status,headers:common});
const error=(code,status)=>json({error:code},status);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
const validDigest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const maxBody=24000,allowedPost=new Set(['create','edit','submit','review','revoke','preview']);
const fail=code=>{throw new SchoolDocumentError(code)};
export function schoolDocumentAccountId(email){
 if(typeof email!=='string')return null;
 const normal=email.trim().toLowerCase();
 if(normal.length>320||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normal))return null;
 return createHash('sha256').update('ugt-school-document-account:v1:').update(normal).digest('hex');
}
function getAction(req){
 const params=new URL(req.url).searchParams;
 const action=params.get('action');
 if(!['list','read','audit'].includes(action))fail('invalid_input');
 const keys=action==='list'?['action','eventId']:['action','eventId','id'];
 if([...params.keys()].length!==keys.length||keys.some(k=>params.getAll(k).length!==1))fail('invalid_input');
 const eventId=params.get('eventId'),id=params.get('id');
 if(!validId(eventId)||(action!=='list'&&!validId(id)))fail('invalid_input');
 return {action,input:action==='list'?{eventId}:{eventId,id}};
}
async function postAction(req){
 if(!/^application\/json(?:\s*;[^\r\n]*)?$/i.test(req.headers.get('content-type')||''))fail('unsupported_media_type');
 const length=req.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBody))fail('payload_too_large');
 if(!req.body)fail('invalid_input');
 const reader=req.body.getReader(),pieces=[];let n=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>maxBody){await reader.cancel();fail('payload_too_large')}pieces.push(value)}
 }catch(e){if(e instanceof SchoolDocumentError)throw e;fail('invalid_input')}
 finally{reader.releaseLock()}
 let parsed;try{const bytes=new Uint8Array(n);let i=0;for(const p of pieces){bytes.set(p,i);i+=p.byteLength}parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{fail('invalid_input')}
 if(!exact(parsed,['action','input'])||!allowedPost.has(parsed.action)||!parsed.input||typeof parsed.input!=='object'||Array.isArray(parsed.input))fail('invalid_input');
 if(parsed.action==='preview'){
  const x=parsed.input;
  if(!exact(x,['eventId','id','expectedRevision','expectedDigest'])||!validId(x.eventId)||!validId(x.id)||!Number.isInteger(x.expectedRevision)||x.expectedRevision<1||!validDigest(x.expectedDigest))fail('invalid_input');
 }
 return parsed;
}
function domainResponse(e){
 if(!(e instanceof SchoolDocumentError))return error('unavailable',503);
 const statuses={unauthorized:401,forbidden:403,not_found:404,conflict:409,invalid_input:400,invalid_payload:400,template_invalid:400,template_field_forbidden:400,template_field_overflow:400,template_field_overlap:400,template_award_artwork_incompatible:409,template_award_label_mismatch:400,template_manifest_mismatch:503,template_manifest_unavailable:503,template_manifest_invalid:503,unsupported_media_type:415,payload_too_large:413,issuance_disabled:503,unavailable:503,configuration_required:503};
 return Object.hasOwn(statuses,e.code)?error(e.code,statuses[e.code]):error('unavailable',503);
}
export function createSchoolDocumentDraftHandler({enabled,authenticate,requireOrigin,sameOrigin,openPool,resolveManifest}={}){
 if(typeof enabled!=='function'||typeof authenticate!=='function'||typeof requireOrigin!=='function'||typeof sameOrigin!=='function'||typeof openPool!=='function')throw new Error('configuration_required');
 return async req=>{
  if(!['GET','POST'].includes(req.method))return new Response(null,{status:405,headers:{...common,Allow:'GET, POST'}});
  let pool;
  try{
   // No feature grant, database pool or private template load until a named
   // verified admin and an explicit release gate both exist.
   const actor=await authenticate(req);
   if(!actor||actor.active!==true||!validDigest(actor.accountId))return error('unauthorized',401);
   if(!enabled())return error('school_documents_drafts_disabled',503);
   if(req.method==='POST'?!requireOrigin(req):!sameOrigin(req))return error('forbidden',403);
   const {action,input}=req.method==='POST'?await postAction(req):getAction(req);
   pool=await openPool();if(!pool)return error('unavailable',503);
   // Private per-request context cannot be supplied through the browser body.
   const session=Object.freeze({}),repo=createSchoolDocumentRepository({pool,resolveActor:async marker=>marker===session?actor:null,resolveManifest});
   if(action==='preview'){
    const d=await repo.read(session,{eventId:input.eventId,id:input.id});
    if(d.revision!==input.expectedRevision||d.digest!==input.expectedDigest||d.state==='revoked')return error('conflict',409);
    if(!d.payload?.templateDraft)return error('template_invalid',400);
    const manifest=await loadPrivateTemplateManifest(resolveManifest,d.payload.templateDraft.manifestSha256);
    const pdf=await renderSyntheticTemplatePreview(d.kind,d.payload.templateDraft,manifest,d.payload);
    return new Response(pdf.bytes,{headers:{...common,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="UGT-private-draft-preview.pdf"','X-UGT-Document-Preview':'synthetic-draft'}});
   }
   if(action==='list')return json({documents:await repo.list(session,input),limit:100,coverage:'bounded-latest'});
   if(action==='audit')return json({audit:await repo.auditHistory(session,input)});
   const document=await repo[action](session,input);
   return json({document},action==='create'?201:200);
  }catch(e){return domainResponse(e)}
  finally{if(pool)try{await pool.end()}catch{}}
 };
}
