// Owner-only metrics assembled from existing authenticated order and merch views.
// Never returns customer fields, order references, payment tokens, or raw database errors.
const ROOT='https://urbangangtour.co.ke',PATH='/api/control-room/sales-summary';
const HEADERS={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const reply=(data,status=200)=>Response.json(data,{status,headers:HEADERS});
const ownerOnly=(c,o)=>c?.version===2&&typeof o==='string'&&o.length>0&&c.email===o&&typeof c.token==='string'&&c.token.length>0;
const int=v=>Number.isSafeInteger(v)&&v>=0;
const quantity=v=>int(v)?v:typeof v==='string'&&/^\d+$/.test(v)&&int(Number(v))?Number(v):null;
const plus=(a,b)=>int(a)&&int(b)&&int(a+b)?a+b:null;
const statusSet=new Set(['created','initiated','pending','paid','declined','timed_out','unknown','reconciling','refunded','partially_refunded','failed','fulfilled']);
const paid=new Set(['paid','fulfilled']);
const pending=new Set(['created','initiated','pending']);
const ended=new Set(['declined','timed_out','failed']);
const review=new Set(['unknown','reconciling']);
const fulfillStates=['new','in_production','picking','packed','dispatch_ready','dispatched','delivered','collected','cancelled'];
const fulfillmentStatus=new Set(fulfillStates);
const activeFulfillment=new Set(['new','in_production','picking','packed','dispatch_ready','dispatched']);
const workspaceSet=new Set(['events','commerce']);
const fail=state=>({state:state||'unavailable'});

const makeGroup=()=>({
 rows:0,paidOrders:0,paidOrderValueKes:0,paidUnits:0,paidOrdersWithoutValue:0,
 pendingOrders:0,failedOrders:0,reviewOrders:0,fullyRefundedOrders:0,partiallyRefundedOrders:0,
 refundReviewOrders:0,complimentaryOrders:0,complimentaryUnits:0,paymentMethodUnverified:0,reconciliationCheckedOrders:0,reconciliationFieldRows:0,
});
const array=v=>{try{return Array.isArray(v)?v:typeof v==='string'?JSON.parse(v):null}catch{return null}};
function classification(r){
 const items=array(r?.items);
 if(!Array.isArray(items)||items.length<1||items.length>500)return null;
 const kinds=new Set();let units=0;
 for(const item of items){
  if(!item||typeof item.id!=='string'||!item.id.trim()||item.id.length>500||item.id!==item.id.trim())return null;
  const q=quantity(item.qty);
  if(q===null||q<1)return null;
  units=plus(units,q);if(units===null)return null;
  if(item.id.startsWith('ticket:')){
   if(!/^ticket:[^:]+:\d+$/.test(item.id))return null;
   kinds.add('ticket');
  }else if(item.id.startsWith('digital:')){
   if(item.id.length<9)return null;
   kinds.add('digital');
  }else kinds.add('merch'); // the existing catalogue uses product id for non-ticket, non-digital merchandise
 }
 let kind=kinds.size>1?'mixed':kinds.values().next().value;
 if(r.source==='marketplace'&&kind!=='ticket')return null;
 return {kind,units};
}
function addOrder(group,row,units){
 group.rows++;
 // A recorded reconciliation check proves only that a check was attempted, never that the bank matched it.
 if(Object.hasOwn(row,'last_reconciled_at')){const seen=row.last_reconciled_at;if(seen===null||(typeof seen==='string'&&Number.isFinite(Date.parse(seen)))){group.reconciliationFieldRows++;if(seen!==null)group.reconciliationCheckedOrders++;}}
 if(row.ticket_fulfillment_status==='refund_review')group.refundReviewOrders++;
 if(row.pay_method==='comp'){
  group.complimentaryOrders++;group.complimentaryUnits=plus(group.complimentaryUnits,units);return group.complimentaryUnits!==null;
 }
 if(paid.has(row.status)){
  if(!['card','mpesa','paystack','stripe'].includes(row.pay_method)){
   // Older paid rows without an explicit method may hide an attestation or
   // complimentary item. Count separately rather than claiming paid money.
   group.paymentMethodUnverified++;return true;
  }
  group.paidOrders++;group.paidUnits=plus(group.paidUnits,units);
  const value=quantity(row.total);
  if(value===null){group.paidOrdersWithoutValue++;return group.paidUnits!==null}
  group.paidOrderValueKes=plus(group.paidOrderValueKes,value);
  return group.paidOrderValueKes!==null&&group.paidUnits!==null;
 }
 if(pending.has(row.status))group.pendingOrders++;
 else if(ended.has(row.status))group.failedOrders++;
 else if(review.has(row.status))group.reviewOrders++;
 else if(row.status==='refunded')group.fullyRefundedOrders++;
 else if(row.status==='partially_refunded')group.partiallyRefundedOrders++;
 return true;
}
function orderEvidence(data){
 if(data?.ok!==true||!Array.isArray(data.rows))return fail();
 const rows=data.rows.slice(0,500);
 const groups={tickets:makeGroup(),ownedTickets:makeGroup(),marketplaceTickets:makeGroup(),merch:makeGroup()};
 let mixed=0,digital=0,unclassified=0;const idCounts=new Map();
 for(const r of rows)if(typeof r?.id==='string'&&r.id)idCounts.set(r.id,(idCounts.get(r.id)||0)+1);
 for(const r of rows){
  if(!r||typeof r.id!=='string'||!r.id||r.id.length>150||!statusSet.has(r.status)||idCounts.get(r.id)!==1){unclassified++;continue}
  const cls=classification(r);
  if(!cls){unclassified++;continue}
  if(cls.kind==='mixed'){mixed++;continue}
  if(cls.kind==='digital'){digital++;continue}
  if(cls.kind==='ticket'){
   const split=r.source==='marketplace'?'marketplaceTickets':'ownedTickets';
   // Legacy source is usually absent. Do not call it confirmed UGT-owned if
   // it has a marketplace id despite inconsistent source; isolate the row.
   if(r.source!=='marketplace'&&(r.marketplace_event_id||r.organizer_id)){unclassified++;continue}
   if(!addOrder(groups.tickets,r,cls.units)||!addOrder(groups[split],r,cls.units))return fail();
  }else if(!addOrder(groups.merch,r,cls.units))return fail();
 }
 const partial=data.rows.length>=500||unclassified>0||Object.values(groups).some(g=>g.paidOrdersWithoutValue>0||g.paymentMethodUnverified>0);
 return {state:partial?'partial':'ready',rowsReviewed:rows.length,upstreamLimit:500,limitReached:data.rows.length>=500,mixedOrdersExcluded:mixed,digitalOrdersExcluded:digital,unclassifiedOrders:unclassified,groups};
}
function todayEvidence(data){
 if(data?.ok!==true||typeof data.today?.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data.today.day))return fail();
 const t=data.today,count=quantity(t.paidOrders),total=quantity(t.revenue),pendingOrders=quantity(t.pendingOrders);
 if(count===null||total===null||pendingOrders===null)return fail();
 const issued=t.ticketsIssued===null||t.ticketsIssued===undefined?null:quantity(t.ticketsIssued);
 const comp=issued===null?null:quantity(t.complimentaryTickets);
 return {state:t.partial===true||issued===null||comp===null?'partial':'ready',day:t.day,companyPaidOrders:count,companyPaidOrderValueKes:total,companyPendingOrders:pendingOrders,ticketRecordsIssued:issued,complimentaryTicketRecords:comp};
}
function merchEvidence(data){
 if(data?.ok!==true||!Array.isArray(data.fulfillments)||!Array.isArray(data.products))return fail();
 const rows=data.fulfillments.slice(0,300),counts=Object.fromEntries(fulfillStates.map(s=>[s,0]));
 const idCounts=new Map();for(const f of rows)if(typeof f?.order_id==='string'&&f.order_id)idCounts.set(f.order_id,(idCounts.get(f.order_id)||0)+1);
 let invalidFulfillment=0,active=0,completed=0;
 for(const f of rows){
  if(!f||typeof f.order_id!=='string'||!f.order_id||f.order_id.length>150||idCounts.get(f.order_id)!==1||!paid.has(f.order_status)||!fulfillmentStatus.has(f.status)){invalidFulfillment++;continue}
  counts[f.status]++;
  if(activeFulfillment.has(f.status))active++;
  if(f.status==='delivered'||f.status==='collected')completed++;
 }
 let activeProducts=0,invalidProducts=0;
 const productSeen=new Set();
 for(const p of data.products.slice(0,2000)){
  const key=typeof p?.id==='string'&&p.id.length<=150?p.id:quantity(p?.id)!==null?String(quantity(p.id)):null;
  if(!key||productSeen.has(key)||typeof p.active!=='boolean'){invalidProducts++;continue}
  productSeen.add(key);if(p.active)activeProducts++;
 }
 const partial=data.fulfillments.length>=300||data.products.length>2000||invalidFulfillment>0||invalidProducts>0;
 return {state:partial?'partial':'ready',fulfillmentRowsReviewed:rows.length,fulfillmentLimit:300,fulfillmentLimitReached:data.fulfillments.length>=300,
 counts,activeFulfillments:active,completedFulfillments:completed,productsReviewed:data.products.slice(0,2000).length,activeProducts,invalidFulfillment,invalidProducts};
}
async function limitedJSON(r,max){
 try{
  const reader=r.body?.getReader();if(!reader)return null;
  const parts=[];let count=0;
  for(;;){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>max){try{await reader.cancel()}catch{}return null}parts.push(value)}
  const b=new Uint8Array(count);let offset=0;for(const p of parts){b.set(p,offset);offset+=p.length}
  return JSON.parse(new TextDecoder().decode(b));
 }catch{return null}
}
async function readSource(read,parse){
 try{
  const r=await read();
  if(!r.ok){
   if(r.status===402)return fail('quota');
   if(r.status===429)return fail('busy');
   if(r.status>=400&&r.status!==401&&r.status!==403){
    const data=await limitedJSON(r,16384);
    const details=[data?.error,data?.code,data?.message,data?.hint].filter(x=>typeof x==='string').join(' ');
    if(/provider_capacity|provider_quota|transfer_quota|compute_quota|HTTP(?:\s+status)?\s+402|(?:exceeded|reached).{0,50}(?:quota|allowance|usage limit)|(?:quota|usage limit).{0,50}(?:exceeded|reached|exhausted)/i.test(details))return fail('quota');
   }
   return fail();
  }
  return parse(await limitedJSON(r,4*1024*1024));
 }catch{return fail()}
}
export function salesSummaryRequest(req){return new URL(req.url).pathname.replace(/\/+$/,'')===PATH}
export async function salesSummary(req,current,owner,live,env,ctx){
 if(!ownerOnly(current,owner))return reply({error:'Owner access required.'},401);
 const u=new URL(req.url),workspace=u.searchParams.get('workspace');
 if(req.method!=='POST'||u.origin!==ROOT||!salesSummaryRequest(req)||req.headers.get('Origin')!==ROOT||req.headers.get('X-UGT-Sales-Summary')!=='1'||!(workspaceSet.has(workspace)||workspace==='overview')||u.searchParams.getAll('workspace').length!==1||[...u.searchParams.keys()].some(k=>k!=='workspace'))return reply({error:'Invalid request.'},403);
 const read=path=>()=>live.fetch(new Request(ROOT+path,{method:'GET',headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||'',Accept:'application/json'},signal:AbortSignal.timeout(12000)}),env,ctx);
 // The executive overview already reads the daily sales aggregate through
 // workspace/status. Fetch only the existing bounded fulfillment source here;
 // do not repeat the orders ledger or the daily order aggregate on one page.
 if(workspace==='overview'){
  const merch=await readSource(read('/api/admin/ops?view=merch'),merchEvidence);
  return reply({workspace,checkedAt:Date.now(),merch});
 }
 const [orders,today,merch]=await Promise.all([
  readSource(read('/api/admin/data?view=orders'),orderEvidence),
  readSource(read('/api/admin/data?view=today'),todayEvidence),
  workspace==='commerce'?readSource(read('/api/admin/ops?view=merch'),merchEvidence):Promise.resolve(null),
 ]);
 // Return workspace-specific order aggregates only. No identifiers leave the worker.
 if(orders.groups){
  if(workspace==='events')delete orders.groups.merch;
  else {delete orders.groups.tickets;delete orders.groups.ownedTickets;delete orders.groups.marketplaceTickets}
 }
 return reply({workspace,checkedAt:Date.now(),orders,today,...(merch?{merch}:{})});
}

