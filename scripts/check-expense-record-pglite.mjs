// Isolated actual SQL; no hosted credentials, payments or data.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseExpense,recordExpense,reconcileExpense,ExpenseRecordError} from '../lib/server/expense-record.ts';
import {retainedExpense} from '../expense-ops/retained.mjs';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const pg=new PGlite(),actor='owner@fixture.invalid';
const source=await readFile(new URL('../lib/server/ops.ts',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const base={eventId:1,operationId:id(1),label:'Fixture item',category:'General',amount:125,spentOn:'2026-12-31',note:'  exact fixture note\n',evidenceType:'cash_receipt',evidenceReference:'Fixture receipt'};
const input=(change={})=>parseExpense({...base,...change});
const count=async(table)=>Number((await pg.query('SELECT count(*) n FROM '+table)).rows[0].n);
const fail=async(fn,code,status)=>assert.rejects(fn,e=>e instanceof ExpenseRecordError&&e.code===code&&e.status===status);
try{
 await pg.exec(['ops_events','ops_expenses','audit_log'].map(name=>{
  const m=source.match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+' \\([\\s\\S]*?\\n\\);'));assert(m,name);return m[0];
 }).join('\n'));
 await pg.exec("INSERT INTO ops_events(name) VALUES ('Fixture A'),('Fixture B'); INSERT INTO ops_expenses(event_id,label,category,amount,note) VALUES(1,'Historic','General',200,'legacy')");
 for(const change of [{amount:0},{amount:-1},{amount:1.2},{amount:true},{amount:'125'},{amount:2147483648},{spentOn:''},{spentOn:'2026-02-30'},{spentOn:'2026-1-01'},{category:' '},{label:' '},{evidenceType:'fake'},{evidenceReference:''},{operationId:'invented'},{note:123},{eventId:[1]},{id:3}]){
  assert.throws(()=>input(change),e=>e instanceof ExpenseRecordError);
 }
 await fail(()=>recordExpense(pg,input({operationId:id(2),eventId:99}),actor),'expense_event_not_found',404);
 await fail(()=>recordExpense(pg,input({operationId:id(2),spentOn:'9999-12-31'}),actor),'expense_date_in_future',400);
 assert.equal(await count('ops_expenses'),1);assert.equal(await count('audit_log'),0);
 const first=await recordExpense(pg,input(),actor);
 assert.equal(first.expenseRecordVersion,1);assert.equal(first.replayed,false);assert.equal(first.row.note,base.note);assert.equal(first.evidence.independentlyVerified,false);
 const replay=await recordExpense(pg,input(),actor);assert.equal(replay.replayed,true);assert.equal(replay.row.id,first.row.id);assert.equal(replay.digest,first.digest);
 assert.equal(await count('ops_expenses'),2);assert.equal(await count('audit_log'),1);
 for(const change of [{amount:126},{eventId:2},{note:'changed'},{evidenceReference:'changed'},{evidenceType:'manual_report'}])await fail(()=>recordExpense(pg,input(change),actor),'expense_operation_requires_reconciliation',409);
 await fail(()=>recordExpense(pg,input(),'other@fixture.invalid'),'expense_operation_requires_reconciliation',409);
 const found=await reconcileExpense(pg,{eventId:1,operationId:id(1)},actor);assert.equal(found.row.id,first.row.id);
 await fail(()=>reconcileExpense(pg,{eventId:2,operationId:id(1)},actor),'expense_operation_requires_reconciliation',409);
 await fail(()=>reconcileExpense(pg,{eventId:1,operationId:id(9)},actor),'expense_operation_not_recorded_retry_same_key',404);
 const manual=await recordExpense(pg,input({operationId:id(3),evidenceType:'manual_report',evidenceReference:'Owner-reported fixture spend, no receipt'}),actor);
 assert.equal(manual.evidence.type,'manual_report');assert.equal(manual.evidence.independentlyVerified,false);
 await pg.exec("ALTER TABLE audit_log ADD CONSTRAINT fixture_reject_actor CHECK (actor <> 'rollback@fixture.invalid')");
 await assert.rejects(()=>recordExpense(pg,input({operationId:id(4)}),'rollback@fixture.invalid'));
 assert.equal(await count('ops_expenses'),3);assert.equal(await count('audit_log'),2);
 let committed=false;
 const lost={async query(sql,params){const result=await pg.query(sql,params);if(sql==='COMMIT'){committed=true;throw Error('synthetic lost acknowledgement');}return result;}};
 await assert.rejects(()=>recordExpense(lost,input({operationId:id(5)}),actor));assert(committed);
 const recovered=await recordExpense(pg,input({operationId:id(5)}),actor);assert.equal(recovered.replayed,true);assert.equal(await count('ops_expenses'),4);assert.equal(await count('audit_log'),3);
 await pg.query("UPDATE ops_expenses SET note='fixture tamper' WHERE id=$1",[first.row.id]);
 await fail(()=>reconcileExpense(pg,{eventId:1,operationId:id(1)},actor),'expense_operation_requires_reconciliation',409);
 // Source bridge permission and exact forwarding; no external network.
 const origin='https://urbangangtour.co.ke',current={email:actor,token:'fixture'};
 const req=(body,options={})=>new Request(origin+(options.path??'/api/admin/ops'),{method:'POST',headers:{Origin:options.origin??origin,'Content-Type':'application/json'},body});
 const live=(scope,perms,identity=actor)=>({fetch:async()=>Response.json({ok:true,email:identity,scope,perms})});
 let connected=0;
 const dependencies={openPool(){connected++;return {async connect(){return {query:(sql,params)=>pg.query(sql,params),release(){}}},async end(){}}}};
 const body=JSON.stringify({kind:'expense.save',data:{...base,operationId:id(6)}});
 for(const [scope,perms] of [['crew_admin',['ops_payouts']],['crew_admin',['ops_contacts']],['unknown',['ops_expenses']]])assert.equal((await retainedExpense(req(body),current,live(scope,perms),{},null,dependencies)).status,403);
 assert.equal((await retainedExpense(req(body),null,live('super_admin',[]),{},null,dependencies)).status,401);
 assert.equal((await retainedExpense(req(body,{origin:'https://other.invalid'}),current,live('super_admin',[]),{},null,dependencies)).status,403);
 assert.equal((await retainedExpense(req(body),current,live('super_admin',[],'wrong@fixture.invalid'),{},null,dependencies)).status,503);
 assert.equal((await retainedExpense(req(body,{path:'/api/admin/%6f%70%73'}),current,live('super_admin',[]),{},null,dependencies)).status,400);
 assert.equal((await retainedExpense(req(JSON.stringify({kind:['expense.save'],data:base})),current,live('super_admin',[]),{},null,dependencies)).status,400);
 assert.equal((await retainedExpense(req(JSON.stringify({kind:'expense.delete',data:{id:first.row.id}})),current,live('super_admin',[]),{},null,dependencies)).status,409);
 const other=' { "kind": "payout.save", "data": {"label":"✓"} } ';
 assert.equal(await (await retainedExpense(req(other),current,live('super_admin',[]),{},null,dependencies)).forward.text(),other);
 assert.equal(connected,0);
 const response=await retainedExpense(req(body),current,live('crew_admin',['ops_expenses']),{},null,dependencies);assert.equal(response.status,200);const scoped=await response.json();assert.equal(scoped.row.event_id,1);
 assert.equal(await count('ops_expenses'),5);assert.equal(await count('audit_log'),4);
 console.log('Isolated expense evidence, strict validation, exact UUID replay, mismatch, event scope, audit rollback, lost COMMIT recovery, immutable delete and scoped forwarding checks passed. Single session only.');
}finally{await pg.close();}
