import test from 'node:test';
import assert from 'node:assert/strict';
import {OWNER_IDLE_MS,OWNER_MAX_MS,ownerSessionOperation,ownerBinding} from '../control-owner-session.mjs';
const t=1700000000000,id='a'.repeat(48),binding='b'.repeat(64);
function fixture(){
 const map=new Map();
 const storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k),setAlarm:async()=>{},transaction:async f=>f(storage)};
 const run=(action,now,opts={})=>ownerSessionOperation(storage,{id,binding,action,...opts},now);
 return {run};
}
test('active owner can close and reopen the Control Room inside two hours',async()=>{
 const {run}=fixture();const create=await run('create',t);
 assert.equal(create.expires,t+OWNER_MAX_MS);
 assert.equal((await run('check',t+OWNER_IDLE_MS-1)).ok,true);
 assert.equal((await run('check',t+OWNER_IDLE_MS)).ok,false);
});
test('normal background requests do not extend idle time; explicit activity does',async()=>{
 const {run}=fixture();await run('create',t);
 await run('check',t+1000);
 await run('check',t+OWNER_IDLE_MS/2,{touch:true});
 assert.equal((await run('check',t+OWNER_IDLE_MS+1)).ok,true);
 assert.equal((await run('check',t+OWNER_IDLE_MS*1.5)).ok,false);
});
test('maximum duration is always 24 hours and logout revokes',async()=>{
 const {run}=fixture();await run('create',t);
 for(let i=1;i<24;i++)assert.equal((await run('check',t+i*3600000,{touch:true})).ok,true);
 assert.equal((await run('check',t+OWNER_MAX_MS,{touch:true})).ok,false);
 const second=fixture();await second.run('create',t);
 assert.equal((await second.run('revoke',t+1)).ok,true);
 assert.equal((await second.run('check',t+2)).ok,false);
});
test('session ID and owner binding are enforced; code rotation invalidates prior binding',async()=>{
 const {run}=fixture();await run('create',t);
 assert.equal((await run('check',t+1,{binding:'c'.repeat(64)})).ok,false);
 assert.equal((await run('check',t+2,{id:'d'.repeat(48)})).ok,false);
 assert.notEqual(ownerBinding({SESSION_SECRET:'fixture',ADMIN_ACCESS_CODE:'old'},'owner@example.org'),ownerBinding({SESSION_SECRET:'fixture',ADMIN_ACCESS_CODE:'new'},'owner@example.org'));
});