// Compatible with the shared Control Room nonce CSS and JavaScript.
export const salesWorkspaceCSS=String.raw`
.ugt-sales{margin:0 0 18px;min-width:0}.ugt-sales [hidden]{display:none!important}.ugt-sales-fold{grid-column:1/-1;margin:9px 0;border:1px solid #e4dfe5;border-radius:12px;background:white;padding:0 12px 10px}.ugt-sales-fold summary{cursor:pointer;font-size:13px;font-weight:800;min-height:44px;align-content:center}.ugt-sales-fold .ugt-sales-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ugt-sales-foot a{color:#a50062;font-weight:800}.ugt-sales-head .primary{background:#c60073;color:white!important}.ugt-sales-head{display:flex;gap:14px;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap}.ugt-sales-head h2{font-size:clamp(18px,2vw,25px);letter-spacing:-.04em;line-height:1.2;margin:0 0 4px}.ugt-sales-head p{font-size:13px;color:var(--u-muted,#655e69);margin:0}.ugt-sales-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.ugt-sales-card{background:#fff;border:1px solid #e4dfe5;border-radius:15px;padding:15px;display:flex;flex-direction:column;gap:7px;min-height:115px;min-width:0}.ugt-sales-card .ugt-sales-label{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:#6e6572}.ugt-sales-card strong{font-size:clamp(17px,2.25vw,28px);letter-spacing:-.045em;line-height:1.2;color:#211c23;overflow-wrap:anywhere}.ugt-sales-card small{font-size:12px;color:var(--u-muted,#655e69);line-height:1.4}.ugt-sales-card[data-state=ready] strong{color:#196b48}.ugt-sales-card[data-state=partial] strong,.ugt-sales-card[data-state=quota] strong,.ugt-sales-card[data-state=busy] strong{color:#87531b}.ugt-sales-card[data-state=unavailable] strong{color:#9b2942}.ugt-sales-notice{border:1px solid #eddcba;background:#fff8e9;border-radius:12px;padding:12px 14px;color:#735019;margin:12px 0;line-height:1.5;font-size:13px}.ugt-sales-notice strong{display:block;color:#5f4011}.ugt-sales-detail{border:1px solid #e4dfe5;border-radius:15px;padding:15px;background:white;margin:14px 0;min-width:0}.ugt-sales-detail header{display:flex;justify-content:space-between;align-items:start;gap:8px;flex-wrap:wrap}.ugt-sales-detail h3{font-size:15px;letter-spacing:-.02em;margin:0}.ugt-sales-detail p{font-size:12px;color:var(--u-muted,#655e69);margin:3px 0 8px}.ugt-sales-detail .ugt-sales-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.ugt-sales-detail .ugt-sales-card{min-height:94px;background:#faf8fa}.ugt-sales-sub{font-size:12px;color:var(--u-muted,#655e69);margin:11px 0}.ugt-sales-stage-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.ugt-sales-stage{background:#f8f6f8;border:1px solid #e4dfe5;border-radius:9px;padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;min-width:0}.ugt-sales-stage strong{font-size:14px;overflow-wrap:anywhere}.ugt-sales-foot{margin:9px 0 0;font-size:12px;color:var(--u-muted,#655e69)}@media(max-width:1000px){.ugt-sales-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:650px){.ugt-sales-card{padding:12px;min-height:107px}.ugt-sales-detail{padding:12px}.ugt-sales-detail .ugt-sales-grid,.ugt-sales-stage-list{grid-template-columns:repeat(2,minmax(0,1fr))}.ugt-sales-head{align-items:stretch}.ugt-sales-head .ugt-button{min-height:44px}.ugt-sales-grid{gap:8px}.ugt-sales-card strong{font-size:20px}}@media(max-width:340px){.ugt-sales-grid,.ugt-sales-detail .ugt-sales-grid,.ugt-sales-stage-list{grid-template-columns:1fr}}
`;
const card=(key,label,note)=>'<article class="ugt-sales-card" data-us-key="'+key+'"><span class="ugt-sales-label">'+label+'</span><strong>Checking…</strong><small>'+note+'</small></article>';
const section=(title,description,cards,extra='')=>'<article class="ugt-sales-detail"><header><div><h3>'+title+'</h3><p>'+description+'</p></div>'+extra+'</header><div class="ugt-sales-grid">'+cards.join('')+'</div></article>';
const stages=fulfillStates.map(s=>'<div class="ugt-sales-stage"><span>'+s.replaceAll('_',' ')+'</span><strong data-us-stage="'+s+'">—</strong></div>').join('');
export function salesWorkspaceFragment(id){
 if(!workspaceSet.has(id))return '';
 const events=id==='events',area=events?'Ticket-only':'Merchandise-only';
 const headline=[
  card('paidValue','Paid order value',area+' paid or fulfilled orders only.'),
  card('paidOrders','Paid orders','Existing confirmed order status.'),
  card('paidUnits',events?'Paid ticket units':'Paid product units','Ordered units; not an issuance or delivery count.'),
  card('pending','Pending orders','Created, initiated and pending records.'),
  card('failed','Failed payments','Declined, timed out and failed orders.'),
  card('review','Payment review','Unknown and reconciling orders.'),
  card('refunded','Fully refunded orders','Order status count, not refund amount.'),
  card('partialRefund','Partly refunded orders','Order status count, not refund amount.'),
 ];
 const eventDetail=section('Ticket controls by source','Owned vs marketplace ticket-only order values from the loaded order window. Marketplace gross can include organizers’ money.',[
  card('ownedValue','Non-marketplace order value','Paid ticket-only order value without marketplace marker.'),
  card('marketplaceValue','Marketplace order value','Gross customer order value, not UGT commission.'),
  card('refundReview','Ticket refund review','Orders explicitly tagged refund_review.'),
  card('complimentary','Complimentary orders','No-charge orders; excluded from paid metrics.'),
  card('complimentaryUnits','Complimentary units','Ordered no-charge ticket units.'),
  card('issuedToday','Ticket records issued today','Existing ticket record count on Nairobi day.'),
 ],'<a href="/admin?tab=Orders" class="ugt-button">Review tickets and refunds</a>');
 const commerceDetail=section('Fulfillment &amp; catalogue','Latest up to 300 paid / fulfilled order records with a non-ticket line. This is the existing operations queue, not carrier delivery confirmation.',[
  card('activeFulfillment','Active fulfillment','New, producing, picking, packed, dispatch-ready and dispatched.'),
  card('completedFulfillment','Recorded completed handoffs','Delivered or collected records.'),
  card('activeProducts','Active catalogue products','Existing product flags; no stock assumptions.'),
 ],'<a href="/admin?tab=Merch%20Desk" class="ugt-button">Manage fulfilment</a>')+
 '<article class="ugt-sales-detail"><h3>Fulfillment stages</h3><p id="ugt-sales-fulfillment-scope">Checking fulfillment records…</p><div class="ugt-sales-stage-list">'+stages+'</div></article>';
 const provider=section('Paystack merchant account · year to date','Provider-wide live merchant evidence only. NOT a ticket or merchandise classification, and not annual company revenue. Do not add payouts to transaction volume.',[
  card('providerVolume','KES merchant transaction volume','Current live merchant only.'),
  card('providerPayout','KES effective successful payouts','Provider-reported main account settlements.'),
 ],'<a href="/admin/paystack-report" class="ugt-button">Open Paystack evidence</a>');
 const today=section('Today’s website order ledger · Nairobi','Existing company-wide order aggregate, kept separate from the ticket and merchandise window.',[
  card('todayValue','Today’s paid order value','All website order categories, non-complimentary.'),
  card('todayCount','Today’s paid orders','Company-wide confirmed status.'),
  card('todayPending','Today’s pending orders','All website order categories.'),
 ]);
 const eventPriority=events?'<a class="ugt-button primary" href="/admin/ticketing">Open event operations desk →</a>':'';
 const eventExtras=events?'<details class="ugt-sales-fold"><summary>Ticket source breakdown &amp; today’s company orders</summary>'+eventDetail+today+'</details><p class="ugt-sales-foot">Paystack merchant account evidence is separate. <a href="/admin/paystack-report">Open merchant evidence →</a></p>':commerceDetail+today+provider+'<p id="ugt-sales-provider-state" class="ugt-sales-foot" role="status">Checking Paystack merchant evidence separately…</p>';
 return '<section id="ugt-sales-root" class="ugt-sales" data-us-workspace="'+id+'" aria-label="'+area+' sales summary"><div class="ugt-sales-head"><div><h2>'+area+' sales &amp; operations</h2><p id="ugt-sales-state" role="status" aria-live="polite">Checking existing order ledger…</p></div>'+eventPriority+'<button class="ugt-button" id="ugt-sales-refresh" type="button">Refresh sales status</button></div><div class="ugt-sales-grid">'+(events?headline.slice(0,4).join('')+'<details class="ugt-sales-fold"><summary>Payment exceptions and refund status</summary><div class="ugt-sales-grid">'+headline.slice(4).join('')+'</div></details>':headline.join(''))+'</div><div id="ugt-sales-warning" class="ugt-sales-notice" role="status" hidden></div><p class="ugt-sales-sub">Actual order records only; never Paystack merchant totals or the historical M-Pesa ledger. Mixed and digital orders are not allocated. Refund amounts and net profit cannot be verified by this summary.</p>'+eventExtras+'</section>';
}
export const salesWorkspaceScript=String.raw`
(()=>{'use strict';
 const root=document.getElementById('ugt-sales-root');if(!root)return;
 const $=id=>document.getElementById(id),workspace=root.dataset.usWorkspace;
 let busy=false;
 const available=d=>d?.state==='ready'||d?.state==='partial';
 const stateLabel=d=>d?.state==='quota'?'Quota blocked':d?.state==='busy'?'Retry shortly':d?.state==='partial'?'Incomplete':'Unavailable';
 const failure=d=>d?.state==='quota'?'Source quota prevented verification. Existing records unchanged.':d?.state==='busy'?'Source is busy. Retry later.':d?.reason==='live_merchant_not_configured'?'Enabled live merchant not configured.':d?.reason==='provider_kes_currency_not_reported'?'Provider did not report KES volume.':d?.state==='partial'?'Result is incomplete, no total claimed.':'Records could not be verified.';
 const fmt=v=>Number.isSafeInteger(v)&&v>=0?'KSh '+v.toLocaleString('en-KE'):null;
 const money=v=>typeof v==='string'&&/^\d+\.\d{2}$/.test(v)?'KSh '+v.replace(/\B(?=(\d{3})+\.)/g,','):null;
 function set(key,source,value,note){
  const el=root.querySelector('[data-us-key="'+key+'"]');if(!el)return;el.dataset.state=source?.state||'unavailable';
  const incompleteZero=source?.state==='partial'&&(value===0||/^KSh 0(?:\.00)?$/.test(String(value)));
  const show=available(source)&&value!==null&&value!==undefined&&!incompleteZero;
  el.querySelector('strong').textContent=show?String(value):available(source)?(incompleteZero?'Not verified':source.state==='partial'?'Incomplete':'Not reported'):stateLabel(source);
  el.querySelector('small').textContent=show?note:incompleteZero?'No matching records in incomplete view; zero is not established.':available(source)?(source.state==='partial'?'Result is incomplete; no validated amount.':'No validated value in this source.'):failure(source);
 }
 function render(data){
  const o=data.orders,t=data.today,g=o?.groups?.[workspace==='events'?'tickets':'merch'];
  const note=o?.state==='partial'?'Loaded valid classified records only; source incomplete.':'Latest classified order records returned.';
  const knownValue=g?.paidOrdersWithoutValue||g?.paymentMethodUnverified?note+' Some paid methods/values need review.':note;
  set('paidValue',o,fmt(g?.paidOrderValueKes),knownValue);set('paidOrders',o,g?.paidOrders,note);set('paidUnits',o,g?.paidUnits,note+' Units ordered, not issued or delivered.');
  set('pending',o,g?.pendingOrders,note+' Created, initiated and pending.');set('failed',o,g?.failedOrders,note+' Declined, timed out and failed.');
  set('review',o,g?.reviewOrders,note+' Unknown or reconciling.');set('refunded',o,g?.fullyRefundedOrders,note+' Status count; refund amount unavailable.');
  set('partialRefund',o,g?.partiallyRefundedOrders,note+' Status count; partial refund amount unavailable.');
  const meta=$('ugt-sales-state'),warning=$('ugt-sales-warning');
  if(available(o)){
   const classified=o.rowsReviewed-o.mixedOrdersExcluded-o.digitalOrdersExcluded-o.unclassifiedOrders;
   meta.textContent=o.rowsReviewed+' latest order records reviewed · '+classified+' classified as ticket-only or merchandise-only · '+(o.state==='partial'?'Incomplete source/window':'Complete returned window')+' · not a date-period total.';
   warning.hidden=!(o.state==='partial'||o.mixedOrdersExcluded||o.digitalOrdersExcluded||o.unclassifiedOrders);
   warning.textContent=(o.limitReached?'Latest '+o.upstreamLimit+' records only; older orders may not be included. ':'')+(o.mixedOrdersExcluded+' mixed, '+o.digitalOrdersExcluded+' digital, '+o.unclassifiedOrders+' unverifiable orders excluded from category totals.')+(o.state==='partial'?' Some payment data may require separate review.':'');
  }else {
   meta.textContent='Order ledger unavailable. Classified numbers cannot be verified.';
   warning.hidden=false;warning.textContent=failure(o)+' Paystack provider evidence is reported separately below.';
  }
  if(workspace==='events'){
   set('ownedValue',o,fmt(o?.groups?.ownedTickets?.paidOrderValueKes),note+' Non-marketplace marker; not independently reconciled revenue.');
   set('marketplaceValue',o,fmt(o?.groups?.marketplaceTickets?.paidOrderValueKes),note+' Gross order value; may include organizer share.');
   set('refundReview',o,g?.refundReviewOrders,note+' May overlap payment status.');
   set('complimentary',o,g?.complimentaryOrders,note+' Explicitly comp; excluded from paid.');
   set('complimentaryUnits',o,g?.complimentaryUnits,note+' No-charge order units.');
   set('issuedToday',t,t?.ticketRecordsIssued,'Records created '+(t?.day||'today')+' EAT, non-complimentary; not admissions.');
  }else{
   const m=data.merch;
   set('activeFulfillment',m,m?.activeFulfillments,'Existing statuses in loaded fulfillment view.');
   set('completedFulfillment',m,m?.completedFulfillments,'Recorded delivered or collected only.');
   set('activeProducts',m,m?.activeProducts,'Active flags in loaded product view.');
   $('ugt-sales-fulfillment-scope').textContent=available(m)?m.fulfillmentRowsReviewed+' rows in the loaded view; '+(m.fulfillmentLimitReached?'limited to newest '+m.fulfillmentLimit:(m.state==='partial'?'some records incomplete':'reported view complete'))+'.':failure(m);
   for(const el of root.querySelectorAll('[data-us-stage]'))el.textContent=available(m)&&Number.isSafeInteger(m.counts?.[el.dataset.usStage])&&(m.state==='ready'||m.counts[el.dataset.usStage]>0)?String(m.counts[el.dataset.usStage]):'—';
  }
  set('todayValue',t,fmt(t?.companyPaidOrderValueKes),'Existing '+(t?.day||'today')+' Nairobi non-complimentary paid/fulfilled order value.');
  set('todayCount',t,t?.companyPaidOrders,'Existing '+(t?.day||'today')+' Nairobi paid/fulfilled order records.');
  set('todayPending',t,t?.companyPendingOrders,'Existing '+(t?.day||'today')+' Nairobi pending orders.');
 }
 function provider(data){
  const x=data?.transactions,p=data?.settlements;
  const tx=x?.state==='ready'?x:{...x,state:x?.state||'unavailable'};
  const ps=p?.state==='ready'?p:{...p,state:p?.state||'unavailable'};
  set('providerVolume',tx,tx.state==='ready'?money(x?.transactionVolumeKES):null,'Paystack current merchant KES gross transaction volume (not category sales).');
  set('providerPayout',ps,ps.state==='ready'?money(p?.effectiveAmountKES):null,'Provider-reported effective successful main-account payout amount.');
  const period=data?.period;
  $('ugt-sales-provider-state').textContent=period?('Paystack '+period.year+' '+(period.completeCalendarPeriod?'calendar period':'year to date')+' · Nairobi time · current merchant only. Not bank reconciliation or additional income.'):'Paystack evidence could not be verified.';
 }
 async function check(){
  if(busy)return;busy=true;$('ugt-sales-refresh').disabled=true;$('ugt-sales-state').textContent='Checking existing order ledger…';
  try{
   const r=await fetch('/api/control-room/sales-summary?workspace='+encodeURIComponent(workspace),{method:'POST',headers:{'Content-Type':'application/json','X-UGT-Sales-Summary':'1'},body:'{}',cache:'no-store'});
   if(!r.ok)throw Error();render(await r.json());
  }catch{render({orders:{state:'unavailable'},today:{state:'unavailable'},merch:{state:'unavailable'}})}
  finally{$('ugt-sales-refresh').disabled=false;busy=false}
 }
 let providerBusy=false;
 async function checkProvider(){
  if(providerBusy)return;providerBusy=true;
  $('ugt-sales-provider-state').textContent='Checking Paystack merchant evidence separately…';
  try{
   const r=await fetch('/admin/finance/paystack-summary',{method:'POST',headers:{'Content-Type':'application/json','X-UGT-Paystack-Summary':'1'},body:'{}',cache:'no-store'});
   if(!r.ok)throw Error();provider(await r.json());
  }catch{provider({transactions:{state:'unavailable'},settlements:{state:'unavailable'}})}
  finally{providerBusy=false}
 }
 $('ugt-sales-refresh').onclick=()=>{check();if(workspace!=='events')checkProvider()};check();if(workspace!=='events')checkProvider();
})();
`;
