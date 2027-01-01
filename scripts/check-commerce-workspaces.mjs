import assert from 'node:assert/strict';
import vm from 'node:vm';
import {salesSummaryRequest,salesSummary,salesWorkspaceFragment,salesWorkspaceCSS,salesWorkspaceScript} from '../commerce-workspaces/dashboard.mjs';

const origin='https://urbangangtour.co.ke',owner='fixture-owner@example.test',session={version:2,email:owner,token:'private-fixture-token'};
const req=(workspace='events',method='POST',requestOrigin=origin,mark='1')=>new Request(origin+'/api/control-room/sales-summary?workspace='+workspace,{method,headers:{Origin:requestOrigin,'X-UGT-Sales-Summary':mark}});
let serial=0;
const ticket=(qty=1)=>({id:'ticket:example:0',qty,name:'PRIVATE_TICKET_HOLDER'});
const product=(qty=1)=>({id:'merch-example',qty,printableName:'PRIVATE_PRINT_NAME'});
const digital=()=>({id:'digital:magazine',qty:1});
const order=(items,status,total,extra={})=>({id:'PRIVATE_ORDER_'+serial++,items,status,total,pay_method:'card',name:'PRIVATE_CUSTOMER',email:'PRIVATE_EMAIL',phone:'PRIVATE_PHONE',paystack_ref:'PRIVATE_PAYSTACK_REF',...extra});
const orders=[
 order([ticket(2)],'paid',1200),
 order(JSON.stringify([ticket(3)]),'fulfilled','1800',{source:'marketplace',commission_amount:300,organizer_amount:1500}),
 order([ticket(1)],'pending',900),
 order([ticket(1)],'initiated',900),
 order([ticket(1)],'failed',900),
 order([ticket(1)],'declined',900),
 order([ticket(1)],'timed_out',900),
 order([ticket(1)],'unknown',900),
 order([ticket(1)],'reconciling',900),
 order([ticket(2)],'refunded',1200),
 order([ticket(2)],'partially_refunded',1200),
 order([ticket(4)],'paid',0,{pay_method:'comp'}),
 order([ticket(1)],'paid',300,{ticket_fulfillment_status:'refund_review',pay_method:'mpesa'}),
 order([product(2)],'paid',1000),
 order([product(3)],'fulfilled',1200),
 order([product(1)],'pending',500),
 order([product(1)],'failed',500),
 order([product(1)],'reconciling',500),
 order([product(1)],'partially_refunded',500),
 order([product(1)],'refunded',500),
 order([product(1)],'fulfilled',0), // true recorded zero value, not fabricated
 order([product(),ticket()],'paid',400),
 order([digital()],'paid',200),
];
const today={ok:true,today:{day:'2026-12-31',paidOrders:9,revenue:5500,pendingOrders:4,ticketsIssued:7,complimentaryTickets:4,partial:false,private:'PRIVATE_TODAY'}};
const fulfillments=[
 {order_id:'PRIVATE_FUL_1',status:'new',order_status:'paid',customer_email:'PRIVATE_CUSTOMER_EMAIL'},
 {order_id:'PRIVATE_FUL_2',status:'in_production',order_status:'paid'},
 {order_id:'PRIVATE_FUL_3',status:'picking',order_status:'paid'},
 {order_id:'PRIVATE_FUL_4',status:'dispatch_ready',order_status:'fulfilled'},
 {order_id:'PRIVATE_FUL_5',status:'dispatched',order_status:'fulfilled'},
 {order_id:'PRIVATE_FUL_6',status:'delivered',order_status:'fulfilled'},
 {order_id:'PRIVATE_FUL_7',status:'collected',order_status:'paid'},
 {order_id:'PRIVATE_FUL_8',status:'cancelled',order_status:'paid'}
];
const merch={ok:true,fulfillments,products:[{id:'product1',active:true},{id:'product2',active:false},{id:'product3',active:true}],suppliers:[{email:'PRIVATE_SUPPLIER'}]};
let reads=[];
const fetchLive=(fixtures={})=>({fetch:async request=>{
 const u=new URL(request.url),view=u.searchParams.get('view');reads.push(view);
 assert.equal(u.origin,origin);assert.equal(request.method,'GET');assert.equal(request.headers.get('cookie'),'ugt_admin=private-fixture-token');
 const defaults={orders:{ok:true,rows:orders},today,merch};
 const fixture=Object.hasOwn(fixtures,view)?fixtures[view]:defaults[view];
 if(fixture instanceof Error)throw fixture;
 if(fixture instanceof Response)return fixture.clone();
 assert(fixture);return Response.json(fixture);
}});
assert(salesSummaryRequest(req()));assert(!salesSummaryRequest(new Request(origin+'/admin')));
for(const c of [null,{...session,email:'other@example.test'},{...session,version:1},{...session,token:''}]){
 const r=await salesSummary(req(),c,owner,fetchLive(),{},{});assert.equal(r.status,401);
}
for(const q of [req('other'),req('events','GET'),req('events','POST','https://evil.example'),req('events','POST',origin,'0'),req('events&workspace=commerce'),req('events&url=bad')]){
 const r=await salesSummary(q,session,owner,fetchLive(),{},{});assert.equal(r.status,403);
}
assert.equal(reads.length,0);
async function run(kind,fixtures={}){
 reads=[];const r=await salesSummary(req(kind),session,owner,fetchLive(fixtures),{},{});assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store');const d=await r.json();assert(!JSON.stringify(d).includes('PRIVATE_'));assert(!JSON.stringify(d).includes('private-fixture-token'));return d;
}
let events=await run('events');assert.deepEqual(new Set(reads),new Set(['orders','today']));
assert.equal(events.orders.state,'ready');assert.equal(events.orders.rowsReviewed,orders.length);assert.equal(events.orders.mixedOrdersExcluded,1);assert.equal(events.orders.digitalOrdersExcluded,1);assert.equal(events.orders.unclassifiedOrders,0);
assert(!events.orders.groups.merch);assert(!('merch' in events));const eg=events.orders.groups.tickets;
assert.deepEqual([eg.paidOrders,eg.paidOrderValueKes,eg.paidUnits,eg.pendingOrders,eg.failedOrders,eg.reviewOrders,eg.fullyRefundedOrders,eg.partiallyRefundedOrders,eg.refundReviewOrders,eg.complimentaryOrders,eg.complimentaryUnits],[3,3300,6,2,3,2,1,1,1,1,4]);
assert.equal(events.orders.groups.ownedTickets.paidOrderValueKes,1500);assert.equal(events.orders.groups.marketplaceTickets.paidOrderValueKes,1800);
assert.equal(events.today.companyPaidOrderValueKes,5500);assert.equal(events.today.ticketRecordsIssued,7);
let commerce=await run('commerce');assert.deepEqual(new Set(reads),new Set(['orders','today','merch']));
assert.deepEqual(Object.keys(commerce.orders.groups),['merch']);const cg=commerce.orders.groups.merch;
assert.deepEqual([cg.paidOrders,cg.paidOrderValueKes,cg.paidUnits,cg.pendingOrders,cg.failedOrders,cg.reviewOrders,cg.fullyRefundedOrders,cg.partiallyRefundedOrders],[3,2200,6,1,1,1,1,1]);
assert.equal(cg.paidOrdersWithoutValue,0);
assert.equal(commerce.merch.activeFulfillments,5);assert.equal(commerce.merch.completedFulfillments,2);assert.equal(commerce.merch.counts.cancelled,1);assert.equal(commerce.merch.counts.packed,0);assert.equal(commerce.merch.activeProducts,2);
const invalidRows=[
 order([ticket()],'paid',500,{pay_method:null}),
 order([ticket()],'paid',null),
 order([{id:'ticket:missing-index',qty:1}],'paid',10),
 order([product()],'paid',30,{source:'marketplace'}),
 order([ticket()],'unknown',70,{marketplace_event_id:'foreign'}),
 order([product()],'made_up_status',90),
];
const duplicate=order([ticket()],'paid',111);invalidRows.push(duplicate,{...duplicate,total:1234});
events=await run('events',{orders:{ok:true,rows:invalidRows},today:{ok:true,today:{...today.today,ticketsIssued:null}}});
assert.equal(events.orders.state,'partial');assert.equal(events.orders.unclassifiedOrders,6);
assert.equal(events.orders.groups.tickets.paymentMethodUnverified,1);assert.equal(events.orders.groups.tickets.paidOrdersWithoutValue,1);assert.equal(events.orders.groups.tickets.paidOrderValueKes,0);
assert.equal(events.today.state,'partial');assert.equal(events.today.ticketRecordsIssued,null);assert.equal(events.today.complimentaryTicketRecords,null);
commerce=await run('commerce',{merch:{...merch,fulfillments:[{...fulfillments[0],status:'unknown'},fulfillments[1],{...fulfillments[1]},...fulfillments.slice(2)]}});
assert.equal(commerce.merch.state,'partial');assert.equal(commerce.merch.invalidFulfillment,3);assert.equal(commerce.merch.activeFulfillments,3);
events=await run('events',{orders:{ok:true,rows:Array.from({length:500},()=>order([ticket()],'pending',100))}});
assert.equal(events.orders.state,'partial');assert.equal(events.orders.limitReached,true);assert.equal(events.orders.groups.tickets.pendingOrders,500);
commerce=await run('commerce',{merch:{...merch,fulfillments:Array.from({length:300},(_,i)=>({order_id:'PRIVATE_FUL_'+i,order_status:'paid',status:'new'}))}});
assert.equal(commerce.merch.state,'partial');assert.equal(commerce.merch.fulfillmentLimitReached,true);assert.equal(commerce.merch.counts.new,300);
commerce=await run('commerce',{orders:{ok:true,rows:[]},today:{ok:true,today:{day:'2026-12-31',paidOrders:0,revenue:0,pendingOrders:0,ticketsIssued:0,complimentaryTickets:0}},merch:{ok:true,products:[],fulfillments:[]}});
assert.equal(commerce.orders.state,'ready');assert.equal(commerce.orders.groups.merch.paidOrders,0);assert.equal(commerce.merch.state,'ready');assert.equal(commerce.merch.activeFulfillments,0);assert.equal(commerce.today.companyPaidOrderValueKes,0);
commerce=await run('commerce',{orders:Response.json({error:'PRIVATE_DB; transfer quota exceeded'},{status:500}),today:Response.json({error:'PRIVATE_DB'},{status:402}),merch:Response.json({error:'PRIVATE_THROTTLE'},{status:429})});
assert.deepEqual(commerce.orders,{state:'quota'});assert.deepEqual(commerce.today,{state:'quota'});assert.deepEqual(commerce.merch,{state:'busy'});
events=await run('events',{orders:new Error('PRIVATE_POSTGRES_ADDRESS'),today:{ok:true,today:{day:'2026-12-31',paidOrders:'invalid',revenue:0,pendingOrders:0}}});assert.deepEqual(events.orders,{state:'unavailable'});assert.deepEqual(events.today,{state:'unavailable'});
events=await run('events',{orders:{ok:false,rows:[]}});assert.deepEqual(events.orders,{state:'unavailable'});
assert.equal(salesWorkspaceFragment('finance'),'');
const htmlE=salesWorkspaceFragment('events'),htmlC=salesWorkspaceFragment('commerce');
for(const h of [htmlE,htmlC]){assert(h.includes('Paid order value'));assert(h.includes('Failed payments'));assert(h.includes('Fully refunded orders'));assert(h.includes('Paystack merchant account'));assert(h.includes('Refund amounts and net profit cannot be verified'));assert(!h.includes('HTTP 500'));assert(!h.includes('iframe'))}
assert(htmlE.includes('/admin?tab=Orders'));assert(htmlE.includes('Marketplace order value'));assert(htmlC.includes('/admin?tab=Merch%20Desk'));assert(htmlC.includes('Fulfillment stages'));assert(salesWorkspaceCSS.includes('@media(max-width:340px)'));assert(salesWorkspaceCSS.includes('minmax(0,1fr)'));assert(salesWorkspaceCSS.includes('overflow-wrap:anywhere'));
new Function(salesWorkspaceScript);assert(!salesWorkspaceScript.includes('innerHTML'));

