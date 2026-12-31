import {randomBytes} from 'node:crypto';
// Read-only merchant evidence. No transaction details, payment operations or DB writes.
const ORIGIN='https://urbangangtour.co.ke';
const PATH='/admin/finance/paystack-summary';
const REPORT='/admin/paystack-report';
const API='https://api.paystack.co';
const YEAR_TZ_MS=3*60*60*1000; // Kenya's UTC+3 civil time, no DST.
const MAX_PAGES=8;
const PAGE_SIZE=50;
const HEADER='X-UGT-Paystack-Summary';
const HEADERS={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const reply=(value,status=200)=>Response.json(value,{status,headers:HEADERS});
const int=v=>Number.isSafeInteger(v)&&v>=0;
const id=v=>typeof v==='string'&&/^\d{1,30}$/.test(v)?v:Number.isSafeInteger(v)&&v>0?String(v):null;
const code=v=>typeof v==='string'&&/^[A-Z]{3}$/.test(v);
const plus=(a,b)=>int(a)&&int(b)&&int(a+b)?a+b:null;
const kes=minor=>int(minor)?String(Math.floor(minor/100))+'.'+String(minor%100).padStart(2,'0'):null;
const own=(c,o)=>c?.version===2&&typeof o==='string'&&o.length>0&&c.email===o&&typeof c.token==='string'&&c.token.length>0;
const waived=(state='unavailable')=>({state,reason:state==='quota'?'provider_quota':state==='busy'?'provider_busy':state==='partial'?'provider_result_incomplete':'provider_result_unavailable'});
const unavailable=()=>waived();
const periodOf=(year,asOf)=>{
 const start=Date.UTC(year,0,1)-YEAR_TZ_MS,end=Date.UTC(year+1,0,1)-YEAR_TZ_MS;
 const current=Number.isFinite(asOf)&&asOf>=start?Math.min(asOf,end-1):null;
 if(current===null)return null;
 return {year,from:new Date(start).toISOString(),to:new Date(current).toISOString(),completeCalendarPeriod:asOf>=end,timeZone:'Africa/Nairobi'};
};
async function fetchJSON(key,path,params,fetcher,signal){
 if(!['/transaction/totals','/settlement'].includes(path))return {failure:unavailable()};
 const href=new URL(API+path);for(const [k,v] of Object.entries(params))href.searchParams.set(k,String(v));
 try{
  const r=await fetcher(href.toString(),{method:'GET',redirect:'manual',cache:'no-store',signal,
   headers:{Authorization:'Bearer '+key,Accept:'application/json'}});
  if(!r.ok){try{await r.body?.cancel()}catch{}return{failure:waived(r.status===402?'quota':r.status===429?'busy':'unavailable')}}
  // No large arbitrary upstream body retained. Response must be JSON and bounded.
  const declared=Number(r.headers?.get('Content-Length'));
  if(Number.isFinite(declared)&&declared>1024*1024){try{await r.body?.cancel()}catch{}return{failure:unavailable()}}
  const reader=r.body?.getReader();if(!reader)return{failure:unavailable()};
  let n=0;const chunks=[];
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>1024*1024){try{await reader.cancel()}catch{}return{failure:unavailable()}}chunks.push(value)}
  const bytes=new Uint8Array(n);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  const json=JSON.parse(new TextDecoder().decode(bytes));
  return json?.status===true?{json}:{failure:unavailable()};
 }catch{return {failure:unavailable()}}
}
function currencyAmounts(rows){
 if(!Array.isArray(rows)||rows.length>100)return null;
 const currencies=new Map();
 for(const row of rows){
  if(!row||!code(row.currency)||!int(row.amount)||currencies.has(row.currency))return null;
  currencies.set(row.currency,row.amount);
 }
 return currencies;
}
async function totalEvidence(key,period,fetcher,signal){
 const {json,failure}=await fetchJSON(key,'/transaction/totals',{from:period.from,to:period.to},fetcher,signal);
 if(failure)return failure;
 const d=json?.data;
 const volume=currencyAmounts(d?.total_volume_by_currency);
 // Mixed-currency scalar totals are never used. A missing KES entry is
 // not treated as zero unless the provider confirms a completely empty account period.
 if(!volume||!int(d?.total_transactions)||!int(d?.total_volume))return unavailable();
 const isEmpty=d.total_transactions===0&&d.total_volume===0&&[...volume.values()].every(x=>x===0);
 if(d.total_transactions===0&&!isEmpty)return unavailable();
 if(volume.size===0&&!isEmpty)return unavailable();
 if(d.total_transactions>0&&volume.size===1&&d.total_volume!==[...volume.values()][0])return unavailable();
 if(volume.size===1&&volume.has('KES')&&d.total_volume!==volume.get('KES'))return unavailable();
 if(!volume.has('KES')&&!isEmpty)return {state:'unavailable',reason:'provider_kes_currency_not_reported'};
 const amount=volume.get('KES')??0;
 const count=isEmpty||volume.size===1&&volume.has('KES')?d.total_transactions:null;
 return {state:'ready',currency:'KES',transactionVolumeMinor:amount,transactionVolumeKES:kes(amount),transactionCount:count,transactionCountScope:count===null?'not_separable_from_other_currencies':'KES',otherCurrenciesPresent:[...volume.keys()].some(x=>x!=='KES')};
}
function pageMeta(json,requested){
 const m=json?.meta;
 if(!Array.isArray(json?.data)||!int(m?.total)||!int(m?.pageCount)||!int(m?.perPage)||m.perPage<1||m.perPage>PAGE_SIZE||m.page!==requested)return null;
 if(m.total===0){if(requested!==1||json.data.length!==0||m.pageCount>1)return null;return {total:0,pages:1,per:m.perPage}}
 const pages=Math.ceil(m.total/m.perPage);if(m.pageCount!==pages||requested>m.pageCount)return null;
 const expected=Math.min(m.perPage,m.total-(requested-1)*m.perPage);
 return json.data.length===expected?{total:m.total,pages,per:m.perPage}:null;
}
function settlementRow(raw,period){
 if(!raw||raw.domain!=='live'||raw.status!=='success'||!code(raw.currency)||!id(raw.id))return null;
 if(raw.subaccount!=null&&raw.subaccount!==0&&raw.subaccount!==''&&raw.subaccount!=='none')return null;
 // Validate provider settlement date against requested period. If semantics or
 // shape do not match, withhold aggregate rather than silently excluding money.
 const when=typeof raw.settlement_date==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(raw.settlement_date)?Date.parse(raw.settlement_date):NaN;
 if(!Number.isFinite(when)||when<Date.parse(period.from)||when>Date.parse(period.to))return null;
 const currency=raw.currency;
 if(currency!=='KES')return {id:id(raw.id),currency};
 if(!int(raw.effective_amount)||!int(raw.total_fees)||!int(raw.total_processed))return null;
 return {id:id(raw.id),currency,effective:raw.effective_amount,fees:raw.total_fees,processed:raw.total_processed};
}
async function settlementEvidence(key,period,fetcher,signal){
 const params={status:'success',subaccount:'none',from:period.from,to:period.to,perPage:PAGE_SIZE};
 const read=p=>fetchJSON(key,'/settlement',{...params,page:p},fetcher,signal);
 let {json,failure}=await read(1);if(failure)return failure;
 const meta=pageMeta(json,1);if(!meta)return unavailable();
 if(meta.pages>MAX_PAGES)return waived('partial');
 const seen=new Set();
 let count=0,effective=0,fees=0,processed=0,otherCurrency=false;
 const consume=rows=>{
  for(const raw of rows){
   const row=settlementRow(raw,period);
   if(!row||seen.has(row.id))return false;
   seen.add(row.id);
   if(row.currency!=='KES'){otherCurrency=true;continue}
   count++;
   effective=plus(effective,row.effective);fees=plus(fees,row.fees);processed=plus(processed,row.processed);
   if(effective===null||fees===null||processed===null)return false;
  }
  return true;
 };
 if(!consume(json.data))return waived('partial');
 for(let start=2;start<=meta.pages;start+=2){
  const pages=[start,...(start+1<=meta.pages?[start+1]:[])];
  const responses=await Promise.all(pages.map(read));
  for(let i=0;i<responses.length;i++){
   const item=responses[i];if(item.failure)return waived('partial');
   const m=pageMeta(item.json,pages[i]);
   if(!m||m.total!==meta.total||m.pages!==meta.pages||m.per!==meta.per||!consume(item.json.data))return waived('partial');
  }
 }
 if(seen.size!==meta.total)return waived('partial');
 return {state:'ready',currency:'KES',successfulMainSettlementCount:count,effectiveAmountMinor:effective,effectiveAmountKES:kes(effective),feesMinor:fees,feesKES:kes(fees),processedAmountMinor:processed,processedAmountKES:kes(processed),otherCurrenciesPresent:otherCurrency};
}
const base={
 source:'Paystack currently configured live merchant account',
 scopes:'KES transaction volume and successful main-account settlement reports only',
 warning:'Not consolidated company revenue or profit. Includes provider account activity that may contain organizer/pass-through money; prior merchant accounts, offline payments, refunds, chargebacks, commissions and bank receipts are not reconciled. Do not add transaction volume to settlement payouts.',
};
export function paystackSummaryRequest(req){
 return new URL(req.url).pathname.replace(/\/+$/,'')===PATH;
}
export async function paystackSummary(req,current,owner,env,{fetcher=fetch,asOf=Date.now()}={}){
 if(!own(current,owner))return reply({error:'Owner access required.'},401);
 const u=new URL(req.url);
 if(req.method!=='POST'||u.origin!==ORIGIN||!paystackSummaryRequest(req)||req.headers.get('Origin')!==ORIGIN||req.headers.get(HEADER)!=='1')return reply({error:'Invalid request.'},403);
 const localYear=new Date(asOf+YEAR_TZ_MS).getUTCFullYear(),yearRaw=u.searchParams.get('year')||String(localYear);
 if([...u.searchParams.keys()].some(k=>k!=='year')||u.searchParams.getAll('year').length>1||!/^\d{4}$/.test(yearRaw))return reply({error:'Invalid reporting year.'},400);
 const year=Number(yearRaw);
 if(!Number.isSafeInteger(year)||year>localYear||year<localYear-2)return reply({error:'Invalid reporting year.'},400);
 const period=periodOf(year,asOf);if(!period)return reply({error:'Invalid reporting period.'},400);
 const key=env?.PAYSTACK_SECRET_KEY;
 // Existing adapter's readiness is authoritative. A test key or unknown
 // credential cannot be presented as live merchant evidence.
 if(env?.PAYSTACK_ENABLED!=='true'||typeof key!=='string'||!/^sk_live_[A-Za-z0-9]+$/.test(key)){
  const notReady={state:'unavailable',reason:'live_merchant_not_configured'};
  return reply({...base,period,checkedAt:asOf,transactions:notReady,settlements:notReady});
 }
 const signal=AbortSignal.timeout(18000);
 const [transactions,settlements]=await Promise.all([totalEvidence(key,period,fetcher,signal),settlementEvidence(key,period,fetcher,signal)]);
 return reply({...base,period,checkedAt:asOf,transactions,settlements});
}

