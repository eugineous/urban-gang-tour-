import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {resolve} from 'node:path';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const root=resolve(process.argv[2]||'.');
const pg=new PGlite();await pg.waitReady;
await pg.exec(`CREATE TABLE orders(id text primary key,user_id int,status text,total int,items jsonb,email text,phone text,name text,mpesa_receipt text,ticket_fulfillment_status text);
CREATE TABLE mpesa_checkout_attempts(order_id text unique,state text);
CREATE TABLE tickets(order_id text,voided_at timestamptz);
CREATE TABLE payment_effect_outbox(order_id text,effect text,status text);
CREATE TABLE email_delivery_outbox(order_id text,status text,delivery text,created_at timestamptz);
`);
const id='ORD-TIME'+'A'.repeat(24),weak='ORD-WEAK01',missing='ORD-TIME'+'B'.repeat(24);
await pg.query("INSERT INTO orders VALUES ($1,7,'pending',1500,'[{\"id\":\"ticket:event:0\",\"qty\":2}]','PRIVATE','PRIVATE','PRIVATE','RECEIPT',NULL),($2,7,'pending',900,'[]',NULL,NULL,NULL,NULL,NULL)",[id,weak]);
await pg.query("INSERT INTO mpesa_checkout_attempts VALUES ($1,'unknown')",[id]);
const calls=[];let fail=false,admin=false,permitted=false,buyer=null;
const q=async(sql,params=[])=>{calls.push({sql,params});if(fail)throw Object.assign(Error('PRIVATE_CONNECTION_ERROR'),{code:'08006'});return (await pg.query(sql,params)).rows;};
const hasDb=()=>true, verifyAdminSession=async()=>admin,hasPerm=()=>permitted,validatedCurrentBuyer=async()=>buyer,ensureCustomerAccountSchema=async()=>{};
async function moduleFile(path,bindings,exports){
 let input=await readFile(resolve(root,path),'utf8');
 input=input.replace(/^import\s+.*?;\s*$/gm,'').replaceAll("await import('@/lib/server/db')","fixtureDb").replace(/\bexport\s+(?=(?:async\s+)?(?:function|const|type)\b)/g,'');
 const js=stripTypeScriptTypes(input,{mode:'transform'});
 return new Function(...Object.keys(bindings),js+'\nreturn {'+exports.join(',')+'};')(...Object.values(bindings));
}
let accessibleReceiptOrder,orderDeliveryStatus,GET;
if(process.env.UGT_COMPILED_PLAN){
 const p=JSON.parse(await readFile(process.env.UGT_COMPILED_PLAN,'utf8'));
 const make=(body,bindings,name)=>new Function(...Object.keys(bindings),body+'\nreturn '+name+';')(...Object.values(bindings));
 accessibleReceiptOrder=make(p.replacements[1].new,{g:/^ORD-[A-Z0-9-]{4,40}$/,h:/^ORD-[A-Z0-9]*[A-F0-9]{24}$/,d:{q,hasDb},e:{$3:validatedCurrentBuyer,Ns:ensureCustomerAccountSchema},f:{XD:verifyAdminSession,z9:hasPerm}},'i');
 orderDeliveryStatus=make(p.replacements[2].new,{d:{q},e:{Uj:s=>['paid','fulfilled'].includes(s)}},'f');
 GET=make(p.replacements[3].new,{d:{NextResponse:{json:(body,init)=>Response.json(body,init)}},e:{if:()=>true,Nr:()=>'',ol:100000},f:{R:orderDeliveryStatus},g:{z:accessibleReceiptOrder},j:/^ORD-[A-Z0-9-]{4,40}$/,k:{'Cache-Control':'no-store'},c2:()=>({q,hasDb})},'l');
}else{
({accessibleReceiptOrder}=await moduleFile('lib/server/receipt-access.ts',{q,hasDb,verifyAdminSession,hasPerm,validatedCurrentBuyer,ensureCustomerAccountSchema},['accessibleReceiptOrder']));
({orderDeliveryStatus}=await moduleFile('lib/server/payment-confidence.ts',{q,isConfirmedPayment:s=>['paid','fulfilled'].includes(s)},['orderDeliveryStatus']));
({GET}=await moduleFile('app/api/orders/status/route.ts',{fixtureDb:{q,hasDb},accessibleReceiptOrder,orderDeliveryStatus,rateLimit:()=>true,clientIp:()=>'',PUBLIC_READ_NETWORK_LIMIT:100000,NextResponse:{json:(body,init)=>Response.json(body,init)}},['GET']));

}
async function poll(ref=id){
 calls.length=0;
 const r=await GET(new Request('http://localhost/api/orders/status?id='+ref));const body=await r.json();
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert(!JSON.stringify(body).includes('PRIVATE'));
 assert(calls.every(c=>/^SELECT\b/i.test(c.sql.trim())));
 return {status:r.status,body,statements:calls.length};
}
let n=0;
for(let i=0;i<5;i++){const r=await poll();assert.equal(r.status,200);assert.equal(r.body.status,'pending');assert.equal(r.body.attemptState,'unknown');assert.equal(r.body.receipt,'');assert.equal(r.body.delivery,undefined);assert.equal(r.statements,1);n+=r.statements;}
await pg.query("UPDATE orders SET status='paid' WHERE id=$1",[id]);
await pg.query("INSERT INTO tickets VALUES ($1,NULL),($1,NULL),($1,now())",[id]);
await pg.query("INSERT INTO payment_effect_outbox VALUES ($1,'tickets','complete')",[id]);
await pg.query("INSERT INTO email_delivery_outbox VALUES ($1,'queued','payment',now()-interval '1 minute'),($1,'accepted','payment',now()),($1,'failed','other',now()+interval '1 minute')",[id]);
let r=await poll();assert.deepEqual(r.body.delivery,{tickets:'ready',email:'accepted'});assert.equal(r.body.receipt,'RECEIPT');assert.equal(r.statements,1);n+=r.statements;
assert.equal(n,6);
await pg.query('INSERT INTO tickets VALUES ($1,NULL)',[id]);r=await poll();assert.equal(r.body.delivery.tickets,'review');assert.equal(r.statements,1);
await pg.query("UPDATE orders SET ticket_fulfillment_status='refund_review' WHERE id=$1",[id]);r=await poll();assert.equal(r.body.delivery.tickets,'review');
assert.equal((await poll(missing)).status,404);assert.equal(calls.length,1);
assert.equal((await poll(weak)).status,404);assert.equal(calls.length,0);
admin=true;permitted=false;assert.equal((await poll(weak)).status,404);assert.equal(calls.length,0);
buyer={id:8};assert.equal((await poll(weak)).status,404);assert.equal(calls.length,1);assert.deepEqual(calls[0].params,[weak,8]);
buyer={};assert.equal((await poll(weak)).status,404);assert.equal(calls.length,0);
buyer={id:7};assert.equal((await poll(weak)).status,200);assert.equal(calls.length,1);
buyer=null;permitted=true;assert.equal((await poll(weak)).status,200);assert.equal(calls.length,1);
fail=true;r=await poll();assert.equal(r.status,500);assert.equal(r.statements,1);fail=false;
await pg.exec('DROP TABLE email_delivery_outbox');r=await poll();assert.equal(r.status,200);assert.equal(r.body.delivery.email,'unknown');assert.equal(r.body.delivery.tickets,'review');assert.equal(r.statements,6);
console.log(JSON.stringify({fivePendingPlusPaidSQL:n,tenThousandBuyerModel:n*10000,checks:'confirmed; missing/denied/legacy failure/partial and surplus/unknown read-only'}));
await pg.close();
