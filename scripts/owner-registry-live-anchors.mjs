// Exact live wrapper overlay for owner registry candidate; no I/O or network.
import {createHash} from 'node:crypto';
export const OWNER_REGISTRY_LIVE_BASE=Object.freeze({version:'18894d05-9f8a-4562-81f9-ae4f9c844b07',wrapperLength:8150274,wrapperSha:'0c7421ffc695ebb4b365378da8ec474f797045f47e1c87478b5c0bb41d6db91e',patchedLength:8150903,patchedSha:'00c103202c8cee8bd5279d318c291636085828de761d24c327ab8ba1b270950a',runtimeLength:3266,runtimeSha:'cf728eafb269f4ee291377de204249c187ed48f7cdfa23b9e40eb06dfeb2b601',modules:50});
export const PREACTIVATION_CUTOVER='9999999999999';
export const anchors=Object.freeze([
  [
    "session-runtime-import",
    "import {OWNER_MAX_MS,ownerSessionRequest,ownerSessionStorage,ownerSessionAlarm,activityScript,ownerSessionManagement} from \"./ugt-owner-session-runtime.mjs\";",
    "import {OWNER_MAX_MS,ownerSessionStorage,ownerSessionAlarm,activityScript,registryConfig,ownerRegistryCreate,ownerRegistryCheck,ownerRegistryEnd,registryManagement,ownerRegistryStorage,REGISTRY_KEY,registryAlarm} from \"./ugt-owner-session-runtime.mjs\";"
  ],
  [
    "sign-in-before-approval",
    "  const outcome = await storage({ action, id, subject, method: body.method, code: body.code });",
    "  if(email===owner&&!registryConfig(env))return reply({error:'session_unavailable'},503);\n  const outcome = await storage({ action, id, subject, method: body.method, code: body.code });"
  ],
  [
    "sign-in-create",
    " const durable=isOwner?await ownerSessionRequest(env,'create',sessionId,email):null;",
    " const durable=isOwner?await ownerRegistryCreate(env,sessionId,email):null;"
  ],
  [
    "cookie-marker",
    "...(isOwner?{version:2}:{token})",
    "...(isOwner?{version:2,registryVersion:durable.registryVersion}:{token})"
  ],
  [
    "owner-gate",
    "const durable=current.email===owner&&await ownerSessionRequest(env,'check',current.id,current.email,navigation||validActivity);\n    if(!durable?.ok)current=null;",
    "const durable=current.email===owner&&await ownerRegistryCheck(env,current,navigation||validActivity);\n    if(durable?.status===503)return reply({error:'owner_session_registry_unavailable'},503);\n    if(!durable?.ok)current=null;"
  ],
  [
    "management",
    "const sessionsResult=ownerSessionManagement(req,current,owner);if(sessionsResult)return sessionsResult;",
    "const sessionsResult=await registryManagement(req,current,owner,env);if(sessionsResult){if(sessionsResult.clear)for(const name of [session,pending,'ugt_admin'])sessionsResult.response.headers.append('Set-Cookie',cookie(name,'',0));return sessionsResult.response;}"
  ],
  [
    "current-logout",
    "const revoked=await ownerSessionRequest(env,'revoke',current.id,current.email);",
    "const revoked=await ownerRegistryEnd(env,current);"
  ],
  [
    "alarm-routing",
    "if(await storage.get(\"owner-session-v2\"))return ownerSessionAlarm(storage);",
    "if(await storage.get(\"owner-session-v2\"))return ownerSessionAlarm(storage);\n    if(await storage.get(REGISTRY_KEY))return registryAlarm(storage);"
  ],
  [
    "private-dispatch",
    "if(new URL(request2.url).hostname===\"owner-session.internal\")return ownerSessionStorage(this.approvalState.storage,request2);",
    "if(new URL(request2.url).hostname===\"owner-session.internal\")return ownerSessionStorage(this.approvalState.storage,request2);\n    if(new URL(request2.url).hostname===\"owner-registry.internal\")return ownerRegistryStorage(this.approvalState.storage,request2,this.mailEnv);"
  ]
].map(row=>Object.freeze(row)));
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
export function patchUniqueOwnerRegistryAnchors(source){
 if(typeof source!=='string')throw Error('wrapper source required');
 for(const [name,old] of anchors)if(source.split(old).length!==2)throw Error('Non-unique/missing live anchor: '+name);
 let next=source;for(const [,old,replacement] of anchors)next=next.replace(old,replacement);
 return next;
}
export function stageOwnerRegistryWrapper(source,oldRuntime,version){
 const b=OWNER_REGISTRY_LIVE_BASE;
 if(version!==b.version||source?.length!==b.wrapperLength||hash(source)!==b.wrapperSha||oldRuntime?.length!==b.runtimeLength||hash(oldRuntime)!==b.runtimeSha)throw Error('Live version or module bytes differ: restage against new active release.');
 const patched=patchUniqueOwnerRegistryAnchors(source);
 if(patched.length!==b.patchedLength||hash(patched)!==b.patchedSha||patched.includes('ownerSessionRequest(env,'))throw Error('Live overlay verification failed');
 return patched;
}
