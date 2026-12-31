import test from 'node:test';
import assert from 'node:assert/strict';
import {saveBudgetVersion,BudgetConflict,validBudgetExpectation} from '../lib/server/budget-save.ts';
const input={eventId:7,expectedVersion:3,expectedEventRevision:"100.000000",header:["Event","School",null,"near"],data:{eventName:"Event"}};
function fixture({version=3,revision="100.000000",missing=false,fail=false}={}){
 const calls=[];const query=async(sql,args)=>{calls.push([sql,args]);if(sql.includes("FOR UPDATE"))return {rows:missing?[]:[{budget_revision:revision}]};if(sql.startsWith("SELECT COALESCE(MAX"))return {rows:[{version}]};if(sql.startsWith("INSERT INTO ops_events"))return {rows:[{id:17,budget_revision:"101.000000"}]};if(sql.startsWith("UPDATE ops_events"))return {rows:[{budget_revision:"101.000000"}]};if(sql.startsWith("INSERT INTO ops_budgets")){if(fail)throw Error("insert failed");return {rows:[{id:99,version:args[1],created_at:"2027-01-01"}]}}return {rows:[]}};
 return {calls,pool:{connect:async()=>({query,release:()=>calls.push(["release"])}),end:async()=>calls.push(["end"])}}
}
test("existing event locked before comparison and single atomic save",async()=>{
 const f=fixture();const r=await saveBudgetVersion(f.pool,input);
 assert.equal(r.row.version,4);assert.equal(r.eventRevision,"101.000000");
 assert.deepEqual(f.calls.map(x=>x[0].split(" ")[0]),["BEGIN","SELECT","SELECT","UPDATE","INSERT","COMMIT","release","end"]);
 assert.equal(f.calls[3][1][4],7);assert.equal(f.calls[4][1][0],7)
});
test("stale header or version or missing event never mutates",async()=>{
 for(const options of [{revision:"102.000000"},{version:4},{missing:true}]){
  const f=fixture(options);await assert.rejects(saveBudgetVersion(f.pool,input),BudgetConflict);
  assert(f.calls.some(x=>x[0]==="ROLLBACK"));assert(!f.calls.some(x=>/^(INSERT|UPDATE|COMMIT)/.test(x[0])));
 }
});
test("new event and first version share transaction",async()=>{
 const f=fixture();const r=await saveBudgetVersion(f.pool,{...input,eventId:null,expectedVersion:0,expectedEventRevision:null});
 assert.equal(r.eventId,17);assert.equal(r.row.version,1);assert.deepEqual(f.calls.map(x=>x[0].split(" ")[0]),["BEGIN","INSERT","INSERT","COMMIT","release","end"]);
});
test("failed budget insert rolls back header/new event; no commit",async()=>{
 for(const i of [input,{...input,eventId:null,expectedVersion:0,expectedEventRevision:null}]){
 const f=fixture({fail:true});await assert.rejects(saveBudgetVersion(f.pool,i),/insert failed/);
 assert(f.calls.some(x=>x[0]==="ROLLBACK"));assert(!f.calls.some(x=>x[0]==="COMMIT"));assert.equal(f.calls.at(-1)[0],"end");
 }
});

test("unknown or blank values cannot authorize version zero or any write",async()=>{
 for(const version of [undefined,null,"","0","3",false,NaN,-1,1.5]){
  assert.equal(validBudgetExpectation(null,version,null),false);
  const f=fixture();await assert.rejects(saveBudgetVersion(f.pool,{...input,eventId:null,expectedVersion:version,expectedEventRevision:null}),BudgetConflict);assert.deepEqual(f.calls,[["end"]]);
 }
 assert.equal(validBudgetExpectation(7,3,"100.000000"),true);
 assert.equal(validBudgetExpectation(null,0,null),true);
 for(const id of [undefined,"",0,"7",-7,NaN])assert.equal(validBudgetExpectation(id,3,"100.000000"),false);
 for(const revision of [undefined,null,""," ",false,100,"100x"])assert.equal(validBudgetExpectation(7,3,revision),false);
});
test("two concurrent saves from the same verified head yield one commit and one conflict",async()=>{
 let tail=Promise.resolve(),revision="100.000000",latest=3,commits=0,rollbacks=0;
 const pool={connect:async()=>{let releaseLock, stagedRevision, stagedVersion;
  return {release:()=>{},query:async(sql,args)=>{
   if(sql.includes("FOR UPDATE")){const prior=tail;tail=new Promise(r=>{releaseLock=r});await prior;return {rows:[{budget_revision:revision}]}}
   if(sql.startsWith("SELECT COALESCE(MAX"))return {rows:[{version:latest}]};
   if(sql.startsWith("UPDATE ops_events")){stagedRevision="101.000000";return {rows:[{budget_revision:stagedRevision}]}}
   if(sql.startsWith("INSERT INTO ops_budgets")){stagedVersion=args[1];return {rows:[{id:88,version:stagedVersion}]}}
   if(sql==="COMMIT"){revision=stagedRevision;latest=stagedVersion;commits++;releaseLock?.()}
   if(sql==="ROLLBACK"){rollbacks++;releaseLock?.()}
   return {rows:[]}
  }}
 },end:async()=>{}};
 const results=await Promise.allSettled([saveBudgetVersion(pool,input),saveBudgetVersion(pool,input)]);
 assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(results.filter(r=>r.status==="rejected"&&r.reason instanceof BudgetConflict).length,1);
 assert.equal(latest,4);assert.equal(commits,1);assert.equal(rollbacks,1);
});
