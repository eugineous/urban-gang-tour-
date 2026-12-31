// Isolated registry state-machine candidate. NOT wired into production.
// Inputs come exclusively from authenticated Worker/DO boundary, not browsers.
export const IDLE=2*60*60*1000, MAX=24*60*60*1000;
export const REGISTRY_KEY='owner-registry-candidate:v1';
const KEY=REGISTRY_KEY,valid=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const record=h=>Object.prototype.hasOwnProperty.call(h||{},'started');
const active=(r,now)=>record(r)&&!r.revoked&&r.started<=r.lastSeen&&r.lastSeen<=now&&r.lastSeen+IDLE>now&&r.expires>now;
const fail=(error='denied')=>({ok:false,error});
const safeTime=n=>Number.isSafeInteger(n)&&n>=0;
const view=(r,h,current)=>({handle:h,started:r.started,lastSeen:r.lastSeen,expires:r.expires,current:h===current,version:r.version});
export async function registryOperation(storage,config,input,now=Date.now()){
 if(!safeTime(now)||!safeTime(config?.cutover)||!valid(config?.binding)||input?.binding!==config.binding||!valid(input.handle))return fail();
 const deadline=config.cutover+MAX;
 if(now<config.cutover||!safeTime(deadline))return fail('unavailable');
 return storage.transaction(async tx=>{
  const s=await tx.get(KEY)||{cutover:config.cutover,binding:config.binding,legacyBlocked:false,rows:{},replays:{}};
  if(s.cutover!==config.cutover||s.binding!==config.binding)return fail('unavailable');
  s.replays=s.replays||{};for(const [n,until] of Object.entries(s.replays))if(until<=now)delete s.replays[n];
  if(input.nonce&&(!valid(input.nonce)||s.replays[input.nonce]))return fail('replayed');
  for(const [h,r] of Object.entries(s.rows))if(r.expires<=now)delete s.rows[h];
  const h=input.handle,r=s.rows[h];
  const save=async result=>{if(input.nonce){if(Object.keys(s.replays).length>=512)return fail('capacity_or_conflict');s.replays[input.nonce]=now+60000}if(JSON.stringify(s).length>65536)return fail('capacity_or_conflict');await tx.put(KEY,s);const next=Math.min(...Object.values(s.rows).map(r=>r.expires));if(Number.isFinite(next)&&tx.getAlarm&&tx.setAlarm){const alarm=await tx.getAlarm();if(!alarm)await tx.setAlarm(next);else if(alarm>next)await tx.setAlarm(next)}return result};
  if(input.action==='create'){
   if(r||Object.keys(s.rows).length>=256||Object.values(s.rows).filter(x=>active(x,now)).length>=128)return fail('capacity_or_conflict');
   const row={version:3,started:now,lastSeen:now,expires:now+MAX};
   s.rows[h]=row;return save({ok:true,...view(row,h,h)});
  }
  if(input.action==='legacy'){
   // Caller must obtain these exact values from a successful live legacy DO check.
   // Even a replay of a stale pre-revoke check cannot recreate a revoked row.
   const l=input.legacy;
   if(now>=deadline||!l||!safeTime(l.started)||!safeTime(l.lastSeen)||!safeTime(l.expires)||l.started>config.cutover||l.expires!==l.started+MAX||!active(l,now)||r?.revoked||(!r&&s.legacyBlocked))return fail();
   if(r&&(r.version!==2||r.started!==l.started||r.expires!==l.expires))return fail();
   if(!r&&Object.keys(s.rows).length>=256)return fail('capacity_or_conflict');
   const row={version:2,started:l.started,lastSeen:Math.max(r?.lastSeen??0,l.lastSeen),expires:l.expires};
   if(r&&row.lastSeen===r.lastSeen)return {ok:true,...view(row,h,h)};
   s.rows[h]=row;return save({ok:true,...view(row,h,h)});
  }
  if(input.action==='check'){
   if(r?.version!==3||!active(r,now))return fail();
   if(input.touch===true&&now-r.lastSeen>=30000){r.lastSeen=now;return save({ok:true,...view(r,h,h)})}
   return {ok:true,...view(r,h,h)};
  }
  // Management caller must first pass the live gate, including legacy check
  // for v2. The registry rechecks the authenticated caller at transaction time.
  if(!active(r,now))return fail();
  if(input.action==='list'){
   const sessions=Object.entries(s.rows).filter(([,x])=>active(x,now)).map(([id,x])=>view(x,id,h)).sort((a,b)=>b.started-a.started);
   return {ok:true,sessions,complete:now>=deadline||s.legacyBlocked,unobservedLegacyPossible:now<deadline&&!s.legacyBlocked,migrationDeadline:deadline};
  }
  if(input.action==='revoke'){
   if(!valid(input.target))return fail();
   const target=s.rows[input.target];
   if(!target)return fail('unknown_session');
   target.revoked=true;return save({ok:true,currentEnded:input.target===h});
  }
  if(input.action==='revoke-others'){
   // Atomic barrier: no unseen legacy session can be adopted after this.
   s.legacyBlocked=true;
   let ended=0;
   for(const [id,row] of Object.entries(s.rows))if(id!==h&&!row.revoked){row.revoked=true;ended++}
   return save({ok:true,endedKnown:ended,unseenLegacyBlocked:true,currentEnded:false});
  }
  return fail('invalid_action');
 });
}

export async function registryAlarm(storage,now=Date.now()){
 return storage.transaction(async tx=>{
  const s=await tx.get(KEY);if(!s)return;
  for(const [h,r] of Object.entries(s.rows))if(r.expires<=now)delete s.rows[h];
  for(const [n,until] of Object.entries(s.replays||{}))if(until<=now)delete s.replays[n];
  await tx.put(KEY,s);
  const next=Math.min(...Object.values(s.rows).map(r=>r.expires));
  if(Number.isFinite(next)&&tx.setAlarm)await tx.setAlarm(next);
 });
}
