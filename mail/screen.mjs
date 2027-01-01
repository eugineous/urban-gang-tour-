import {randomBytes} from 'node:crypto';
import {mailHeaders} from './service.mjs';
import {gmailScope} from './providers.mjs';
import {esc,themes} from './letter.mjs';
import {mailClient} from './ui.mjs';

const css=`
*{box-sizing:border-box}body{margin:0;background:#f6f5f7;color:#201a22;font:15px/1.5 system-ui,sans-serif}
header,nav,.row,.bar{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header{padding:14px max(16px,calc((100% - 1150px)/2));background:white;border-bottom:1px solid #ebe4eb}
header img{width:65px;height:44px;object-fit:contain}header a{margin-left:auto}
a{color:#97014c;text-underline-offset:3px}main{max-width:1180px;margin:auto;padding:24px 16px 80px}
h1,h2,h3,p{margin:0}h1{font-size:clamp(32px,5vw,52px);letter-spacing:-.055em;line-height:1.1}
h2{font-size:23px;letter-spacing:-.035em}h3{font-size:17px}small,.meta{color:#6d626d;font-size:13px}
button,.button,input,select,textarea{font:inherit;color:inherit;min-width:0;border-radius:12px;padding:11px 14px;border:1px solid #ded7df;background:#fff;min-height:44px}
button,.button{display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;font-weight:600;text-decoration:none;line-height:1.3}
.primary,button[aria-current=true]{background:#b40060;color:white;border-color:transparent}
button:disabled{opacity:.55;cursor:default}button[aria-busy=true]::before{content:"";border:2px solid;border-top-color:transparent;border-radius:50%;width:12px;height:12px;animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}:focus-visible{outline:3px solid #dc197e;outline-offset:3px}
.bar{justify-content:space-between}.kicker{font-weight:750;font-size:11px;text-transform:uppercase;letter-spacing:.15em;color:#ac0056;margin-bottom:4px}
nav{gap:5px;margin-block:22px;overflow:auto;flex-wrap:nowrap;padding:4px;scrollbar-width:thin}
nav button{background:transparent;border-color:transparent;border-radius:28px;white-space:nowrap}
.panel{min-width:0;background:white;padding:clamp(15px,3vw,28px);border:1px solid #e9e2e9;border-radius:20px;box-shadow:0 14px 35px -30px #51053642;overflow-wrap:anywhere}
.stack,form,label{display:grid;gap:14px;min-width:0;grid-template-columns:minmax(0,1fr)}
label{font-size:14px;font-weight:600;gap:6px}input,textarea,select{font-size:16px;font-weight:400;width:100%}textarea{resize:vertical}
input[type=checkbox]{width:21px;min-height:21px;accent-color:#b40060;flex:none}
.split{display:grid;grid-template-columns:minmax(280px,.85fr) minmax(0,1.15fr);gap:16px;align-items:start}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
[hidden]{display:none!important}.tag{display:inline-block;background:#f9e6f1;border-radius:20px;font-size:12px;font-weight:650;color:#91004a;padding:5px 10px}
#notice:not(:empty){margin:10px 0 18px;border-radius:13px;padding:14px;background:#e6f6ed;color:#155e3c;overflow-wrap:anywhere}
#notice.bad:not(:empty){background:#fff0e6;color:#85340f}
.preview{border:0;width:100%;height:460px;border-radius:12px;background:#fbf4fa}
.message{display:block;text-align:left;white-space:normal;width:100%;padding:14px 0;border:0;border-bottom:1px solid #ebe4eb;border-radius:0}
.message b,.message span{display:block}.message span{font-weight:400}.message:hover{color:#a60058}
.body{white-space:pre-wrap;overflow-wrap:anywhere;max-height:58vh;overflow:auto}
.empty{background:linear-gradient(125deg,#fff2f8,#f0ecff);padding:26px;border-radius:16px}
progress{accent-color:#b40060;width:100%}
@media(max-width:740px){main{padding:18px 12px 50px}.split{grid-template-columns:minmax(0,1fr)}header strong{display:none}nav{margin-block:12px}nav button{font-size:14px;padding-inline:11px}.bar{gap:8px}.preview{height:390px}}
@media(prefers-reduced-motion:no-preference){button,.button{transition:scale .15s,filter .2s}button:active,.button:active{scale:.97}button:hover{filter:brightness(.96)}.panel{animation:enter .22s ease-out}@keyframes enter{from{opacity:.7;translate:0 5px}}}
/* Control Room workspace: restrained contrast, bounded panes, and native controls. */
:root{--ink:#251d29;--muted:#706777;--brand:#b40060;--line:#e9e2ea;--soft:#fbf5f9;--radius:20px}
body{background:radial-gradient(ellipse at 12% 0,#f9edf6 0,transparent 35%),#f6f5f7;color:var(--ink)}
header{padding:12px max(16px,calc((100% - 1380px)/2));box-shadow:0 2px 12px #3b163c06}
header img{width:70px;height:40px}header strong{font-size:13px;letter-spacing:.06em;text-transform:uppercase}
header a{font-size:13px;font-weight:700;text-decoration:none;border:1px solid var(--line);padding:9px 12px;border-radius:10px}
main{max-width:1400px;padding:24px 22px 56px}
.workspace-hero{display:flex;align-items:center;justify-content:space-between;gap:22px;background:linear-gradient(125deg,#251526,#481d43 64%,#8e1b5c);color:#fff;border-radius:24px;overflow:hidden;position:relative;padding:24px 28px;isolation:isolate}
.workspace-hero::after{content:'';height:230px;width:230px;position:absolute;right:20%;top:-115px;background:radial-gradient(circle,#e147a247,transparent 70%);z-index:-1;pointer-events:none}
.workspace-hero h1{font-size:clamp(32px,4.2vw,48px)}.workspace-hero .kicker{color:#f2b2d3}.workspace-hero p{max-width:45ch;color:#ead5e6;margin-top:8px;font-size:14px}
.workspace-hero .row{flex-wrap:nowrap}.workspace-hero button{white-space:nowrap}.workspace-hero .primary{background:#e02a87;color:#fff}.workspace-hero #bulk-compose{background:#ffffff0d;border-color:#ffffff44;color:#fff}
nav{background:white;border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px -22px #401139;gap:5px;margin-block:17px;padding:6px;scrollbar-width:thin}
nav button{border-radius:11px;font-weight:650;flex:0 0 auto;min-height:44px}
nav button[aria-current=true]{background:#f8e6f1;color:#920045;border-color:#f0cee2;box-shadow:inset 0 -2px #c00065}
.panel{padding:20px;border-radius:var(--radius);box-shadow:0 8px 30px -25px #5105363d}
.split{grid-template-columns:minmax(290px,.95fr) minmax(0,1.25fr);gap:16px}
#inbox{grid-template-columns:minmax(300px,.8fr) minmax(0,1.2fr)}
#inbox .inbox-list{padding:18px;gap:12px}
#inbox .inbox-list #list{max-height:min(58vh,640px);overflow-y:auto;overscroll-behavior:contain;scrollbar-gutter:stable;min-height:150px;border:1px solid var(--line);border-radius:15px;background:#fff}
#list .empty{margin:10px}
.list-summary{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px}
.message{display:grid;gap:3px;padding:13px 14px;margin:0;border-left:3px solid transparent;border-bottom:1px solid var(--line)}
.message:last-child{border-bottom:0}.message:hover{background:var(--soft)}
.message[aria-pressed=true]{background:#f9e8f2;border-left-color:var(--brand);color:#6d1649}
.message small,.message .meta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.message b{font-size:14px;line-height:1.35}.message span{font-size:13px}
#reader{min-height:320px;align-content:start}.reader-meta{padding-bottom:10px;border-bottom:1px solid var(--line)}
#reader .body{max-height:55vh;padding-right:8px;line-height:1.65;scrollbar-gutter:stable}
#reader .primary{justify-self:start;min-width:120px}.reader-placeholder{color:var(--muted);background:#f9f6fa;border-radius:12px;padding:18px}
#newsletter{grid-template-columns:minmax(280px,.82fr) minmax(0,1.18fr)}
.newsletter-intro{background:linear-gradient(145deg,#fff,#fff2f9);border:1px solid #f4d8e9;padding:15px;border-radius:14px}
.newsletter-intro .kicker{margin-bottom:3px}.newsletter-metrics{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:12px;border:1px solid var(--line);border-radius:12px;background:#faf7fb}
#newsletter-list{max-height: min(55vh,580px);overflow-y:auto;overscroll-behavior:contain;scrollbar-gutter:stable;padding-right:2px;gap:8px}
#newsletter-list .subscriber{padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:#fff;gap:5px}
#newsletter-list .subscriber .row{align-items:center;gap:8px}
#newsletter-list .subscriber .row b{flex:1;min-width:0;overflow-wrap:anywhere}
#newsletter-list .subscriber .button{justify-self:start;min-height:40px}
#newsletter-list .subscriber button{justify-self:start;padding:8px 12px;min-height:40px;font-size:13px}
.status-pill{display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:20px;padding:4px 10px;font-size:12px;font-weight:700;line-height:1.45;word-break:normal;white-space:nowrap;background:#f1edf3;color:#675a69}
.status-pill::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}
.status-pill.accepted,.status-pill.active,.status-pill.subscribed{background:#e3f4e9;color:#267044}
.status-pill.failed,.status-pill.unknown{background:#fff0e3;color:#944b0e}
.status-pill.ready,.status-pill.sending{background:#f8e5f1;color:#98004d}
.status-pill.cancelled,.status-pill.unsubscribed,.status-pill.inactive{background:#eeeaf0;color:#675d69}
#jobs{gap:14px}#jobs .job-card{box-shadow:none;border-color:var(--line);padding:18px}
.job-meta{display:flex;gap:7px;flex-wrap:wrap}.job-meta .tag{background:#f5eff4;color:#79536e}
.job-head{display:flex;align-items:start;justify-content:space-between;gap:12px}.job-head>div{min-width:0}
.job-progress{display:grid;gap:6px}.job-summary{display:flex;justify-content:space-between;gap:8px;align-items:center}
.job-progress progress{height:8px;border:none;border-radius:8px;overflow:hidden;background:#f2eaf2}
.job-progress progress::-webkit-progress-bar{background:#f2eaf2;border-radius:8px}.job-progress progress::-webkit-progress-value{background:#b40060;border-radius:8px}
.job-stats{display:flex;flex-wrap:wrap;gap:6px}.job-stats span{font-size:12px;padding:4px 8px;border-radius:8px;background:#f6f2f6;color:#625764}
.job-controls{padding:5px 0}.job-controls button{font-size:13px}
details{min-width:0}details summary{cursor:pointer;font-weight:700;min-height:36px;padding:6px 0}
.results-wrap{max-width:100%;max-height:360px;overflow:auto;overscroll-behavior:contain;border:1px solid var(--line);border-radius:12px}
.results-table{width:100%;border-collapse:collapse;font-size:13px;text-align:left;table-layout:fixed}
.results-table th{position:sticky;top:0;background:#f9f4f8;padding:11px 12px;color:#6e5b6e;font-size:12px;text-transform:uppercase;letter-spacing:.04em;z-index:1}
.results-table th:nth-child(1){width:45%}.results-table th:nth-child(2){width:24%}
.results-table td{padding:10px 12px;border-top:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}
.results-table tr:nth-child(even){background:#fdfbfc}
#activity>.bar{padding-bottom:10px;border-bottom:1px solid var(--line)}
#feedback{position:relative}.preview{height: min(67vh,640px);border:1px solid var(--line)}
#sample{height: min(78vh,800px)}
@media(max-width:740px){main{padding:18px 14px 48px}.workspace-hero{padding:22px}.split,#inbox,#newsletter{grid-template-columns:minmax(0,1fr)}#inbox .inbox-list #list{max-height:42vh}#reader{min-height:220px}.preview{height:490px}#newsletter-list{max-height:45vh}}
@media(max-width:550px){main{padding:12px 10px 44px}.workspace-hero{padding:20px 16px;display:grid;gap:15px;border-radius:18px}.workspace-hero .row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.workspace-hero button{width:100%;font-size:13px;padding-inline:8px}.workspace-hero p{font-size:13px}.panel,#inbox .inbox-list{padding:14px;border-radius:15px}nav{border-radius:12px;margin-block:12px}nav button{padding-inline:11px}header{padding:10px}header img{width:60px}header a{font-size:12px}#reader .body{max-height:46vh}.preview{height:400px}#jobs .job-card{padding:13px}.job-head{display:grid}.job-controls button{flex:1 1 auto}.job-summary{align-items:start}.results-wrap{max-height:300px}.results-table{min-width:390px}.results-table th,.results-table td{padding:9px}.job-meta{display:grid}.list-summary{font-size:12px}}
@media(prefers-reduced-motion:no-preference){.workspace-hero{animation:enter .28s ease both}.status-pill.sending::before{animation:pulse 1.4s ease-in-out infinite}@keyframes pulse{50%{opacity:.35;transform:scale(.75)}}.message,.status-pill{transition:background .18s,color .18s}.message:active{scale:1}}


#mail-activity-strip{margin:10px 0;padding:12px}#mail-activity-top{display:grid;gap:5px;max-height:150px;overflow:auto}.mail-activity-row{display:grid;border-bottom:1px solid #eadde8;padding:5px;overflow-wrap:anywhere}.mail-reader-wrap{min-width:0}#mail-back,#history-back{display:none}#reader,#history-reader{max-height:70vh;overflow:auto}#jobs{max-height:68vh;overflow:auto;overscroll-behavior:contain}@media(max-width:740px){#mail-back,#history-back{display:block;min-height:44px;margin-bottom:7px}#inbox[data-view=detail] .inbox-list,#history[data-view=detail] #history-list-pane{display:none}#inbox:not([data-view=detail]) .mail-reader-wrap,#history:not([data-view=detail]) .mail-reader-wrap{display:none}#reader,#history-reader{max-height:60vh}}
`;
const gmailConnect=function(clientId,scope){
 const button=document.querySelector('button'),status=document.querySelector('#notice');
 button.onclick=()=>{
  status.textContent='Opening Google…';
  const fail=()=>{status.textContent='Could not connect. Check Google permissions or allow the pop-up and try again.';button.disabled=false};
  button.disabled=true;
  try{
   window.google.accounts.oauth2.initCodeClient({client_id:clientId,scope,ux_mode:'popup',prompt:'consent',include_granted_scopes:false,error_callback:fail,
    callback:async result=>{
     if(!result.code)return fail();
     try{
      const r=await fetch('/admin/mail/action',{method:'POST',headers:{'Content-Type':'application/json','X-Tour-Mail':'1'},body:JSON.stringify({action:'connect',provider:'gmail',code:result.code})});
      if(!r.ok){fail();status.textContent=(await r.json()).error;return}
      location.replace('/admin/mail?connection=linked');
     }catch{fail()}
    }}).requestCode();
  }catch{fail()}
 };
};
export function mailScreen(env,exp,google){
 const nonce=randomBytes(18).toString('base64');
 const g=google?' https://accounts.google.com':'';
 const policy="default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; img-src 'self' data:; frame-src 'self'"+g+"; connect-src 'self'"+g+"; style-src 'unsafe-inline'"+g+"; script-src 'nonce-"+nonce+"'"+g;
 const select=Object.entries(themes).map(([id,[text]])=>'<option value="'+id+'">'+esc(text)+'</option>').join('');
 const markup=google?`<div class="panel stack"><h2>Connect Gmail</h2><p>Choose the business mailbox you want to read and send from. Google will ask for permission to read messages, send email and list your approved senders.</p><div class="row"><button class="primary">Continue with Google</button><a href="/admin/mail">Cancel</a></div></div>
 <script src="https://accounts.google.com/gsi/client"></script>
 <script nonce="${nonce}">(${gmailConnect.toString()})(${JSON.stringify(env.GOOGLE_OAUTH_CLIENT_ID).replace(/</g,'\\u003c')},${JSON.stringify(gmailScope)})</script>`:`
 <div class="workspace-hero"><div><div class="kicker">Urban Gang Tour / Communications</div><h1>Mail studio</h1><p>One workspace for conversations, school newsletters and reviewed campaigns.</p></div><div class="row"><button id="bulk-compose">Bulk messaging</button><button class="primary" id="compose">＋ Compose</button></div></div>
 <nav aria-label="Mail workspace"><button data-tab="inbox">Inbox</button><button data-tab="history">Conversations</button><button data-tab="send">Write</button><button data-tab="prospects">School contacts</button><button data-tab="newsletter">School newsletter</button><button data-tab="activity">Activity</button><button data-tab="brand">Signature & themes</button><button data-tab="settings">Accounts</button></nav>
 <div id="feedback"></div><section class="panel" id="mail-activity-strip"><h2>Recent sending activity</h2><div id="mail-activity-top" aria-live="polite"><p>Checking retained sending records…</p></div></section>
 <section id="inbox" class="split" hidden>
 <div class="panel stack inbox-list"><div class="bar"><h2>Inbox</h2><button id="refresh">Refresh</button></div><select id="account" aria-label="Mailbox"></select><input id="search" type="search" aria-label="Search loaded messages" placeholder="Search loaded messages">
 <div class="list-summary"><p id="mail-count" class="meta" aria-live="polite">Loading messages…</p><span class="meta">Newest first</span></div><div id="list" aria-label="Inbox messages" tabindex="0"></div><button id="more" hidden>Load older mail</button></div>
 <div class="mail-reader-wrap"><button id="mail-back" type="button">← Inbox</button><article id="reader" class="panel stack" tabindex="-1"><h2>Read a conversation</h2><p class="reader-placeholder">Select a message to read it here. Remote images and attachments stay at your mail provider.</p></article></div></section>
 <section id="history" class="split" hidden><div class="panel stack" id="history-list-pane"><h2>Conversation desk</h2><p class="meta">Search an exact correspondent across connected Gmail and Zoho mailboxes. Gmail threads open on request. Zoho shows exact correspondent messages only.</p><p class="meta" id="history-activity"></p><details><summary>Recent correspondents</summary><p class="meta" id="history-recent-count">Loading linked inboxes…</p><div id="history-recent" class="stack" style="max-height:180px;overflow:auto"></div></details><details><summary>Potential schools &amp; businesses · verified register</summary><p id="history-prospect-count" class="meta">Load existing school contacts; no speculative leads.</p><button id="history-load-prospects" type="button">Load verified contacts</button><div id="history-prospects" class="stack" style="max-height:220px;overflow:auto"></div></details><form id="history-form" class="stack"><label>Correspondent<input id="history-contact" type="email" maxlength="200" required placeholder="contact@example.org"></label><label>Mailbox<select id="history-account"></select></label><button class="primary" id="history-search">Search history</button></form><p class="meta" id="history-count" aria-live="polite">Choose a correspondent.</p><button id="history-last" type="button" hidden>Read latest sent message</button><div class="stack" id="history-list" style="max-height:58vh;overflow:auto;overscroll-behavior:contain"></div><button id="history-more" hidden>Load older messages / retry</button></div><div class="mail-reader-wrap"><button id="history-back" type="button">← Conversations</button><article id="history-reader" class="panel stack" tabindex="-1"><h2>Conversation</h2><p class="meta">Select a message to read it. Images and attachments stay at the provider.</p></article></div></section>
 <section id="send" class="split" hidden>
 <form id="letter" class="panel"><h2>New email</h2>
 <label>From<select name="sender" required></select></label>
 <label>To<textarea name="to" rows="2" required placeholder="One email per line, up to 100"></textarea></label>
 <label>Subject<input name="subject" maxlength="170" required></label>
 <label>Message<textarea name="body" maxlength="10000" rows="9" required placeholder="Write your message…"></textarea></label>
 <p class="meta">Each recipient gets a private copy. Group emails include an unsubscribe link. Up to 100 recipients per day across all accounts. Provider limits and charges may apply.</p>
 <label class="row" id="consent" hidden><input name="consent" type="checkbox">These recipients agreed to receive group emails.</label>
 <button class="primary" id="review">Review email</button><button id="discard" type="button">Discard draft</button></form>
 <div class="panel stack"><h2>Review</h2><p id="details">Check the recipients and branded email before sending.</p><iframe class="preview" title="Email preview" sandbox hidden></iframe><button id="copy" hidden>Copy formatted email</button><button id="approve" class="primary" hidden>Confirm send</button></div>
 </section>
 <section id="prospects" class="split" hidden>
 <form id="prospect-import" class="panel stack"><div class="newsletter-intro"><div class="kicker">School relationships</div><h2>School contacts</h2><p class="meta">Save genuine school inquiries, relationships and prior outreach separately from the newsletter. Importing never sends mail or subscribes anyone.</p></div>
 <label>Import prepared school contacts<input type="file" id="prospect-file" accept=".txt,text/plain"></label>
 <label>Contact records<textarea id="prospect-rows" rows="7" required placeholder="School | email | warm | YYYY-MM-DD | evidence"></textarea></label>
 <small>One contact per line, up to 100. Relationship: contacted, warm, inbound or replied. Use the actual evidence date and source.</small>
 <label class="row"><input type="checkbox" id="prospect-verified" required>I have checked these school contact records.</label>
 <button class="primary" id="prospect-add">Save school contacts</button></form>
 <div class="panel stack"><div class="bar"><h2>Contact book</h2><button id="prospect-refresh">Refresh</button></div><p id="prospect-count" class="meta">Loading contacts…</p><input type="search" id="prospect-search" placeholder="Search school or address" aria-label="Search school contacts">
 <div id="prospect-list" class="stack" style="max-height:55vh;overflow:auto;overscroll-behavior:contain"></div><button id="prospect-more" hidden>Load more contacts</button><p class="meta">A saved prospect is not an opted-in newsletter subscriber.</p></div></section>
 <section id="newsletter" class="split" hidden>
 <form id="newsletter-import" class="panel stack"><div class="newsletter-intro"><div class="kicker">Subscriber management</div><h2>School newsletter</h2><p class="meta">Maintain a permission-based list of schools. Only add contacts who agreed to receive your newsletter. No email is sent when a contact is added.</p></div>
 <label>School contacts<textarea id="newsletter-rows" rows="7" required placeholder="School name | email address | consent source"></textarea></label>
 <small>One entry per line. Add up to 100 at a time. Include how or when the school consented.</small>
 <label class="row"><input type="checkbox" id="newsletter-consent" required>I have recorded newsletter consent for each contact.</label>
 <button class="primary" id="newsletter-add">Add school subscribers</button></form>
 <div class="panel stack"><div class="bar"><h2>Subscribers</h2><button id="newsletter-refresh">Refresh</button></div>
 <div class="newsletter-metrics"><p id="newsletter-count" class="meta" aria-live="polite">Loading subscribers…</p></div><input type="search" id="newsletter-search" placeholder="Search school or email" aria-label="Search school subscribers">
 <div class="row"><button id="newsletter-select">Select loaded active schools</button><button id="newsletter-clear">Clear selection</button></div><div id="newsletter-list" class="stack"></div>
 <button id="newsletter-more" hidden>Load more subscribers</button>
 <button id="newsletter-compose" class="primary" disabled>Prepare newsletter</button><small>Choose up to 100 subscribed contacts. Your newsletter uses the official company mailbox, includes opt-out, and must be reviewed before sending.</small></div></section>
 <section id="activity" hidden class="panel stack"><div class="bar"><h2>Sending activity</h2><button id="reload">Refresh</button></div>
 <p class="meta">Last 30 sends within seven days. Accepted means the provider took the message. Delivery is unconfirmed. Check unknown results in Sent before sending again.</p><div id="jobs" class="stack"></div></section>
 <section id="brand" hidden class="split">
 <form class="panel" id="style"><h2>Email signature</h2><label>Sign-off name<input name="name" maxlength="90" required></label><label>Team or title<input name="role" maxlength="90"></label><label>Phone<input name="phone" maxlength="32"></label>
 <label>Show banner · optional replacement<input type="file" accept="image/jpeg,image/png" id="art"></label>
 <small>Use a 3:1 image up to 80 KB. Published banners are public. Earlier emails keep their original banner.</small>
 <div class="row"><button type="button" id="publishArt">Publish banner</button><button type="button" id="restoreArt">Use original</button></div>
 <label>Email layout<select name="layout"><option value="auto">Brand showcase for new mail · compact replies</option><option value="poster">Always include brand showcase</option><option value="compact">Compact · signature only</option></select></label>
 <label>Theme<select name="theme"><option value="auto">Automatic · Nairobi time</option>${select}</select></label>
 <small>Automatic uses New Year, Madaraka, Mashujaa and Jamhuri Day on their calendar dates. An optional date range below overrides those days.</small>
 <div class="pair"><label>Accent<input type="color" name="accent"></label><label>Background<input type="color" name="paper"></label></div>
 <label>Custom greeting<input name="line" maxlength="90" placeholder="Optional headline"></label>
 <div class="pair"><label>Starts<input type="date" name="start"></label><label>Ends<input type="date" name="end"></label></div>
 <button class="primary">Save signature & theme</button></form>
 <div class="panel stack"><h2>Sample email</h2><iframe title="Theme preview" id="sample" class="preview" sandbox></iframe><button id="sampleButton">Update preview</button></div></section>
 <section id="settings" hidden class="stack">
 <div class="panel stack"><h2>Mailboxes & senders</h2><div id="boxes" class="stack"></div>
 <p class="meta">Connect your company Zoho administrator mailbox to add aliases here. Verify addresses with your mail host, then refresh senders. A send-only account cannot receive replies here.</p></div>
 <div class="panel stack"><h2>Link a mailbox</h2><div id="providers" class="stack"></div><small>Disconnecting removes local access. You can also revoke this app at the provider. Themes apply to messages sent from Mail studio.</small></div></section>
 <script nonce="${nonce}">(${mailClient.toString()})(${Number(exp)})</script>`;
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mail studio · Urban Gang Tour</title><style>${css}</style></head><body><header><img alt="Urban Gang Tour" src="/assets/ugt-logo.png"><strong>Control Room</strong><a href="/admin">Back to Control Room</a></header><main><div role="status" id="notice"></div>${markup}</main></body></html>`,{headers:{...mailHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':policy,'Cross-Origin-Opener-Policy':'same-origin-allow-popups'}});
}
