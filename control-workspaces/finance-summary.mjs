const origin='https://urbangangtour.co.ke';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const reply=(data,status=200)=>Response.json(data,{status,headers});
const owner=(current,env)=>!!(current?.version===2&&current.token&&current.email===env.CONTROL_ROOM_APPROVER?.trim().toLowerCase());
const sectorNames={campus:'Universities & colleges','high-school':'High schools',corporate:'Corporate',public:'Public events',other:'Other activities',unclassified:'Unclassified'};
const receiptPattern=/^[A-Z0-9]{10}$/;
const allowedKinds=new Set(['cash-in','cash-out','contract','allocation','opening','transfer']);
const safeMinor=x=>Number.isSafeInteger(x)&&x>=0&&x<=1_000_000_000_000;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const yearOf=d=>validDate(d)?d.slice(0,4):'unknown';
const knownDate=d=>yearOf(d)==='unknown'?'':d;
const label=(v,fallback)=>typeof v==='string'&&v.trim()?v.trim().slice(0,160):fallback;
const sorted=(values)=>[...new Set(values)].sort((a,b)=>a.localeCompare(b));
const cashKind=r=>r.kind==='cash-in'||r.kind==='cash-out';
const isCodeBacked=r=>receiptPattern.test(r.metadata?.receiptCode||'')&&['mpesa-statement','mpesa-message'].includes(r.metadata?.proofType)&&r.metadata?.proofRef&&['principal','fee','reversal'].includes(r.metadata?.receiptRole);
function validateState(s){
 if(!s||s.storage!=='private-history'||!Number.isSafeInteger(s.revision)||s.revision<0||!Array.isArray(s.records)||!Array.isArray(s.events)||s.records.length>1000||s.events.length>200)throw Error('Unverified private ledger state');
 if(s.records.some(r=>!r||typeof r.id!=='string'||!allowedKinds.has(r.kind)||!['confirmed','unresolved'].includes(r.status)||typeof r.archived!=='boolean'||r.date!==''&&!validDate(r.date)||!safeMinor(r.amountMinor)))throw Error('Unverified ledger record');
 if(new Set(s.records.map(r=>r.id)).size!==s.records.length||s.events.some(e=>!e||typeof e.eventId!=='string'||e.eventDate!==''&&!validDate(e.eventDate))||new Set(s.events.map(e=>e.eventId)).size!==s.events.length)throw Error('Unverified ledger identity');
}
function movement(rows){
 const verified=rows.filter(r=>r.status==='confirmed');
 const confirmedCash=verified.filter(cashKind);
 const sum=k=>verified.filter(r=>r.kind===k).reduce((n,r)=>n+r.amountMinor,0);
 const inMinor=sum('cash-in'),outMinor=sum('cash-out');
 const codeBacked=confirmedCash.filter(isCodeBacked);
 const statementMatches=rows.filter(r=>isCodeBacked(r)&&r.metadata.proofType==='mpesa-statement').map(r=>knownDate(r.date)).filter(Boolean).sort();
 return{
  rowCount:rows.length,confirmedCount:verified.length,cashCount:confirmedCash.length,inCount:confirmedCash.filter(r=>r.kind==='cash-in').length,outCount:confirmedCash.filter(r=>r.kind==='cash-out').length,
  inMinor:confirmedCash.length?inMinor:null,outMinor:confirmedCash.length?outMinor:null,netMinor:confirmedCash.length?inMinor-outMinor:null,
  unresolvedCount:rows.length-verified.length,unresolvedCashCount:rows.filter(r=>r.status==='unresolved'&&cashKind(r)).length,
  allocationMinor:sum('allocation'),allocationCount:verified.filter(r=>r.kind==='allocation').length,contractRecordMinor:sum('contract'),contractRecordCount:verified.filter(r=>r.kind==='contract').length,
  codeBackedCashCount:codeBacked.length,codeBackedCashReceipts:new Set(codeBacked.map(r=>r.metadata.receiptCode)).size,
  latestMatchedStatementDate:statementMatches.at(-1)||null
 };
}
function profileFigures(profiles){
 const result={eventProfiles:profiles.length};
 for(const [field,amount,source] of [['contract','contractMinor','contractSource'],['budget','budgetMinor','budgetSource'],['receivable','receivableMinor','receivableSource'],['profit','profitMinor','profitSource']]){
  const known=profiles.filter(e=>typeof e[source]==='string'&&e[source].trim()&&(field==='profit'?Number.isSafeInteger(e[amount])&&Math.abs(e[amount])<=1_000_000_000_000&&e.reconciliationStatus==='closed-verified':safeMinor(e[amount]))&&(field!=='receivable'||['open','settled','partial'].includes(e.settlementStatus)));
  result[field+'Minor']=known.length?known.reduce((n,e)=>n+e[amount],0):null;
  result[field+'Count']=known.length
 }
 return result
}
export function buildFinanceWorkspaceSummary(state,scope={},now=new Date()){
 validateState(state);
 const index=new Map(state.events.map(e=>[e.eventId,e])),rows=state.records.filter(r=>!r.archived);
 const profileOf=r=>index.get(r.metadata?.eventId);
 const companyOf=r=>label(profileOf(r)?.company||r.metadata?.company,'Unclassified account');
 const eventIdOf=r=>r.metadata?.eventId||'legacy:'+label(r.event,'Unclassified event');
 const sectorOf=r=>sect(profileOf(r)?.sector||r.metadata?.sector);
 function sect(s){return sectorNames[s]?s:'unclassified'}
 const pCompany=e=>label(e.company,'Unclassified account'),pSector=e=>sect(e.sector);
 const companies=sorted([...rows.map(companyOf),...state.events.map(pCompany)]);
 const yearValues=sorted([...rows.map(r=>yearOf(r.date)),...state.events.map(e=>yearOf(e.eventDate))]);
 const years=yearValues.filter(y=>y!=='unknown').sort((a,b)=>b.localeCompare(a));if(yearValues.includes('unknown'))years.push('unknown');
 const suggestedYear=String(new Date(now.valueOf()+3*60*60*1000).getUTCFullYear());
 const company=scope.company===undefined?(companies.includes('Urban Gang Tour')?'Urban Gang Tour':companies.length===1?companies[0]:''):scope.company;
 const year=scope.year===undefined?(years.includes(suggestedYear)?suggestedYear:years.find(y=>y!=='unknown')||years[0]||suggestedYear):scope.year;
 const sector=scope.sector??'';
 if(typeof company!=='string'||company&& !companies.includes(company)||typeof year!=='string'||year&&!years.includes(year)&&year!==suggestedYear||typeof sector!=='string'||sector&&!sectorNames[sector])throw Error('Invalid accounting scope');
 const companyScope=r=>!company||companyOf(r)===company;
 const sectorScope=r=>!sector||sectorOf(r)===sector;
 const yearScope=r=>!year||yearOf(r.date)===year;
 const selected=rows.filter(r=>companyScope(r)&&sectorScope(r)&&yearScope(r));
 const knownGroupIds=new Set(selected.map(eventIdOf));
 const filteredProfiles=state.events.filter(e=>(!company||pCompany(e)===company)&&(!sector||pSector(e)===sector)&&(!year||yearOf(e.eventDate)===year||knownGroupIds.has(e.eventId)));
 const groupCompanies=sorted([...selected.map(companyOf),...filteredProfiles.map(pCompany)]);
 const groupSummary=groupCompanies.map(c=>{
  const cRows=selected.filter(r=>companyOf(r)===c),cProfiles=filteredProfiles.filter(e=>pCompany(e)===c);
  const sectors=sorted([...cRows.map(sectorOf),...cProfiles.map(pSector)]).map(sec=>{
    const rr=cRows.filter(r=>sectorOf(r)===sec),pp=cProfiles.filter(e=>pSector(e)===sec);
    const distinct=new Set([...rr.map(eventIdOf),...pp.map(e=>e.eventId)]);
    return{sector:sec,label:sectorNames[sec],eventAccountCount:distinct.size,...movement(rr),...profileFigures(pp)}
  });
  return{company:c,...movement(cRows),...profileFigures(cProfiles),sectors}
 });
 // Never merge different entities into one headline cash amount, even for All Companies.
 const headline=company||groupCompanies.length<=1?{...movement(selected),...profileFigures(filteredProfiles)}:null;
 // Today's dated evidence is independent of the year default (which may be
 // the last available fiscal year) and never aggregates separate entities.
 const day=new Date(now.valueOf()+3*60*60*1000).toISOString().slice(0,10);
 const dailyRows=rows.filter(r=>companyScope(r)&&sectorScope(r)&&r.date===day);
 const dailyCompanies=sorted(dailyRows.map(companyOf));
 const dailyHeadline=company||dailyCompanies.length<=1?movement(dailyRows):null;
 const daily={day,company:company||dailyCompanies[0]||'',headline:dailyHeadline};
 const undatedRecords=rows.filter(r=>companyScope(r)&&sectorScope(r)&&yearOf(r.date)==='unknown').length;
 const undatedEventProfiles=state.events.filter(e=>(!company||pCompany(e)===company)&&(!sector||pSector(e)===sector)&&yearOf(e.eventDate)==='unknown').length;
 return{
  checkedAt:now.toISOString(),revision:state.revision,scope:{company,year,sector},companies,years,sectorOptions:Object.entries(sectorNames).map(([value,label])=>({value,label})),
  headline,daily,groups:groupSummary,undatedRecords,undatedEventProfiles,allRecordCount:rows.length,
  provenance:'Owner-private historical ledger. Confirmed active cash movements only. Separate from Paystack, invoice system, balances and comprehensive company profit. Source coverage may be incomplete.'
 };
}
async function readScope(req){
 if(!req.body||!req.headers.get('content-type')?.startsWith('application/json'))throw Error('JSON');
 const reader=req.body.getReader();let total=0,parts=[];
 try{for(;;){const x=await reader.read();if(x.done)break;total+=x.value.length;if(total>1024){await reader.cancel();throw Error('Too large')}parts.push(x.value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length}
 const scope=JSON.parse(new TextDecoder().decode(bytes));if(!scope||typeof scope!=='object'||Array.isArray(scope)||Object.keys(scope).some(k=>!['company','year','sector'].includes(k)))throw Error('Invalid scope');
 return scope
}
export async function handleFinanceWorkspaceSummary(req,current,env,readState){
 const u=new URL(req.url);
 if(u.origin!==origin||u.pathname!=='/api/control-room/finance-summary')return reply({error:'Use the official Control Room.'},403);
 if(!current)return reply({error:'Your owner session has expired. Sign in again.'},401);
 if(!env||!owner(current,env))return reply({error:'Owner access required.'},403);
 if(req.method!=='POST'||req.headers.get('Origin')!==origin||req.headers.get('X-UGT-Finance-Workspace')!=='1')return reply({error:'Invalid request.'},403);
 let scope;try{scope=await readScope(req)}catch{return reply({error:'Invalid accounting filters.'},400)}
 try{
  const r=await readState();
  if(!r.ok)return reply({error:'Private ledger could not be verified. No figures shown.'},503);
  const data=await r.json();
  try{return reply(buildFinanceWorkspaceSummary(data,scope))}catch(e){if(e.message==='Invalid accounting scope')return reply({error:'Your selected filters are no longer available. Refresh the page.'},400);throw e}
 }catch{return reply({error:'Private ledger unavailable. No figures have been verified.'},503)}
}
export const financeWorkspaceCSS=String.raw`
.ugt-finance-summary{margin:18px 0 24px;border:1px solid var(--u-line,#e4dfe5);background:var(--u-surface,#fff);padding:clamp(14px,2vw,24px);border-radius:18px;min-width:0}.ugt-finance-summary p{margin:0;color:var(--u-muted,#655e69)}.ugt-finance-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px}.ugt-finance-head h2{font-size:clamp(22px,3vw,32px);letter-spacing:-.035em;margin:3px 0}.ugt-finance-head .ugt-finance-kicker{font-size:11px;font-weight:800;color:var(--u-accent,#c60073);letter-spacing:.12em;text-transform:uppercase}.ugt-finance-controls{margin:16px 0;display:grid;grid-template-columns:1.5fr 1fr 1fr auto;gap:10px;align-items:end}.ugt-finance-controls label{font-size:12px;font-weight:700;color:var(--u-muted,#655e69);display:grid;gap:5px;min-width:0}.ugt-finance-controls select{font:inherit;color:var(--u-ink,#211c23);width:100%;border:1px solid var(--u-line,#e4dfe5);background:#fff;border-radius:11px;min-height:44px;padding:9px 12px}.ugt-finance-controls select:focus-visible,.ugt-finance-summary button:focus-visible,.ugt-finance-summary a:focus-visible{outline:3px solid #de8bb8;outline-offset:2px}.ugt-finance-summary button{min-height:44px;white-space:normal}.ugt-finance-live{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center;margin:7px 0 13px}.ugt-finance-status{font-size:12px;font-weight:750;background:var(--u-rose,#faedf4);color:#6c1546;border-radius:999px;padding:6px 10px}.ugt-finance-summary[data-state=ready] .ugt-finance-status{background:#e6f3eb;color:#185c3d}.ugt-finance-summary[data-state=error] .ugt-finance-status{background:#fff0e4;color:#8a4719}.ugt-finance-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:13px}.ugt-finance-metric{min-width:0;border:1px solid var(--u-line,#e4dfe5);background:#fcfafc;border-radius:13px;padding:13px}.ugt-finance-metric span{display:block;color:var(--u-muted,#655e69);font-size:12px;font-weight:650}.ugt-finance-metric strong{display:block;font-size:clamp(21px,2.5vw,31px);font-variant-numeric:tabular-nums;letter-spacing:-.055em;line-height:1.15;margin:7px 0;overflow-wrap:anywhere}.ugt-finance-metric small{display:block;font-size:12px;line-height:1.3;color:var(--u-muted,#655e69);overflow-wrap:anywhere}.ugt-finance-metric .negative{color:var(--u-bad,#9b2942)}.ugt-finance-metric .positive{color:var(--u-ok,#196b48)}.ugt-finance-evidence{padding:10px 13px;border-radius:12px;background:#f6f3f7;border:1px solid var(--u-line,#e4dfe5);display:flex;flex-wrap:wrap;gap:6px 15px;align-items:center;font-size:12px}.ugt-finance-evidence strong{color:var(--u-ink,#211c23)}.ugt-finance-alert{padding:11px 13px;margin:12px 0;background:#fff8ec;border:1px solid #ead4b4;border-radius:12px;font-size:13px;color:#62451c}.ugt-finance-alert button{margin-top:7px;border:0;padding:0;background:transparent;color:#853e10;font-weight:750;text-decoration:underline;min-height:36px;text-align:left}.ugt-finance-groups{display:grid;gap:12px;margin:15px 0}.ugt-finance-entity{border:1px solid var(--u-line,#e4dfe5);border-radius:13px;overflow:hidden}.ugt-finance-entity h3{margin:0;font-size:15px;padding:12px 13px;background:#f5f0f5}.ugt-finance-entity-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:12px}.ugt-finance-entity-summary div{min-width:0}.ugt-finance-entity-summary small,.ugt-finance-entity-summary strong{display:block;overflow-wrap:anywhere}.ugt-finance-entity-summary small{font-size:11px;color:var(--u-muted,#655e69)}.ugt-finance-entity-summary strong{font-size:clamp(16px,2.2vw,23px);font-variant-numeric:tabular-nums;line-height:1.2}.ugt-finance-sectors{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;padding:0 12px 12px}.ugt-finance-sector{border:1px solid var(--u-line,#e4dfe5);border-radius:10px;padding:12px;min-width:0}.ugt-finance-sector h4{font-size:14px;margin:0 0 4px}.ugt-finance-sector p{font-size:12px;line-height:1.45;overflow-wrap:anywhere}.ugt-finance-sector dl{display:grid;grid-template-columns:1fr auto;gap:5px 8px;font-size:12px;margin:8px 0}.ugt-finance-sector dt{color:var(--u-muted,#655e69);min-width:0}.ugt-finance-sector dd{font-weight:750;margin:0;max-width:100%;overflow-wrap:anywhere;text-align:right}.ugt-finance-provenance{font-size:12px;margin-top:12px!important;line-height:1.5}.ugt-finance-summary [hidden]{display:none!important}@media(max-width:940px){.ugt-finance-controls{grid-template-columns:1fr 1fr}.ugt-finance-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.ugt-finance-controls button{width:100%}}@media(max-width:570px){.ugt-finance-summary{padding:12px}.ugt-finance-head .ugt-button{width:100%}.ugt-finance-head h2{font-size:24px}.ugt-finance-cards{gap:7px}.ugt-finance-metric{padding:11px 9px}.ugt-finance-metric strong{font-size:clamp(17px,5.3vw,24px)}.ugt-finance-sectors{grid-template-columns:1fr}.ugt-finance-entity-summary{gap:5px;padding:10px 8px}.ugt-finance-entity-summary strong{font-size:16px}.ugt-finance-controls{gap:7px}}`;
export function financeWorkspacePanel(){
 return '<section class="ugt-finance-summary" id="ugt-finance-summary" aria-labelledby="ugt-finance-heading" aria-busy="true" data-state="loading"><div class="ugt-finance-head"><div><span class="ugt-finance-kicker">Company accounts · Owner private</span><h2 id="ugt-finance-heading">Recorded company accounts</h2><p>Income, expenses and actual cash flow from the evidence ledger.</p></div><a class="ugt-button primary" href="/admin/finance-ledger">Open detailed accounts &amp; receipt evidence →</a></div><div class="ugt-finance-controls"><label>Company<select id="ugt-finance-company" disabled><option>Checking…</option></select></label><label>Financial year<select id="ugt-finance-year" disabled><option>Checking…</option></select></label><label>Sector<select id="ugt-finance-sector" disabled><option>Checking…</option></select></label><button type="button" class="ugt-button" id="ugt-finance-refresh">Refresh accounts</button></div><div class="ugt-finance-live"><span class="ugt-finance-status" id="ugt-finance-status" role="status" aria-live="polite">Checking private ledger…</span><p id="ugt-finance-checked"></p></div><div class="ugt-finance-cards" id="ugt-finance-cards"><div class="ugt-finance-metric"><span>Recorded income</span><strong id="ugt-finance-in">—</strong><small id="ugt-finance-in-note">Confirmed receipts only</small></div><div class="ugt-finance-metric"><span>Recorded expenses</span><strong id="ugt-finance-out">—</strong><small id="ugt-finance-out-note">Confirmed cash outflows only</small></div><div class="ugt-finance-metric"><span>Net recorded cash</span><strong id="ugt-finance-net">—</strong><small>Confirmed receipts minus confirmed outflows. Not profit or available balance</small></div><div class="ugt-finance-metric"><span>Unresolved evidence</span><strong id="ugt-finance-unresolved">—</strong><small id="ugt-finance-unresolved-note">Excluded from confirmed cash</small></div></div><div class="ugt-finance-evidence" id="ugt-finance-evidence" hidden></div><div class="ugt-finance-alert" id="ugt-finance-undated" hidden><span id="ugt-finance-undated-text"></span><br><button id="ugt-finance-view-undated" type="button">View date-unverified evidence</button></div><div class="ugt-finance-groups" id="ugt-finance-groups"></div><p class="ugt-finance-provenance">For amounts marked not established, no sufficient verified evidence has been recorded; open the detailed ledger to reconcile receipts, allocations and contracts. Historical records are independent of Paystack sales, online orders and other database-dependent accounts. Budgets and contracted amounts are not paid expenses or cash receipts. This is recorded cash flow, not consolidated profit; missing or unreconciled evidence is not presented as zero.</p></section>'
}
export const financeWorkspaceJS=String.raw`
(()=>{const root=document.getElementById('ugt-finance-summary');if(!root)return;
 const $=id=>document.getElementById('ugt-finance-'+id),selects=[$('company'),$('year'),$('sector')];
 const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e};
 const money=n=>Number.isSafeInteger(n)?new Intl.NumberFormat('en-KE',{style:'currency',currency:'KES',minimumFractionDigits:n%100===0?0:2,maximumFractionDigits:2}).format(n/100):'—';
 const amount=(n,count)=>count?money(n):'Not established';
 const date=d=>{if(!d)return 'not established';const n=new Date(d);return Number.isFinite(n.valueOf())?new Intl.DateTimeFormat('en-KE',{year:'numeric',month:'short',day:'numeric',timeZone:'Africa/Nairobi'}).format(n):'not established'};
 const set=(id,text)=>{$(id).textContent=text};
 const scopeLabel=scope=>scope.year==='unknown'?'Date-unverified accounts':scope.year?scope.year+' accounts':'All recorded periods';
 let initialized=false,sequence=0,controller=null;
 function setOptions(el,items,current,allLabel){const first=make('option',allLabel);first.value='';el.replaceChildren(first);let seen=current==='';for(const [key,text] of items){const p=make('option',text);p.value=key;seen=seen||key===current;el.append(p)}if(!seen&&current){const p=make('option',current);p.value=current;el.append(p)}el.value=current??''}
 function setLoading(){root.dataset.state='loading';root.setAttribute('aria-busy','true');$('refresh').disabled=true;set('status','Checking private ledger…');set('checked','');set('in','—');set('out','—');set('net','—');$('net').className='';set('unresolved','—');set('in-note','Confirmed receipts only');set('out-note','Confirmed cash outflows only');set('unresolved-note','Excluded from confirmed cash');$('cards').hidden=false;$('evidence').hidden=true;$('undated').hidden=true;$('groups').replaceChildren()}
 function setError(message){root.dataset.state='error';set('status',message||'Private evidence not verified');$('refresh').disabled=false;root.setAttribute('aria-busy','false')}
 function summaryMetric(parent,labelText,val){const d=make('div');d.append(make('small',labelText),make('strong',val));parent.append(d)}
 function detailLine(dl,labelText,value){dl.append(make('dt',labelText),make('dd',value))}
 function profileFact(x,field){return x[field+'Count']?money(x[field+'Minor'])+' · '+x[field+'Count']+'/'+x.eventProfiles+' profiles':'Not established'}
 function showGroups(groups,showAll){const parent=$('groups');parent.replaceChildren();if(!groups.length){parent.append(make('p','No recorded movements or event profiles match this scope.'));return}
  for(const g of groups){const box=make('article',undefined,'ugt-finance-entity');box.append(make('h3',g.company+(showAll?' · Separate account':'')));const totals=make('div',undefined,'ugt-finance-entity-summary');summaryMetric(totals,'Recorded income',amount(g.inMinor,g.cashCount));summaryMetric(totals,'Recorded expenses',amount(g.outMinor,g.cashCount));summaryMetric(totals,'Recorded net cash',amount(g.netMinor,g.cashCount));box.append(totals);
   const sectors=make('div',undefined,'ugt-finance-sectors');for(const s of g.sectors){const section=make('div',undefined,'ugt-finance-sector');section.append(make('h4',s.label),make('p',s.eventAccountCount+' event/account groups · '+s.unresolvedCount+' unresolved records'));
    const dl=make('dl');detailLine(dl,'Confirmed receipts',amount(s.inMinor,s.cashCount));detailLine(dl,'Confirmed outflows',amount(s.outMinor,s.cashCount));detailLine(dl,'Net recorded cash',amount(s.netMinor,s.cashCount));detailLine(dl,'Confirmed allocations (not paid)',s.allocationCount?money(s.allocationMinor):'Not established');detailLine(dl,'Known full-event contract value',profileFact(s,'contract'));detailLine(dl,'Sourced budget (not cash)',profileFact(s,'budget'));detailLine(dl,'Documented outstanding',profileFact(s,'receivable'));section.append(dl);if(s.profitCount)section.append(make('p','Verified event-profit subset: '+profileFact(s,'profit')+'; not company-wide profit.'));sectors.append(section)}
   box.append(sectors);parent.append(box)}
 }
 function render(d){if(!d||!d.scope||!Array.isArray(d.companies)||!Array.isArray(d.years)||!Array.isArray(d.sectorOptions)||!Array.isArray(d.groups)||!Number.isSafeInteger(d.revision))throw Error('Unverified summary');
  setOptions($('company'),d.companies.map(x=>[x,x]),d.scope.company,'All companies (separate)');setOptions($('year'),d.years.map(y=>[y,y==='unknown'?'Date unresolved':y]),d.scope.year,'All recorded years');setOptions($('sector'),d.sectorOptions.map(x=>[x.value,x.label]),d.scope.sector,'All sectors');initialized=true;selects.forEach(s=>s.disabled=false);
  set('heading',(d.scope.company||'Separate company')+' · '+scopeLabel(d.scope));set('status','Verified private ledger');set('checked','Ledger revision '+d.revision+' · checked '+new Intl.DateTimeFormat('en-KE',{hour:'numeric',minute:'2-digit',timeZone:'Africa/Nairobi'}).format(new Date(d.checkedAt))+' EAT');
  const m=d.headline;$('cards').hidden=!m;if(m){
   set('in',amount(m.inMinor,m.cashCount));set('out',amount(m.outMinor,m.cashCount));set('net',amount(m.netMinor,m.cashCount));$('net').className=m.netMinor<0?'negative':m.netMinor>0?'positive':'';
   set('in-note',m.inCount+' confirmed receipt'+(m.inCount===1?'':'s'));set('out-note',m.outCount+' confirmed outflow'+(m.outCount===1?'':'s'));set('unresolved',m.unresolvedCount);set('unresolved-note',m.unresolvedCashCount+' unresolved cash candidate'+(m.unresolvedCashCount===1?'':'s')+'; excluded');
   $('evidence').hidden=false;$('evidence').replaceChildren(make('strong',m.rowCount+' in-scope evidence records'),make('span',m.codeBackedCashCount+' confirmed cash movement lines with M-Pesa codes ('+m.codeBackedCashReceipts+' unique receipts)'),make('span','Latest matched statement entry: '+date(m.latestMatchedStatementDate)+'. This is not a completeness guarantee.'));
  }else{$('evidence').hidden=false;$('evidence').replaceChildren(make('strong','Several separate entities selected.'),make('span','Company totals remain separate below. No consolidated amount is shown.'))}
  $('undated').hidden=d.scope.year==='unknown'||!(d.undatedRecords+d.undatedEventProfiles);set('undated-text',d.undatedRecords+' ledger records and '+d.undatedEventProfiles+' event profiles in this entity/sector have no verified date. They are not assigned to a financial year without evidence.');
  showGroups(d.groups,!d.scope.company);root.dataset.state='ready';root.setAttribute('aria-busy','false');$('refresh').disabled=false;
 }
 async function load(reuse=true){const ticket=++sequence;if(controller)controller.abort();controller=new AbortController();const scope=initialized&&reuse?{company:$('company').value,year:$('year').value,sector:$('sector').value}:{};setLoading();
  try{const r=await fetch('/api/control-room/finance-summary',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'X-UGT-Finance-Workspace':'1','Content-Type':'application/json'},body:JSON.stringify(scope),signal:controller.signal});const d=await r.json().catch(()=>null);if(ticket!==sequence)return;if(!r.ok)throw Error(r.status===401?'Sign in again to verify private accounts.':d?.error||'Private ledger unavailable; no totals verified.');render(d)}catch(e){if(ticket!==sequence||e.name==='AbortError')return;setError(e.message)}
 }
 for(const el of selects)el.addEventListener('change',()=>load());$('refresh').addEventListener('click',()=>load());$('view-undated').addEventListener('click',()=>{$('year').value='unknown';load()});load(false);
})();`;