function mockDOM(html,kind){
 const allCards=[...html.matchAll(/data-us-key="([^"]+)"/g)].map(([,k])=>{const strong={textContent:'Checking…'},small={textContent:'Checking…'};return [k,{dataset:{},strong,small,querySelector:s=>s==='strong'?strong:small}]});
 const cards=new Map(allCards),stages=[...html.matchAll(/data-us-stage="([^"]+)"/g)].map(([,stage])=>({dataset:{usStage:stage},textContent:'—'}));
 const els=new Map(['ugt-sales-state','ugt-sales-warning','ugt-sales-refresh','ugt-sales-provider-state','ugt-sales-fulfillment-scope'].map(id=>[id,{textContent:'',hidden:false,disabled:false}]));
 const root={dataset:{usWorkspace:kind},querySelector:s=>cards.get(s.match(/data-us-key="([^"]+)"/)?.[1]),querySelectorAll:s=>s==='.card'?allCards.map(x=>x[1]):s==='[data-us-stage]'?stages:[]};
 const document={getElementById:id=>id==='ugt-sales-root'?root:els.get(id)};
 return {cards,stages,els,document};
}
async function ui(kind,ledger,provider){
 const dom=mockDOM(salesWorkspaceFragment(kind),kind);const requested=[];
 const mockedFetch=async(url,options)=>{
  requested.push(url);assert.equal(options.method,'POST');assert.equal(options.cache,'no-store');
  return {ok:true,json:async()=>url.includes('sales-summary')?ledger:provider};
 };
 vm.runInNewContext(salesWorkspaceScript,{document:dom.document,fetch:mockedFetch,Intl,Number,String,Date,Math,Error,encodeURIComponent});
 await new Promise(resolve=>setImmediate(resolve));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(requested.length,kind==='events'?1:2);assert.equal(dom.els.get('ugt-sales-refresh').disabled,false);
 return dom;
}
const readyProvider={period:{year:2026,completeCalendarPeriod:false},transactions:{state:'ready',transactionVolumeKES:'12345.67'},settlements:{state:'ready',effectiveAmountKES:'100.12'}};
let d=await ui('events',await run('events'),readyProvider);
assert.equal(d.cards.get('paidValue').strong.textContent,'KSh 3,300');assert.equal(d.cards.get('paidUnits').strong.textContent,'6');
assert(!d.cards.has('providerVolume'));assert(!d.cards.has('providerPayout'));assert(salesWorkspaceFragment('events').includes('/admin/ticketing'));
assert.equal(d.cards.get('marketplaceValue').strong.textContent,'KSh 1,800');
d=await ui('commerce',await run('commerce',{orders:{ok:true,rows:[order([product()],'paid',null)]},merch:{ok:true,fulfillments:[{...fulfillments[0],status:'unknown'}],products:[]}}),{transactions:{state:'quota'},settlements:{state:'partial',effectiveAmountKES:'100.00'}});
assert.equal(d.cards.get('paidValue').strong.textContent,'Not verified');assert.equal(d.cards.get('failed').strong.textContent,'Not verified');
assert.equal(d.cards.get('providerVolume').strong.textContent,'Quota blocked');assert.equal(d.cards.get('providerPayout').strong.textContent,'Incomplete');assert.equal(d.stages.find(e=>e.dataset.usStage==='new').textContent,'—');
d=await ui('commerce',await run('commerce',{orders:Response.json({}, {status:500}),today:Response.json({}, {status:500}),merch:Response.json({}, {status:500})}),readyProvider);
assert.equal(d.cards.get('paidValue').strong.textContent,'Unavailable');assert.equal(d.cards.get('activeProducts').strong.textContent,'Unavailable');assert.equal(d.cards.get('providerVolume').strong.textContent,'KSh 12,345.67');
d=await ui('commerce',await run('commerce',{orders:{ok:true,rows:[]},merch:{ok:true,fulfillments:[],products:[]}}),readyProvider);
assert.equal(d.cards.get('paidValue').strong.textContent,'KSh 0');assert.equal(d.cards.get('paidOrders').strong.textContent,'0');
console.log('Pass: 401/403 before sources, direct GET-only authorized reads, exact pure ticket/merch KES values and status counts, marketplace vs non-marketplace, mixed/digital/invalid handling, no PII, quota and bounded partial records, true zero vs incomplete zero, DOM-client rendering & provider separation, responsive 320px breakpoint, preserved module links.');
