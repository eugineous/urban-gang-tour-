// Isolated actual SQL and source dispatcher fixture. No network/hosted DB.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseSupplier,recordSupplier,reconcileSupplier,readSuppliers,SupplierRecordError} from '../lib/server/supplier-record.ts';
import {retainedSupplier} from '../supplier-ops/retained.mjs';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const pg=new PGlite(),actor='owner@fixture.invalid';
const source=await readFile(new URL('../lib/server/ops.ts',import.meta.url),'utf8');
const key=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const base={operationId:key(1),id:null,expectedRevision:null,name:'Fixture vendor',category:'PA',phone:'Fixture phone',email:'fixture@example.invalid',address:'Fixture address',defaultRate:125,notes:'  exact fixture note\n',lastUsedAt:'2026-12-31'};
const input=(change={})=>parseSupplier({...base,...change});
const count=async(table)=>Number((await pg.query('SELECT count(*) n FROM '+table)).rows[0].n);
const fail=(fn,code,status)=>assert.rejects(fn,e=>e instanceof SupplierRecordError&&e.code===code&&e.status===status);
try{
 await pg.exec(['ops_suppliers','audit_log'].map(name=>{
  const m=source.match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+' \\([\\s\\S]*?\\n\\);'));assert(m,name);return m[0];
 }).join('\n'));
 await pg.exec("INSERT INTO ops_suppliers(name,category,phone,email,address,notes) VALUES ('Historic','Other',NULL,NULL,NULL,NULL)");
 const initial=await readSuppliers(pg);assert.equal(initial.rows.length,1);assert.equal(initial.rows[0].phone,null);assert.match(initial.rows[0].revision,/^[a-f0-9]{64}$/);
 for(const change of [{name:' '},{name:'x'.repeat(201)},{category:'unknown'},{defaultRate:-1},{defaultRate:1.5},{defaultRate:'5'},{defaultRate:true},{defaultRate:2147483648},{lastUsedAt:'2026-02-30'},{lastUsedAt:''},{phone:123},{notes:'x'.repeat(2001)},{operationId:'invented'},{id:1,expectedRevision:null},{id:[],expectedRevision:null},{id:null,expectedRevision:'a'.repeat(64)}]){
  assert.throws(()=>input(change),e=>e instanceof SupplierRecordError);
 }
 const created=await recordSupplier(pg,input(),actor);assert(created.ok);assert.equal(created.replayed,false);assert.equal(created.row.notes,base.notes);assert.match(created.row.revision,/^[a-f0-9]{64}$/);
 assert.equal(await count('ops_suppliers'),2);assert.equal(await count('audit_log'),1);
 const replay=await recordSupplier(pg,input(),actor);assert(replay.ok);assert.equal(replay.replayed,true);assert.equal(replay.row.id,created.row.id);
 assert.equal(await count('ops_suppliers'),2);assert.equal(await count('audit_log'),1);
 await fail(()=>recordSupplier(pg,input({defaultRate:126}),actor),'supplier_operation_requires_reconciliation',409);
 await fail(()=>recordSupplier(pg,input(),'other@fixture.invalid'),'supplier_operation_requires_reconciliation',409);
 await fail(()=>reconcileSupplier(pg,key(99),actor),'supplier_operation_not_recorded_retry_same_key',404);
 const found=await reconcileSupplier(pg,key(1),actor);assert(found.ok);assert.equal(found.row.revision,created.row.revision);
 const id=created.row.id,rev=created.row.revision;
 const changed=await recordSupplier(pg,input({operationId:key(2),id,expectedRevision:rev,name:'Changed fixture',defaultRate:222}),actor);assert(changed.ok);assert.equal(changed.row.id,id);assert.notEqual(changed.row.revision,rev);
 assert.equal(await count('ops_suppliers'),2);assert.equal(await count('audit_log'),2);
 const staleInput=input({operationId:key(3),id,expectedRevision:rev,name:'Stale overwrite'});
 const stale=await recordSupplier(pg,staleInput,actor);assert.equal(stale.ok,false);assert.equal(stale.rejected,true);assert.equal(stale.reason,'supplier_changed_or_missing');
 assert.deepEqual(await reconcileSupplier(pg,key(3),actor),stale);
 assert.deepEqual(await recordSupplier(pg,staleInput,actor),stale);assert.equal(await count('audit_log'),3);
 await fail(()=>recordSupplier(pg,input({operationId:key(3),id,expectedRevision:changed.row.revision,name:'Different'}),actor),'supplier_operation_requires_reconciliation',409);
 const still=(await readSuppliers(pg)).rows.find(r=>r.id===id);assert.equal(still.name,'Changed fixture');assert.equal(still.default_rate,222);
 await fail(()=>reconcileSupplier(pg,key(1),actor),'supplier_operation_requires_reconciliation',409);
 // Audit stores no contact fields or human-facing labels.
 const audits=(await pg.query('SELECT detail::text AS detail FROM audit_log')).rows.map(x=>x.detail).join('\n');
 for(const sensitive of [base.phone,base.email,base.name,base.address,'exact fixture note','Changed fixture'])assert(!audits.includes(sensitive));
 await pg.exec("ALTER TABLE audit_log ADD CONSTRAINT fixture_reject_actor CHECK (actor <> 'rollback@fixture.invalid')");
 await assert.rejects(()=>recordSupplier(pg,input({operationId:key(4),id,expectedRevision:changed.row.revision,name:'Rollback'}),'rollback@fixture.invalid'));
 assert.equal((await readSuppliers(pg)).rows.find(r=>r.id===id).revision,changed.row.revision);assert.equal(await count('audit_log'),3);
 let committed=false;
 const lost={async query(sql,params){const result=await pg.query(sql,params);if(sql==='COMMIT'){committed=true;throw Error('synthetic response lost');}return result;}};
 await assert.rejects(()=>recordSupplier(lost,input({operationId:key(5),name:'Lost fixture'}),actor));assert(committed);
 const recovered=await recordSupplier(pg,input({operationId:key(5),name:'Lost fixture'}),actor);assert(recovered.ok);assert.equal(recovered.replayed,true);assert.equal(await count('ops_suppliers'),3);assert.equal(await count('audit_log'),4);
 // Deletion is blocked even for an apparently unused supplier or linked row.
 // Unknown soft references cannot be disproven; no deletion/DDL in dispatcher.
 const origin='https://urbangangtour.co.ke',current={email:actor,token:'fixture'};
 const req=(body,options={})=>new Request(origin+(options.path??'/api/admin/ops'),{method:'POST',headers:{Origin:options.origin??origin,'Content-Type':'application/json'},body});
 const get=(path='?view=suppliers',method='GET')=>new Request(origin+'/api/admin/ops'+path,{method});
 const live=(scope,perms,identity=actor)=>({fetch:async()=>Response.json({ok:true,email:identity,scope,perms})});
 let connected=0;
 const dependencies={openPool(){connected++;return {async connect(){return {query:(sql,params)=>pg.query(sql,params),release(){}}},async end(){}}}};
 const body=JSON.stringify({kind:'supplier.save',data:{...base,operationId:key(6)}});
 for(const [scope,perms] of [['crew_admin',['ops_expenses']],['crew_admin',['ops_school_contacts']],['unknown',['ops_contacts']]]){
  assert.equal((await retainedSupplier(req(body),current,live(scope,perms),{},null,dependencies)).status,403);
  assert.equal((await retainedSupplier(get(),current,live(scope,perms),{},null,dependencies)).status,403);
 }
 assert.equal((await retainedSupplier(req(body),null,live('super_admin',[]),{},null,dependencies)).status,401);
 assert.equal((await retainedSupplier(req(body,{origin:'https://other.invalid'}),current,live('super_admin',[]),{},null,dependencies)).status,403);
 assert.equal((await retainedSupplier(req(body),current,live('super_admin',[],'wrong@fixture.invalid'),{},null,dependencies)).status,503);
 assert.equal((await retainedSupplier(req(body,{path:'/api/admin/%6f%70%73'}),current,live('super_admin',[]),{},null,dependencies)).status,400);
 assert.equal((await retainedSupplier(req(JSON.stringify({kind:['supplier.save'],data:base})),current,live('super_admin',[]),{},null,dependencies)).status,400);
 assert.equal((await retainedSupplier(get('?view=%20suppliers'),current,live('super_admin',[]),{},null,dependencies)).status,400);
 assert.equal((await retainedSupplier(get('?view=suppliers','HEAD'),current,live('super_admin',[]),{},null,dependencies)).status,405);
 for(const target of [1,id,recovered.row.id])assert.equal((await retainedSupplier(req(JSON.stringify({kind:'supplier.delete',data:{id:target}})),current,live('super_admin',[]),{},null,dependencies)).status,409);
 const other=' { "kind": "expense.save", "data": {"label":"✓"} } ';
 assert.equal(await (await retainedSupplier(req(other),current,live('super_admin',[]),{},null,dependencies)).forward.text(),other);assert.equal(connected,0);
 const status=await retainedSupplier(get(),current,live('crew_admin',['ops_contacts']),{},null,dependencies);assert.equal(status.status,200);assert.equal((await status.json()).rows.length,3);
 const response=await retainedSupplier(req(body),current,live('crew_admin',['ops_contacts']),{},null,dependencies);assert.equal(response.status,200);assert.equal((await response.json()).ok,true);
 assert.equal(await count('ops_suppliers'),4);assert.equal(await count('audit_log'),5);
 await pg.exec("INSERT INTO ops_suppliers(name,category) SELECT 'Overflow '||n,'Other' FROM generate_series(1,1001) n");
 await fail(()=>readSuppliers(pg),'supplier_records_exceed_safe_limit',409);
 console.log('Isolated suppliers: bounded read, exact create/update/replay, terminal stale refusal, audit privacy, rollback, lost COMMIT, immutable deletion policy, role/forwarding/overflow passed. Single connection only.');
}finally{await pg.close();}
