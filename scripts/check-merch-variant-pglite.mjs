import assert from 'node:assert/strict';
import {parseVariant,parseVariantKey,recordVariant,reconcileVariant,readVariantSnapshot,variantDigest} from '../lib/server/merch-variant-record.ts';
import {retainedVariant} from '../merch-variant-ops/retained.mjs';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const pg=new PGlite(),actor='owner@fixture.invalid',uuid=n=>'12345678-1234-4123-8123-'+String(n).padStart(12,'0');
const d=(n,extra={})=>({requestId:uuid(n),id:null,productId:'shirt',label:'Fixture size',sku:'ABC',priceAdjustment:5,active:true,expectedFingerprint:null,...extra});
const apply=(kind,input,client=pg,who=actor)=>recordVariant(client,parseVariant(kind,input),who);
const key=async(kind,input)=>parseVariantKey({requestId:input.requestId,productId:input.productId,digest:await variantDigest(parseVariant(kind,input))});
const count=async()=>Number((await pg.query('SELECT count(*) n FROM merch_variants')).rows[0].n);
try{
 await pg.exec(`
 CREATE TABLE products(id text primary key,price int not null);
 CREATE TABLE merch_variants(id bigserial primary key,product_id text not null references products(id),label text not null,sku text,price_adjustment int,active boolean,updated_at timestamptz default now(),UNIQUE(product_id,label));
 CREATE TABLE merch_inventory_moves(id bigserial primary key,product_id text references products(id),variant_id bigint references merch_variants(id),quantity int);
 CREATE TABLE orders(id text primary key,items jsonb,status text);
 CREATE TABLE audit_log(id bigserial primary key,actor text,action text,detail jsonb);
 INSERT INTO products VALUES('shirt',100),('other',200);
 INSERT INTO orders VALUES('paid-orphan','[{"id":"shirt","variant":"Old label"}]','paid'),('pending-orphan','[{"id":"shirt","variant":"Pending label"}]','pending');
 `);
 const create=d(1),a=await apply('merchVariant.save',create);assert.equal(a.result,'recorded');assert.equal(a.row.productId,'shirt');assert.equal(await count(),1);
 assert.equal((await apply('merchVariant.save',create)).replayed,true);
 const operationKey=await key('merchVariant.save',create);
 const reverseKeys=o=>Array.isArray(o)?o.map(reverseKeys):o&&typeof o==='object'?Object.fromEntries(Object.entries(o).reverse().map(([k,v])=>[k,reverseKeys(v)])):o;
 // Simulate a different JSONB driver property order; both nested witnesses
 // must reconcile identically, while typed-value tampering still fails.
 const reordered={query:async(sql,args=[])=>{const result=await pg.query(sql,args);if(sql.startsWith('SELECT actor,detail FROM audit_log'))return {...result,rows:result.rows.map(r=>({...r,detail:reverseKeys(typeof r.detail==='string'?JSON.parse(r.detail):r.detail)}))};return result}};
 const permuted=await reconcileVariant(reordered,operationKey,actor);assert.deepEqual(permuted.row,a.row);assert.equal(permuted.rowFingerprint,a.rowFingerprint);
 const tampered={query:async(sql,args=[])=>{const result=await pg.query(sql,args);if(sql.startsWith('SELECT actor,detail FROM audit_log'))return {...result,rows:result.rows.map(r=>{const detail=typeof r.detail==='string'?JSON.parse(r.detail):r.detail;return {...r,detail:{...detail,row:{...detail.row,priceAdjustment:String(detail.row.priceAdjustment)}}}})};return result}};
 await assert.rejects(()=>reconcileVariant(tampered,operationKey,actor),/variant_audit_unverified/);
 await assert.rejects(()=>apply('merchVariant.save',{...create,sku:'different'}),/variant_operation_conflict/);
 await assert.rejects(()=>apply('merchVariant.save',create,pg,'other@fixture.invalid'),/variant_operation_conflict/);
 const observed=await readVariantSnapshot(pg,a.row.id);assert.match(observed.row.revision,/\.\d{6}Z$/);
 const edit=d(2,{id:a.row.id,expectedFingerprint:observed.fingerprint});
 assert.equal((await apply('merchVariant.save',{...edit,productId:'other'})).reason,'variant_identity_immutable');
 assert.equal((await apply('merchVariant.save',{...edit,requestId:uuid(3),label:'New label'})).reason,'variant_identity_immutable');
 for(const [n,label] of [[4,'Old label'],[5,'Pending label']])assert.equal((await apply('merchVariant.save',d(n,{label}))).reason,'variant_label_reserved');
 const update=d(6,{id:a.row.id,expectedFingerprint:observed.fingerprint,priceAdjustment:18,sku:'ABC-NEW'});
 const changed=await apply('merchVariant.save',update);assert.equal(changed.row.priceAdjustment,18);
 const stale=d(7,{id:a.row.id,expectedFingerprint:observed.fingerprint});assert.equal((await apply('merchVariant.save',stale)).reason,'variant_stale_review');
 assert.equal((await reconcileVariant(pg,await key('merchVariant.save',stale),actor)).result,'rejected');
 await assert.rejects(()=>apply('merchVariant.save',{...stale,expectedFingerprint:changed.rowFingerprint}),/variant_operation_conflict/);
 const archive=d(8,{id:a.row.id,expectedFingerprint:changed.rowFingerprint,priceAdjustment:18,sku:'ABC-NEW',active:false});
 await pg.query('INSERT INTO merch_inventory_moves(product_id,variant_id,quantity) VALUES($1,$2,3)',['shirt',a.row.id]);
 const retired=await apply('merchVariant.delete',archive);assert.equal(retired.row.active,false);assert.equal(await count(),1);
 const historical=(await reconcileVariant(pg,await key('merchVariant.save',create),actor));assert.equal(historical.superseded,true);assert.equal(historical.row.active,true);
 assert.equal((await apply('merchVariant.save',d(9))).reason,'variant_label_reserved'); // retired label not reusable
 const movement=(await pg.query('SELECT product_id,variant_id,quantity FROM merch_inventory_moves')).rows[0];assert.equal(movement.product_id,'shirt');assert.equal(String(movement.variant_id),a.row.id);assert.equal(movement.quantity,3);
 await pg.query('INSERT INTO merch_inventory_moves(product_id,variant_id,quantity) VALUES($1,$2,1)',['other',a.row.id]);
 assert.equal((await apply('merchVariant.save',d(10,{id:a.row.id,expectedFingerprint:retired.rowFingerprint,sku:'ABC-NEW',priceAdjustment:18}))).reason,'variant_history_inconsistent');
 const next=d(11,{label:'Second size'});await pg.exec("ALTER TABLE audit_log ADD CONSTRAINT deny_variant CHECK(action<>'ops.merch.variant.guard') NOT VALID");await assert.rejects(()=>apply('merchVariant.save',next));assert.equal(await count(),1);await pg.exec('ALTER TABLE audit_log DROP CONSTRAINT deny_variant');
 const nextKey=await key('merchVariant.save',next);await assert.rejects(()=>reconcileVariant(pg,nextKey,actor),/variant_not_recorded_retry_same_key/);
 let lost=true;const client={query:async(sql,args=[])=>{const r=await pg.query(sql,args);if(sql==='COMMIT'&&lost){lost=false;throw Error('fixture lost response')}return r}};
 await assert.rejects(()=>apply('merchVariant.save',next,client));assert.equal((await reconcileVariant(pg,nextKey,actor)).result,'recorded');assert.equal(await count(),2);
 const current={token:'fixture',email:actor},live=p=>({fetch:async()=>Response.json({ok:true,email:actor,scope:'crew_admin',perms:[p]})}),dep={openPool:()=>({query:pg.query.bind(pg),end:async()=>{}})};
 const req=(view='merchVariantSnapshot')=>new Request('https://urbangangtour.co.ke/api/admin/ops?view='+view+'&id='+a.row.id);
 assert.equal((await retainedVariant(req(),current,live('ops_merch'),{},{},dep)).status,200);
 assert.equal((await retainedVariant(req(),current,live('ops_payments'),{},{},dep)).status,403);
 assert.equal((await retainedVariant(req(),null,live('ops_merch'),{},{},dep)).status,401);
 assert.equal(await retainedVariant(req('merch'),current,live('ops_merch'),{},{},dep),null);
 console.log('Synthetic variant identity, paid-label protection, CAS and retry fixture passed');
}finally{await pg.close()}
