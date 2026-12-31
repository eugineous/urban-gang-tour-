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
 <div class="bar"><div><div class="kicker">Urban Gang Tour</div><h1>Mail studio</h1></div><div class="row"><button id="bulk-compose">Bulk messaging</button><button class="primary" id="compose">＋ Compose</button></div></div>
 <nav aria-label="Mail workspace"><button data-tab="inbox">Inbox</button><button data-tab="send">Write</button><button data-tab="newsletter">School newsletter</button><button data-tab="activity">Activity</button><button data-tab="brand">Signature & themes</button><button data-tab="settings">Accounts</button></nav>
 <div id="feedback"></div>
 <section id="inbox" class="split" hidden>
 <div class="panel stack"><div class="bar"><h2>Inbox</h2><button id="refresh">Refresh</button></div><select id="account" aria-label="Mailbox"></select><input id="search" type="search" aria-label="Search loaded messages" placeholder="Search loaded messages">
 <div id="list"></div><button id="more" hidden>Load older mail</button></div>
 <article id="reader" class="panel stack" tabindex="-1"><h2>Read a conversation</h2><p>Select a message to read it here. Remote images and attachments stay at your mail provider.</p></article></section>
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
 <section id="newsletter" class="split" hidden>
 <form id="newsletter-import" class="panel stack"><h2>School newsletter</h2><p class="meta">Maintain a permission-based list of schools. Only add contacts who agreed to receive your newsletter. No email is sent when a contact is added.</p>
 <label>School contacts<textarea id="newsletter-rows" rows="7" required placeholder="School name | email address | consent source"></textarea></label>
 <small>One entry per line. Add up to 100 at a time. Include how or when the school consented.</small>
 <label class="row"><input type="checkbox" id="newsletter-consent" required>I have recorded newsletter consent for each contact.</label>
 <button class="primary" id="newsletter-add">Add school subscribers</button></form>
 <div class="panel stack"><div class="bar"><h2>Subscribers</h2><button id="newsletter-refresh">Refresh</button></div>
 <p id="newsletter-count" class="meta">Loading subscribers…</p><input type="search" id="newsletter-search" placeholder="Search school or email" aria-label="Search school subscribers">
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
