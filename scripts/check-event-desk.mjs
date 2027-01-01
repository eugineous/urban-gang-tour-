import assert from 'node:assert/strict';
import {ticketingDeskRequest,ticketingSnapshotRequest,ticketingSnapshot,ticketingDeskScreen} from '../event-desk/gateway.mjs';

const origin='https://urbangangtour.co.ke',owner='owner@example.test';
const session={version:2,email:owner,token:'mock-owner-token'};
const req=(path,method='GET',requestOrigin=origin,mark='1')=>new Request(origin+path,{method,headers:{Origin:requestOrigin,'X-UGT-Ticketing':mark}});
const page=req('/admin/ticketing'),snapshot=req('/admin/ticketing/snapshot','POST');
assert(ticketingDeskRequest(page,session,owner));
assert(!ticketingDeskRequest(page,null,owner));
assert(!ticketingDeskRequest(page,{version:1,email:owner,token:'old'},owner));
assert(!ticketingDeskRequest(page,{version:2,email:'staff@example.test',token:'staff'},owner));
assert(!ticketingDeskRequest(page,{version:2,email:owner},owner));
assert(!ticketingDeskRequest(req('/admin/ticketing?legacy=1'),session,owner));
assert(!ticketingDeskRequest(req('/admin/ticketing','POST'),session,owner));
assert(!ticketingDeskRequest(req('/admin/ticketing/snapshot'),session,owner));
assert(ticketingSnapshotRequest(snapshot));
assert(!ticketingSnapshotRequest(page));

