// Synthetic PostgreSQL-compatible fixture. Never opens a hosted database.
import assert from 'node:assert/strict';
import {parseStock,recordStock} from '../lib/server/merch-stock-record.ts';
import {retainedStock} from '../merch-stock-ops/retained.mjs';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const pg=new PGlite(),actor='owner@fixture.invalid';
const key=n=>'12345678-1234-4123-8123-'+String(n).padStart(12,'0');
const expected=(count=0,balance=0,tracked=false)=>({tracked,madeToOrder:false,active:true,reorderPoint:null,count,balance,variant:null});
const input=(n,extra={})=>({requestId:key(n),productId:'fixture',variantId:null,moveType:'received',quantity:10,reorderPoint:null,note:'Fixture note',reference:'Fixture reference',expected:expected(),...extra});
const apply=(d,client=pg,who=actor)=>recordStock(client,parseStock(d),who);
const count=async()=>Number((await pg.query('SELECT count(*) n FROM merch_inventory_moves')).rows[0].n);
try{
 await pg.exec(`
 CREATE TABLE products(id text primary key,inventory_tracked boolean not null,made_to_order boolean not null,active boolean not null,reorder_point int,updated_at timestamptz default now());
 CREATE TABLE merch_variants(id bigserial primary key,product_id text references products(id),active boolean);
 CREATE TABLE merch_inventory_moves(id bigserial primary key,product_id text references products(id),variant_id bigint references merch_variants(id),quantity int not null,move_type text not null,note text,reference text);
 CREATE TABLE audit_log(id bigserial primary key,actor text,action text,detail jsonb);
 INSERT INTO products VALUES('fixture',false,false,true,null,now()),('other',false,false,true,null,now());
 INSERT INTO merch_variants(product_id,active) VALUES('other',true);
 `);
 assert.throws(()=>parseStock(input(1,{quantity:0})),/invalid_stock_number/);
 assert.throws(()=>parseStock(input(1,{variantId:1})),/invalid_stock_snapshot/);
 const initial=await apply(input(1));assert.equal(initial.stockOperationVersion,1);assert.equal(initial.row.quantity,10);
 const replay=await apply(input(1));assert.equal(replay.replayed,true);assert.equal(String(replay.row.id),String(initial.row.id));
 await assert.rejects(()=>apply(input(1,{quantity:11})),/stock_operation_conflict/);
 await assert.rejects(()=>apply(input(1),pg,'other@fixture.invalid'),/stock_operation_conflict/);
 await assert.rejects(()=>apply(input(2)),/stock_changed_review_required/);
 await assert.rejects(()=>apply(input(2,{expected:expected(1,10,true),moveType:'event_sale',quantity:11})),/insufficient_inventory/);
 const sale=input(2,{expected:expected(1,10,true),moveType:'event_sale',quantity:7});
 const paid=await apply(sale);assert.equal(paid.row.quantity,-7);
 await assert.rejects(()=>apply(input(3,{expected:expected(1,10,true),moveType:'damage',quantity:5})),/stock_changed_review_required/);
 await assert.rejects(()=>apply(input(3,{expected:{...expected(2,3,true),variant:{active:true,count:0,balance:0}},variantId:1})),/variant_product_mismatch/);
 await pg.exec("ALTER TABLE audit_log ADD CONSTRAINT fixture_reject CHECK(action<>'ops.merch.inventory.record') NOT VALID");
 const add=input(3,{expected:expected(2,3,true),quantity:2});
 await assert.rejects(()=>apply(add));assert.equal(await count(),2);
 await pg.exec('ALTER TABLE audit_log DROP CONSTRAINT fixture_reject');
 let lost=true;const client={query:async(sql,args=[])=>{const r=await pg.query(sql,args);if(sql==='COMMIT'&&lost){lost=false;throw Error('fixture lost acknowledgement')}return r}};
 await assert.rejects(()=>apply(add,client));assert.equal((await apply(add)).replayed,true);assert.equal(await count(),3);
 const env={},ctx={},current={token:'fixture',email:actor},request=(kind,data)=>new Request('https://urbangangtour.co.ke/api/admin/ops',{method:'POST',headers:{origin:'https://urbangangtour.co.ke'},body:JSON.stringify({kind,data})});
 const live=scope=>({fetch:async()=>Response.json({ok:true,email:actor,scope:'crew_admin',perms:[scope]})});
 const unrelated=await retainedStock(request('other.action',{}),current,live('ops_merch'),env,ctx);assert.equal((await unrelated.forward.json()).kind,'other.action');
 const forbidden=await retainedStock(request('merchInventory.record',add),current,live('ops_payments'),env,ctx);assert.equal(forbidden.status,403);
 const authorized=await retainedStock(request('merchInventory.record',add),current,live('ops_merch'),env,ctx,{openPool:()=>({connect:async()=>({query:pg.query.bind(pg),release(){}}),end:async()=>{}})});assert.equal(authorized.status,200);assert.equal((await authorized.json()).replayed,true);
 console.log('Isolated manual stock SQL and role fixture passed');
}finally{await pg.close()}
