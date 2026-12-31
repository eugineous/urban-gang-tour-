import {randomBytes} from 'node:crypto';
import {financeWorkspacePanel,financeWorkspaceCSS,financeWorkspaceJS} from './finance-summary.mjs';
import {salesWorkspaceFragment,salesWorkspaceCSS,salesWorkspaceScript} from '../commerce-workspaces/dashboard.mjs';
import {activityMarkup,activityCss,activityScript} from '../activity-timeline/ui.mjs';
const origin='https://urbangangtour.co.ke';
const tab=(name,label,detail,tag='Database')=>({label,href:'/admin?tab='+encodeURIComponent(name),detail,tag});
const direct=(href,label,detail,tag='Connected tool')=>({href,label,detail,tag});
export const departments=[
 {id:'finance',label:'Finance',icon:'finance',subtitle:'Review the ledger, expenses, invoices and payout records.',tools:[
  direct('/admin/finance-ledger','Company accounts & historical ledger','Verified M-Pesa, contracts, expenses and reconciliation history; separate from online sales.','Private finance'),
  direct('/admin/paystack-report','Paystack annual report','Read-only KES merchant volume and successful main-account settlement evidence.','Paystack'),
  tab('Payments','Payments','Provider-confirmed payment and settlement records.'),
  tab('Invoices','Invoices','Invoice preparation and records.'),
  tab('Expenses','Expenses','Company expense tracking.'),
  tab('Payouts','Payouts','Disbursement records and reconciliation.'),
  tab('Budgeter','Budget planner','Event and company budgets and planning.'),
 ]},
 {id:'communications',label:'Communications',icon:'mail',subtitle:'One place for conversations, follow-ups and customer correspondence.',tools:[
  direct('/admin/mail?tab=history','Conversation desk','Gmail and Zoho correspondent history, actual replies, saved contacts and job activity.','Email'),
  direct('/admin/mail','Mail Studio','Inbox, drafts, bulk email and newsletters.','Email'),
  direct('/admin/whatsapp','WhatsApp Business setup','Retained access to existing business settings; automatic operations paused.','Legacy'),
  tab('Contacts','Contacts','School, partner and client records.'),
  tab('Inbox','Legacy email inbox','Existing Gmail and booking correspondence views.','Legacy'),
  tab('Comms','Communications tools','Existing announcements and message configuration.','Legacy'),
 ]},
 {id:'social',label:'Social Media',icon:'social',subtitle:'Manage social accounts, content, media and public-facing brand assets.',tools:[
  direct('/admin/social#conversation-desk','Social conversation desk','Facebook and Instagram account-specific messages, replies and activity.','Meta'),
  direct('/admin/social','Social Operator','Comments, publishing and scheduling.','Meta'),
  tab('Magazine','Magazine publishing','Prepare monthly issues, review PDF and carousel, set pricing and manage publication.','Magazine'),
  direct('/admin/youtube','YouTube Operator','Multiple channel connections, scope checks and published video comments.','YouTube'),
  {href:'https://chatgpt.com/plugins/plugins_6b3653954b008191aba5319f40993a15',label:'TikTok Operator',detail:'Official TikTok Social MCP consent and supported organic tools.',tag:'External approval',external:true},
  tab('Gallery','Media library','Owned photos and videos, rights and gallery publication.'),
  tab('Website','Website studio','Review and edit approved website content.'),
  tab('Site & SEO','Site & SEO','Metadata, indexing and search visibility.'),
  tab('Traffic','Traffic & analytics','Site traffic and measurement.'),
  direct('/admin/trivia','TV trivia & replies','Existing TV engagement tools.','Existing tool'),
  tab('Content','Stories & content','Retained story drafts and editorial library.','Editorial archive'),
  tab('Urban News','Urban News archive','Retained editorial desk; public general newsroom is retired.','Editorial archive'),
  tab('Newsroom','Story pitches','Historical story submissions and drafts.','Editorial archive'),
 ]},
 {id:'events',label:'Events & Ticketing',icon:'ticket',subtitle:'From enquiries and production to guest orders and gate scanning.',tools:[
  tab('Events','Event catalogue','Create, review and manage school, campus and public events.'),
  tab('Bookings','Bookings','Manage school and corporate event requests.'),
  tab('Event Operations','Event operations','Run-of-show, crew and production preparation.'),
  direct('/admin/ticketing','Events & ticket operations','Event administration, ticket tiers, design workbench and gate tools.','Ticketing'),
  tab('Orders','Tickets & orders','Check paid orders, receipts and e-tickets.'),
  direct('/admin/gate','Gate scanner','Online gate validation and admission.','Ticketing'),
  direct('/admin/email-delivery','Receipt & email delivery','Delivery status for receipts, enquiries and follow-ups.','Delivery'),
 ]},
 {id:'commerce',label:'Commerce',icon:'shop',subtitle:'Product catalogue, merchandise fulfilment and permitted promotions.',tools:[
  tab('Products','Products','Catalogue, stock and merchandise product records.'),
  tab('Merch Desk','Merch desk','Fulfilment and order handling.'),
  tab('Marketplace','Marketplace','Existing marketplace event and sales settings.'),
  tab('Promos','Discounts & promos','Code eligibility, dates and discounts.'),
  tab('Campaigns','Campaigns','Approved promotion and content campaigns.'),
  tab('Reviews','Reviews','Customer reviews and feedback.'),
  direct('/admin/affiliates','Affiliates','Existing affiliate administration.','Existing tool'),
 ]},
 {id:'operations',label:'Company Operations',icon:'briefcase',subtitle:'Keep the company’s teams, work and business records organized.',tools:[
  tab('Pipeline','Leads & pipeline','Prospects, school and partnership follow-ups.'),
  direct('/admin/document-vault','Company document vault','Private business files, contracts, company guides and linked originals.','Private records'),
  tab('Documents','Issued documents & templates','Create and retrieve numbered operational and event documents.'),
  tab('Suppliers','Suppliers','Supplier and vendor records.'),
  tab('Checklists','Checklists','Team assignments and operational tasks.'),
  tab('People','Audience & people','Existing audience and customer records.'),
 ]},
 {id:'system',label:'Administration',icon:'settings',subtitle:'Access, security, connected tools and the AI operating department.',tools:[
  direct('/admin/ai-ops','AI Operations','Owner-approved mailbox and social grants, work queue and workflow settings.','Dot'),
  tab('Connected Tools','Connected tools','Scoped integrations and authorized apps.'),
  tab('Admins','Admins & roles','Staff access and permissions.'),
  tab('Security','Security','Authentication and account security controls.'),
  tab('Sessions','Signed-in devices','Review and revoke active sessions.'),
  tab('System','System health','Service and configuration diagnostics.'),
  direct('/admin/privacy','Privacy requests','Review existing private information requests.','Existing tool'),
  direct('/admin/accessibility','Accessibility','Accessibility administration.','Existing tool'),
 ]},
];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const wsHref=id=>id==='overview'?'/admin':'/admin?workspace='+encodeURIComponent(id);
const ownerOnly=(c,o)=>!!c&&c.version===2&&typeof o==='string'&&o.length>0&&c.email===o;
const commonHeaders={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const icons={
 overview:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
 social:'<circle cx="7" cy="7" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 9l7 6M8 16l-3 3M16 7l3-3"/>',
 ticket:'<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6z"/><path d="M15 5v2m0 3v2m0 3v2"/>',
 shop:'<path d="M4 8h16l-1 13H5L4 8zM8 8V6a4 4 0 0 1 8 0v2"/>',
 finance:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 15h3m-3-4h10m-4 4h4"/>',
 briefcase:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12h18m-11 0v3h4v-3"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2m10-10 2-2"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>', arrow:'<path d="M5 12h13m-5-5 5 5-5 5"/>',
 shield:'<path d="M12 3 4 6v6c0 4 3 7 8 9 5-2 8-5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
};
function icon(name,cls=''){return '<svg class="'+esc(cls)+'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.overview)+'</svg>'}
const link=(item,klass='')=>'<a class="'+esc(klass)+'" href="'+esc(item.href)+'"'+(item.external?' target="_blank" rel="noopener noreferrer"':'')+'>'+esc(item.label)+'</a>';
const deptNav=(active)=>'<a class="ugt-nav-item" '+(active==='overview'?'aria-current="page" ':'')+'href="/admin">'+icon('overview')+'<span>Overview</span></a>'+departments.map(d=>'<a class="ugt-nav-item" '+(active===d.id?'aria-current="page" ':'')+'href="'+wsHref(d.id)+'">'+icon(d.icon)+'<span>'+esc(d.label)+'</span></a>').join('');
const logo='<span class="ugt-mark"><img src="/assets/ugt-logo.png" alt="Urban Gang Tour"></span>';
const brand=logo+'<span><strong>Urban Gang Tour</strong><small>CONTROL ROOM</small></span>';
const toolCards=d=>d.tools.map(x=>'<a class="ugt-tool" data-search="'+esc(d.label+' '+x.label+' '+x.detail+' '+x.tag)+'" href="'+esc(x.href)+'"'+(x.external?' target="_blank" rel="noopener noreferrer"':'')+'><span class="ugt-tool-tag">'+esc(x.tag)+'</span><strong>'+esc(x.label)+'</strong><span class="ugt-tool-detail">'+esc(x.detail)+'</span><span class="ugt-tool-open">Open '+icon('arrow')+'</span></a>').join('');
function statusCard(key,label,detail,href){return '<a class="ugt-status-card" href="'+esc(href)+'"><span class="ugt-status-label">'+esc(label)+'</span><strong data-stat="'+key+'">—</strong><span class="ugt-status-detail" data-detail="'+key+'">'+esc(detail)+'</span></a>'}
const workspaceKeys={overview:['today','worklist','mail','social','youtube','ops'],communications:['mail'],social:['social','youtube'],events:['worklist'],commerce:[],finance:['today'],operations:['worklist'],system:['ops','mail','social','youtube']};
const providerKeys=new Set(['mail','social','youtube','ops']);
function statusCards(active,group='all'){
 const all=[
  ['mail','Mailboxes','Checking Gmail and Zoho…','/admin/mail'],['social','Meta accounts','Checking stored grants…','/admin/social'],['youtube','YouTube channels','Checking authorized channels…','/admin/youtube'],['ops','Dot connection','Checking private permissions…','/admin/ai-ops'],['today','Today’s confirmed sales','Checking ledger…','/admin?tab=Orders'],['worklist','Open work','Checking operations queue…','/admin?tab=Pipeline']
 ];
 const selected=(workspaceKeys[active]||[]).filter(k=>group==='all'||(group==='provider'?providerKeys.has(k):!providerKeys.has(k)));
 return selected.length?'<div class="ugt-status-grid">'+selected.map(k=>all.find(x=>x[0]===k)).filter(Boolean).map(x=>statusCard(...x)).join('')+'</div>':'';
}
const isArchive=x=>x.tag==='Legacy'||x.tag==='Editorial archive';
function statusSections(active){
 const performance=statusCards(active,'business'),connections=statusCards(active,'provider');
 if(!performance&&!connections)return '';
 const section=(title,body,subtitle)=>body?'<section class="ugt-live-panel"><div class="ugt-section-head"><div><h2>'+title+'</h2><p>'+subtitle+'</p></div></div>'+body+'</section>':'';
 return '<section class="ugt-live-status"><div class="ugt-live-head"><span id="ugt-updated" role="status">Checking connections and available data…</span><button id="ugt-refresh" class="ugt-button" type="button">Refresh status</button></div>'+section('Company performance',performance,'Confirmed sales and work queues; unavailable sources never count as zero.')+section('Service connections',connections,'Stored grants and permissions, not continuous provider verification.')+'<p id="ugt-health" class="ugt-health" hidden role="status"></p></section>';
}
const assetsCSS=String.raw`
.ugt-console{--u-paper:#f7f5f7;--u-surface:#fff;--u-ink:#211c23;--u-muted:#655e69;--u-line:#e4dfe5;--u-accent:#c60073;--u-dark:#211925;--u-rose:#faedf4;--u-ok:#196b48;--u-warn:#87531b;--u-bad:#9b2942;color:var(--u-ink);background:var(--u-paper);font:14px/1.5 Inter,Arial,system-ui,sans-serif;margin:0;min-height:100dvh}
.ugt-console *,.ugt-workspace-bar *{box-sizing:border-box}.ugt-console a,.ugt-workspace-bar a{color:inherit;text-decoration:none}.ugt-console button,.ugt-console input,.ugt-workspace-bar button{font:inherit}.ugt-console button,.ugt-console a,.ugt-console summary,.ugt-workspace-bar a,.ugt-workspace-bar summary{touch-action:manipulation}.ugt-console :is(a,button,input,summary):focus-visible,.ugt-workspace-bar :is(a,button,summary):focus-visible{outline:3px solid #10a0b3;outline-offset:3px}.ugt-console svg,.ugt-workspace-bar svg{width:20px;height:20px;flex:none}.ugt-layout{display:grid;grid-template-columns:240px minmax(0,1fr);min-height:100dvh}.ugt-side{background:var(--u-dark);color:#f8f0f6;position:sticky;top:0;height:100dvh;overflow:auto;display:flex;flex-direction:column;padding:24px 14px}.ugt-brand{display:flex;align-items:center;gap:11px;padding:8px 10px 24px;min-width:0}.ugt-mark{width:47px;height:47px;display:grid;place-items:center;background:white;border-radius:13px;overflow:hidden;flex:none}.ugt-mark img{width:100%;height:100%;object-fit:contain;padding:5px}.ugt-brand strong,.ugt-brand small{display:block}.ugt-brand strong{font-size:15px;line-height:1.18;letter-spacing:-.03em}.ugt-brand small{font-size:10px;color:#c8b5c7;letter-spacing:.12em;margin-top:4px;font-weight:700}.ugt-side-label{padding:16px 12px 9px;color:#bbaabd;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.16em}.ugt-nav-item{display:flex;align-items:center;gap:10px;padding:11px 12px;min-height:44px;border-radius:11px;font-weight:650;color:#eee5ed!important;margin:3px 0}.ugt-nav-item svg{color:#c9b6c9}.ugt-nav-item:hover{background:#3a2b3b}.ugt-nav-item[aria-current=page]{background:#c60073;color:#fff!important}.ugt-nav-item[aria-current=page] svg{color:#fff}.ugt-side-foot{margin-top:auto;padding:20px 12px 8px;color:#b9a8ba;font-size:12px;border-top:1px solid #473948}.ugt-side-foot strong{display:block;color:#fff}.ugt-main{min-width:0;padding:0 clamp(16px,3.5vw,42px) 46px;max-width:1540px;width:100%;margin:0 auto}.ugt-top{display:flex;justify-content:space-between;align-items:center;gap:14px;min-height:84px;border-bottom:1px solid var(--u-line);padding:14px 0}.ugt-crumb{color:var(--u-muted);font-size:12px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}.ugt-crumb strong{color:var(--u-ink)}.ugt-top-actions{display:flex;align-items:center;gap:10px}.ugt-pill{display:inline-flex;align-items:center;gap:6px;padding:7px 11px;border:1px solid var(--u-line);background:white;border-radius:100px;font-size:12px;font-weight:650;white-space:nowrap}.ugt-pill svg{width:14px;height:14px;color:#196b48}.ugt-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:10px 15px;min-height:44px;border-radius:10px;border:1px solid var(--u-line);background:var(--u-surface);color:var(--u-ink);font-weight:700;cursor:pointer;white-space:normal}.ugt-button:hover{border-color:#c60073}.ugt-button.primary{border-color:var(--u-accent);background:var(--u-accent);color:white}.ugt-button:disabled{opacity:.5}.ugt-hero{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;padding:30px 0 22px}.ugt-hero h1{font-weight:820;line-height:1.07;font-size:clamp(29px,5vw,43px);letter-spacing:-.045em;margin:4px 0 9px}.ugt-hero p{margin:0;color:var(--u-muted);max-width:690px;font-size:15px}.ugt-eyebrow{font-size:11px;font-weight:760;color:var(--u-accent);letter-spacing:.095em;text-transform:uppercase}.ugt-hero>div:first-child{min-width:0;flex:1}.ugt-hero-actions{display:flex;flex:0 0 auto;flex-wrap:wrap;justify-content:flex-end;gap:8px;max-width:100%}.ugt-section-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:27px 0 12px}.ugt-section-head h2{font-size:20px;letter-spacing:-.025em;margin:0}.ugt-section-head p{color:var(--u-muted);margin:4px 0 0;font-size:12px}.ugt-status-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:10px} .ugt-status-card{background:#fff;border:1px solid var(--u-line);border-radius:15px;padding:14px;display:flex;flex-direction:column;gap:4px;min-width:0;min-height:110px}.ugt-status-card:hover{border-color:var(--u-accent)}.ugt-status-label{color:var(--u-muted);font-size:12px;font-weight:650}.ugt-status-card strong{font-size:clamp(20px,2.6vw,24px);line-height:1.12;font-weight:780;letter-spacing:-.035em;overflow-wrap:anywhere}.ugt-status-detail{font-size:11px;line-height:1.4;color:var(--u-muted);overflow-wrap:anywhere}.ugt-status-card[data-state=ready] strong{color:#216748}.ugt-status-card[data-state=quota] strong,.ugt-status-card[data-state=unavailable] strong{color:#96283b}.ugt-status-card[data-state=pending] strong,.ugt-status-card[data-state=partial] strong{color:#87531b}.ugt-health{display:flex;align-items:flex-start;gap:9px;padding:12px 14px;border:1px solid #eddbcd;background:#fffaf3;color:#6c4a2e;border-radius:12px;margin:12px 0 0}.ugt-health[hidden]{display:none}.ugt-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:14px}.ugt-dept-card,.ugt-tool{background:white;border:1px solid var(--u-line);border-radius:17px;padding:18px;min-width:0;display:flex;flex-direction:column;gap:9px;transition:transform .18s,border-color .18s}.ugt-dept-card:hover,.ugt-tool:hover{border-color:#c60073;transform:translateY(-2px)}.ugt-dept-head{display:flex;justify-content:space-between;align-items:center;gap:10px}.ugt-dept-icon{display:grid;place-items:center;width:44px;height:44px;background:var(--u-rose);color:var(--u-accent);border-radius:12px}.ugt-dept-icon svg{height:22px;width:22px}.ugt-count{font-size:11px;font-weight:700;color:var(--u-muted);background:#f6f3f6;border-radius:100px;padding:5px 9px}.ugt-dept-card strong,.ugt-tool strong{font-size:18px;line-height:1.2;letter-spacing:-.025em;overflow-wrap:anywhere}.ugt-dept-card p,.ugt-tool-detail{color:var(--u-muted);line-height:1.5;margin:0;font-size:13px;overflow-wrap:anywhere}.ugt-dept-links{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:5px}.ugt-dept-links li{font-size:11px;padding:5px 7px;border-radius:6px;background:#f7f4f6;color:#5b515c}.ugt-open,.ugt-tool-open{display:flex;align-items:center;justify-content:space-between;color:#a0005d;font-weight:750;font-size:13px;margin-top:auto;padding-top:7px}.ugt-tool-tag{font-size:10px;line-height:1.25;letter-spacing:.07em;text-transform:uppercase;font-weight:800;color:#8b1b57;background:#fbeef6;align-self:flex-start;border-radius:6px;padding:6px 8px;max-width:100%;overflow-wrap:anywhere}.ugt-tool-detail{margin-bottom:5px} .ugt-tool{min-height:152px}.ugt-archive{margin-top:14px;border:1px solid var(--u-line);background:white;border-radius:14px;padding:12px 15px}.ugt-archive summary{cursor:pointer;font-weight:750;min-height:44px;display:flex;align-items:center;color:var(--u-muted)}.ugt-archive .ugt-grid{margin-top:9px}.ugt-note{background:#fff;border:1px solid var(--u-line);border-radius:15px;padding:15px 17px;color:var(--u-muted);font-size:13px;line-height:1.55}.ugt-note strong{color:var(--u-ink)}.ugt-search{width:min(390px,100%);display:flex;align-items:center;gap:9px;padding:0 11px;border:1px solid var(--u-line);background:white;border-radius:12px;min-height:44px;color:var(--u-muted)}.ugt-search input{width:100%;min-width:0;border:0;background:none;min-height:44px;outline:none;font-size:16px;color:var(--u-ink)}.ugt-search:focus-within{outline:2px solid #10a0b3;outline-offset:1px}.ugt-search-results{margin-top:12px}.ugt-search-results[hidden],.ugt-grid[hidden],.ugt-tool[hidden]{display:none}.ugt-muted{color:var(--u-muted);font-size:12px}.ugt-footer{margin-top:26px;border-top:1px solid var(--u-line);padding:16px 0;color:var(--u-muted);display:flex;gap:12px;justify-content:space-between;flex-wrap:wrap;font-size:11px}.ugt-footer a{font-weight:650;color:#9b165e}.ugt-mobile-menu{display:none}.ugt-empty{padding:20px 0;color:var(--u-muted)}.ugt-legacy-frame{display:flex;gap:8px}
@media(max-width:980px){.ugt-layout{grid-template-columns:193px minmax(0,1fr)}.ugt-side{padding:18px 9px}.ugt-nav-item{font-size:13px}.ugt-hero{flex-direction:column;align-items:flex-start}.ugt-hero-actions{justify-content:flex-start}}
@media(max-width:700px){.ugt-layout{display:block}.ugt-side{display:none}.ugt-main{padding:0 14px 96px}.ugt-top{min-height:68px;flex-wrap:wrap;gap:10px}.ugt-top-actions{gap:6px}.ugt-top-actions .ugt-pill{display:none}.ugt-mobile-menu{display:block;position:relative}.ugt-mobile-menu summary{list-style:none;min-height:44px;display:flex;align-items:center;gap:8px;background:#211925;color:white;padding:10px 12px;border-radius:11px;font-weight:700;cursor:pointer}.ugt-mobile-menu summary::-webkit-details-marker{display:none}.ugt-mobile-menu nav{position:absolute;top:52px;left:0;z-index:50;background:#211925;border-radius:13px;padding:10px;width:min(290px,calc(100vw - 26px));max-height:72vh;overflow:auto;box-shadow:0 15px 45px #21192544}.ugt-hero{padding:23px 0 15px;gap:14px}.ugt-hero h1{font-size:32px}.ugt-hero p{font-size:14px}.ugt-status-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.ugt-status-card{padding:12px;min-height:106px}.ugt-status-card strong{font-size:20px}.ugt-status-label{font-size:11px}.ugt-grid{grid-template-columns:1fr;gap:10px}.ugt-dept-card,.ugt-tool{padding:15px}.ugt-tool{min-height:125px}.ugt-button{padding:10px 12px}.ugt-section-head{margin-top:23px}.ugt-search{width:100%}.ugt-dock{display:flex!important}.ugt-crumb{display:none}}
@media(min-width:701px){.ugt-dock{display:none!important}}.ugt-dock{position:fixed;bottom:0;left:0;right:0;background:#fff;border-top:1px solid var(--u-line);box-shadow:0 -5px 24px #2616260c;padding:5px 4px calc(5px + env(safe-area-inset-bottom));z-index:40;justify-content:space-around;gap:3px}.ugt-dock a{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:50px;min-width:0;flex:1;gap:3px;font-size:10px;font-weight:650;color:var(--u-muted);text-align:center}.ugt-dock a[aria-current=page]{color:var(--u-accent)}.ugt-dock svg{width:20px;height:20px}.ugt-console [hidden]{display:none!important}.ugt-live-status{margin-top:15px}.ugt-live-head{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap;color:var(--u-muted);font-size:12px}.ugt-live-head>span{flex:1;min-width:140px}.ugt-live-head>.ugt-button{min-width:108px}.ugt-live-panel .ugt-section-head{margin-top:12px}.ugt-live-panel+.ugt-live-panel{margin-top:20px}.ugt-console .ugt-status-card{transition:box-shadow .15s ease,border-color .15s ease}.ugt-console .ugt-status-card:hover{box-shadow:0 7px 22px #37223d0c}
@media(prefers-reduced-motion:reduce){.ugt-console *{scroll-behavior:auto!important;transition:none!important;animation:none!important}}
`;
const legacyCSS=String.raw`
.ugt-workspace-bar{font:14px/1.4 Inter,Arial,system-ui,sans-serif;background:#211925;color:#fff;padding:9px clamp(10px,2vw,24px);display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;position:sticky;top:0;z-index:100;box-sizing:border-box;border-bottom:3px solid #c60073}.ugt-workspace-bar *{box-sizing:border-box}.ugt-workspace-bar a{color:white;text-decoration:none}.ugt-workspace-bar a:focus-visible,.ugt-workspace-bar summary:focus-visible{outline:3px solid #10cddd;outline-offset:3px}.ugt-workspace-brand{display:flex;align-items:center;gap:8px;font-weight:760;min-height:44px}.ugt-workspace-brand img{width:36px;height:36px;background:white;object-fit:contain;border-radius:8px;padding:3px}.ugt-workspace-label{color:#d3c0d1;font-size:12px;font-weight:600;overflow-wrap:anywhere}.ugt-workspace-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.ugt-workspace-actions>a,.ugt-workspace-actions summary{display:flex;align-items:center;min-height:44px;padding:9px 11px;border:1px solid #665268;border-radius:10px;cursor:pointer;font-weight:700;list-style:none;gap:6px}.ugt-workspace-actions summary::-webkit-details-marker{display:none}.ugt-workspace-actions details{position:relative}.ugt-workspace-actions nav{position:absolute;right:0;top:52px;background:#2d222f;border:1px solid #6f5970;box-shadow:0 14px 35px #0005;padding:9px;border-radius:12px;width:min(285px,calc(100vw - 24px));max-height:72vh;overflow:auto;z-index:110}.ugt-workspace-actions nav a{display:flex;align-items:center;gap:9px;padding:12px;border-radius:8px;min-height:44px}.ugt-workspace-actions nav a[aria-current=page]{background:#c60073}.ugt-workspace-actions nav a:hover{background:#5b3b59}.ugt-workspace-bar svg{width:18px;height:18px;flex:none}.ugt-workspace-bar~*{min-width:0}body:has(.ugt-workspace-bar) .cr-shell{--cr-accent:#c60073;--cr-border:#e4dfe5;--cr-surface:white;background:#f7f5f7!important}/* React AdminApp supplies its own brand and sign-out. Keep the outer department navigation without rendering a second logo/title. */body:has(.cr-shell .cr-topbar .cr-brand) .ugt-workspace-bar .ugt-workspace-brand{display:none!important}body:has(.ugt-workspace-bar) .cr-shell .cr-topbar{position:relative!important;top:auto;background:white!important;min-height:60px}body:has(.ugt-workspace-bar) .cr-shell .cr-layout{display:block!important;min-height:auto!important;grid-template-columns:minmax(0,1fr)!important}body:has(.ugt-workspace-bar) .cr-shell .cr-sidebar,body:has(.ugt-workspace-bar) .cr-shell .cr-menu-toggle,body:has(.ugt-workspace-bar) .cr-shell .cr-phone-dock,body:has(.ugt-workspace-bar) .cr-shell .cr-scrim,body:has(.ugt-workspace-bar) .cr-shell .cr-back{display:none!important}body:has(.ugt-workspace-bar) .cr-shell .cr-main{padding:clamp(12px,3vw,32px) clamp(12px,3vw,40px) 48px!important;max-width:1440px!important;margin:auto!important;width:100%!important;min-width:0!important}body:has(.ugt-workspace-bar) .cr-shell .cr-page-head{margin-bottom:18px}body:has(.ugt-workspace-bar) .cr-shell .cr-page-head h1{font-size:clamp(25px,4vw,36px);letter-spacing:-.035em}body:has(.ugt-workspace-bar) .cr-shell .cr-card{border-radius:16px}body:has(.ugt-workspace-bar) .cr-shell table{max-width:100%;overflow:auto;overscroll-behavior-x:contain}body:has(.ugt-workspace-bar) .cr-shell input,body:has(.ugt-workspace-bar) .cr-shell textarea,body:has(.ugt-workspace-bar) .cr-shell select{font-size:16px;max-width:100%}body:has(.ugt-workspace-bar) .cr-shell :is(button,a,input,select,textarea):focus-visible{outline:3px solid #10a0b3;outline-offset:2px}
[data-ugt-unverified-records]{font-size:0!important}[data-ugt-unverified-records]::after{content:'Records are not verified — retry after service recovers.';font-size:14px;line-height:1.45}.ugt-read-warning{background:#fff8ec;border:1px solid #ead4b4;color:#5d421c;padding:12px 14px;font:650 13px/1.5 Inter,Arial,system-ui,sans-serif;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere}.ugt-read-warning[hidden]{display:none!important}.ugt-read-warning a[data-ugt-finance-fallback]{display:inline-flex;align-items:center;min-height:44px;margin:4px 0 0 8px;padding:5px 10px;border:1px solid #ad1264;border-radius:9px;color:#95004e;text-decoration:underline;background:#fff;font-weight:750}.ugt-read-warning a[data-ugt-finance-fallback]:focus-visible{outline:3px solid #10cddd;outline-offset:3px}[data-ugt-unavailable-title]{font-size:0!important}[data-ugt-unavailable-title]::after{content:"Orders unavailable";font-size:18px;line-height:1.3}[data-ugt-unavailable-promo]{font-size:0!important}[data-ugt-unavailable-promo]::after{content:"Promotions unavailable — retry when the database is available.";font-size:14px;line-height:1.45}.ugt-workspace-warning{color:#ffd8a6;font-size:12px;font-weight:700}.ugt-workspace-warning[hidden]{display:none!important}@media(max-width:560px){.ugt-workspace-bar{gap:5px 9px;padding:6px 10px;position:relative}.ugt-workspace-label{display:none}.ugt-workspace-brand{font-size:13px;gap:6px}.ugt-workspace-brand img{width:30px;height:30px}.ugt-workspace-actions>a,.ugt-workspace-actions summary{font-size:12px;padding:6px 8px}.ugt-workspace-actions details{position:static}.ugt-workspace-actions nav{top:100%;left:10px;right:10px;width:auto;max-height:65vh}body:has(.ugt-workspace-bar) .cr-shell .cr-topbar{padding:0 12px!important;height:58px}body:has(.ugt-workspace-bar) .cr-shell .cr-brand strong{font-size:15px!important}body:has(.ugt-workspace-bar) .cr-shell .cr-main{padding:13px 12px 36px!important}}@media(prefers-reduced-motion:reduce){.ugt-workspace-bar *{transition:none!important;animation:none!important}}
`;
const browserScript=String.raw`
(()=>{const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)];
 const scope=document.body.dataset.workspace||'overview';
 const date=new Intl.DateTimeFormat('en-KE',{weekday:'long',day:'numeric',month:'long',timeZone:'Africa/Nairobi'}).format(new Date());if($('ugt-date'))$('ugt-date').textContent=date+' · Nairobi';
 const search=$('ugt-search'),res=$('ugt-search-results'),cards=$('ugt-departments'),tools=$('ugt-tools');if(search&&res){const candidates=all('#ugt-search-results .ugt-tool');search.addEventListener('input',()=>{let q=search.value.trim().toLowerCase();let n=0;for(const c of candidates){const match=!!q&&(c.dataset.search||'').toLowerCase().includes(q);c.hidden=!match;if(match)n++}res.hidden=!q;if(cards)cards.hidden=!!q;if(tools)tools.hidden=!!q;$('ugt-search-count').textContent=q?(n+' matching '+(n===1?'tool':'tools')):'';$('ugt-no-matches').hidden=n!==0});search.addEventListener('keydown',e=>{if(e.key==='Escape'){search.value='';search.dispatchEvent(new Event('input'))}})}
 function update(key,value,detail,state){for(const x of all('[data-stat="'+key+'"]')){x.textContent=value;x.closest('.ugt-status-card').dataset.state=state}for(const x of all('[data-detail="'+key+'"]'))x.textContent=detail}
 const fmt=n=>new Intl.NumberFormat('en-KE',{style:'currency',currency:'KES',maximumFractionDigits:0}).format(n);
 const unavailable=(k,r)=>update(k,r.state==='quota'?'Capacity limit':'Not verified',r.state==='quota'?'Database provider capacity is temporarily exhausted. Records remain preserved.':'Could not check this source. Existing records are unchanged.',r.state);
 function render(d){
  if(d.mail){if(d.mail.state==='ready')update('mail',String(d.mail.count),d.mail.count?'Gmail and Zoho stored connections':'No receiving mailbox linked',d.mail.count?'ready':'pending');else unavailable('mail',d.mail)}
  if(d.social){if(d.social.state==='ready')update('social',String(d.social.connected),d.social.publish+' have publishing permission · '+d.social.webhooks+' subscribed',d.social.connected?'ready':'pending');else unavailable('social',d.social)}
  if(d.youtube){if(d.youtube.state==='ready')update('youtube',String(d.youtube.count),d.youtube.comments+' with comment scope · writes disabled',d.youtube.count?'ready':'pending');else unavailable('youtube',d.youtube)}
  if(d.whatsapp){if(d.whatsapp.state==='ready')update('whatsapp',d.whatsapp.connected?'Connected':d.whatsapp.mode==='test'?'Test only':'Not connected',d.whatsapp.connected?'Production grant saved':'Finish business authorization in WhatsApp setup',d.whatsapp.connected?'ready':'pending');else unavailable('whatsapp',d.whatsapp)}
  if(d.ops){if(d.ops.state==='ready')update('ops',d.ops.connected?'Authorized':d.ops.active?'Consent needed':'Inactive',d.ops.connected?'Owner-approved direct access'+(d.ops.recentWork===null||d.ops.recentWork===undefined?'':' · '+d.ops.recentWork+' retained work items'):d.ops.active?'Complete the one-time ChatGPT grant':'Configure AI Operations permissions',d.ops.connected?'ready':'pending');else unavailable('ops',d.ops)}
  if(d.today){if(d.today.state==='ready'||d.today.state==='partial')update('today',fmt(d.today.revenue),d.today.orders+' paid orders'+(d.today.state==='partial'?' · partial ledger view':' · confirmed, EAT'),d.today.state);else unavailable('today',d.today)}
  if(d.worklist){if(d.worklist.state==='ready'||d.worklist.state==='partial')update('worklist',String(d.worklist.count)+(d.worklist.state==='partial'?'+':''),d.worklist.state==='partial'?'Some sources unavailable; visible tasks only':'Verified accessible queue sources',d.worklist.state);else unavailable('worklist',d.worklist)}
  if(d.today||d.worklist){const rows=[d.today,d.worklist].filter(Boolean),blocked=rows.some(r=>r.state==='quota'),bad=rows.some(r=>r.state==='unavailable'||r.state==='quota'||r.state==='partial');const warning=$('ugt-health');if(warning){warning.hidden=!bad;warning.textContent=blocked?'Database quota is blocking some company records. No financial or order totals have been invented. Existing data is unchanged.':'Some database sources are currently unavailable or incomplete. Existing records are unchanged; retry when the service recovers.'}}
  if($('ugt-updated'))$('ugt-updated').textContent='Connection status checked '+new Intl.DateTimeFormat('en-KE',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'}).format(new Date())+' EAT · stored grants, not continuous provider verification.';
 }
 let busy=false;async function refresh(providersOnly=false){if(busy)return;busy=true;const b=$('ugt-refresh');if(b)b.disabled=true;try{const r=await fetch('/api/control-room/workspace/status?workspace='+encodeURIComponent(scope)+(providersOnly?'&mode=providers':''),{method:'POST',headers:{'X-UGT-Workspace':'1','Content-Type':'application/json'},body:'{}',cache:'no-store'});if(r.status===401){$('ugt-updated').textContent='Your session expired. Sign in again.';return}if(!r.ok)throw Error('Unavailable');render(await r.json())}catch{if($('ugt-updated'))$('ugt-updated').textContent='Status check unavailable. Retry; existing connections are unchanged.'}finally{busy=false;if(b)b.disabled=false}}
 if($('ugt-refresh')){$('ugt-refresh').onclick=()=>refresh(false);refresh(false);}if(document.querySelector('[data-stat="mail"],[data-stat="social"],[data-stat="youtube"],[data-stat="ops"]'))setInterval(()=>{if(document.visibilityState==='visible')refresh(true)},120000);
 if($('ugt-logout'))$('ugt-logout').onclick=async()=>{const button=$('ugt-logout');button.disabled=true;try{const r=await fetch('/api/admin/login',{method:'DELETE',cache:'no-store'});if(r.ok)location.assign('/admin?signin=1');else throw Error()}catch{button.disabled=false;$('ugt-updated').textContent='Could not log out. Retry.'}};
})();
`;
export function workspaceRequest(req,current,owner){
 const u=new URL(req.url);
 return ownerOnly(current,owner)&&req.method==='GET'&&u.origin===origin&&u.pathname.replace(/\/+$/,'')==='/admin'&&!u.searchParams.has('return')&&!u.searchParams.has('legacy')&&u.searchParams.get('signin')!=='1'&&(!u.searchParams.has('tab')||u.searchParams.get('tab')==='Dashboard');
}
function workspacePage(id){const d=departments.find(x=>x.id===id);return d||null}
export function workspaceScreen(id='overview'){
 const d=workspacePage(id),active=d?.id||'overview',title=d?.label||'Executive overview',subtitle=d?.subtitle||'Your company at a glance: confirmed performance, workspaces and connected services.';
 const nonce=randomBytes(16).toString('base64');
 const departmentsHtml=departments.map(x=>'<a class="ugt-dept-card" href="'+wsHref(x.id)+'"><div class="ugt-dept-head"><span class="ugt-dept-icon">'+icon(x.icon)+'</span><span class="ugt-count">'+x.tools.length+' tools</span></div><strong>'+esc(x.label)+'</strong><p>'+esc(x.subtitle)+'</p><ul class="ugt-dept-links">'+x.tools.slice(0,3).map(t=>'<li>'+esc(t.label)+'</li>').join('')+'</ul><span class="ugt-open">Open workspace '+icon('arrow')+'</span></a>').join('');
 const archived=d?.tools.filter(isArchive)||[],primary=d?.tools.filter(x=>!isArchive(x))||[];
 const current=d?'<section id="ugt-tools"><div class="ugt-section-head"><div><h2>Tools in '+esc(d.label)+'</h2><p>All existing functions stay accessible in their original authenticated routes.</p></div></div><div class="ugt-grid">'+toolCards({...d,tools:primary})+'</div>'+(archived.length?'<details class="ugt-archive"><summary>Retained legacy tools &amp; editorial records ('+archived.length+')</summary><div class="ugt-grid">'+toolCards({...d,tools:archived})+'</div></details>':'')+'</section>':'<section id="ugt-departments"><div class="ugt-section-head"><div><h2>Your workspaces</h2><p>Choose a department. Tools and history stay where they belong.</p></div></div><div class="ugt-grid">'+departmentsHtml+'</div></section>';
 const searchAll=departments.map(toolCards).join('');
 const dock=[['overview','Home','overview'],['finance','Finance','finance'],['communications','Comms','mail'],['social','Social','social'],['events','Events','ticket']].map(([k,l,i])=>'<a href="'+wsHref(k)+'"'+(active===k?' aria-current="page"':'')+'>'+icon(i)+'<span>'+l+'</span></a>').join('');
 const note=d?.id==='social'?'<div class="ugt-note"><strong>Editorial archive:</strong> General public newsroom publishing is retired. Legacy content and records remain accessible for internal review; no automatic news publication is enabled by this workspace. TikTok requires separate approval. X is not connected under the no-billing policy.</div>':'';
 const quick=d?'<a class="ugt-button" href="/admin">All workspaces</a>':'<a class="ugt-button primary" href="/admin?workspace=finance">'+icon('finance')+' Company accounts</a><a class="ugt-button" href="/admin/mail">Mail Studio</a><a class="ugt-button" href="/admin?workspace=events">Events &amp; tickets</a>';
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>'+esc(title)+' · UGT Control Room</title><style nonce="'+nonce+'">'+assetsCSS+salesWorkspaceCSS+activityCss+(active==='finance'?financeWorkspaceCSS:'')+'</style></head><body class="ugt-console" data-workspace="'+active+'"><div class="ugt-layout"><aside class="ugt-side"><a class="ugt-brand" href="/admin">'+brand+'</a><span class="ugt-side-label">Workspaces</span><nav aria-label="Control Room departments">'+deptNav(active)+'</nav><div class="ugt-side-foot"><strong>Owner workspace</strong>Private company operations</div></aside><main class="ugt-main" id="workspace-main"><header class="ugt-top"><details class="ugt-mobile-menu"><summary>'+icon('overview')+' Workspaces</summary><nav aria-label="Mobile workspaces">'+deptNav(active)+'</nav></details><div class="ugt-crumb">Control Room / <strong>'+esc(title)+'</strong></div><div class="ugt-top-actions"><span class="ugt-pill">'+icon('shield')+' Owner · Private</span><button id="ugt-logout" class="ugt-button" type="button">Log out</button></div></header><section class="ugt-hero"><div><span class="ugt-eyebrow" id="ugt-date">Nairobi · EAT</span><h1>'+esc(title)+'</h1><p>'+esc(subtitle)+'</p></div><div class="ugt-hero-actions">'+quick+'</div></section>'+(active==='finance'?financeWorkspacePanel():'')+'<label class="ugt-search">'+icon('search')+'<input type="search" id="ugt-search" placeholder="Find a tool or department" aria-label="Find a tool or department"></label><section id="ugt-search-results" class="ugt-search-results" hidden><div class="ugt-section-head"><h2 id="ugt-search-count" aria-live="polite"></h2></div><div class="ugt-grid">'+searchAll+'</div><p class="ugt-empty" id="ugt-no-matches" hidden>No tools match your search.</p></section>'+salesWorkspaceFragment(active)+activityMarkup(active)+statusSections(active)+current+note+'<footer class="ugt-footer"><span>Urban Gang Tour Africa · Private Control Room · Nairobi time</span><a href="/admin?tab=Dashboard&amp;legacy=1">Legacy dashboard (support)</a></footer></main></div><nav class="ugt-dock" aria-label="Shortcuts">'+dock+'</nav><script nonce="'+nonce+'">'+browserScript+salesWorkspaceScript+activityScript+(active==='finance'?financeWorkspaceJS:'')+'</script></body></html>',{headers:{...commonHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src 'self'; connect-src 'self'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"' 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"}});
}
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function capacityFailure(status,body){
 if(status===402)return true;
 if(status<400||status===401||status===403)return false;
 const details=[body?.error,body?.code,body?.message,body?.hint].filter(x=>typeof x==='string').join(' ');
 return /provider_capacity|provider_quota|transfer_quota|compute_quota|HTTP(?:\s+status)?\s+402|(?:exceeded|reached).{0,50}(?:quota|allowance|usage limit)|(?:quota|usage limit).{0,50}(?:exceeded|reached|exhausted)/i.test(details);
}
async function smallErrorBody(response){
 if(!response.headers.get('Content-Type')?.includes('application/json'))return null;
 try{
  const body=response.clone().body;if(!body)return null;const reader=body.getReader();let size=0;const pieces=[];
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){void reader.cancel();return null}pieces.push(value)}
  const bytes=new Uint8Array(size);let offset=0;for(const value of pieces){bytes.set(value,offset);offset+=value.length}return JSON.parse(new TextDecoder().decode(bytes));
 }catch{return null}
}
const fail=(r,data)=>({state:capacityFailure(r.status,data)?'quota':'unavailable',status:r.status||null});
async function read(fn){try{const r=await fn();if(!r.ok)return fail(r,await smallErrorBody(r));return{state:'ready',data:await r.json()}}catch{return{state:'unavailable',status:null}}}
const safeCode=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{1,63}$/.test(x);
export async function normalizeAdminResponse(result,req,current,owner){
 const url=new URL(req.url);if(!ownerOnly(current,owner)||url.origin!==origin)return result;
 // Never change auth, business conflicts, validation or successful responses.
 // Normalize only real legacy admin errors; do not retry a read or write and
 // never convert a failed request into a successful empty table.
 if(['GET','HEAD'].includes(req.method)&&url.pathname.startsWith('/api/admin/')&&result.status>=400&&![401,403,404,409,429].includes(result.status)){
  const body=await smallErrorBody(result);const capacity=capacityFailure(result.status,body);
  if(!capacity&&result.status<500)return result;
  const message=capacity?'Database provider capacity is temporarily exhausted. This read did not clear any records; try again after service recovery.':'This service could not be reached. Existing records are unchanged.';
  // Retain existing machine-readable codes consumed by security/payment
  // handlers; provider SQL messages, raw HTTP strings and hints are never echoed.
  const previous=safeCode(body?.error)?body.error:safeCode(body?.code)?body.code:null;
  const code=capacity?'provider_capacity':previous||'service_unavailable';
  const headers=new Headers(result.headers);headers.delete('Content-Length');headers.delete('Content-Encoding');headers.delete('ETag');headers.set('X-UGT-Availability',capacity?'capacity':'unavailable');headers.set('Content-Type','application/json; charset=utf-8');for(const [name,value] of Object.entries(commonHeaders))headers.set(name,value);
  return Response.json({ok:false,error:capacity||!previous?message:previous,code,hint:message},{status:result.status,headers});
 }
 // Known admin page may genuinely fail to render due to unavailable service.
 // Give owners a branded safe recovery page while preserving error semantics.
 if(req.method==='GET'&&result.status>=400&&![401,403].includes(result.status)&&deptFor(url.pathname+url.search)&&(!url.pathname.startsWith('/api/'))){
  const d=deptFor(url.pathname+url.search),n=randomBytes(16).toString('base64'),cap=result.status===402;
  const title=cap?'Database capacity is temporarily exhausted':'This workspace tool could not open';
  const message='Your existing records are unchanged. Return to the department to use other tools, then try this page again after service recovers.';
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' · Urban Gang Tour</title><style nonce="'+n+'">'+assetsCSS+'</style><body class="ugt-console"><main class="ugt-main"><section class="ugt-hero"><div><span class="ugt-eyebrow">Control Room · '+esc(d.label)+'</span><h1>'+esc(title)+'</h1><p>'+esc(message)+'</p></div></section><div class="ugt-hero-actions"><a class="ugt-button primary" href="'+wsHref(d.id)+'">Return to '+esc(d.label)+'</a><a class="ugt-button" href="/admin">All workspaces</a></div></main></body></html>',{status:result.status,headers:{...commonHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'nonce-"+n+"'; base-uri 'none'; frame-ancestors 'none'"}});
 }
 return result;
}
export async function workspaceStatus(req,current,owner,reads){
 const reply=(x,status=200)=>Response.json(x,{status,headers:commonHeaders});
 if(!ownerOnly(current,owner))return reply({error:'Owner access required.'},401);
 const u=new URL(req.url);if(req.method!=='POST'||u.origin!==origin||req.headers.get('Origin')!==origin||req.headers.get('X-UGT-Workspace')!=='1')return reply({error:'Invalid workspace request.'},403);
 const providerOnly=u.searchParams.get('mode')==='providers',scope=u.searchParams.get('workspace');
 if(scope!==null&&!Object.hasOwn(workspaceKeys,scope))return reply({error:'Unknown workspace.'},400);
 const scoped=scope===null?workspaceKeys.overview:workspaceKeys[scope],keys=scoped.filter(k=>!providerOnly||providerKeys.has(k));
 const pairs=await Promise.all(keys.map(async k=>[k,await read(reads[k])]));const raw=Object.fromEntries(pairs),out={checkedAt:Date.now()};
 for(const k of keys)if(raw[k].state!=='ready')out[k]=raw[k];
 const a=raw.mail?.data;if(raw.mail?.state==='ready')out.mail=Array.isArray(a?.accounts)?{state:'ready',count:a.accounts.filter(x=>x&&['gmail','zoho'].includes(x.provider)).length}:{state:'unavailable'};
 const m=raw.social?.data;if(raw.social?.state==='ready'){
  if(Array.isArray(m?.accounts)){const active=m.accounts.filter(x=>x&&['facebook','instagram'].includes(x.provider)&&num(x.expires)&&x.expires>Date.now());out.social={state:'ready',connected:active.length,publish:active.filter(x=>x.capabilities?.publish===true).length,webhooks:active.filter(x=>num(x.webhookSubscribedAt)&&x.webhookSubscribedAt>0).length}}else out.social={state:'unavailable'};
  const w=m?.whatsapp;if(scope===null)out.whatsapp=w&&['connected','test','expired','not-connected'].includes(w.status)?{state:'ready',connected:w.status==='connected'&&w.mode!=='test',mode:w.status==='test'?'test':'production'}:{state:'unavailable'};
 }else if(keys.includes('social')&&scope===null)out.whatsapp={state:'unavailable',status:raw.social?.status||null};
 const y=raw.youtube?.data;if(raw.youtube?.state==='ready')out.youtube=Array.isArray(y?.accounts)?{state:'ready',count:y.accounts.length,comments:y.accounts.filter(x=>x?.capabilities?.readComments===true).length}:{state:'unavailable'};
 const o=raw.ops?.data;if(raw.ops?.state==='ready')out.ops=o&&Object.prototype.hasOwnProperty.call(o,'config')?{state:'ready',active:!!o.config,connected:o.config?.connected===true,recentWork:Array.isArray(o.work)?o.work.length:null,recentAudit:Array.isArray(o.audit)?o.audit.length:null}:{state:'unavailable'};
 const t=raw.today?.data;if(raw.today?.state==='ready')out.today=t?.ok===true&&num(t.today?.paidOrders)&&Number.isSafeInteger(t.today.paidOrders)&&num(t.today.revenue)?{state:t.today.partial===true?'partial':'ready',orders:t.today.paidOrders,revenue:t.today.revenue}:{state:'unavailable'};
 const w=raw.worklist?.data;if(raw.worklist?.state==='ready'){
  if(Array.isArray(w?.items)&&Array.isArray(w.sources)&&w.items.every(x=>num(x?.count)&&Number.isSafeInteger(x.count))&&w.sources.length&&w.sources.every(x=>['ready','unavailable'].includes(x?.state))){const ready=w.sources.filter(x=>x.state==='ready').length,missing=w.sources.length-ready;out.worklist=ready?{state:missing?'partial':'ready',count:w.items.reduce((n,x)=>n+x.count,0),sources:ready,unavailable:missing}:{state:'unavailable'}}else out.worklist={state:'unavailable'};
 }
 return reply(out);
}
function deptFor(path){const u=new URL(path,origin);const key=u.pathname==='/admin'&&u.searchParams.has('tab')?'/admin?tab='+encodeURIComponent(u.searchParams.get('tab')):u.pathname;return departments.find(d=>d.tools.some(x=>x.href===key))||null}
export function workspaceBar(path){
 const d=deptFor(path),label=d?.label||'Control Room';
 return '<div class="ugt-workspace-bar" data-ugt-workspace-shell="1"><a class="ugt-workspace-brand" href="/admin"><img src="/assets/ugt-logo.png" width="36" height="36" alt="Urban Gang Tour">'+esc('Control Room')+'</a><span class="ugt-workspace-label">'+esc(label)+'</span><div class="ugt-workspace-actions">'+(d?'<a href="'+wsHref(d.id)+'">← '+esc(d.label)+'</a>':'<a href="/admin">Overview</a>')+'<span class="ugt-workspace-warning" hidden>Records unavailable</span><details><summary>'+icon('overview')+' Workspaces</summary><nav aria-label="Control Room workspaces">'+deptNav(d?.id||'overview')+'</nav></details></div></div>';
}
export function workspaceNavigationScript(){
 const routes={'/admin':'overview','/admin?tab=Dashboard':'overview',...Object.fromEntries(departments.flatMap(d=>d.tools.filter(t=>!t.external).map(t=>[t.href,d.id])))},bars={overview:workspaceBar('/admin'),...Object.fromEntries(departments.map(d=>[d.id,workspaceBar(d.tools[0].href)]))};
 return '(()=>{const routes='+JSON.stringify(routes)+',bars='+JSON.stringify(bars)+';'+String.raw`
  if(window.__ugtWorkspaceNavInstalled)return;window.__ugtWorkspaceNavInstalled=true;
  let activePath='',scheduled=false,serial=0;const failed=new Map(),versions=new Map();
  function canonical(){const u=new URL(location.href);if(u.searchParams.has('legacy')||document.body?.classList.contains('ugt-console'))return '';return u.pathname==='/admin'&&u.searchParams.has('tab')?'/admin?tab='+encodeURIComponent(u.searchParams.get('tab')):u.pathname}
  function observedRead(input,init){
   try{
    const request=input instanceof Request?input:null;const method=String(init?.method||request?.method||'GET').toUpperCase();if(method!=='GET')return null;
    const url=new URL(request?.url||String(input),location.href),path=canonical();
    if(!path||!routes[path]||url.origin!==location.origin||!url.pathname.startsWith('/api/admin/'))return null;
    const view=url.searchParams.get('view')||'';
    if(url.pathname==='/api/admin/me'||(url.pathname==='/api/admin/data'&&['stats','today','worklist'].includes(view)))return null;
    const safeView=/^[a-zA-Z0-9_-]{0,40}$/.test(view)?view:'';const detail=[...url.searchParams.keys()].some(k=>!['view','limit','cursor','page','q','filter','status','sort','direction'].includes(k));const key=url.pathname+'?view='+safeView+(detail?'&detail':'');const version=++serial;versions.set(path+' '+key,version);return {path,key,version,detail};
   }catch{return null}
  }
  // Observe only same-origin legacy record reads, with no credentials/body
  // access, retries, network mutations or change to the application's result.
  const nativeFetch=window.fetch;
  if(typeof nativeFetch==='function')window.fetch=function(input,init){
   const target=observedRead(input,init),pending=nativeFetch.apply(this,arguments);
   if(!target)return pending;
   const mark=(kind)=>{if(versions.get(target.path+' '+target.key)!==target.version)return;const map=failed.get(target.path)||new Map();if(kind)map.set(target.key,kind);else map.delete(target.key);failed.set(target.path,map);queue()};
   return pending.then(response=>{if(response.headers.get('X-UGT-Availability')==='capacity'||response.status===402)mark('capacity');else if(response.status>=500||(response.status===404&&!target.detail))mark('unavailable');else if(response.ok)mark(null);return response},error=>{if(error?.name!=='AbortError')mark('unavailable');throw error})
  };
  function emptyClaim(text){
   return /^(?:No (?:promos|products|events|accounts|contacts|suppliers|organizers|marketplace|payments|deposits|expenses|documents|orders|reviews|photos|records|leads|crew|tickets|payouts|invoices|reports|campaigns|checklists|work items|production orders|variants|movements|quotes|admin|bookings|client errors|ops activity|pending reviews|upcoming event|active promo)\b.*(?:yet|recorded|found|match|waiting|this filter|reported|logged|upcoming|available)?[.!]?|Google login: not configured|Loading security settings…)$/i.test(text)
  }
  function mount(){
   scheduled=false;if(!document.body||!document.querySelector('style[data-ugt-workspace-style]'))return;
   const path=canonical(),markup=bars[routes[path]];
   if(activePath!==path){activePath=path;
    for(const el of document.querySelectorAll('[data-ugt-unverified-records],[data-ugt-unavailable-title]')){delete el.dataset.ugtUnverifiedRecords;delete el.dataset.ugtUnavailableTitle;if(['Records not verified','Orders unavailable'].includes(el.getAttribute('aria-label')))el.removeAttribute('aria-label')}
    document.querySelector('[data-ugt-read-warning]')?.remove();
   }
   // An unmapped history entry is not the previously selected department.
   if(!markup){document.querySelector('[data-ugt-workspace-shell]')?.remove();return;}
   let bar=document.querySelector('[data-ugt-workspace-shell]');
   if(!bar){const t=document.createElement('template');t.innerHTML=markup;document.body.prepend(t.content);bar=document.querySelector('[data-ugt-workspace-shell]')}
   else if(bar.dataset.ugtRoute&&bar.dataset.ugtRoute!==path){const t=document.createElement('template');t.innerHTML=markup;bar.replaceWith(t.content);bar=document.querySelector('[data-ugt-workspace-shell]')}
   if(!bar)return;bar.dataset.ugtRoute=path;
   const content=document.querySelector('.cr-main')||document.querySelector('main'),bodyText=content?.innerText||'';
   const map=failed.get(path),reported=map?.size>0;
   const fallback=/Orders could not be loaded|This list could not be loaded|(?:Load failed|temporarily unavailable)[^\n]{0,160}(?:quota|HTTP(?: status)? 402|could not be reached|provider_capacity)|Security settings are temporarily unavailable/i.test(bodyText);
   const knownFailure=reported||fallback,capacity=[...(map?.values()||[])].includes('capacity')||/HTTP(?: status)? 402|exceeded the quota|provider capacity is temporarily exhausted/i.test(bodyText);
   const warning=bar.querySelector('.ugt-workspace-warning');if(warning)warning.hidden=!knownFailure;
   let notice=document.querySelector('[data-ugt-read-warning]');if(knownFailure&&!notice){notice=document.createElement('p');notice.className='ugt-read-warning';notice.dataset.ugtReadWarning='1';notice.setAttribute('role','status');bar.after(notice)}
   if(notice){
    if(bar.nextElementSibling!==notice)bar.after(notice);
    const message=capacity?'Database capacity is temporarily exhausted. Existing records are preserved. Empty lists and totals are not verified; keep any unsaved entries and retry after service recovery.':'A record source could not be checked. Existing records are unchanged. Empty lists and totals are not verified; keep any unsaved entries before retrying.';
    let messageNode=notice.querySelector('[data-ugt-read-message]');
    if(!messageNode){notice.textContent='';messageNode=document.createElement('span');messageNode.dataset.ugtReadMessage='1';notice.append(messageNode)}
    if(messageNode.textContent!==message)messageNode.textContent=message;
    let financeFallback=notice.querySelector('[data-ugt-finance-fallback]');
    // This navigation script mounts only in the server-decorated owner
    // workspace; the finance destination itself independently authenticates.
    if(knownFailure&&path==='/admin?tab=Expenses'){
     if(!financeFallback){financeFallback=document.createElement('a');financeFallback.dataset.ugtFinanceFallback='1';financeFallback.href='/admin/finance-ledger';financeFallback.textContent='Open separate company ledger';financeFallback.title='Historical company records; primary expenses service remains unverified';notice.append(financeFallback)}
    }else if(financeFallback)financeFallback.remove();
    notice.hidden=!knownFailure;
   }
   if(!content)return;
   for(const el of content.querySelectorAll('td,p,div,span,[data-ugt-unavailable-title]')){
    if(el.children.length||el.closest('[data-ugt-workspace-shell],[hidden]'))continue;
    const text=el.textContent.trim();
    if(knownFailure&&emptyClaim(text)&&text.length<250){el.dataset.ugtUnverifiedRecords='1';if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label','Records not verified')}
    else if(el.hasAttribute('data-ugt-unverified-records')){delete el.dataset.ugtUnverifiedRecords;if(el.getAttribute('aria-label')==='Records not verified')el.removeAttribute('aria-label')}
   }
   if(!knownFailure)for(const label of content.querySelectorAll('[data-ugt-unavailable-title]')){delete label.dataset.ugtUnavailableTitle;if(label.getAttribute('aria-label')==='Orders unavailable')label.removeAttribute('aria-label')}
   if(knownFailure&&path==='/admin?tab=Orders'){const label=[...content.querySelectorAll('h2')].find(x=>x.textContent.trim()==='Orders (0)');if(label){label.dataset.ugtUnavailableTitle='1';label.setAttribute('aria-label','Orders unavailable')}}
  }
  const queue=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(mount)}};
  queue();document.addEventListener('DOMContentLoaded',queue);window.addEventListener('popstate',queue);new MutationObserver(queue).observe(document.documentElement,{childList:true,subtree:true});
 })();`;
}
export function decorateWorkspace(result,req,current,owner){
 const u=new URL(req.url);if(!ownerOnly(current,owner)||req.method!=='GET'||result.status!==200||!result.headers.get('content-type')?.includes('text/html')||typeof HTMLRewriter==='undefined'||u.searchParams.has('legacy')||u.pathname==='/admin'&&workspaceRequest(req,current,owner)||!deptFor(u.pathname+u.search))return result;
 const nonce=result.headers.get('Content-Security-Policy')?.match(/'nonce-([a-zA-Z0-9+/=_-]+)'/)?.[1];
 const n=nonce?' nonce="'+nonce+'"':'';
 return new HTMLRewriter().on('body',{element(el){el.prepend('<style data-ugt-workspace-style'+n+'>'+legacyCSS+'</style><script defer src="/api/control-room/workspace-nav.js"'+n+'></script>'+workspaceBar(u.pathname+u.search),{html:true})}}).transform(result);
}
