import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compiled,makePlan,patchMagazineWorker} from './stage-magazine-backend-compat.mjs';
const route=await readFile(process.env.UGT_MAGAZINE_ROUTE_SOURCE||'app/api/admin/magazine/route.ts','utf8');
const store=await readFile(process.env.UGT_MAGAZINE_STORE_SOURCE||'lib/server/magazine/store.ts','utf8');
const plan=makePlan(route,store);
const [count,view,get]=plan.patches;
const baseline=['// '+plan.routeMarker,count.before,compiled.del,compiled.guard,view.before,get.before,plan.exportMarker,'//# sourceMappingURL=worker.js.map',''].join('\n');
test('exact compiled anchor changes leave permission and deletion guards byte-for-byte',()=>{
 const patched=patchMagazineWorker(baseline,plan);
 for(const p of plan.patches){assert.equal(patched.split(p.after).length,2);assert(!patched.includes(p.before))}
 for(const a of plan.preserve)assert.equal(patched.split(a).length,2);
 for(const bad of [baseline.replace(count.before,''),baseline+count.before,baseline.replace(compiled.guard,''),baseline.replace(compiled.del,''),patched])assert.throws(()=>patchMagazineWorker(bad,plan));
 assert.throws(()=>makePlan(route+'\n',store));
});
function fixture(mode,auth=true,perm=true,db=true){
 const calls=[];
 const issue={id:'2026-12',title:'Fixture',status:'building',sections:{letter:{},features:{editions:[]},charts:{rows:[]},events:{recap:[],upcoming:[]}},slides:[]};
 const f={q:async(sql)=>{calls.push(sql);if(!sql.startsWith('SELECT count('))throw Error('Unexpected mutation SQL');if(mode==='failed')throw Error('unavailable');return mode==='missing'?[]:[{n:mode}]}};
 const i=async()=>{calls.push('ensure schema fixture')},t=async()=>{calls.push('issue object keys fixture');throw Error('No deletion is allowed in fixture')};
 const storeApi=new Function('f','i','t',count.after+'\n'+compiled.del+'\nreturn {count:y,remove:z}')(f,i,t);
 const rr=new Function('fixture','return (()=>{const {f,g,h,e,l,t,p,o,q,m}=fixture;'+compiled.guard+'\n'+view.after+'\n'+get.after+'\nreturn x})()')({
  f:{XD:async()=>auth,z9:()=>perm,jm:()=>true},g:{o:()=>true},h:{if:()=>true,Nr:()=> 'fixture'},e:{hasDb:()=>db},
  l:{ts:async()=>{calls.push('list issue fixture');return [issue]},xL:storeApi.count},t:(body,status=200)=>({body,status}),
  p:{n:()=>[]},o:{_Z:()=>false},q:{PV:350},m:{kr:()=>true}
 });
 return {calls,get:()=>rr({}),remove:storeApi.remove};
}
test('actual compiled GET emits version marker only after verified authorization and read',async()=>{
 for(const [mode,expected] of [['failed',null],['missing',null],['nope',null],['9007199254740992',null],['0',0],['3',3]]){
  const f=fixture(mode);const r=await f.get();assert.equal(r.status,200);assert.equal(r.body.buyerCountsVersion,1);assert.equal(r.body.issues[0].buyers,expected);
  assert(!f.calls.some(s=>s.startsWith('DELETE')))
 }
 for(const [auth,perm,db,status] of [[false,true,true,401],[true,false,true,403],[true,true,false,503]]){
  const f=fixture('0',auth,perm,db);assert.equal((await f.get()).status,status);assert.deepEqual(f.calls,[]);
 }
});
test('actual compiled deletion guard rejects unknown count before object lookup or mutation',async()=>{
 for(const mode of ['failed','missing','nope','9007199254740992']){
  const f=fixture(mode);await assert.rejects(()=>f.remove('2026-12'));assert(!f.calls.some(s=>s.includes('object keys')||s.startsWith('DELETE')));
 }
 const f=fixture('3');assert.deepEqual(await f.remove('2026-12'),{deleted:false,keys:[],blocked:'issue_has_buyers'});assert(!f.calls.some(s=>s.includes('object keys')||s.startsWith('DELETE')));
});
