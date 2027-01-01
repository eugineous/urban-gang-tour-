// Isolated actual SQL only. Never set or read a hosted database credential.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {deleteUnusedEvent,parseEventDeleteId,EventDeleteError} from '../lib/server/event-delete-guard.ts';
import {retainedEventDelete} from '../event-delete-ops/retained.mjs';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const pg=new PGlite(), actor='owner@fixture.invalid';
const source=await readFile(new URL('../lib/server/ops.ts',import.meta.url),'utf8');
const names=['ops_events','ops_budgets','ops_documents','ops_payments','ops_crew_payouts','ops_expenses','ops_checklist_items','ops_leads','audit_log'];
try{
 await pg.exec(names.map(name=>{
  const m=source.match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+' \\([\\s\\S]*?\\n\\);'));assert(m,name);return m[0];
 }).join('\n'));
 const fixture=async()=>Number((await pg.query("INSERT INTO ops_events(name) VALUES ('Isolated event') RETURNING id")).rows[0].id);
 const count=async(sql,params=[])=>Number((await pg.query(sql,params)).rows[0].n);
 const failure=async(fn,code,status)=>assert.rejects(fn,e=>e instanceof EventDeleteError&&e.code===code&&e.status===status);
 const history=[
  ['ops_budgets','INSERT INTO ops_budgets(event_id,version,data) VALUES ($1,1,\'{}\')'],
  ['ops_documents',"INSERT INTO ops_documents(event_id,doc_type,doc_number) VALUES ($1,'invoice','INV-FIXTURE')"],
  ['ops_payments',"INSERT INTO ops_payments(event_id,amount,reference) VALUES ($1,1,'FIXTURE-REF')"],
  ['ops_crew_payouts',"INSERT INTO ops_crew_payouts(event_id,person,amount) VALUES ($1,'Fixture',1)"],
  ['ops_expenses',"INSERT INTO ops_expenses(event_id,label,amount) VALUES ($1,'Fixture',1)"],
  ['ops_checklist_items',"INSERT INTO ops_checklist_items(event_id,label) VALUES ($1,'Fixture')"],
  ['ops_leads',"INSERT INTO ops_leads(event_id,name) VALUES ($1,'Fixture')"]
 ];
 for(const [table,insert] of history){
  const id=await fixture();await pg.query(insert,[id]);
  await failure(()=>deleteUnusedEvent(pg,id,actor),'event_history_protected',409);
  assert.equal(await count('SELECT count(*) n FROM ops_events WHERE id=$1',[id]),1,table+' owner retained');
  assert.equal(await count('SELECT count(*) n FROM '+table+' WHERE event_id=$1',[id]),1,table+' history retained');
 }
 assert.equal(await count('SELECT count(*) n FROM audit_log'),0);
 for(const bad of [null,0,-1,1.5,true,{},[1],'1.5',' 1','1e0',2147483648]){
  assert.throws(()=>parseEventDeleteId(bad),e=>e instanceof EventDeleteError&&e.status===400);
 }
 const unused=await fixture();await failure(()=>deleteUnusedEvent(pg,unused,'admin'),'event_delete_actor_unverified',503);
 assert.equal(await count('SELECT count(*) n FROM ops_events WHERE id=$1',[unused]),1);
 assert.deepEqual(await deleteUnusedEvent(pg,unused,actor),{ok:true,id:unused,eventDeleteGuardVersion:1});
 assert.equal(await count('SELECT count(*) n FROM ops_events WHERE id=$1',[unused]),0);
 assert.equal(await count("SELECT count(*) n FROM audit_log WHERE actor=$1 AND action='ops.event.delete' AND detail->>'id'=$2 AND detail->>'event_delete_guard_version'='1'",[actor,String(unused)]),1);
 await failure(()=>deleteUnusedEvent(pg,unused,actor),'event_absent_review_history',404);
 assert.equal(await count('SELECT count(*) n FROM audit_log'),1);
 const rollback=await fixture();await pg.exec("ALTER TABLE audit_log ADD CONSTRAINT fixture_reject_actor CHECK (actor <> 'rollback@fixture.invalid')");
 await assert.rejects(()=>deleteUnusedEvent(pg,rollback,'rollback@fixture.invalid'));
 assert.equal(await count('SELECT count(*) n FROM ops_events WHERE id=$1',[rollback]),1);
 assert.equal(await count('SELECT count(*) n FROM audit_log'),1);
 const unknown=await fixture();let committed=false;
 const lost={async query(sql,params){const result=await pg.query(sql,params);if(sql==='COMMIT'){committed=true;throw Error('synthetic response lost after commit');}return result;}};
 await assert.rejects(()=>deleteUnusedEvent(lost,unknown,actor));assert(committed);
 assert.equal(await count('SELECT count(*) n FROM ops_events WHERE id=$1',[unknown]),0);
 assert.equal(await count("SELECT count(*) n FROM audit_log WHERE detail->>'id'=$1",[String(unknown)]),1);
 await failure(()=>deleteUnusedEvent(pg,unknown,actor),'event_absent_review_history',404);
 const unsafe=await fixture();
 await pg.exec('CREATE TABLE fixture_unknown_history (event_id int REFERENCES ops_events(id) ON DELETE CASCADE)');
 await failure(()=>deleteUnusedEvent(pg,unsafe,actor),'event_history_constraints_unverified',503);
 await pg.exec('DROP TABLE fixture_unknown_history');
 await pg.exec('ALTER TABLE ops_expenses DROP CONSTRAINT ops_expenses_event_id_fkey');
 await failure(()=>deleteUnusedEvent(pg,unsafe,actor),'event_history_constraints_unverified',503);
 await pg.exec('ALTER TABLE ops_expenses ADD CONSTRAINT ops_expenses_event_id_fkey FOREIGN KEY(event_id) REFERENCES ops_events(id) ON DELETE CASCADE');
 // Even no-op and disabled user triggers are unreviewed effects.
 await pg.exec("CREATE FUNCTION fixture_delete_trigger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN OLD; END; $$");
 await pg.exec("CREATE TRIGGER fixture_parent_delete BEFORE DELETE ON ops_events FOR EACH ROW EXECUTE FUNCTION fixture_delete_trigger()");
 await failure(()=>deleteUnusedEvent(pg,unsafe,actor),'event_history_side_effects_unverified',503);
 await pg.exec("ALTER TABLE ops_events DISABLE TRIGGER fixture_parent_delete");
 await failure(()=>deleteUnusedEvent(pg,unsafe,actor),'event_history_side_effects_unverified',503);
 await pg.exec("DROP TRIGGER fixture_parent_delete ON ops_events");
 await pg.exec("CREATE TRIGGER fixture_child_delete BEFORE DELETE ON ops_expenses FOR EACH ROW EXECUTE FUNCTION fixture_delete_trigger()");
 await failure(()=>deleteUnusedEvent(pg,unsafe,actor),'event_history_side_effects_unverified',503);
 await pg.exec("DROP TRIGGER fixture_child_delete ON ops_expenses");
 await pg.exec("CREATE RULE fixture_parent_rule AS ON DELETE TO ops_events DO INSTEAD NOTHING");
 await failure(()=>deleteUnusedEvent(pg,unsafe,actor),'event_history_side_effects_unverified',503);
 await pg.exec("DROP RULE fixture_parent_rule ON ops_events");
 await pg.exec('DROP TABLE ops_checklist_items');
 // Fixed-order relation locking fails before catalog reads if a required
 // table is missing. The retained/Next boundary translates to 503.
 await assert.rejects(()=>deleteUnusedEvent(pg,unsafe,actor));
 assert.equal(await count('SELECT count(*) n FROM ops_events WHERE id=$1',[unsafe]),1);
 // The source dispatcher must not allow a crew admin even if they hold
 // every finance permission. Stub role endpoint, never a real host.
 const origin='https://urbangangtour.co.ke';
 const req=(body,options={})=>new Request(origin+(options.path??'/api/admin/ops'),{method:'POST',headers:{Origin:options.origin??origin,'Content-Type':'application/json'},body});
 const current={email:actor,token:'fixture'};
 const live=scope=>({fetch:async()=>Response.json({ok:true,email:actor,scope,perms:['ops_payments','ops_payouts','ops_expenses','ops_contacts']})});
 let connected=0;
 const dependencies={openPool(){connected++;return {async connect(){return {query:(sql,params)=>pg.query(sql,params),release(){}}},async end(){}}}};
 const del=JSON.stringify({kind:'event.delete',data:{id:unsafe}});
 assert.equal((await retainedEventDelete(req(del),current,live('crew_admin'),{},null,dependencies)).status,403);
 assert.equal((await retainedEventDelete(req(del),null,live('super_admin'),{},null,dependencies)).status,401);
 assert.equal((await retainedEventDelete(req(del,{origin:'https://other.invalid'}),current,live('super_admin'),{},null,dependencies)).status,403);
 assert.equal((await retainedEventDelete(req(JSON.stringify({kind:['event.delete'],data:{id:unsafe}})),current,live('super_admin'),{},null,dependencies)).status,400);
 assert.equal((await retainedEventDelete(req(del,{path:'/api/admin/%6f%70%73'}),current,live('super_admin'),{},null,dependencies)).status,400);
 const other=' { "kind": "payout.save", "data": {"label":"✓"} } ';
 const forwarded=await retainedEventDelete(req(other),current,live('super_admin'),{},null,dependencies);
 assert.equal(await forwarded.forward.text(),other);assert.equal(connected,0);
 assert.equal((await retainedEventDelete(req(del),current,live('super_admin'),{},null,dependencies)).status,503);assert.equal(connected,1);
 console.log('Isolated event deletion history (seven FK tables), missing/extra constraints, exact audit, rollback, lost commit, and source role/forwarding checks passed. Single connection: independent concurrency not tested.');
}finally{await pg.close();}
