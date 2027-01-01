import {randomBytes} from 'node:crypto';
import {salesSummary} from '../commerce-workspaces/dashboard.mjs';

const ROOT='https://urbangangtour.co.ke';
const PAGE='/admin/ticketing';
const SNAPSHOT=PAGE+'/snapshot';
const BASE_HEADERS={
 'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store',
 'X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
};
const response=(data,status=200)=>Response.json(data,{status,headers:BASE_HEADERS});
const ownerOnly=(current,owner)=>current?.version===2&&typeof owner==='string'&&owner.length>0&&current.email===owner&&typeof current.token==='string'&&current.token.length>0;
const nonnegative=v=>Number.isSafeInteger(v)&&v>=0;
const int=v=>typeof v==='number'?v:typeof v==='string'&&/^\d+$/.test(v)?Number(v):NaN;
const quantity=v=>nonnegative(int(v))?int(v):null;
const str=(v,max=160)=>typeof v==='string'?v.trim().slice(0,max):'';
const identifier=v=>typeof v==='string'?str(v,150):quantity(v)!==null?String(v):'';
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
const kinds=new Set(['ticketed','school','past','partner']);
const states=new Set(['draft','pending_review','announced','published','ongoing','sales_paused','sold_out','postponed','rescheduled','cancelled','completed','archived']);
const productionStates=new Set(['planned','confirmed','in_progress','completed','cancelled','draft','archived']);
const activeProductions=new Set(['planned','confirmed','in_progress']);
const cap=500;
const mapRows=(data,parse,limit=cap,requireOk=true)=>{
 if(!Array.isArray(data?.rows)||data?.error||data?.ok===false||(requireOk&&data.ok!==true))throw Error('Unexpected records');
 const sliced=data.rows.slice(0,limit);
 const rows=sliced.map(parse).filter(Boolean);
 return {state:rows.length!==sliced.length||data.rows.length>limit?'partial':'ready',rows,truncated:data.rows.length>limit};
};
function asList(v){try{return Array.isArray(v)?v:typeof v==='string'?JSON.parse(v):null}catch{return null}}
function tierData(input){
 const rows=asList(input);
 if(!Array.isArray(rows))return null;
 const limited=rows.slice(0,50);
 const tiers=limited.map(t=>{
  if(!t||typeof t!=='object'||!str(t.name,100))return null;
  const price=typeof t.price==='number'?t.price:typeof t.price==='string'&&/^\d+(?:\.\d{1,2})?$/.test(t.price)?Number(t.price):null;
  const cents=typeof price==='number'&&price>=0&&Number.isSafeInteger(Math.round(price*100))&&Math.abs(price*100-Math.round(price*100))<0.0001?Math.round(price*100):null;
  return {name:str(t.name,100),priceCents:cents,capacity:quantity(t.capacity)};
 }).filter(Boolean);
 return {rows:tiers,partial:rows.length!==tiers.length||tiers.some(t=>t.priceCents===null)};
}
function poster(v){
 if(typeof v!=='string'||v.length>1800)return {state:'missing',path:null};
 if(!v.trim())return {state:'missing',path:null};
 try{
  const u=new URL(v,ROOT);
  // Only public same-origin static media can be requested in the private desk.
  // Do not load third-party URLs, private APIs, or signed links in previews.
  if(u.origin===ROOT&&/^\/(assets|media|uploads|images|gallery)\/[a-zA-Z0-9_./%+-]+\.(?:png|jpe?g|webp|gif)$/i.test(u.pathname)&&!/%(?:2f|5c|2e)/i.test(u.pathname)&&!u.search&&!u.hash)return{state:'preview',path:u.pathname};
  if(['https:','http:'].includes(u.protocol))return{state:'catalogue',path:null};
 }catch{}
 return {state:'catalogue',path:null};
}
function eventRow(r){
 if(!r||!identifier(r.id)||!str(r.name))return null;
 return {id:identifier(r.id),name:str(r.name),kind:kinds.has(r.kind)?r.kind:'unknown',
  status:states.has(r.status)?r.status:'unknown',day:date(r.event_date),
  dateLabel:str(r.date_label,100),time:str(r.event_time,80),venue:str(r.venue),city:str(r.city),
  poster:poster(r.image),tiers:tierData(r.tiers)};
}
function productionRow(r){
 if(!r||!identifier(r.id)||!str(r.name))return null;
 const total=quantity(r.checklist_total),done=quantity(r.checklist_done);
 return {id:identifier(r.id),name:str(r.name),school:str(r.school),day:date(r.event_date),
 status:productionStates.has(r.status)?r.status:'unknown',
 checklist:total!==null&&done!==null&&done<=total?{total,done}:null};
}
function ticketRow(r){
 if(!r||!identifier(r.event_id)||!str(r.tier_name)||quantity(r.count)===null)return null;
 return {eventId:identifier(r.event_id),tier:str(r.tier_name,100),count:quantity(r.count)};
}
function bookingCount(data){
 if(!Array.isArray(data?.rows)||data?.error||data?.ok===false||data.rows.length!==1||quantity(data.rows[0]?.new_bookings)===null)throw Error('Unexpected booking count');
 return {state:'ready',count:quantity(data.rows[0].new_bookings)};
}
async function source(read,parse){
 try{
  const r=await read();
  if(!r.ok)return {state:r.status===402?'quota':r.status===429?'busy':'unavailable'};
  return parse(await r.json());
 }catch{return{state:'unavailable'}}
}
export function ticketingDeskRequest(req,current,owner){
 const u=new URL(req.url);
 return req.method==='GET'&&u.origin===ROOT&&u.pathname.replace(/\/+$/,'')===PAGE&&!u.searchParams.has('legacy')&&ownerOnly(current,owner);
}
export function ticketingSnapshotRequest(req){
 const u=new URL(req.url);
 return u.pathname.replace(/\/+$/,'')===SNAPSHOT;
}
export async function ticketingSnapshot(req,current,owner,live,env,ctx){
 if(!ownerOnly(current,owner))return response({error:'Owner access required.'},401);
 const u=new URL(req.url);
 if(req.method!=='POST'||u.origin!==ROOT||u.pathname.replace(/\/+$/,'')!==SNAPSHOT||req.headers.get('Origin')!==ROOT||req.headers.get('X-UGT-Ticketing')!=='1')return response({error:'Invalid request.'},403);
 const read=path=>()=>live.fetch(new Request(ROOT+path,{method:'GET',headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||'','Accept':'application/json'},signal:AbortSignal.timeout(12000)}),env,ctx);
 const salesRequest=new Request(ROOT+'/api/control-room/sales-summary?workspace=events',{method:'POST',headers:{Origin:ROOT,'X-UGT-Sales-Summary':'1','CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}});
 const [catalogue,production,bookings,tickets,sales]=await Promise.all([
  source(read('/api/admin/ops?view=tourEvents'),d=>mapRows(d,eventRow)),
  source(read('/api/admin/ops?view=eventOps'),d=>mapRows(d,productionRow)),
  source(read('/api/admin/data?view=stats'),bookingCount),
  source(read('/api/admin/ops?view=ticketStats'),d=>mapRows(d,ticketRow,20,false)),
  salesSummary(salesRequest,current,owner,live,env,ctx).then(r=>r.ok?r.json():null).catch(()=>null),
 ]);
 // A 500-row production result is an upstream bounded sample. It is never
 // represented as a confirmed total if its continuation is unknown.
 if(production.state==='ready'&&production.rows.length===cap)production.state='partial';
 if(tickets.state==='ready'&&tickets.rows.length===20)tickets.state='partial';
 if(production.rows)production.activeInView=production.rows.filter(x=>activeProductions.has(x.status)).length;
 return response({checkedAt:Date.now(),catalogue,production,bookings,tickets,sales:sales?{orders:sales.orders,today:sales.today}:null});
}

const css=String.raw`
*{box-sizing:border-box}html{color-scheme:light}body{margin:0;background:#f6f3f6;color:#211b25;font:15px/1.52 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.desk{max-width:1400px;margin:auto;padding:26px clamp(16px,4vw,56px) 80px}.desk a{color:inherit;text-decoration:none}.desk a:focus-visible,.desk button:focus-visible,.desk input:focus-visible,.desk select:focus-visible{outline:3px solid #009aab;outline-offset:2px}.desk button,.desk input,.desk select{font:inherit}.desk button{cursor:pointer}.breadcrumbs{display:flex;align-items:center;gap:12px;font-size:13px;font-weight:650;color:#6c6571;margin:0 0 20px;flex-wrap:wrap}.breadcrumbs a{font-weight:850;color:#a50062}.header{overflow:hidden;background:#251e2a;color:#fff;padding:clamp(22px,4vw,46px);border-radius:20px;display:grid;grid-template-columns:minmax(0,1fr) minmax(240px,.45fr);gap:20px;align-items:end}.eyebrow{text-transform:uppercase;letter-spacing:.12em;font-weight:800;font-size:11px;color:#e8a0ca}.header h1{font-size:clamp(27px,4.8vw,52px);letter-spacing:-.047em;line-height:1.08;margin:10px 0}.header p{margin:0;max-width:70ch;color:#e8dfe6;font-size:15px}.header-action{display:grid;gap:8px}.cta,.button{display:flex;gap:8px;align-items:center;justify-content:center;border:1px solid #e6dce7;border-radius:11px;padding:12px 16px;min-height:44px;background:#fff;color:#211b25!important;font-weight:800;text-align:center}.cta{background:#e60088;color:white!important;border-color:#e60088}.header .button{background:#342938;color:#fff!important;border-color:#63506a}.desk .button:hover,.cta:hover{box-shadow:0 3px 10px #29162816}.desk .button[disabled]{opacity:.55;cursor:wait}.section{margin-top:31px}.sectionhead{display:flex;gap:10px;justify-content:space-between;align-items:center;margin-bottom:12px}.sectionhead h2{font-size:21px;letter-spacing:-.035em;line-height:1.2;margin:0 0 4px}.sectionhead p{margin:0;color:#6a626e;font-size:13px}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.metric{display:grid;align-content:start;background:#fff;border:1px solid #e5dfe6;border-radius:15px;padding:16px;min-height:130px;gap:6px;min-width:0}.metric .label{font-size:12px;color:#6d6570;font-weight:800;letter-spacing:.035em;text-transform:uppercase}.metric strong{font-size:clamp(17px,2.5vw,32px);line-height:1.2;letter-spacing:-.035em;overflow-wrap:anywhere;color:#211b25}.metric span:last-child{font-size:12px;color:#6d6570}.metric[data-state=ready] strong{color:#176546}.metric[data-state=quota] strong,.metric[data-state=busy] strong,.metric[data-state=partial] strong{color:#94611d}.metric[data-state=unavailable] strong{color:#8d304b}.notice{border:1px solid #eddbb9;border-radius:13px;background:#fff9ec;padding:13px;color:#785017;font-size:13px;margin-top:12px}.notice[hidden]{display:none}.workflows{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.workcard{border:1px solid #e5dfe6;border-radius:15px;padding:17px;background:#fff;display:flex;flex-direction:column;gap:8px;min-width:0;transition:border-color .15s}.workcard:hover{border-color:#c00073}.workcard small{color:#a10060;font-weight:850;letter-spacing:.07em;text-transform:uppercase;font-size:10px}.workcard strong{font-size:17px;letter-spacing:-.025em}.workcard p{margin:0;color:#6a626e;font-size:13px;flex:1}.workcard .go{font-weight:850;color:#a10060;margin-top:6px}.catalogue{background:#fff;border:1px solid #e5dfe6;border-radius:17px;padding:clamp(13px,2vw,21px);min-width:0}.filters{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(100px,.7fr) minmax(110px,.8fr);gap:9px;margin-bottom:16px}.desk :is(input[type=search],select){width:100%;border:1px solid #d9d0da;background:#fff;border-radius:10px;padding:11px 12px;min-height:44px;color:#251d29;font-size:16px}.table-scroll{overflow:auto;overscroll-behavior-inline:contain}.desk table{width:100%;border-collapse:collapse;border-spacing:0;white-space:normal;text-align:left}.desk th,.desk td{padding:11px 10px;border-bottom:1px solid #eee7ee;vertical-align:top;font-size:13px}.desk th{font-size:11px;text-transform:uppercase;letter-spacing:.035em;color:#766e79;font-weight:850;white-space:nowrap}.desk td strong{font-size:14px;display:block}.desk td small{display:block;color:#736b77;overflow-wrap:anywhere}.rowbtn{background:#fceef6;color:#81004b;font-weight:800;border:1px solid #f4d2e6;border-radius:8px;padding:8px 12px;min-height:40px;white-space:nowrap}.status{font-size:11px;font-weight:850;border-radius:100px;padding:4px 8px;display:inline-block;background:#f1ebf1;color:#43364a}.status[data-state=published],.status[data-state=completed],.status[data-state=confirmed]{background:#ebf8ef;color:#1a6345}.status[data-state=cancelled],.status[data-state=postponed],.status[data-state=sales_paused]{background:#fff0e3;color:#8e5413}.empty{padding:18px 12px;color:#6c6573;font-size:14px;background:#f9f7f9;border-radius:11px}.empty[hidden],.table-scroll[hidden],.pagination[hidden],#selection[hidden],#preview[hidden],.ref-image[hidden]{display:none}.pagination{display:flex;gap:10px;align-items:center;justify-content:flex-end;font-size:13px;margin-top:12px}.pagination button{padding:9px 14px;min-height:44px;border:1px solid #ded5df;border-radius:9px;background:#fff;font-weight:700}.pagination button:disabled{opacity:.45;cursor:not-allowed}.detail{background:#fff7fb;border:1px solid #f4d6e7;border-radius:16px;margin-top:16px;padding:18px;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:18px}.detail h3{margin:1px 0 6px;font-size:20px;letter-spacing:-.035em}.detail .hint{font-size:13px;color:#625763;margin:12px 0}.detail .poster{aspect-ratio:5/3;border-radius:10px;border:1px solid #e6dfe6;background:#eee8ed;display:grid;place-items:center;overflow:hidden;color:#695c6b;text-align:center;font-size:13px;min-height:100px}.poster img{width:100%;height:100%;object-fit:contain;max-height:240px}.detail .button{display:inline-flex;margin-top:12px}.listgrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}.listgrid article{background:#fff;border:1px solid #e5dfe6;padding:16px;border-radius:15px;min-width:0}.listgrid h3{margin:0 0 3px;font-size:17px;letter-spacing:-.025em}.listgrid .sub{font-size:12px;color:#6a626e;margin:0 0 13px}.data-list{list-style:none;margin:0;padding:0}.data-list li{display:flex;align-items:start;justify-content:space-between;gap:10px;border-top:1px solid #eee7ee;padding:11px 0;font-size:13px}.data-list li strong{display:block}.data-list li small{display:block;color:#756d78}.data-list li span:last-child{font-weight:750;text-align:right;color:#665467;white-space:nowrap}.artwork{margin-top:31px;border-radius:19px;border:1px solid #dfd0df;background:#fff;overflow:hidden}.artworkheader{background:#fceef6;padding:22px 22px 18px}.artworkheader h2{margin:6px 0 4px;letter-spacing:-.038em;font-size:24px}.artworkheader p{margin:0;color:#6c5263}.artworkheader .eyebrow{color:#a10060}.artworkbody{padding:22px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}.ref{border:1px solid #e4dce5;border-radius:13px;padding:15px;min-width:0}.ref h3{margin:0 0 4px;font-size:17px}.ref p{font-size:13px;color:#6a626e;margin:0 0 12px}.ref input{max-width:100%;font-size:15px}.ref-image{background:#f4eff3;border:1px solid #e3dbe2;border-radius:10px;width:100%;max-height:420px;object-fit:contain;margin-top:12px}.refinfo{font-size:12px;color:#6a626e;overflow-wrap:anywhere;margin-top:8px;min-height:18px}.ref .button{margin-top:9px;max-width:max-content}.artworkfoot{padding:0 22px 19px;color:#6b606a;font-size:12px}.desk .foot{margin-top:22px;color:#7a6c7b;font-size:12px}.jsmsg{font-size:12px;color:#695e6c}@media(max-width:960px){.workflows{grid-template-columns:repeat(2,minmax(0,1fr))}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.header{grid-template-columns:1fr}.header-action{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:600px){.desk{padding-top:16px;padding-bottom:54px}.header{border-radius:14px;padding:21px 16px}.header-action,.listgrid,.artworkbody,.detail{grid-template-columns:1fr}.metric{padding:12px;min-height:110px}.sectionhead{align-items:flex-start;flex-direction:column}.sectionhead .button{width:100%}.filters{grid-template-columns:1fr 1fr}.filters input{grid-column:1/-1}.workcard{padding:13px}.desk table{min-width:560px}.artworkbody,.artworkheader{padding:15px}.artworkfoot{padding:0 15px 15px}}@media(max-width:360px){.workflows{grid-template-columns:1fr}.metrics{grid-template-columns:1fr}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
`;

const compactCSS=String.raw`
.desk{max-width:1280px;padding:16px clamp(12px,3vw,38px) 48px}.desk [hidden]{display:none!important}.breadcrumbs{margin:0 0 12px}.header{background:white;color:#211b25;border:1px solid #e5dfe6;padding:18px 22px;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;border-radius:16px}.header h1{font-size:clamp(25px,3.5vw,34px);margin:3px 0}.header p{color:#655e69;font-size:13px}.header .eyebrow{color:#9a005a}.header .header-action{display:flex;flex-wrap:wrap;gap:8px}.header .button{color:#211b25!important;background:#fff;border-color:#dfd8e0}.section{margin-top:16px}.sectionhead{margin-bottom:8px}.sectionhead h2{font-size:18px}.metric{min-height:101px;padding:12px}.metric .label{font-size:10px}.metric strong{font-size:clamp(18px,2.4vw,27px)}.metric span:last-child{line-height:1.35}.rowbtn{min-height:44px}.desk-tabs{display:flex;gap:6px;overflow:auto;overscroll-behavior:contain;margin:14px 0 8px;padding:4px;background:#eae4eb;border-radius:12px}.desk-tabs button{white-space:nowrap;border:0;background:transparent;color:#514554;font-weight:800;min-height:44px;padding:8px 14px;border-radius:9px;flex:1}.desk-tabs button[aria-selected=true]{background:white;color:#9c005b;box-shadow:0 1px 4px #211b2515}.stages{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.stage{background:#fff;border:1px solid #e5dfe6;border-radius:12px;padding:11px;min-width:0;display:grid;gap:4px;align-content:start}.stage span{font-size:12px;font-weight:750;color:#554d57}.stage strong{font-size:22px;font-weight:800;line-height:1.2}.stage small{font-size:11px;color:#655e69;line-height:1.3}.routes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}.routes .button{justify-content:space-between;text-align:left;white-space:normal;padding:10px 12px;font-size:13px}.routes .button span{color:#a50062}.muted{font-size:12px;color:#655e69;margin:8px 0}.panel{background:white;border-radius:15px;border:1px solid #e5dfe6;padding:14px;min-width:0}.panel h2{margin:0;font-size:18px}.panel .catalogue{border:0;padding:0}.panel .section{margin-top:12px}.artwork{margin-top:12px}.desk-details{border:1px solid #e5dfe6;border-radius:12px;background:white;margin-top:10px;padding:0 12px 12px}.desk-details summary{min-height:44px;align-content:center;font-weight:800;cursor:pointer;font-size:13px}.desk-details:not([open]){padding-bottom:0}.desk-details .metrics{grid-template-columns:repeat(4,minmax(0,1fr))}.desk-details .metric{min-height:85px;background:#faf8fa}.desk-details .metric strong{font-size:19px}.desk .foot{margin:18px 0 0}.source-status{font-size:12px;line-height:1.35;color:#554d57;font-weight:650;margin:7px 0 0;overflow-wrap:anywhere}.source-status[data-state=ready]{color:#176546}.source-status[data-state=partial],.source-status[data-state=unavailable]{color:#87531b}.attention{border-bottom:1px solid #e5dfe6;padding:0 0 8px;margin-bottom:10px}.attention-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}.attention-head h2{font-size:15px}.attention-head p{margin:0;font-size:11px}.attention-items{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:6px}.attention-item{display:flex;align-items:center;gap:5px;border:1px solid #efdba7;background:#fff9ec;border-radius:8px;padding:6px 9px;min-height:44px;font-size:12px;line-height:1.3;min-width:0}.attention-item span:first-child{flex:1;overflow-wrap:anywhere}.attention-item strong{color:#785017;white-space:nowrap}.attention-arrow{color:#a50062}.attention-items:empty{display:none}
@media(max-width:850px){.attention-items{grid-template-columns:repeat(2,minmax(0,1fr))}.stages{grid-template-columns:repeat(2,minmax(0,1fr))}.routes{grid-template-columns:repeat(2,minmax(0,1fr))}.header{grid-template-columns:1fr}.header-action{display:flex}.desk-details .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.desk{padding:12px 12px 38px}.header{padding:14px}.header-action a{flex:1;min-width:0;padding:9px;font-size:13px}.metrics{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.metric{padding:10px;min-height:106px}.sectionhead{flex-direction:row;align-items:center;gap:6px}.sectionhead .button{width:auto;padding:8px;font-size:12px;white-space:nowrap}.desk-tabs{margin:12px 0 6px;gap:3px;position:sticky;top:0;z-index:20;box-shadow:0 3px 8px #211b2511}.desk-tabs button{padding:8px 5px;flex:1;min-width:0;font-size:12px}.panel{padding:11px}.routes .button{font-size:12px;padding:9px}.stage{padding:10px}.desk .table-scroll{overflow:visible}.desk table{min-width:0;width:100%}.desk thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}.desk tbody,.desk tr,.desk td{display:block}.desk tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);padding:9px 0;border-bottom:1px solid #eee7ee;gap:4px}.desk td{border:0;padding:3px}.desk td:first-child{grid-column:1/-1}.desk td:nth-child(5){grid-column:1/-1}.desk td:nth-child(5) .rowbtn{width:100%}.desk td small{overflow-wrap:anywhere}}
@media(max-width:360px){.metric strong{font-size:18px}.routes .button{padding:8px;overflow-wrap:anywhere}.desk-tabs button{padding:8px 3px;font-size:11px}.panel .sectionhead p{display:none}}
`;
const client=String.raw`
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const pageSize=8;
 let database=null,page=0,selected=null,busy=false,lastVerifiedAt=null,lastCompleteAt=null;
 const available=d=>d&&(d.state==='ready'||d.state==='partial');
 const name=s=>({ticketed:'UGT ticketed',school:'School tour',past:'Past client',partner:'Partner / contracted',unknown:'Unclassified'}[s]||'Unclassified');
 const state=s=>({draft:'Draft',pending_review:'Review needed',announced:'Announced · no sales',published:'Published',ongoing:'Happening now',sales_paused:'Sales paused',sold_out:'Sold out',postponed:'Postponed',rescheduled:'Rescheduled',cancelled:'Cancelled',completed:'Completed',archived:'Archived',planned:'Planned',confirmed:'Confirmed',in_progress:'In progress',unknown:'Unknown'}[s]||'Unknown');
 const amount=c=>new Intl.NumberFormat('en-KE',{style:'currency',currency:'KES',minimumFractionDigits:0,maximumFractionDigits:2}).format(c/100);
 const failure=d=>d?.state==='quota'?'Quota blocked':d?.state==='busy'?'Retry shortly':'Unavailable';
 const failureNote=d=>d?.state==='quota'?'Database quota is reached; existing records are unchanged.':d?.state==='busy'?'The source is busy. Refresh later.':'Records could not be verified. Retry later.';
 const setMetric=(id,d,value,detail)=>{const el=$(id);el.dataset.state=d?.state||'unavailable';const show=available(d)&&value!==null&&value!==undefined&&!(d.state==='partial'&&(value===0||/^KSh 0\+?$/.test(String(value))));el.querySelector('strong').textContent=show?String(value)+(d.state==='partial'&&typeof value==='number'?'+':''):'—';el.querySelector('span:last-child').textContent=show?detail:available(d)?'Not verified in returned records.':failureNote(d)};
 const make=(tag,text,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=String(text);return el};
 const when=ms=>new Intl.DateTimeFormat('en-KE',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'}).format(new Date(ms))+' EAT';
 function attention(source,group){
  const queue=$('attention-items');queue.replaceChildren();const note=$('attention-note');
  if(!available(source)||!group){note.textContent='Attention queue unavailable. Check the Orders workflow after recovery.';return}
  const checks=[['pendingOrders','Awaiting payment'],['failedOrders','Failed payments'],['reviewOrders','Pending reconciliation / unknown'],['refundReviewOrders','Issuance held · refund review']];
  let found=0;for(const [key,label] of checks){const value=group[key];if(!Number.isSafeInteger(value)||value<=0)continue;found++;const link=make('a',null,'attention-item');link.href='/admin?tab=Orders';link.append(make('span',label),make('strong',String(value)+(source.state==='partial'?'+':'')),make('span','→','attention-arrow'));queue.append(link)}
  const complete=checks.every(([key])=>Number.isSafeInteger(group[key])&&group[key]>=0)&&source.state==='ready';
  note.textContent=found?'Review matching order records; these categories may overlap. '+(!complete?'Incomplete source; more items may exist.':''):'No attention items '+(complete?'in this returned order window.':'can be established from this incomplete order window.');
 }
 function updateMetric(data){
  const c=data.catalogue,p=data.production,b=data.bookings,t=data.tickets;
  setMetric('metric-catalogue',c,c?.rows?.length,c?.state==='partial'?'Catalogued records shown; result incomplete':'Catalogue records across all statuses');
  setMetric('metric-bookings',b,b?.count,'New enquiries in booking system');
  setMetric('metric-production',p,p?.activeInView,p?.state==='partial'?'Active records shown in bounded operations view':'Planned, confirmed and in-progress productions');
  setMetric('metric-tickets',t,t?.rows?.length,'Event/tier groups of ticket records created in 30 days; not confirmed sales');
  const o=data.sales?.orders,today=data.sales?.today,g=o?.groups?.tickets;
  const money=v=>Number.isSafeInteger(v)&&v>=0?'KSh '+v.toLocaleString('en-KE')+(o?.state==='partial'?'+':''):null;
  setMetric('metric-value',o,money(g?.paidOrderValueKes),'Ticket-only gross order value · latest 500 or fewer; not profit');
  setMetric('metric-units',o,g?.paidUnits,'Paid ordered units in loaded window · not issued count');
  setMetric('metric-issued',today,today?.ticketRecordsIssued,'Non-complimentary ticket records created '+(today?.day||'today')+' EAT');
  setMetric('metric-pending',o,g?.pendingOrders,'Pending / initiated / created order records · not stock holds');
  const mini=(id,val,note,d=o)=>{const target=$(id);const valid=available(d)&&Number.isSafeInteger(val)&&val>=0&&(d.state!=='partial'||val>0);target.querySelector('strong').textContent=valid?String(val)+(d.state==='partial'?'+':''):'—';target.querySelector('small').textContent=valid?note:available(d)?'Not verified in returned records.':failureNote(d)};
  mini('stage-paid',g?.paidOrders,'Paid/fulfilled; payment method identified');mini('stage-failed',g?.failedOrders,'Declined, timed out, failed');mini('stage-review',g?.reviewOrders,'Unknown or reconciling');mini('stage-refund',g?.fullyRefundedOrders,'Fully refunded status');mini('stage-partial',g?.partiallyRefundedOrders,'Partly refunded status');mini('stage-issueheld',g?.refundReviewOrders,'Refund review; can overlap payment status');mini('stage-checked',g&&g.rows===g.reconciliationFieldRows?g.reconciliationCheckedOrders:null,'Recorded reconciliation checks; not proof of matching');mini('stage-comp',g?.complimentaryUnits,'Complimentary order units; excluded from paid');
  $('sales-scope').textContent=available(o)?o.rowsReviewed+' latest orders checked · '+(o.limitReached?'500-row limit reached':'returned window')+' · '+o.mixedOrdersExcluded+' mixed, '+o.digitalOrdersExcluded+' digital, '+o.unclassifiedOrders+' unverifiable excluded. Includes marketplace gross.':'Order evidence unavailable; existing records unchanged.';
  attention(o,g);
  const states=[c,p,b,t,o,today],ready=states.filter(s=>s?.state==='ready').length,partial=states.filter(s=>s?.state==='partial').length,missing=states.length-ready-partial;
  if(Number.isFinite(data.checkedAt)&&ready>0)lastVerifiedAt=data.checkedAt;
  if(Number.isFinite(data.checkedAt)&&ready===states.length)lastCompleteAt=data.checkedAt;
  $('desk-source-status').textContent=ready+'/'+states.length+' complete · '+partial+' partial · '+missing+' unavailable'+(lastVerifiedAt?' · Last verified read '+when(lastVerifiedAt):' · No verified read this session')+(lastCompleteAt&&lastCompleteAt!==lastVerifiedAt?' · Last complete '+when(lastCompleteAt):'');
  $('desk-source-status').dataset.state=missing?'unavailable':partial?'partial':'ready';$('desk-health').hidden=ready===states.length;
  $('desk-health').textContent=states.some(s=>s?.state==='quota')?'A database quota is blocking some records. Nothing has been reset, marked as zero, or created.':'Some records could not be fully verified. Available sources stay accessible; refresh after recovery.';
 }
 function renderCatalogue(){
  const d=database?.catalogue;
  const body=$('catalogue-rows');body.replaceChildren();
  $('catalogue-table').hidden=true;$('catalogue-pages').hidden=true;
  $('catalogue-empty').hidden=false;
  if(!available(d)){$('catalogue-empty').textContent=database?failureNote(d):'Loading catalogue…';return}
  if(!d.rows.length){$('catalogue-empty').textContent=d.state==='partial'?'No valid records in this incomplete response.':'No catalogue records have been returned.';return}
  const q=$('catalogue-search').value.trim().toLowerCase(),k=$('catalogue-kind').value,s=$('catalogue-status').value;
  const matching=d.rows.filter(r=>(!q||[r.name,r.id,r.venue,r.city,r.day,r.dateLabel].join(' ').toLowerCase().includes(q))&&(!k||k===r.kind)&&(!s||s===r.status));
  if(!matching.length){$('catalogue-empty').textContent='No loaded records match these filters.';return}
  page=Math.min(page,Math.ceil(matching.length/pageSize)-1);
  $('catalogue-empty').hidden=true;$('catalogue-table').hidden=false;
  matching.slice(page*pageSize,page*pageSize+pageSize).forEach(r=>{
   const row=make('tr'),a=make('td'),b=make('td'),c=make('td'),d=make('td'),e=make('td');
   a.append(make('strong',r.name),make('small',name(r.kind)));
   b.append(make('strong',r.day||r.dateLabel||'TBA'),make('small',[r.venue,r.city].filter(Boolean).join(' · ')||'Venue not recorded'));
   const st=make('span',state(r.status),'status');st.dataset.state=r.status;c.append(st);
   d.textContent=r.kind!=='ticketed'?'—':r.tiers===null||r.tiers.partial?'Review tiers':r.tiers.rows.length+' configured';
   const btn=make('button','Inspect','rowbtn');btn.type='button';btn.setAttribute('aria-label','Inspect '+r.name);btn.onclick=()=>{selected=r.id;renderSelection();$('selection').scrollIntoView({block:'nearest',behavior:'auto'})};e.append(btn);
   row.append(a,b,c,d,e);body.append(row);
  });
  $('catalogue-pages').hidden=false;$('page-label').textContent=(page*pageSize+1)+'–'+Math.min(matching.length,(page+1)*pageSize)+' of '+matching.length+(d.state==='partial'?' loaded matches':' matches');$('page-prev').disabled=page===0;$('page-next').disabled=(page+1)*pageSize>=matching.length;
 }
 function renderSelection(){
  const r=available(database?.catalogue)?database.catalogue.rows.find(x=>x.id===selected):null;
  const target=$('selection');target.hidden=!r;if(!r)return;
  $('event-name').textContent=r.name;
  $('event-summary').textContent=name(r.kind)+' · '+state(r.status)+' · '+(r.day||r.dateLabel||'Date TBA')+' · '+([r.venue,r.city].filter(Boolean).join(', ')||'Venue TBA')+' · Ref '+r.id;
  const tl=$('tier-list');tl.replaceChildren();
  if(r.kind!=='ticketed')tl.append(make('li','UGT online ticket sales are not enabled for this event type.'));
  else if(r.tiers===null)tl.append(make('li','Tier records could not be interpreted. Inspect the catalogue.'));
  else{
   for(const t of r.tiers.rows){const li=make('li'),one=make('div');one.append(make('strong',t.name),make('small',t.capacity===null?'Capacity not recorded':t.capacity+' configured capacity'));li.append(one,make('span',t.priceCents===null?'Price unavailable':amount(t.priceCents)));tl.append(li)}
   if(!r.tiers.rows.length)tl.append(make('li','No configured tiers in this record.'));
   if(r.tiers.partial)tl.append(make('li','Some tier data is incomplete. Review the catalogue.'));
  }
  $('sale-note').textContent=r.kind==='ticketed'&&r.status==='published'?'Published is a prerequisite, not proof of availability; inventory, sale window and checkout rules are verified by the payment system.':'This record is not a published UGT ticketed event; do not treat it as open checkout.';
  const poster=$('event-poster');poster.replaceChildren();
  if(r.poster.state==='preview'){
   const img=make('img');img.alt='Saved catalogue poster';img.referrerPolicy='no-referrer';
   img.onerror=()=>{poster.replaceChildren(make('span','Saved image could not load. Review it in Event catalogue.'))};img.src=r.poster.path;poster.append(img);
  }else poster.append(make('span',r.poster.state==='catalogue'?'Artwork recorded. View in the catalogue editor.':'No artwork recorded.'));
  $('poster-note').textContent='Existing catalogue artwork only. New poster and ticket references below do not change this record.';
 }
 function renderLists(){
  const p=database?.production,t=database?.tickets,c=database?.catalogue;
  const render=(source,id,empty,row)=>{
   const el=$(id);el.replaceChildren();
   if(!available(source)){el.append(make('li',database?failureNote(source):'Loading records…'));return}
   if(!source.rows.length){el.append(make('li',source.state==='partial'?'No valid records in this incomplete response.':empty));return}
   for(const r of source.rows.slice(0,12))el.append(row(r));
   if(source.rows.length>12)el.append(make('li','Showing 12 of '+source.rows.length+' loaded records. Open the full module.'));
   else if(source.state==='partial')el.append(make('li','Records are incomplete. Open the full module after recovery.'));
  };
  render(p,'production-list','No production records have been returned.',x=>{
   const li=make('li'),a=make('div');a.append(make('strong',x.name),make('small',[x.school,x.day||'Date TBA',state(x.status)].filter(Boolean).join(' · ')));
   li.append(a,make('span',x.checklist===null?'Readiness unavailable':x.checklist.total===0?'No checklist configured':x.checklist.done+'/'+x.checklist.total+' done'));return li
  });
  render(t,'ticket-list','No ticket records were returned for the past 30 days.',x=>{
   const li=make('li'),a=make('div'),event=available(c)?c.rows.find(r=>r.id===x.eventId):null;
   a.append(make('strong',event?.name||'Event ref '+x.eventId),make('small',x.tier));
   li.append(a,make('span',x.count+' record'+(x.count===1?'':'s')));return li
  })
 }
 async function refresh(){
  if(busy)return;busy=true;$('desk-refresh').disabled=true;$('desk-msg').textContent='Checking existing sources…';$('desk-source-status').textContent='Checking current source availability; previous values are being refreshed.';
  try{
   const r=await fetch('/admin/ticketing/snapshot',{method:'POST',headers:{'Content-Type':'application/json','X-UGT-Ticketing':'1'},body:'{}',cache:'no-store'});
   if(r.status===401){database=null;throw Error('Your session expired. Return to the Control Room and sign in.')}
   if(!r.ok)throw Error('Source check unavailable; no totals have been invented.');
   database=await r.json();
   if(!Number.isFinite(database.checkedAt))throw Error('Source check returned an invalid timestamp.');
   $('desk-msg').textContent='Last check '+when(database.checkedAt);
   updateMetric(database);renderCatalogue();renderSelection();renderLists();
  }catch(e){
   database={catalogue:{state:'unavailable'},production:{state:'unavailable'},bookings:{state:'unavailable'},tickets:{state:'unavailable'}};
   updateMetric(database);renderCatalogue();renderSelection();renderLists();$('desk-msg').textContent=e.message||'Source check unavailable.';
  }finally{busy=false;$('desk-refresh').disabled=false}
 }
 const panels=[...document.querySelectorAll('[data-desk-panel]')],tabs=[...document.querySelectorAll('[data-desk-tab]')];
 function showTab(tab,focus=false){const key=tab.dataset.deskTab;for(const t of tabs){const on=t===tab;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1}for(const p of panels)p.hidden=p.dataset.deskPanel!==key;if(focus)tab.focus()}
 tabs.forEach((tab,index)=>{tab.addEventListener('click',()=>showTab(tab));tab.addEventListener('keydown',e=>{const n=e.key==='ArrowRight'?(index+1)%tabs.length:e.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:null;if(n!==null){e.preventDefault();showTab(tabs[n],true)}})});
 $('desk-refresh').onclick=refresh;
 for(const id of ['catalogue-search','catalogue-kind','catalogue-status'])$(id).addEventListener(id==='catalogue-search'?'input':'change',()=>{page=0;renderCatalogue()});
 $('page-prev').onclick=()=>{page=Math.max(0,page-1);renderCatalogue()};
 $('page-next').onclick=()=>{page++;renderCatalogue()};
 for(const kind of ['poster','ticket']){
  const input=$('ref-'+kind),preview=$('ref-'+kind+'-img'),info=$('ref-'+kind+'-info');
  let object=null;
  const clear=()=>{if(object)URL.revokeObjectURL(object);object=null;preview.removeAttribute('src');preview.hidden=true;info.textContent='No new reference selected.';input.value=''};
  input.onchange=()=>{
   if(object)URL.revokeObjectURL(object);object=null;preview.removeAttribute('src');preview.hidden=true;
   const f=input.files?.[0];if(!f){clear();return}
   if(!/^(image\/png|image\/jpeg|image\/webp)$/.test(f.type)||f.size>12*1024*1024){input.value='';info.textContent='Choose a PNG, JPG or WebP image no larger than 12 MB.';return}
   object=URL.createObjectURL(f);preview.onload=()=>{info.textContent=f.name+' · '+preview.naturalWidth+' × '+preview.naturalHeight+' px · local reference only';preview.hidden=false};preview.onerror=()=>{clear();info.textContent='The image could not be decoded.'};preview.src=object;
  };$('ref-'+kind+'-clear').onclick=clear;
  addEventListener('pagehide',()=>{if(object)URL.revokeObjectURL(object)});
 }
 refresh();
})();
`;

const modules=[
 ['01 · plan','Bookings','Track incoming event requests and enquiry records.','/admin?tab=Bookings'],
 ['02 · catalogue','Events & tiers','Manage event lifecycle, venue, ticket prices and capacity.','/admin?tab=Events'],
 ['03 · produce','Event operations','Crew, checklist items, production readiness and event records.','/admin?tab=Event%20Operations'],
 ['04 · ticket','Orders & guests','Review verified orders, receipts and issued tickets.','/admin?tab=Orders'],
 ['05 · admission','Gate scanner','Validate live ticket entitlement for venue admission.','/admin/gate'],
 ['06 · delivery','Receipt & email delivery','Review delivery status and existing receipt workflows.','/admin/email-delivery'],
 ['07 · reconcile','Payment records','Review recorded collections and balances.','/admin?tab=Payments'],
 ['08 · close','Payout records','Review recorded disbursements after an event.','/admin?tab=Payouts'],
 ['Also','Affiliates','Existing referral applications and administration.','/admin/affiliates'],
];
const stage=(id,label)=>'<div class="stage" id="stage-'+id+'"><span>'+label+'</span><strong>—</strong><small>Checking retained records…</small></div>';
const metric=(id,label,detail)=>'<div class="metric" id="'+id+'"><span class="label">'+label+'</span><strong>Checking…</strong><span>'+detail+'</span></div>';
const option=(v,l)=>'<option value="'+v+'">'+l+'</option>';
const statuses=[['draft','Draft'],['pending_review','Pending review'],['announced','Announced'],['published','Published'],['ongoing','Ongoing'],['sales_paused','Sales paused'],['sold_out','Sold out'],['postponed','Postponed'],['rescheduled','Rescheduled'],['cancelled','Cancelled'],['completed','Completed'],['archived','Archived'],['unknown','Unknown']];
const route=(title,href)=>'<a class="button" href="'+href+'">'+title+' <span aria-hidden="true">→</span></a>';
const tabs=['sales','catalogue','production','design'].map((key,i)=>'<button type="button" role="tab" id="desk-tab-'+key+'" data-desk-tab="'+key+'" aria-controls="desk-panel-'+key+'" aria-selected="'+(i===0)+'" tabindex="'+(i===0?0:-1)+'">'+['Sales','Catalogue','Production','Design'][i]+'</button>').join('');
const ref=(k,l)=>'<article class="ref"><h3>'+l+' reference</h3><p>Compare your approved artwork, composition and branding locally.</p><label for="ref-'+k+'">Choose PNG, JPG or WebP</label><input type="file" id="ref-'+k+'" accept="image/png,image/jpeg,image/webp"><img id="ref-'+k+'-img" class="ref-image" alt="Selected '+l.toLowerCase()+' reference" hidden><div id="ref-'+k+'-info" class="refinfo" role="status">No new reference selected.</div><button type="button" id="ref-'+k+'-clear" class="button">Clear reference</button></article>';
export function ticketingDeskScreen(){
 const nonce=randomBytes(16).toString('base64');
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Event &amp; Ticket Operations · Urban Gang Tour</title><style nonce="${nonce}">${css}${compactCSS}</style></head><body><main id="event-desk-main" class="desk">
 <div class="breadcrumbs"><a href="/admin">Control Room</a><span>›</span><a href="/admin?workspace=events">Events &amp; Ticketing</a><span>›</span><span>Operations desk</span></div>
 <header class="header"><div><span class="eyebrow">01 / Urban Gang Tour · Event operations</span><h1>Events &amp; ticketing</h1><p>Sales, operations and admissions in one place. Nairobi time · existing verified records.</p></div><div class="header-action"><a class="cta" href="/admin?tab=Events">Manage events →</a><a class="button" href="/admin/gate">Gate scanner →</a></div></header>
 <section class="section" aria-label="Verified source status"><div class="sectionhead"><div><h2>Live event records</h2><p class="jsmsg" id="desk-msg" role="status">Checking existing sources…</p></div><button type="button" class="button" id="desk-refresh">Refresh records</button></div><div class="metrics">
 ${metric('metric-value','Paid ticket order value','Checking order records')}
 ${metric('metric-units','Paid ticket units','Checking order records')}
 ${metric('metric-issued','Records issued today','Checking today’s Nairobi date')}
 ${metric('metric-pending','Payment pending','Checking order records')}</div><p id="desk-source-status" class="source-status" role="status">Checking six existing sources…</p><p id="desk-health" class="notice" role="status" hidden></p></section>
 <div class="desk-tabs" role="tablist" aria-label="Events and ticketing workspace">${tabs}</div>
 <section class="panel" id="desk-panel-sales" role="tabpanel" aria-labelledby="desk-tab-sales" data-desk-panel="sales">
 <div class="attention"><div class="attention-head"><h2>Needs attention</h2><p id="attention-note" class="muted" role="status">Checking returned order records…</p></div><div id="attention-items" class="attention-items"></div></div><div class="sectionhead"><div><h2>Ticket status</h2><p id="sales-scope" role="status">Checking classified order window…</p></div><a class="button" href="/admin?tab=Orders">Orders →</a></div>
 <div class="stages">${[['paid','Paid orders'],['failed','Failed payments'],['review','Reconciliation due / unknown'],['issueheld','Issuance held · refund review'],['refund','Fully refunded'],['partial','Partly refunded'],['checked','Reconciliation check recorded'],['comp','Complimentary units']].map(([id,label])=>stage(id,label)).join('')}</div>
 <p class="muted">Active stock reservation totals are not exposed by these sources; pending payments are not holds. Ticket scans, receipt delivery and provider reconciliation remain separate workflows. No refund amount or settled cash is implied.</p>
 <div class="routes">${route('Orders, tickets &amp; refunds','/admin?tab=Orders')}${route('Gate scanner','/admin/gate')}${route('Receipt &amp; email delivery','/admin/email-delivery')}${route('Payment ledger','/admin?tab=Payments')}${route('Paystack evidence','/admin/paystack-report')}${route('Payout records','/admin?tab=Payouts')}</div></section>
 <section class="panel" id="desk-panel-catalogue" role="tabpanel" aria-labelledby="desk-tab-catalogue" data-desk-panel="catalogue" hidden>
  <section class="section" aria-label="Event catalogue"><div class="sectionhead"><div><h2>Event catalogue</h2><p>Search saved catalogue records by name, location, type and lifecycle.</p></div><a class="button" href="/admin?tab=Events">Open full catalogue</a></div><div class="catalogue"><div class="filters"><input id="catalogue-search" type="search" placeholder="Search event or venue" aria-label="Search event or venue"><select id="catalogue-kind" aria-label="Filter event type"><option value="">All event types</option>${[['ticketed','UGT ticketed'],['school','School tour'],['partner','Partner / contracted'],['past','Past client'],['unknown','Unclassified']].map(x=>option(...x)).join('')}</select><select id="catalogue-status" aria-label="Filter event status"><option value="">All statuses</option>${statuses.map(x=>option(...x)).join('')}</select></div><p class="empty" id="catalogue-empty" role="status">Loading catalogue…</p><div class="table-scroll" id="catalogue-table" hidden><table><thead><tr><th>Event</th><th>Date &amp; venue</th><th>Lifecycle</th><th>Ticket tiers</th><th>View</th></tr></thead><tbody id="catalogue-rows"></tbody></table></div><div class="pagination" id="catalogue-pages" hidden><button type="button" id="page-prev">Previous</button><span id="page-label"></span><button type="button" id="page-next">Next</button></div><div id="selection" class="detail" hidden><div><h3 id="event-name"></h3><p id="event-summary"></p><ul class="data-list" id="tier-list"></ul><p class="hint" id="sale-note"></p><a class="button" href="/admin?tab=Events">Review and edit in catalogue →</a></div><div><div class="poster" id="event-poster"></div><p class="hint" id="poster-note"></p></div></div></div></section>
 </section>
 <section class="panel" id="desk-panel-production" role="tabpanel" aria-labelledby="desk-tab-production" data-desk-panel="production" hidden><div class="routes">${route('Bookings','/admin?tab=Bookings')}${route('Event operations','/admin?tab=Event%20Operations')}${route('Checklists','/admin?tab=Checklists')}</div><section class="section"><div class="sectionhead"><div><h2>Production &amp; ticket records</h2><p>Readiness and ticket records are shown separately; matching titles never imply linked database identities.</p></div></div><div class="listgrid"><article><h3>Production readiness</h3><p class="sub">Operational event records · checklist completion</p><ul id="production-list" class="data-list"><li>Loading records…</li></ul><a class="button" href="/admin?tab=Event%20Operations">Manage event operations →</a></article><article><h3>Recent ticket records</h3><p class="sub">Top 20 groups by event and tier over 30 days; not paid sales or admissions.</p><ul id="ticket-list" class="data-list"><li>Loading records…</li></ul><a class="button" href="/admin?tab=Orders">Open orders and tickets →</a></article></div></section>
 </section>
 <section class="panel" id="desk-panel-design" role="tabpanel" aria-labelledby="desk-tab-design" data-desk-panel="design" hidden><section class="artwork" aria-label="Poster and ticket reference workbench"><div class="artworkheader"><span class="eyebrow">Design studio · draft only</span><h2>Poster &amp; ticket references</h2><p>Review exact design references before approving new templates. Existing event posters, issued tickets and QR verification remain unchanged.</p></div><div class="artworkbody">${ref('poster','Poster')}${ref('ticket','Ticket')}</div><div class="artworkfoot">Local image previews are not uploaded or saved. No replacement template is applied, no real ticket is generated, and no payment is initiated. Approved event posters remain editable in the Event catalogue. New ticket template changes will be applied separately after the owner supplies and confirms the exact design.</div></section>
 </section><details class="desk-details"><summary>Catalogue, bookings and production counts</summary><div class="metrics">${metric('metric-catalogue','Event catalogue','Checking catalogue records')}${metric('metric-bookings','New bookings','Checking booking system')}${metric('metric-production','Active productions','Checking operations records')}${metric('metric-tickets','Ticket groups · 30 days','Checking ticket records')}</div><div class="routes">${route('Affiliates','/admin/affiliates')}${route('Event catalogue','/admin?tab=Events')}${route('Bookings','/admin?tab=Bookings')}</div></details>
 <p class="foot">Owner-only desk · Paystack remains the public ticket checkout provider. No issuance, admissions or financial actions happen on this page.</p>
 </main><script nonce="${nonce}">${client}</script></body></html>`,{headers:{...BASE_HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src 'self' blob:; connect-src 'self'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"' 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
}
