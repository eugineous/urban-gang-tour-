import assert from 'node:assert/strict';
import {paystackSummaryRequest,paystackSummary,paystackReportRequest,paystackReportPage} from '../paystack-report/summary.mjs';

const domain='https://urbangangtour.co.ke',owner='owner@example.test';
const session={version:2,email:owner,token:'owner-token'};
const env={PAYSTACK_ENABLED:'true',PAYSTACK_SECRET_KEY:'sk_live_fixture'};
const asOf=Date.parse('2026-12-31T14:30:00.000Z');
const path='/admin/finance/paystack-summary';
const req=(year='2026',method='POST',origin=domain,header='1')=>new Request(domain+path+'?year='+year,{method,headers:{Origin:origin,'X-UGT-Paystack-Summary':header}});
const json=(data,meta)=>Response.json({status:true,data,...(meta?{meta}:{})});
const totals=(over={})=>json({total_transactions:3,total_volume:1234567,total_volume_by_currency:[{currency:'KES',amount:1234567}],pending_transfers:1234,pending_transfers_by_currency:[{currency:'KES',amount:1234}],...over});
const settlement=(id,over={})=>({id,domain:'live',status:'success',currency:'KES',effective_amount:25005,total_fees:995,total_processed:26000,settlement_date:'2026-02-04T00:00:00.000Z',PRIVATE:'DO_NOT_EXPOSE',...over});
const settled=(rows,meta={})=>json(rows,{total:rows.length,perPage:50,page:1,pageCount:rows.length?1:0,...meta});
let calls=[];
const fetcher=async(href,opts)=>{
 const u=new URL(href);calls.push({path:u.pathname,query:Object.fromEntries(u.searchParams),opts});
 assert.equal(u.origin,'https://api.paystack.co');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'manual');assert.equal(opts.headers.Authorization,'Bearer sk_live_fixture');
 assert.equal(u.searchParams.get('from'),'2025-12-31T21:00:00.000Z');
 assert.equal(u.searchParams.get('to'),'2026-12-31T14:30:00.000Z');
 if(u.pathname==='/transaction/totals')return totals();
 assert.equal(u.pathname,'/settlement');assert.equal(u.searchParams.get('subaccount'),'none');assert.equal(u.searchParams.get('status'),'success');assert.equal(u.searchParams.get('page'),'1');
 return settled([settlement(1),settlement(2,{currency:'USD'})]);
};
assert(paystackSummaryRequest(req()));assert(!paystackSummaryRequest(new Request(domain+'/admin')));
for(const c of [null,{...session,version:1},{...session,email:'staff@example.test'},{...session,token:''}]){
 const r=await paystackSummary(req(),c,owner,env,{fetcher,asOf});assert.equal(r.status,401);
}
for(const r of [req('2026','GET'),req('2026','POST','https://evil.example'),req('2026','POST',domain,'0'),new Request('https://other.example'+path,{method:'POST',headers:{Origin:domain,'X-UGT-Paystack-Summary':'1'}})]){
 const response=await paystackSummary(r,session,owner,env,{fetcher,asOf});assert.equal(response.status,403);
}
for(const y of ['2027','2023','bad','2026&url=https://evil.example','2026&year=2025']){
 const r=await paystackSummary(req(y),session,owner,env,{fetcher,asOf});assert.equal(r.status,400);
}
for(const e of [{...env,PAYSTACK_ENABLED:'false'},{...env,PAYSTACK_ENABLED:true},{...env,PAYSTACK_SECRET_KEY:'sk_test_fixture'},{...env,PAYSTACK_SECRET_KEY:'unknown'},{}]){
 const r=await paystackSummary(req(),session,owner,e,{fetcher,asOf});const d=await r.json();assert.equal(r.status,200);assert.equal(d.transactions.reason,'live_merchant_not_configured');assert.equal(d.settlements.reason,'live_merchant_not_configured');assert(!('transactionVolumeMinor'in d.transactions));
}
assert.equal(calls.length,0);
const r=await paystackSummary(req(),session,owner,env,{fetcher,asOf});assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store');
const data=await r.json();
assert.deepEqual(data.period,{year:2026,from:'2025-12-31T21:00:00.000Z',to:'2026-12-31T14:30:00.000Z',completeCalendarPeriod:false,timeZone:'Africa/Nairobi'});
assert.equal(data.transactions.transactionVolumeMinor,1234567);assert.equal(data.transactions.transactionVolumeKES,'12345.67');assert.equal(data.transactions.transactionCount,3);
assert.equal(data.settlements.successfulMainSettlementCount,1);assert.equal(data.settlements.effectiveAmountKES,'250.05');assert.equal(data.settlements.feesKES,'9.95');assert.equal(data.settlements.processedAmountKES,'260.00');
assert.equal(data.settlements.otherCurrenciesPresent,true);
assert(!JSON.stringify(data).includes('DO_NOT_EXPOSE'));assert(!JSON.stringify(data).includes('sk_live_fixture'));assert(!JSON.stringify(data).includes('owner-token'));assert(!JSON.stringify(data).includes('pending_transfers'));
assert.match(data.warning,/Not consolidated company revenue or profit/);
assert.equal(calls.length,2);