const mock=new Map([
 ['/api/admin/data?view=orders',Response.json({ok:true,rows:[{id:'example',items:[{id:'ticket:event-one:0',qty:4}],status:'paid',pay_method:'paystack',total:5000,last_reconciled_at:'2027-01-01T10:00:00Z',name:'PRIVATE_ORDER'},{id:'pending',items:[{id:'ticket:event-one:0',qty:1}],status:'pending',pay_method:'paystack',total:100,last_reconciled_at:null},{id:'held',items:[{id:'ticket:event-one:0',qty:1}],status:'paid',pay_method:'paystack',total:150,last_reconciled_at:null,ticket_fulfillment_status:'refund_review'}]})],
 ['/api/admin/data?view=today',Response.json({ok:true,today:{day:'2027-01-01',paidOrders:2,revenue:5150,pendingOrders:1,ticketsIssued:4,complimentaryTickets:1}})],
 ['/api/admin/ops?view=tourEvents',Response.json({ok:true,rows:[
   {id:'event-one',name:'<script>test event</script>',kind:'ticketed',status:'published',event_date:'2027-01-12',venue:'Hall',city:'Nairobi',image:'/assets/poster.png',description:'PRIVATE_DESCRIPTION',tiers:'[{"name":"Standard","price":"1250.50","capacity":100}]'},
   {id:'partner-two',name:'Partner event',kind:'partner',status:'announced',image:'https://external.example/restricted.jpg?secret=PRIVATE_URL',tiers:[]},
   {id:'invalid-tier',name:'Review tier',kind:'ticketed',status:'draft',image:'https://evil.example/x.jpg',tiers:[{name:'Broken',price:'not price'}]},
   {id:'bad-poster',name:'Poster prevents traversal',kind:'past',status:'completed',image:'/assets/%2e%2e%2fapi/hidden.png'},
 ]})],
 ['/api/admin/ops?view=eventOps',Response.json({ok:true,rows:[{id:2,name:'Event production',school:'School',status:'confirmed',checklist_total:'5',checklist_done:'3',private:'PRIVATE_CREW'},{id:3,name:'Bad data',status:'planned',checklist_total:2,checklist_done:4} ]})],
 ['/api/admin/data?view=stats',Response.json({rows:[{new_bookings:'7',revenue:99999,users:3,private:'PRIVATE_EMAIL'}]})],
 ['/api/admin/ops?view=ticketStats',Response.json({rows:[{event_id:'event-one',tier_name:'Standard',count:'4',code:'PRIVATE_QR_CODE'},{event_id:'marketplace-unmatched',tier_name:'Other',count:2}]})],
]);
let calls=[];
const live={fetch:async request=>{
 const u=new URL(request.url);calls.push(u.pathname+u.search);
 assert.equal(request.method,'GET');assert.equal(request.headers.get('cookie'),'ugt_admin=mock-owner-token');
 assert.equal(u.origin,origin);assert(mock.has(u.pathname+u.search));
 return mock.get(u.pathname+u.search).clone();
}};
for(const caller of [null,{version:1,email:owner,token:'staff'},{version:2,email:'other@example.test',token:'other'},{...session,token:''}]){
 const no=await ticketingSnapshot(snapshot,caller,owner,live,{},{});assert.equal(no.status,401);
}
for(const wrong of [req('/admin/ticketing/snapshot','POST','https://evil.example'),req('/admin/ticketing/snapshot','POST',origin,'0'),req('/admin/ticketing/snapshot'),req('/admin/ticketing','POST')]){
 const no=await ticketingSnapshot(wrong,session,owner,live,{},{});assert.equal(no.status,403);
}
assert.equal(calls.length,0);
const res=await ticketingSnapshot(snapshot,session,owner,live,{},{});
assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'private, no-store');
const data=await res.json();
assert.equal(calls.length,6);assert.equal(new Set(calls).size,6);assert.equal(data.sales.orders.groups.tickets.paidOrderValueKes,5150);assert.equal(data.sales.orders.groups.tickets.refundReviewOrders,1);assert.equal(data.sales.orders.groups.tickets.reconciliationCheckedOrders,1);assert.equal(data.sales.orders.groups.tickets.reconciliationFieldRows,3);assert.equal(data.sales.today.ticketRecordsIssued,4);
assert.equal(data.catalogue.state,'ready');
const [event,partner,broken,badPoster]=data.catalogue.rows;
assert.deepEqual(event.tiers.rows[0],{name:'Standard',priceCents:125050,capacity:100});
assert.equal(event.poster.path,'/assets/poster.png');
assert.equal(event.day,'2027-01-12');
assert.equal(partner.poster.state,'catalogue');assert.equal(partner.poster.path,null);
assert.equal(broken.tiers.partial,true);assert.equal(broken.tiers.rows[0].priceCents,null);
assert.equal(badPoster.poster.path,null);
assert.equal(data.production.activeInView,2);assert.equal(data.production.rows[0].checklist.done,3);assert.equal(data.production.rows[1].checklist,null);
assert.deepEqual(data.bookings,{state:'ready',count:7});assert.equal(data.tickets.rows[0].count,4);
assert(!JSON.stringify(data).includes('PRIVATE_'));assert(!JSON.stringify(data).includes('99999'));assert(!JSON.stringify(data).includes('mock-owner-token'));
const outage={fetch:async request=>{
 const u=new URL(request.url);
 if(u.searchParams.get('view')==='tourEvents')return Response.json({error:'database-private-quota'}, {status:402});
 if(u.searchParams.get('view')==='eventOps')throw Error('PRIVATE_DB_URL');
 if(u.searchParams.get('view')==='stats')return Response.json({rows:[{new_bookings:0}]});
 return Response.json({rows:[],error:'PRIVATE_DETAIL'},{status:500});
}};
const partial=await(await ticketingSnapshot(snapshot,session,owner,outage,{},{})).json();
assert.deepEqual(partial.catalogue,{state:'quota'});
assert.deepEqual(partial.production,{state:'unavailable'});
assert.deepEqual(partial.bookings,{state:'ready',count:0});
assert.deepEqual(partial.tickets,{state:'unavailable'});assert.deepEqual(partial.sales.orders,{state:'unavailable'});assert.deepEqual(partial.sales.today,{state:'unavailable'});
assert(!JSON.stringify(partial).includes('PRIVATE'));
const invalid={fetch:async request=>{
 const view=new URL(request.url).searchParams.get('view');
 if(view==='tourEvents')return Response.json({ok:true,rows:[{name:'invalid missing id'},{id:'valid',name:'real',tiers:[]}]});
 if(view==='eventOps')return Response.json({ok:true,rows:Array.from({length:500},(_,i)=>({id:i+1,name:'Mock',status:'planned'}))});
 if(view==='stats')return Response.json({rows:[{new_bookings:null}]});
 return Response.json({ok:false,rows:[]});
}};
const invalidData=await(await ticketingSnapshot(snapshot,session,owner,invalid,{},{})).json();
assert.equal(invalidData.catalogue.state,'partial');assert.equal(invalidData.catalogue.rows.length,1);
assert.equal(invalidData.production.state,'partial');assert.equal(invalidData.production.activeInView,500);
assert.deepEqual(invalidData.bookings,{state:'unavailable'});assert.deepEqual(invalidData.tickets,{state:'unavailable'});
const html=ticketingDeskScreen();
assert.equal(html.status,200);assert.equal(html.headers.get('Cache-Control'),'private, no-store');
assert(html.headers.get('Content-Security-Policy').includes("img-src 'self' blob:"));
assert(html.headers.get('Content-Security-Policy').includes("frame-ancestors 'none'"));
const markup=await html.text();
for(const title of ['Event &amp; Ticket Operations','Event catalogue','Production readiness','Recent ticket records','Poster &amp; ticket references','Paystack remains','Local image previews are not uploaded or saved','no real ticket is generated','/admin?tab=Bookings','/admin?tab=Events','/admin?tab=Event%20Operations','/admin?tab=Orders','/admin/gate','/admin/email-delivery','/admin?tab=Payments','/admin?tab=Payouts','/admin/affiliates'])assert(markup.includes(title),title);
assert(markup.includes('Issuance held · refund review'));assert(markup.includes('Active stock reservation totals are not exposed'));assert(markup.includes('role="tablist"'));assert(markup.includes('Needs attention'));assert(markup.includes('desk-source-status'));assert(markup.includes('position:sticky'));assert(markup.includes('data-desk-panel="catalogue" hidden'));assert(!markup.includes('HTTP 500'));assert(!markup.includes('HTTP 402'));
const script=markup.match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)?.[1];assert(script);new Function(script);
assert(script.includes('textContent'));assert(!script.includes('innerHTML'));assert(script.includes('URL.createObjectURL'));assert(script.includes("fetch('/admin/ticketing/snapshot'"));assert(!script.includes('window.open'));
console.log('Pass: owner-only routing, same-origin snapshot read, existing module URLs, sanitised real event/tier/readiness data, partial/quota states, no fake figures, local-only design references, and client script syntax.');
