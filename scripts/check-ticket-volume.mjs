// Isolated integrity fixture, not a database benchmark or provider load test.
// Run on Node 24: node scripts/check-ticket-volume.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {performance} from 'node:perf_hooks';

const source=globalThis.__volumeSource||Object.fromEntries([
 'lib/server/tickets.ts','lib/server/paystack-tickets.ts','lib/server/ticket-inventory.ts','lib/server/event-lifecycle.ts',
 'lib/server/microcache.ts','lib/server/payment-status.ts','lib/server/payment-confidence.ts','lib/server/receipt-access.ts',
 'lib/server/ratelimit.ts','lib/server/json-body.ts','lib/server/ticket-entitlement.ts','lib/shared/gate-events.ts',
 'app/api/orders/status/route.ts','app/api/tickets/verify/route.ts'
].map(p=>[p,readFileSync(new URL('../'+p,import.meta.url),'utf8')]));
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const stub=s=>url(s);
function mod(path,imports={}){
 let s=stripTypeScriptTypes(source[path],{mode:'transform'});
 for(const [old,next] of Object.entries(imports))s=s.replaceAll("'"+old+"'",JSON.stringify(next)).replaceAll('"'+old+'"',JSON.stringify(next));
 return url(s);
}
const key='__ugtVolumeFixture';
const originalNow=Date.now,realLog=console.log,originalSecret=process.env.SESSION_SECRET;
let clock=originalNow(),state;
Date.now=()=>clock;process.env.SESSION_SECRET='synthetic-ugt-volume-test-only';
const ref=s=>stub(s.replaceAll('FIXTURE','globalThis.'+key));
const dbUrl=ref("export const db=()=>FIXTURE.db(),q=(s,p)=>FIXTURE.q(s,p),qSchema=s=>FIXTURE.schema(s),hasDb=()=>true");
const noAttempt=stub("export const ensureMpesaAttemptSchema=async()=>{},ensurePaystackAttemptSchema=async()=>{}");
const lifecycle=mod('lib/server/event-lifecycle.ts'),inventory=mod('lib/server/ticket-inventory.ts',{'./db':dbUrl,'./mpesa-attempts':noAttempt,'./paystack-attempts':noAttempt,'./event-lifecycle':lifecycle});
const paystack=mod('lib/server/paystack-tickets.ts',{'./db':dbUrl,'./ticket-inventory':inventory,'./paystack-attempts':noAttempt});
const catalog=ref("export const getTicketedEvents=async()=>[FIXTURE.event],getTicketTiers=async()=>({[FIXTURE.event.id]:{name:FIXTURE.event.name,tiers:FIXTURE.event.tiers}})");
const ticketUrl=mod('lib/server/tickets.ts',{'./db':dbUrl,'./microcache':mod('lib/server/microcache.ts'),'./event-lifecycle':lifecycle,'./catalog':catalog,'./marketplace':stub("export const getMarketplaceEventById=async()=>null"),'./paystack-marketplace-tickets':stub("export const marketplacePurchase=()=>null")});
const session=stub("export const verifyAdminSession=async r=>!!r.headers.get('x-fixture-scanner'),hasPerm=(r,p)=>p==='gate_scanner'&&!!r.headers.get('x-fixture-scanner'),signedAdminSessionId=r=>r.headers.get('x-fixture-scanner'),adminActor=r=>r.headers.get('x-fixture-scanner')");
const next=ref("export class NextResponse extends Response {static json(v,o={}){return Response.json(v,o)}};export const after=()=>{FIXTURE.after++}");
const rates=mod('lib/server/ratelimit.ts'),paymentStatus=mod('lib/server/payment-status.ts');
const delivery=mod('lib/server/payment-confidence.ts',{'./db':dbUrl,'./payment-status':paymentStatus});
const access=mod('lib/server/receipt-access.ts',{'./db':dbUrl,'./session':session,'./customer-account':stub("export const validatedCurrentBuyer=async()=>null,ensureCustomerAccountSchema=async()=>{}")});
const poll=mod('app/api/orders/status/route.ts',{'next/server':next,'@/lib/server/ratelimit':rates,'@/lib/server/payment-confidence':delivery,'@/lib/server/receipt-access':access,'@/lib/server/db':dbUrl});
const gate=mod('app/api/tickets/verify/route.ts',{'next/server':next,'@/lib/shared/gate-events':mod('lib/shared/gate-events.ts'),'@/lib/server/session':session,'@/lib/server/origin':stub("export const requireOrigin=r=>r.headers.get('Origin')==='https://urbangangtour.co.ke'"),'@/lib/server/ratelimit':rates,'@/lib/server/tickets':ticketUrl,'@/lib/server/db':dbUrl,'@/lib/server/notify':stub("export const notifyTicketScan=async()=>{throw Error('No actual notifications permitted')}"),'@/lib/server/json-body':mod('lib/server/json-body.ts'),'@/lib/server/ticket-entitlement':mod('lib/server/ticket-entitlement.ts')});
const {claimPaystackTicket,settleOwnedPaystackTicket}=await import(paystack);
const {ensureTickets,codeAuthentic,signedTicketBlob,verifyTicketBlob}=await import(ticketUrl);
const {GET}=await import(poll),{POST}=await import(gate);

