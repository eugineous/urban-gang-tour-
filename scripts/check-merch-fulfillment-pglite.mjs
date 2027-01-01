// Isolated fixture. Bundle with esbuild for extensionless TypeScript imports.
import assert from 'node:assert/strict';
import {parseFulfillment,parseFulfillmentKey,recordFulfillment,reconcileFulfillment,fulfillmentDigest,readFulfillmentSnapshot} from '../lib/server/merch-fulfillment-record.ts';
import {retainedFulfillment} from '../merch-fulfillment-ops/retained.mjs';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const pg=new PGlite(),actor='owner@fixture.invalid';
const key=n=>'12345678-1234-4123-8123-'+String(n).padStart(12,'0');
const initial={orderStatus:'paid',status:'new',assignee:'',handoffMethod:'',reference:'',note:'',updatedAt:null};
async function draft(n,extra={}){return {requestId:key(n),orderId:'merch',status:'packed',assignee:'Fixture staff',handoffMethod:'',reference:'',note:'Fixture',reportedOn:null,expectedFingerprint:await fulfillmentDigest(initial),...extra}}
const record=(d,c=pg,who=actor)=>recordFulfillment(c,parseFulfillment(d),who);
const operation=async d=>parseFulfillmentKey({requestId:d.requestId,orderId:d.orderId,digest:await fulfillmentDigest(parseFulfillment(d))});
const counts=async()=>Number((await pg.query('SELECT count(*) n FROM merch_fulfillment_events')).rows[0].n);
const observed=async(orderId)=>(await readFulfillmentSnapshot(pg,orderId)).fingerprint;
try{
 await pg.exec(`
 CREATE TABLE orders(id text primary key,status text,items jsonb,receipt text);
 CREATE TABLE merch_fulfillments(order_id text primary key references orders(id),status text,assignee text,handoff_method text,reference text,note text,updated_at timestamptz default now());
 CREATE TABLE merch_fulfillment_events(id bigserial primary key,order_id text references orders(id),status text,note text,actor text);
 CREATE TABLE order_delivery_preferences(order_id text primary key,method text);
 CREATE TABLE audit_log(id bigserial primary key,actor text,action text,detail jsonb);
 INSERT INTO orders VALUES('merch','paid','[{"id":"shirt"}]','receipt-fixture'),('mixed','paid','[{"id":"shirt"},{"id":"ticket:fixture"}]','mixed-receipt'),('ticket','paid','[{"id":"ticket:fixture"}]','ticket-receipt'),('failed','failed','[{"id":"shirt"}]',''),('bad','paid','[{}]',''),('loss','paid','[{"id":"shirt"}]','');
 INSERT INTO order_delivery_preferences VALUES('merch','delivery');
 `);
 const emptySnapshot=await readFulfillmentSnapshot(pg,'merch');assert.deepEqual(emptySnapshot.snapshot,initial);assert.equal(emptySnapshot.fingerprint,await fulfillmentDigest(initial));
 const first=await draft(1);const r=await record(first);assert.equal(r.result,'recorded');assert.equal(r.status,'packed');assert.equal((await record(first)).replayed,true);assert.equal(await counts(),1);const revision=await readFulfillmentSnapshot(pg,'merch');assert.match(revision.snapshot.updatedAt,/\.\d{6}Z$/);assert.equal(revision.snapshot.status,'packed');assert.equal(revision.fingerprint,await fulfillmentDigest(revision.snapshot));
 await assert.rejects(()=>record({...first,note:'different'}),/fulfillment_operation_conflict/);
 await assert.rejects(()=>record(first,pg,'other@fixture.invalid'),/fulfillment_operation_conflict/);
 const stale=await draft(2,{status:'picking'});assert.equal((await record(stale)).reason,'fulfillment_stale_review');
 assert.equal((await reconcileFulfillment(pg,await operation(stale),actor)).result,'rejected');
 await assert.rejects(async()=>record({...stale,expectedFingerprint:await observed('merch')}),/fulfillment_operation_conflict/);
 const noEvidence=await draft(3,{status:'delivered',handoffMethod:'delivery',reportedOn:'2026-01-01'});assert.throws(()=>parseFulfillment(noEvidence),/actual_handoff_evidence_required/);
 const mismatch=await draft(3,{status:'collected',handoffMethod:'collection',reportedOn:'2026-01-01',reference:'fixture receipt',expectedFingerprint:await observed('merch')});assert.equal((await record(mismatch)).reason,'handoff_preference_mismatch');
 const delivered=await draft(4,{status:'delivered',handoffMethod:'delivery',reportedOn:'2026-01-01',reference:'fixture delivery',expectedFingerprint:await observed('merch')});const complete=await record(delivered);assert.equal(complete.orderStatus,'fulfilled');
 const order=(await pg.query("SELECT status,receipt FROM orders WHERE id='merch'")).rows[0];assert.deepEqual(order,{status:'fulfilled',receipt:'receipt-fixture'});
 assert.equal((await record(await draft(5,{status:'new',expectedFingerprint:await observed('merch')}))).reason,'fulfillment_terminal_review');
 assert.equal((await reconcileFulfillment(pg,await operation(first),actor)).status,'packed'); // historic immutable event readback after progress
 const mixed=await draft(6,{orderId:'mixed',status:'collected',handoffMethod:'collection',reportedOn:'2026-01-01',reference:'fixture mixed'});assert.equal((await record(mixed)).orderStatus,'paid');
 for(const [id,n,reason] of [['failed',7,'paid_merch_order_not_found'],['ticket',8,'paid_merch_order_not_found'],['bad',9,'invalid_merch_items']])assert.equal((await record(await draft(n,{orderId:id}))).reason,reason);
 const loss=await draft(10,{orderId:'loss'}),priorCount=await counts();await pg.exec("ALTER TABLE audit_log ADD CONSTRAINT deny_new CHECK(action<>'ops.merch.fulfillment.save') NOT VALID");
 await assert.rejects(()=>record(loss));assert.equal(await counts(),priorCount);await pg.exec('ALTER TABLE audit_log DROP CONSTRAINT deny_new');
 const lossKey=await operation(loss);await assert.rejects(()=>reconcileFulfillment(pg,lossKey,actor),/fulfillment_not_recorded_retry_same_key/);
 let lost=true;const client={query:async(sql,args=[])=>{const r=await pg.query(sql,args);if(sql==='COMMIT'&&lost){lost=false;throw Error('fixture lost response')}return r}};
 await assert.rejects(()=>record(loss,client));assert.equal((await reconcileFulfillment(pg,lossKey,actor)).result,'recorded');assert.equal(await counts(),priorCount+1);
 await pg.query("UPDATE merch_fulfillment_events SET note='tampered' WHERE order_id='loss'");await assert.rejects(()=>reconcileFulfillment(pg,lossKey,actor),/fulfillment_history_unverified/);
 const req=(kind,data)=>new Request('https://urbangangtour.co.ke/api/admin/ops',{method:'POST',headers:{origin:'https://urbangangtour.co.ke'},body:JSON.stringify({kind,data})});const live=p=>({fetch:async()=>Response.json({ok:true,email:actor,scope:'crew_admin',perms:[p]})}),current={token:'fixture',email:actor};
 assert.equal((await retainedFulfillment(req('merchFulfillment.reconcile',lossKey),current,live('ops_payments'),{},{})).status,403);
 const revisionRequest=(query='view=merchFulfillmentSnapshot&orderId=merch')=>new Request('https://urbangangtour.co.ke/api/admin/ops?'+query);
 const getDependency={openPool:()=>({query:pg.query.bind(pg),end:async()=>{}})};
 const readResponse=await retainedFulfillment(revisionRequest(),current,live('ops_merch'),{},{},getDependency);assert.equal(readResponse.status,200);assert.equal((await readResponse.json()).snapshot.status,'delivered');
 assert.equal((await retainedFulfillment(revisionRequest(),current,live('ops_payments'),{},{},getDependency)).status,403);
 assert.equal((await retainedFulfillment(revisionRequest(),null,live('ops_merch'),{},{},getDependency)).status,401);
 assert.equal((await retainedFulfillment(revisionRequest('view=merchFulfillmentSnapshot&orderId=merch&orderId=mixed'),current,live('ops_merch'),{},{},getDependency)).status,400);
 assert.equal(await retainedFulfillment(revisionRequest('view=merch'),current,live('ops_merch'),{},{},getDependency),null);
 const forward=await retainedFulfillment(req('merchVariant.save',{}),current,live('ops_merch'),{},{});assert.equal((await forward.forward.json()).kind,'merchVariant.save');
 console.log('Synthetic fulfillment transaction and actor fixture passed');
}finally{await pg.close()}
