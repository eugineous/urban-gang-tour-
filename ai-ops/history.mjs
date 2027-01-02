import {cloudDelegationValid,delegatedCloudKey} from './delegated-cloud.mjs';
// Durable historical audit driver, bound to the OAuth access grant and selected account.
const PREFIX='social-history-job:',PACE=10*60000;
const done=new Set(['provider-pages-complete','provider-continuation-unavailable','capacity-reached','manual-review','authorization-ended']);
const exact=(a,b)=>a&&b&&a.id===b.id&&a.profile===b.profile&&a.provider===b.provider&&a.username===b.username;
const view=j=>({account:{id:j.account.id,profile:j.account.profile,provider:j.account.provider,username:j.account.username},status:j.status,startedAt:j.startedAt,nextCheckAt:j.nextAt||null,lastCheckedAt:j.checkedAt||null,summary:j.summary||null});
export async function startHistoricalJobs({storage,get,put,key,mac,config,grant,hash,selected,randomUUID,now,verifyCloud=async()=>true}){
 const result=await storage.transaction(async tx=>{
  const latest=await get(tx,'config'),g=await get(tx,'oauth-access:'+hash),watch=await get(tx,'watch'),connection=await get(tx,'connection');
  if(latest?.hash!==config.hash||!g||g.epoch!==config.hash||g.expires<=now||connection?.epoch!==config.hash||connection.expires<=now||watch?.paused?.includes('Communications')||!await verifyCloud(tx,g))throw Error('Historical authorization changed.');
  const rows=[];
  for(const a of selected.slice(0,4)){
   if(!latest.socialAccounts?.some(x=>exact(x,a)))throw Error('Historical account changed.');
   const name=PREFIX+a.id,old=await get(tx,name);
   // An initiated or retained completed scan is reused. Never overwrite historical rows.
   if(old&&exact(old.account,a)&&old.epoch===config.hash&&done.has(old.status)&&old.status!=='authorization-ended'){rows.push(old);continue;}
   const item={id:old&&exact(old.account,a)?old.id:randomUUID(),account:a,epoch:config.hash,expires:Math.min(connection.expires,config.expires??Infinity),cloudRelay:g.cloudRelay===true,...(g.delegationId?{delegationId:g.delegationId,grantExpires:g.grantExpires}:{}),startedAt:old?.startedAt||now,status:'queued',nextAt:now,checkedAt:old?.checkedAt||null};
   await put(tx,name,item);rows.push(item);
  }
  return rows;
 });
 if(result.some(j=>!done.has(j.status))){const old=await storage.getAlarm();await storage.setAlarm(Math.min(old||Infinity,now+1000));}
 return {jobs:result.map(view),notice:'Started a durable provider-visible conversation inventory. No messages will be sent. Full historical availability depends on Meta.'};
}
export async function runHistoricalJobs(storage,env,h){
 const {get,put,key,mac,resource,cloudCutoff,social,now=Date.now()}=h;
 let next=Infinity;
 const config=await get(storage,'config');
 // Only inspect currently selected exact account IDs; stale retired jobs cannot occupy scan slots.
 const ids=[...new Set((config?.socialAccounts||[]).map(a=>a.id))].filter(id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)).slice(0,4);
 for(const id of ids){const name=PREFIX+id;
  let j=await get(storage,name);if(!j||done.has(j.status))continue;
  const authorized=async tx=>{const c=await get(tx,'config'),w=await get(tx,'watch'),connection=await get(tx,'connection');return c?.hash===j.epoch&&(!c.expires||c.expires>Date.now())&&connection?.epoch===j.epoch&&connection.expires>Date.now()&&j.expires>Date.now()&&(!j.cloudRelay||cloudDelegationValid(await get(tx,delegatedCloudKey),j,j.epoch,cloudCutoff))&&c.socialAccounts?.some(x=>exact(x,j.account))&&!w?.paused?.includes('Communications');};
  // Pause or revoke stops background reads, not merely displaying their results. Reinitiation
  // after a legitimate fresh grant can resume the same exact retained inventory.
  if(!await authorized(storage)){await storage.transaction(async tx=>{const saved=await get(tx,name);if(saved?.id===j.id&&saved.epoch===j.epoch&&!await authorized(tx))await put(tx,name,{...saved,status:'authorization-ended',nextAt:null});});continue;}
  if(j.nextAt>now){next=Math.min(next,j.nextAt);continue;}
  const claimed=await storage.transaction(async tx=>{const saved=await get(tx,name);if(saved?.id!==j.id||saved.epoch!==j.epoch||saved.nextAt>now||!await authorized(tx))return false;await put(tx,name,{...saved,status:'running',nextAt:now+PACE});return true;});
  if(!claimed)continue;
  let result,failed=false;try{result=await social({action:'history-step',id:j.account.id,job:j.id,session:mac(key,'social-mcp:'+j.epoch),allowedAccount:j.account.id,allowedProvider:j.account.provider,allowedProfile:j.account.profile,allowedUsername:j.account.username});if(!exact(result.account,j.account)||result.coverage!=='provider-visible-conversation-index')throw Error('Unexpected history response');}
  catch{failed=true;result={state:'provider-paused',nextCheckAt:Date.now()+PACE,reason:'Historical provider request unavailable; resume without losing cursor.'};}
  const end=await storage.transaction(async tx=>{const saved=await get(tx,name);if(saved?.id!==j.id||saved.epoch!==j.epoch)return null;if(!await authorized(tx)){await put(tx,name,{...saved,status:'authorization-ended',nextAt:null});return null;}
   const failures=failed?(saved.failures||0)+1:0,status=failures>=8?'manual-review':typeof result.state==='string'?result.state:'provider-paused',nextAt=done.has(status)?null:Math.max(Date.now()+PACE,Number(result.nextCheckAt)||0,failed?Date.now()+Math.min(6*3600000,PACE*2**Math.min(failures,5)):0);
   const summary={state:status,coverage:result.coverage||'provider-visible-conversation-index',counts:result.counts||null,pages:result.pages||0,reason:result.reason||null,providerContinuation:result.providerContinuation||'unknown'};
   await put(tx,name,{...saved,status,nextAt,checkedAt:Date.now(),summary,failures});return nextAt;
  });if(end)next=Math.min(next,end);
 }
 return next;
}