function fixture(capacity,label){
 const orders=new Map(),attempts=new Map(),holds=new Map(),tickets=new Map(),byOrder=new Map(),sold=new Set(),reserved=new Set(),effects=new Map(),locks=new Map(),counts={};
 const event={id:'event_'+label,slug:'fixture-'+label,name:'Synthetic event',kind:'ticketed',status:'published',event_date:'2099-01-01',venue:'Fixture venue',tiers:[{name:'Regular',price:500,capacity}],sales_start_at:null,sales_end_at:null,date:'2099-01-01',time:'10:00',city:'Fixture',accent:'#fff'};
 const model={event,orders,attempts,holds,tickets,byOrder,sold,reserved,effects,counts,after:0,phase:'init',maxCommitted:0};
 const row=rows=>({rows});
 const count=()=>{counts[model.phase]=(counts[model.phase]||0)+1};
 async function acquire(k,releases){
  const prev=locks.get(k)||Promise.resolve();let unlock;
  const next=prev.then(()=>new Promise(resolve=>{unlock=resolve}));
  locks.set(k,next);await prev;await Promise.resolve();assert.equal(typeof unlock,'function');
  releases.push(()=>{unlock();if(locks.get(k)===next)locks.delete(k)});
 }
 const finish=rels=>{for(const release of rels.splice(0).reverse())release()};
 function checkCapacity(){model.maxCommitted=Math.max(model.maxCommitted,sold.size+reserved.size);assert(sold.size+reserved.size<=capacity,'capacity oversold')}
 const lookup=code=>{const t=tickets.get(code);if(!t)return [];const o=orders.get(t.order_id);return [{...t,order_status:o?.status,pay_method:o?.pay_method,ticket_refund_policy:o?.ticket_refund_policy,ticket_fulfillment_status:o?.ticket_fulfillment_status}]};
 function run(sql,p=[]){
  count();
  if(/^(CREATE|ALTER) /i.test(sql.trim()))return row([]);
  if(sql.startsWith("SELECT to_jsonb(o)->'paystack_ticket'"))return row(orders.has(p[0])?[{paystack_ticket:orders.get(p[0]).paystack_ticket}]:[]);
  if(sql.startsWith('SELECT id,slug,name,kind,status,event_date'))return row(p[0]===event.id?[{...event}]:[]);
  if(sql.startsWith('SELECT * FROM orders WHERE id='))return row(orders.has(p[0])?[{...orders.get(p[0])}]:[]);
  if(sql.startsWith('SELECT * FROM paystack_checkout_attempts')){const a=attempts.get(p[0]);return row(a&&a.state==='prepared'&&a.scopeHash===p[1]&&a.tokenHash===p[2]&&a.requestHash===p[3]?[{...a}]:[])}
  if(sql.includes('AS sold')&&sql.includes('AS reserved'))return row([{sold:String(sold.size),reserved:String(reserved.size-(reserved.has(p[3])?1:0))}]);
  if(sql.startsWith('SELECT * FROM ticket_reservations')){const h=holds.get(p[0]);return row(h&&(!sql.includes("status='held'")||h.status==='held')?[{...h}]:[])}
  if(sql.startsWith('INSERT INTO ticket_reservations')){assert(!holds.has(p[4]));holds.set(p[4],{id:p[0],event_id:p[1],tier_index:p[2],qty:p[3],status:'held'});if(!sold.has(p[4]))reserved.add(p[4]);checkCapacity();return row([])}
  if(sql.startsWith("UPDATE ticket_reservations SET status='held'")){const h=holds.get(p[0]);assert(h);h.status='held';if(!sold.has(p[0]))reserved.add(p[0]);checkCapacity();return row([])}
  if(sql.startsWith("UPDATE ticket_reservations SET status='released'")){const h=holds.get(p[0]);if(h)h.status='released';reserved.delete(p[0]);return row([])}
  if(sql.startsWith("UPDATE paystack_checkout_attempts SET state='initiating'")){const a=[...attempts.values()].find(x=>x.id===p[0]);assert(a?.state==='prepared');a.state='initiating';return row([])}
  if(sql.startsWith("UPDATE orders SET status='paid'")){const o=orders.get(p[0]);assert(o&&!o.ticket_payment_received_at);o.status='paid';o.ticket_fulfillment_status=p[1];o.ticket_payment_received_at=new Date(clock).toISOString();reserved.delete(p[0]);if(p[1]==='reserved')sold.add(p[0]);checkCapacity();return row([{...o}])}
  if(sql.startsWith('INSERT INTO payment_effect_outbox')){if(!effects.has(p[0]))effects.set(p[0],['reservation','inventory','tickets','receipt'].map(effect=>({effect,status:'queued'})));return row([])}
  if(sql.startsWith('SELECT status FROM orders')){const o=orders.get(p[0]);return row(o&&o.ticket_fulfillment_status!=='refund_review'?[{status:o.status}]:[])}
  if(sql.startsWith('SELECT * FROM tickets WHERE order_id='))return row((byOrder.get(p[0])||[]).map(x=>({...x})));
  if(sql.includes('INSERT INTO tickets')){const [code,order_id,event_id,tier_name,holder,position,of_count,marketplace_event_id]=p;assert(!tickets.has(code));const rows=byOrder.get(order_id)||[];assert(!rows.some(x=>x.position===position));const t={code,order_id,event_id,tier_name,holder,position,of_count,marketplace_event_id,used_at:null,voided_at:null,created_at:new Date(clock).toISOString()};rows.push(t);byOrder.set(order_id,rows);tickets.set(code,t);return row([{...t}])}
  if(sql.startsWith('SELECT t.*, COALESCE(o.status'))return row(lookup(p[0]));
  if(sql.startsWith('SELECT state FROM mpesa_checkout_attempts'))return row([]);
  if(sql.startsWith('SELECT effect,status FROM payment_effect_outbox'))return row(effects.get(p[0])||[]);
  if(sql.startsWith('SELECT COUNT(*)::int AS count FROM tickets'))return row([{count:(byOrder.get(p[0])||[]).filter(x=>!x.voided_at).length}]);
  if(sql.startsWith('SELECT status FROM email_delivery_outbox'))return row([{status:'accepted'}]);
  if(sql.startsWith('SELECT 1 FROM tour_events WHERE id='))return row((p[0]===event.id&&['published','ongoing','sold_out','sales_paused','rescheduled'].includes(event.status)||p[0]==='other-open')?[{}]:[]);
  if(sql.startsWith('UPDATE tickets SET used_at')){const t=tickets.get(p[0]),o=t&&orders.get(t.order_id);if(!t||t.used_at||t.voided_at||!o||!['paid','fulfilled'].includes(o.status)&&!(o.status==='partially_refunded'&&o.ticket_refund_policy==='allocated')||t.event_id!==event.id||!['published','ongoing','sold_out','sales_paused','rescheduled'].includes(event.status)||p[1]&&p[1]!==event.id||sql.includes('ticket_fulfillment_status')&&o.ticket_fulfillment_status==='refund_review')return row([]);t.used_at=new Date(clock).toISOString();return row([{...t}])}
  if(sql.includes('INSERT INTO audit_log'))return row([]);
  throw Error('Unmodelled SQL: '+sql.slice(0,130));
 }
 model.q=async(s,p)=>run(s,p).rows;
 model.schema=async(s)=>{for(const line of s.split(';').filter(x=>x.trim()))run(line)};
 model.db=()=>({query:async(s,p)=>run(s,p),connect:async()=>{const rels=[];return {query:async(s,p=[])=>{
    if(s==='BEGIN'||s.startsWith('SET LOCAL')){count();return row([])}
    if(s==='COMMIT'||s==='ROLLBACK'){count();finish(rels);return row([])}
    if(s.includes('pg_advisory_xact_lock')){count();await acquire(p[0],rels);return row([])}
    if(s.includes('FROM tour_events')&&s.includes('FOR UPDATE'))await acquire('event:'+p[0],rels);
    return run(s,p);
   },release:()=>finish(rels)}},end:async()=>{}});
 model.make=(i)=>{const id='ORD-'+label+String(i).padStart(24,'0'),purchase={eventId:event.id,tier:0,qty:1,tierName:'Regular',unit:500,name:event.name+' - Regular'},identity={scopeHash:'scope-'+id,tokenHash:'token-'+id,requestHash:'request-'+id};const o={id,name:'Synthetic buyer',email:'fixture@example.invalid',status:'pending',pay_method:'card',paystack_ref:id,total:500,created_at:new Date(clock).toISOString(),paystack_ticket:purchase,items:[{id:'ticket:'+event.id+':0',qty:1,unit:500,name:purchase.name}]};orders.set(id,o);attempts.set(id,{id:'attempt-'+id,state:'prepared',...identity});return {id,purchase,identity}};
 return model;
}
const phase=(s,p,work)=>{s.phase=p;return work()};
const scanReq=(s,code,scanner,eventId=s.event.id)=>new Request('https://urbangangtour.co.ke/api/tickets/verify',{method:'POST',headers:{'Origin':'https://urbangangtour.co.ke','Content-Type':'application/json','x-fixture-scanner':'scanner-'+scanner,'cf-connecting-ip':'192.0.2.1'},body:JSON.stringify({code,eventId,eventKind:'tour'})});
const pollReq=(id)=>new Request('https://urbangangtour.co.ke/api/orders/status?id='+id,{headers:{'cf-connecting-ip':'192.0.2.1','cookie':'ugt_did=fixture'+id}});
const settle=(b,amount=500)=>settleOwnedPaystackTicket({orderId:b.id,reference:b.id,amountKes:amount});
async function run(capacity,label){
 const s=fixture(capacity,label);state=s;globalThis[key]=s;const buyers=Array.from({length:capacity+1},(_,i)=>s.make(i+1)),t0=performance.now();
 // Ten minute arrival distribution, batches of 50 buyers to keep concurrency bounded.
 for(let minute=0;minute<10;minute++){
  clock+=60001;
  const batch=buyers.slice(minute*capacity/10,(minute+1)*capacity/10);
  for(let i=0;i<batch.length;i+=50){
   const group=batch.slice(i,i+50);
   await phase(s,'claim',()=>Promise.all(group.map(async b=>{const result=await claimPaystackTicket(b.identity,b.id,b.purchase);assert(result)})));
   // Duplicate claims return no second send permission.
   await phase(s,'claimReplay',()=>Promise.all(group.map(async b=>assert.equal(await claimPaystackTicket(b.identity,b.id,b.purchase),null))));
   // Five pending status checks while a payment is still awaiting confirmation.
   await phase(s,'pendingPoll',()=>Promise.all(group.flatMap(b=>Array.from({length:5},async()=>{const r=await GET(pollReq(b.id));assert.equal(r.status,200);assert.equal((await r.json()).status,'pending');assert.equal(r.headers.get('Cache-Control'),'no-store')}))));
   const payments=await phase(s,'settle',()=>Promise.all(group.map(async b=>{const r=await settle(b);assert(r.handled&&r.order?.status==='paid');return r.order})));
   await phase(s,'settleReplay',()=>Promise.all(group.map(async b=>{const r=await settle(b);assert(r.handled&&!r.order)})));
   const minted=await phase(s,'mintAndReplay',()=>Promise.all(payments.map(async o=>{const [first,replay]=await Promise.all([ensureTickets(o),ensureTickets(o)]);assert.equal(first.length,1);assert.equal(replay[0].code,first[0].code);assert(codeAuthentic(first[0].code));assert.equal(verifyTicketBlob(signedTicketBlob(first[0]))?.c,first[0].code);return first[0]})));
   await phase(s,'paidPoll',()=>Promise.all(group.map(async b=>{const r=await GET(pollReq(b.id));assert.equal(r.status,200);assert.equal((await r.json()).delivery.tickets,'ready')})));
   await phase(s,'gateUniqueAndRepeat',()=>Promise.all(minted.map(async (ticket,j)=>{const scanner=(i+j)%20;const a=await Promise.all([POST(scanReq(s,ticket.code,scanner)),POST(scanReq(s,ticket.code,scanner))]);assert(a.every(r=>r.status===200));assert(a.every(r=>r.headers.get('Cache-Control')==='private, no-store'));const v=await Promise.all(a.map(r=>r.json()));assert.deepEqual(v.map(x=>x.result).sort(),['used','valid']);})));
  }
 }
 assert.equal(s.tickets.size,capacity);assert.equal(s.sold.size,capacity);assert.equal(s.reserved.size,0);assert.equal(s.after,capacity);assert.equal(s.maxCommitted,capacity);
 // A late unreserved payment at capacity becomes refund review, and cannot mint.
 const extra=buyers.at(-1);
 await phase(s,'negative',async()=>{await assert.rejects(claimPaystackTicket(extra.identity,extra.id,extra.purchase),/sold_out/i);const mismatch=await settle(extra,499);assert(mismatch.handled&&!mismatch.order);assert.equal(s.orders.get(extra.id).status,'pending');const late=await settle(extra);assert(late.handled&&!late.order);const o=s.orders.get(extra.id);assert.equal(o.status,'paid');assert.equal(o.ticket_fulfillment_status,'refund_review');assert.deepEqual(await ensureTickets(o),[]);});
 assert.equal(s.tickets.size,capacity);
 return {capacity,elapsedMs:Math.round(performance.now()-t0),ticketCodes:s.tickets.size,acceptedScans:s.after,duplicateScans:capacity,deliveryReady:capacity,refundReview:1,maxCommitted:s.maxCommitted,modelSql:Object.fromEntries(Object.entries(s.counts)),modelTotalSql:Object.values(s.counts).reduce((a,b)=>a+b,0)};
}
async function diagnostics(){
 const s=fixture(10,'DIAG');globalThis[key]=s;clock+=60001;
 // Seed a paid two-ticket order and mint with actual code; partial-refund
 // allocation is fixture state, not a simulation of the real refund transaction.
 const partial=s.make(1),o=s.orders.get(partial.id);o.status='paid';o.total=1000;o.items[0].qty=2;
 const [voidTicket,retained]=await ensureTickets(o);o.status='partially_refunded';o.ticket_refund_policy='allocated';s.tickets.get(voidTicket.code).voided_at=new Date(clock).toISOString();
 let r=await POST(scanReq(s,voidTicket.code,0));assert.equal((await r.json()).reason,'ticket_voided');
 r=await POST(scanReq(s,retained.code,0,'other-open'));assert.equal((await r.json()).reason,'wrong_event');assert.equal(s.tickets.get(retained.code).used_at,null);
 r=await POST(scanReq(s,retained.code,0));assert.equal((await r.json()).result,'valid');
 const cancelled=s.make(2),co=s.orders.get(cancelled.id);co.status='paid';const [unused]=await ensureTickets(co);
 s.event.status='cancelled';r=await POST(scanReq(s,unused.code,0));assert.equal((await r.json()).reason,'event_not_open');assert.equal(s.tickets.get(unused.code).used_at,null);s.event.status='published';
 const bad='TKT-'+('A'.repeat(22))+'-'+('A'.repeat(12));assert(!codeAuthentic(bad));r=await POST(scanReq(s,bad,0));assert.equal((await r.json()).reason,'bad_code');
 r=await POST(new Request('https://urbangangtour.co.ke/api/tickets/verify',{method:'POST',body:'{}'}));assert.equal(r.status,401);
 // Diagnose current integrity gaps without making the bug a required invariant:
 // paid review markers must not admit a pre-existing ticket; surplus existing
 // tickets must not be falsely labelled exact fulfillment.
 co.ticket_fulfillment_status='refund_review';r=await POST(scanReq(s,unused.code,0));const reviewGate=(await r.json()).result;
 const surplus=s.make(3),so=s.orders.get(surplus.id);so.status='paid';so.items[0].qty=2;await ensureTickets(so);so.items[0].qty=1;
 r=await GET(pollReq(so.id));const delivery=(await r.json()).delivery.tickets;
 let surplusReplayCount=null,surplusReplayBlocked=false;
 try{surplusReplayCount=(await ensureTickets(so)).length}catch(e){if(e?.message!=='ticket_entitlement_mismatch')throw e;surplusReplayBlocked=true}
 return {partialRefundAllocation:'void denied; retained admitted',cancelled:'denied without mutation',wrongEvent:'denied without mutation',forged:'denied',unauthorized:'denied',reviewGateObserved:reviewGate,surplusDeliveryObserved:delivery,surplusReplayCount,surplusReplayBlocked};
}
try{
 console.log=()=>{};const reports=[await run(5000,'A'),await run(10000,'B')],observed=await diagnostics();console.log=realLog;realLog(JSON.stringify({scope:'in-process original application code + fake DB/Next transport; no real DB, provider, staff sessions or email',reports,diagnostics:observed},null,2));
}finally{console.log=realLog;Date.now=originalNow;if(originalSecret===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=originalSecret;delete globalThis[key]}
