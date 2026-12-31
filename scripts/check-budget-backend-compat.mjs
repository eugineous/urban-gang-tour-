import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {makePlan,patchBudgetWorker} from './stage-budget-backend-compat.mjs';
const helper=await readFile(process.env.UGT_BUDGET_HELPER_SOURCE||'lib/server/budget-save.ts','utf8');
const plan=await makePlan(helper);
const [pre,get,save]=plan.patches;
const baseline=['// '+plan.routeMarker,pre.before,get.before,save.before,...plan.preserve.filter((a,i)=>!plan.preserve.some((b,j)=>i!==j&&b.includes(a))),plan.exportMarker,'\n//# sourceMappingURL=worker.js.map\n'].join('\n');
test('exact compiled route anchors changed, exports and unrelated bytes preserved',()=>{
 const patched=patchBudgetWorker(baseline,plan);
 for(const p of plan.patches){assert.equal(patched.split(p.after).length,2);assert(!patched.includes(p.before))}
 assert.equal(patched.split(plan.exportMarker).length,2);
 assert(patched.includes("EXTRACT(EPOCH FROM updated_at)::text"));
 for(const a of plan.preserve){assert.equal(patched.split(a).length,2);assert.throws(()=>patchBudgetWorker(baseline.replace(a,''),plan));assert.throws(()=>patchBudgetWorker(baseline+a,plan))}
 for(const bad of [baseline.replace(pre.before,pre.before+'\n'+pre.before),baseline.replace(get.before,''),baseline.replace(plan.exportMarker,''),patched])assert.throws(()=>patchBudgetWorker(bad,plan))
});
const run=new Function('fixture','return (async()=>{'+plan.closure+
 'const {d,k,m,j,H,J,F,e2,a3,c3,X}=fixture; if(false){\n'+pre.after+
 'switch(c3){\n'+save.after+'}\n})()');
function fixture(body,permitted=true,version=3){
 const calls=[];const pool={connect:async()=>({release:()=>calls.push('release'),query:async(sql,args)=>{calls.push(sql);if(sql.includes('FOR UPDATE'))return {rows:[{budget_revision:'100.000000'}]};if(sql.startsWith('SELECT COALESCE(MAX'))return {rows:[{version}]};if(sql.startsWith('UPDATE ops_events'))return {rows:[{budget_revision:'101.000000'}]};if(sql.startsWith('INSERT INTO ops_budgets'))return {rows:[{id:1,version:args[1]}]};return {rows:[]}}}),end:async()=>calls.push('end')};
 const F=(error,status=400)=>({status,error});
 return {calls,d:{hasDb:()=>{calls.push('hasDb');return true},db:()=>{calls.push('db');return pool}},k:{z9:()=>permitted},m:{el:async()=>calls.push('audit')},j:{NextResponse:{json:body=>({status:200,...body})}},H:(x,n)=>String(x??'').slice(0,n),J:x=>x||null,F,e2:body,a3:{},c3:'budget.save',X:{'budget.save':'ops_budgeter'}};
}
const valid={eventId:7,expectedVersion:3,expectedEventRevision:'100.000000',data:{eventName:'Event'}};
test('actual compatibility route fragment retains permission gate and rejects blank version before DB',async()=>{
 let f=fixture(valid,false);assert.equal((await run(f)).status,403);assert.deepEqual(f.calls,[]);
 for(const expectedVersion of [undefined,null,'','0',false]){f=fixture({...valid,expectedVersion});assert.equal((await run(f)).status,428);assert.deepEqual(f.calls,[])}
});
test('actual compatibility route fragment performs atomic save and rejects stale versions',async()=>{
 let f=fixture(valid);assert.equal((await run(f)).row.version,4);assert(f.calls.includes('COMMIT'));assert(f.calls.includes('audit'));
 f=fixture(valid,true,4);assert.equal((await run(f)).status,409);assert(f.calls.includes('ROLLBACK'));assert(!f.calls.some(x=>x.startsWith('UPDATE')||x.startsWith('INSERT')||x==='audit'))
});
