import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registryOperation,registryAlarm,REGISTRY_KEY,IDLE,MAX} from '../control-owner-registry-candidate.mjs';
function fixture(){
 const config={cutover:MAX*10,binding:'a'.repeat(64)};let state,tail=Promise.resolve();
 const storage={transaction(fn){const run=tail.then(()=>fn({get:async()=>structuredClone(state),put:async(_k,x)=>{state=structuredClone(x)}}));tail=run.catch(()=>{});return run}};
 const handles=['b','c','d','e'].map(s=>s.repeat(64));
 const call=(action,handle,extra={},now=config.cutover)=>registryOperation(storage,config,{action,handle,binding:config.binding,...extra},now);
 const old={started:config.cutover-60000,lastSeen:config.cutover-1000,expires:config.cutover-60000+MAX};
 return {config,storage,handles,call,old};
}
test('new sessions only, idle and max absolute expiry; ordinary polling does not touch',async()=>{
 const {call,handles:[a],config}=fixture();assert((await call('create',a)).ok);
 let checked=await call('check',a,{},config.cutover+IDLE-1);assert(checked.ok);assert.equal(checked.lastSeen,config.cutover);
 assert(!(await call('check',a,{touch:true},config.cutover+IDLE)).ok);
 const f=fixture();await f.call('create',a);for(let i=1;i<24;i++)assert((await f.call('check',a,{touch:true},config.cutover+i*3600000)).ok);
 assert(!(await f.call('check',a,{touch:true},config.cutover+MAX)).ok);
});
test('v2 adoption preserves exact times, v2 never uses registry-only check, migration list partial',async()=>{
 const {call,handles:[a,b],old,config}=fixture();assert((await call('legacy',a,{legacy:old})).ok);
 assert(!(await call('check',a,{touch:true})).ok);assert((await call('create',b)).ok);
 const result=await call('list',b);assert.equal(result.complete,false);assert.equal(result.unobservedLegacyPossible,true);assert.equal(result.sessions.find(s=>s.handle===a).lastSeen,old.lastSeen);
 assert(!(await call('legacy',a,{legacy:old},config.cutover+IDLE)).ok);
 assert(!(await call('legacy',a,{legacy:{...old,expires:old.expires+1}})).ok);
 assert(!(await call('legacy',a,{legacy:{...old,started:config.cutover+1}})).ok);
});
test('revoke others preserves current, prevents unseen or stale legacy adoption, permits new v3',async()=>{
 const {call,handles:[a,b,c,d],old}=fixture();await call('legacy',a,{legacy:old});await call('legacy',b,{legacy:old});
 const result=await call('revoke-others',a);assert(result.ok);assert.equal(result.endedKnown,1);assert(result.unseenLegacyBlocked);
 assert((await call('legacy',a,{legacy:old})).ok);assert(!(await call('legacy',b,{legacy:old})).ok);assert(!(await call('legacy',c,{legacy:old})).ok);
 assert((await call('create',d)).ok);const list=await call('list',a);assert(list.complete);assert.deepEqual(new Set(list.sessions.map(s=>s.handle)),new Set([a,d]));
});
test('concurrent adoption and revoke are serialized: revoked session never resurrects',async()=>{
 for(const order of [0,1]){
 const {call,handles:[a,b],old}=fixture();await call('create',a);
 if(order===0)await Promise.all([call('legacy',b,{legacy:old}),call('revoke-others',a)]);
 else await Promise.all([call('revoke-others',a),call('legacy',b,{legacy:old})]);
 assert(!(await call('legacy',b,{legacy:old})).ok);
 assert.equal((await call('list',a)).sessions.length,1);
 }
});
test('current logout tombstone and wrong credential epoch deny; no raw ids exposed',async()=>{
 const {call,handles:[a,b],old}=fixture();await call('legacy',a,{legacy:old});await call('create',b);
 assert(!(await call('list',a,{binding:'f'.repeat(64)})).ok);
 assert(!(await call('revoke',a,{target:'bad'})).ok);assert((await call('revoke',a,{target:a})).currentEnded);
 assert(!(await call('legacy',a,{legacy:old})).ok);
 assert(!(await call('revoke-others',a)).ok);
 assert.equal((await call('list',b)).sessions.length,1);
});
test('migration deadline immutable, new epoch cannot reactivate old registry',async()=>{
 const {call,handles:[a,b],config,storage}=fixture();await call('create',a);
 assert(!(await registryOperation(storage,{...config,cutover:config.cutover+1},{action:'create',handle:b,binding:config.binding},config.cutover+1)).ok);
 assert(!(await registryOperation(storage,{...config,binding:'f'.repeat(64)},{action:'create',handle:b,binding:'f'.repeat(64)},config.cutover)).ok);
});

test('replayed signed bulk revocation cannot revoke a newly-created session',async()=>{
 const {call,handles:[a,b,c]}=fixture();await call('create',a);await call('create',b);
 const nonce='f'.repeat(64);assert((await call('revoke-others',a,{nonce})).ok);
 assert((await call('create',c)).ok);assert(!(await call('revoke-others',a,{nonce})).ok);
 assert((await call('check',c)).ok);
});
test('alarm removes expired rows but preserves immutable migration barrier',async()=>{
 const {call,handles:[a],config,storage}=fixture();await call('create',a);await call('revoke-others',a);
 await registryAlarm(storage,config.cutover+MAX);
 const s=await storage.transaction(tx=>tx.get(REGISTRY_KEY));assert.deepEqual(s.rows,{});assert.equal(s.cutover,config.cutover);assert.equal(s.legacyBlocked,true);
});
