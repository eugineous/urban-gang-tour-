// Runs against disposable PostgreSQL WASM, never any production connection.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const src=await readFile(new URL('../app/api/admin/ops/route.ts',import.meta.url),'utf8');
assert.match(src,/"product\.restore": "products"/);
const block=src.split('case "product.restore": {')[1].split('case "product.delete": {')[0].replace(/\}\s*$/, '');
const db=new PGlite();await db.waitReady;
await db.exec(`CREATE TABLE products(id text primary key,name text,price int,description text,active boolean,updated_at timestamptz);
INSERT INTO products VALUES('p','Latest title',2450,'Latest contents',false,'2026-12-31 15:00:00.123456+00'),('cb-hoodie','Retired',100,'Archived',false,'2026-12-31 15:00:00.123456+00');`);
const get=async id=>(await db.query('SELECT *,updated_at::text AS revision FROM products WHERE id=$1',[id])).rows[0];
const queries=[],audits=[],notifications=[];
const run=new Function('d','bad','q','opsAudit','after','pingIndexNow','NextResponse','isRetiredColorBlastProduct','return (async()=>{'+block+'})()');
const call=d=>run(d,(error,status=400)=>({error,status}),async(sql,args)=>{queries.push([sql,args]);return (await db.query(sql,args)).rows},async(...args)=>audits.push(args),fn=>fn(),paths=>notifications.push(paths),{json:data=>data},id=>id==='cb-hoodie');
const before=await get('p');
for(const [data,reason] of [[{id:'p'},'invalid_product_revision'],[{id:'p',expectedRevision:before.revision,name:'Stale name'},'unexpected_product_field'],[{id:'cb-hoodie',expectedRevision:before.revision},'product_collection_retired']]){
 const result=await call(data);assert.equal(result.error,reason);assert.equal(queries.length,0);
}
await db.query("UPDATE products SET name='Concurrent edit',price=3000,updated_at='2026-12-31 15:00:00.123457+00' WHERE id='p'");
const changed=await get('p');assert.notEqual(changed.revision,before.revision);
assert.equal((await call({id:'p',expectedRevision:before.revision})).status,409);
assert.equal(audits.length,0);assert.equal(notifications.length,0);assert.equal((await get('p')).active,false);
const result=await call({id:'p',expectedRevision:changed.revision});assert.equal(result.ok,true);assert.equal(result.row.id,'p');assert.equal(result.row.active,true);assert.ok(result.row.revision);
const after=await get('p');assert.equal(after.name,'Concurrent edit');assert.equal(after.price,3000);assert.equal(after.description,'Latest contents');assert.equal(after.active,true);
assert.equal((await call({id:'p',expectedRevision:after.revision})).status,409);assert.equal(audits.length,1);assert.equal(notifications.length,1);assert.equal((await get('cb-hoodie')).active,false);
await db.close();console.log('PASS actual product restore SQL preserves concurrent catalogue fields, exact microsecond revision, rejects stale/active/retired and extraneous fields; audit/index mock only.');