export function paystackReportRequest(req){
 return new URL(req.url).pathname.replace(/\/+$/,'')===REPORT;
}
const reportCSS=String.raw`
 *{box-sizing:border-box}body{margin:0;background:#f6f3f6;color:#251e2a;font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.report{max-width:1360px;margin:auto;padding:24px clamp(14px,4vw,54px) 60px}.report a{color:inherit;text-decoration:none}.report a:focus-visible,.report button:focus-visible,.report select:focus-visible{outline:3px solid #049baf;outline-offset:2px}.report input,.report button,.report select{font:inherit}.crumb{font-size:12px;font-weight:750;color:#6a626e;display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin-bottom:17px}.crumb a{color:#a00060}.hero{border-radius:18px;background:#251e2a;color:white;padding:clamp(20px,4.5vw,42px);display:grid;grid-template-columns:minmax(0,1fr) minmax(180px,.35fr);gap:20px;align-items:end}.hero h1{font-size:clamp(28px,5vw,45px);letter-spacing:-.045em;line-height:1.1;margin:7px 0 10px}.hero p{margin:0;color:#e6dde6;max-width:65ch}.micro{color:#eeb5d4;font-size:11px;letter-spacing:.12em;text-transform:uppercase;font-weight:850}.hero-controls{display:grid;gap:8px}.hero-controls label{color:#eee0e9;font-weight:750;font-size:12px}.hero-controls select{border:1px solid #6f5c72;border-radius:10px;background:#342a39;color:#fff;padding:12px;min-height:44px;font-size:16px}.button{border:0;border-radius:10px;background:#e60088;color:white;padding:11px 18px;min-height:44px;font-weight:850;cursor:pointer}.button:disabled{opacity:.55;cursor:wait}.scope{background:#fff9ec;border:1px solid #ecdbb8;border-radius:13px;color:#76501b;padding:15px;margin-top:15px;font-size:13px}.scope strong{display:block;color:#5e3b0f}.section{margin-top:24px}.section h2{margin:0;font-size:20px;letter-spacing:-.035em}.section p{margin:4px 0 12px;color:#6b6470;font-size:13px}.state-line{font-size:13px;color:#6b6470;font-weight:650;margin-bottom:12px}.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.card{background:white;border:1px solid #e7dfe8;border-radius:14px;padding:15px;display:grid;align-content:start;gap:7px;min-height:124px;min-width:0}.card .cap{font-size:11px;font-weight:850;text-transform:uppercase;letter-spacing:.04em;color:#716873}.card strong{font-size:clamp(16px,2vw,25px);overflow-wrap:anywhere;line-height:1.25;letter-spacing:-.035em}.card small{font-size:12px;color:#716873}.card[data-state=ready] strong{color:#176546}.card[data-state=partial] strong,.card[data-state=quota] strong,.card[data-state=busy] strong{color:#8e581b}.card[data-state=unavailable] strong{color:#892b43}.evidence{background:#fff;border:1px solid #e7dfe8;border-radius:15px;padding:17px;margin-top:22px}.evidence h2{font-size:19px;letter-spacing:-.025em;margin:0 0 8px}.evidence ul{margin:0;padding-left:18px;color:#6c6371;display:grid;gap:7px}.evidence a{color:#a00060;text-decoration:underline;text-underline-offset:2px;font-weight:700}.report-footer{color:#716873;font-size:12px;margin-top:15px}.report [hidden]{display:none!important}@media(max-width:900px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}.hero{grid-template-columns:1fr}}@media(max-width:480px){.report{padding-top:14px}.hero{padding:18px 15px;border-radius:13px}.cards{gap:8px}.card{padding:11px;min-height:106px}}@media(max-width:330px){.cards{grid-template-columns:1fr}}
`;
const reportScript=String.raw`
(()=>{'use strict';
 const $=id=>document.getElementById(id);let busy=false;
 const title=d=>d?.state==='quota'?'Quota blocked':d?.state==='busy'?'Retry shortly':d?.state==='partial'?'Incomplete':'Unavailable';
 const detail=d=>d?.reason==='live_merchant_not_configured'?'An enabled live merchant credential is not available.':d?.reason==='provider_kes_currency_not_reported'?'Provider did not report a KES volume.':d?.state==='partial'?'Provider results were incomplete; no full-year number shown.':d?.state==='quota'?'Provider quota prevented verification.':d?.state==='busy'?'Provider is busy. Retry later.':'Provider evidence could not be verified.';
 const money=v=>typeof v==='string'&&/^\d+\.\d{2}$/.test(v)?'KSh '+v.replace(/\B(?=(\d{3})+\.)/g,','):null;
 const amount=(v,id,d,note)=>card(id,d,money(v),note);
 function card(id,d,value,note){const el=$(id);el.dataset.state=d?.state||'unavailable';const ready=d?.state==='ready'&&value!==null&&value!==undefined;el.querySelector('strong').textContent=ready?String(value):d?.state==='ready'?'Not reported':title(d);el.querySelector('small').textContent=ready?note:d?.state==='ready'?'A KES-specific value could not be separated.':detail(d)}
 function show(data){
  const d=data.transactions,s=data.settlements;
  amount(d?.transactionVolumeKES,'metric-volume',d,'Provider account transaction volume, not company revenue.');
  card('metric-count',d,d?.transactionCount,'Provider-reported transaction count attributable to KES.');
  amount(s?.effectiveAmountKES,'metric-payout',s,'Effective amount in successful reported main-account settlements.');
  card('metric-settlements',s,s?.successfulMainSettlementCount,'Success status in the provider main settlement account.');
  amount(s?.feesKES,'metric-fees',s,'Fees reported on successful main-account KES settlements only.');
  amount(s?.processedAmountKES,'metric-processed',s,'Provider processed amount of those settlements, not additional income.');
  if(data.period?.from&&data.period?.to){
   const time=new Intl.DateTimeFormat('en-KE',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'});
   $('report-state').textContent=time.format(new Date(data.period.from))+' – '+time.format(new Date(data.period.to))+' · Nairobi time · '+(data.period.completeCalendarPeriod?'Calendar period ended; provider evidence is not final accounts.':'Year to date; not a finalized year.');
  }else $('report-state').textContent='Provider period unavailable.';
 }
 function failed(message){
  const d={state:'unavailable'};
  show({transactions:d,settlements:d});$('report-state').textContent=message;
 }
 async function load(){
  if(busy)return;busy=true;$('report-year').disabled=true;$('report-refresh').disabled=true;
  $('report-state').textContent='Checking current merchant provider…';
  for(const el of document.querySelectorAll('.card')){el.dataset.state='loading';el.querySelector('strong').textContent='Checking…';el.querySelector('small').textContent='Waiting for provider evidence.'}
  try{
   const r=await fetch('/admin/finance/paystack-summary?year='+encodeURIComponent($('report-year').value),{method:'POST',headers:{'Content-Type':'application/json','X-UGT-Paystack-Summary':'1'},body:'{}',cache:'no-store'});
   if(r.status===401){failed('Your session expired. Sign in through the Control Room.');return}
   if(!r.ok){failed('Provider evidence check unavailable. Retry later.');return}
   show(await r.json());
  }catch{failed('Provider evidence check unavailable. Retry later.')}
  finally{busy=false;$('report-year').disabled=false;$('report-refresh').disabled=false}
 }
 $('report-year').onchange=load;$('report-refresh').onclick=load;load();
})();
`;
const cardHTML=(id,label,note)=>'<article class="card" id="'+id+'"><span class="cap">'+label+'</span><strong>Checking…</strong><small>'+note+'</small></article>';
export function paystackReportPage(req,current,owner,{asOf=Date.now()}={}){
 if(!own(current,owner))return new Response('Owner access required.',{status:401,headers:{...HEADERS,'Content-Type':'text/plain;charset=utf-8'}});
 if(req.method!=='GET'||new URL(req.url).origin!==ORIGIN||!paystackReportRequest(req))return reply({error:'Invalid request.'},403);
 const year=new Date(asOf+YEAR_TZ_MS).getUTCFullYear(),years=[year,year-1,year-2],preferred=years.includes(2026)?2026:year;
 const choices=years.map(y=>'<option value="'+y+'"'+(y===preferred?' selected':'')+'>'+y+'</option>').join('');
 const nonce=randomBytes(16).toString('base64');
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Paystack provider evidence · UGT Control Room</title><style nonce="${nonce}">${reportCSS}</style></head><body><main class="report"><nav aria-label="Breadcrumb" class="crumb"><a href="/admin">Control Room</a><span>›</span><a href="/admin?workspace=finance">Finance</a><span>›</span><span>Paystack provider evidence</span></nav>
 <header class="hero"><div><span class="micro">Finance / merchant evidence</span><h1>Paystack annual report</h1><p>Read-only report from the currently configured live merchant account. Transactions and successful main-account settlements are separate evidence, not a consolidated company profit calculation.</p></div><div class="hero-controls"><label for="report-year">Reporting year (Nairobi time)</label><select id="report-year">${choices}</select><button class="button" type="button" id="report-refresh">Refresh provider evidence</button></div></header>
 <aside class="scope"><strong>Important reconciliation boundary</strong> Do not add transaction volume to bank settlement amounts. Prior merchant accounts, offline M-Pesa, organizer or pass-through funds, refunds, chargebacks, deductions and bank receipts are not reconciled by this provider report.</aside>
 <section class="section"><h2>Transaction volume</h2><p class="state-line" id="report-state" role="status" aria-live="polite">Checking current merchant provider…</p><div class="cards">${cardHTML('metric-volume','KES transaction volume','Checking current account volume.')}${cardHTML('metric-count','KES transaction count','Checking provider transaction count.')}</div></section>
 <section class="section"><h2>Successful main-account settlements</h2><p>Provider-reported evidence based on settlement date, status success, main account only. A bank statement has not been reconciled.</p><div class="cards">${cardHTML('metric-payout','Effective payout amount','Checking success records.')}${cardHTML('metric-settlements','Successful settlements','Checking KES settlement count.')}${cardHTML('metric-fees','Reported fees','Checking provider fees.')}${cardHTML('metric-processed','Processed amount','Checking provider-report basis.')}</div></section>
 <section class="evidence"><h2>Evidence and interpretation</h2><ul><li>Paystack currently enabled live merchant only; read-only, no payments, transfers, refunds or customer data.</li><li>Calendar period uses Kenyan civil time. Reported KES subunits are converted exactly to shillings; other currencies are not combined.</li><li>See official <a href="https://paystack.com/docs/api/transaction/" target="_blank" rel="noopener noreferrer">transaction totals documentation</a> and <a href="https://paystack.com/docs/api/settlement/" target="_blank" rel="noopener noreferrer">settlement documentation</a>.</li><li>Provider unavailable or incomplete results never display fabricated zero. Verified empty provider results may show zero.</li><li>Reconcile these figures with orders, original merchant statements and offline payment records before posting to annual accounts.</li></ul></section>
 <p class="report-footer">Private owner workspace · No figures are automatically imported into the company ledger.</p></main><script nonce="${nonce}">${reportScript}</script></body></html>`,{headers:{...HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; connect-src 'self'; img-src 'self'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"' 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
}