const test=async(make,year='2026',clock=asOf)=>{
 const out=await paystackSummary(req(year),session,owner,env,{fetcher:async(href,opts)=>make(new URL(href),opts),asOf:clock});
 assert.equal(out.status,200);return out.json();
};
let report=await test(u=>u.pathname==='/transaction/totals'?Response.json({error:'secret quota text'}, {status:402}):Response.json({error:'private 500'}, {status:500}));
assert.deepEqual(report.transactions,{state:'quota',reason:'provider_quota'});assert.deepEqual(report.settlements,{state:'unavailable',reason:'provider_result_unavailable'});
assert(!JSON.stringify(report).includes('secret quota text'));
report=await test(u=>u.pathname==='/transaction/totals'?Response.redirect('https://evil.example'):Response.json({error:'rate limited'},{status:429}));
assert.equal(report.transactions.state,'unavailable');assert.equal(report.settlements.state,'busy');
report=await test(u=>u.pathname==='/transaction/totals'?totals({total_transactions:0,total_volume:0,total_volume_by_currency:[]}):settled([]));
assert.equal(report.transactions.state,'ready');assert.equal(report.transactions.transactionVolumeKES,'0.00');assert.equal(report.transactions.transactionCount,0);
assert.equal(report.settlements.state,'ready');assert.equal(report.settlements.effectiveAmountKES,'0.00');
report=await test(u=>u.pathname==='/transaction/totals'?totals({total_volume:987654321,total_volume_by_currency:[{currency:'KES',amount:100001},{currency:'USD',amount:25}]}):settled([]));
assert.equal(report.transactions.transactionVolumeKES,'1000.01');assert.equal(report.transactions.transactionCount,null);assert.equal(report.transactions.otherCurrenciesPresent,true);
report=await test(u=>u.pathname==='/transaction/totals'?totals({total_volume:200,total_volume_by_currency:[{currency:'USD',amount:200}]}):settled([]));
assert.equal(report.transactions.reason,'provider_kes_currency_not_reported');assert(!('transactionVolumeKES' in report.transactions));
for(const row of [settlement(1,{status:'pending'}),settlement(1,{domain:'test'}),settlement(1,{effective_amount:NaN}),settlement(1,{effective_amount:-1}),settlement(1,{settlement_date:'2025-02-04T00:00:00.000Z'}),settlement(1,{subaccount:'unrelated'})]){
 report=await test(u=>u.pathname==='/transaction/totals'?totals():settled([row]));
 assert.equal(report.settlements.state,'partial');assert(!('effectiveAmountKES'in report.settlements));
}
let pages=[];
report=await test(u=>{
 if(u.pathname==='/transaction/totals')return totals();
 const p=Number(u.searchParams.get('page'));pages.push(p);
 const rows=Array.from({length:p===1?50:1},(_,i)=>settlement((p-1)*50+i+1));
 return settled(rows,{total:51,pageCount:2,page:p});
});
assert.deepEqual(pages,[1,2]);assert.equal(report.settlements.successfulMainSettlementCount,51);assert.equal(report.settlements.effectiveAmountMinor,51*25005);
report=await test(u=>{
 if(u.pathname==='/transaction/totals')return totals();
 const p=Number(u.searchParams.get('page'));
 if(p===2)return settled([settlement(1)],{total:51,pageCount:2,page:p});
 return settled(Array.from({length:50},(_,i)=>settlement(i+1)),{total:51,pageCount:2,page:p});
});
assert.equal(report.settlements.state,'partial');assert(!('effectiveAmountMinor' in report.settlements));
pages=[];
report=await test(u=>{
 if(u.pathname==='/transaction/totals')return totals();
 pages.push(Number(u.searchParams.get('page')));
 return settled(Array.from({length:50},(_,i)=>settlement(i+1)),{total:451,pageCount:10,page:1});
});
assert.deepEqual(pages,[1]);assert.equal(report.settlements.state,'partial');
report=await test(u=>{
 if(u.pathname==='/transaction/totals')return totals({total_transactions:0,total_volume:0,total_volume_by_currency:[]});
 assert.equal(u.searchParams.get('from'),'2025-12-31T21:00:00.000Z');
 assert.equal(u.searchParams.get('to'),'2026-12-31T20:59:59.999Z');
 return settled([]);
},'2026',Date.parse('2027-01-01T06:00:00.000Z'));
assert.equal(report.period.completeCalendarPeriod,true);
const reportRequest=new Request(domain+'/admin/paystack-report');
assert(paystackReportRequest(reportRequest));assert(!paystackReportRequest(req()));
assert.equal(paystackReportPage(reportRequest,null,owner,{asOf}).status,401);
assert.equal(paystackReportPage(reportRequest,{...session,version:1},owner,{asOf}).status,401);
assert.equal(paystackReportPage(reportRequest,{...session,email:'staff@example.test'},owner,{asOf}).status,401);
assert.equal(paystackReportPage(new Request(domain+'/admin/paystack-report',{method:'POST'}),session,owner,{asOf}).status,403);
const page=paystackReportPage(reportRequest,session,owner,{asOf});assert.equal(page.status,200);
assert.equal(page.headers.get('Cache-Control'),'private, no-store');assert.match(page.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
const html=await page.text();assert(html.includes('<option value="2026" selected>2026</option>'));assert(html.includes('Paystack annual report'));assert(html.includes('not a consolidated company profit calculation'));assert(html.includes('No figures are automatically imported'));
assert(!html.includes('sk_live_'));assert(!html.includes('HTTP 500'));assert(!html.includes('owner-token'));
const script=html.match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)?.[1];assert(script);new Function(script);assert(script.includes("fetch('/admin/finance/paystack-summary?year='"));assert(script.endsWith('})();\n'));assert(!script.includes('innerHTML'));
console.log('Pass: owner/session and same-origin gates; strict existing live credential policy; read-only exact provider origin/path; EAT year boundaries; KES cents, mixed currencies, complete validated pagination, no partial fabricated totals, quota/busy state, private-field stripping, and no side effects.');
