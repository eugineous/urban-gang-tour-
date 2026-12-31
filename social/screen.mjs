import {randomBytes} from 'node:crypto';
import {socialHeaders} from './service.mjs';
function socialClient(exp){
 const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};
 let state,active='',ref='',ticket='',next=null,version=0,reading=0;
 const note=(t='',bad=false)=>{$('notice').textContent=t;$('notice').className=bad?'bad':''};
 const button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){note(e.message,true)}finally{b.disabled=false}};return b};
 async function api(action,data={}){
  const r=await fetch('/admin/social/action',{method:'POST',headers:{'Content-Type':'application/json','X-Tour-Social':'1'},body:JSON.stringify({...data,action}),signal:AbortSignal.timeout(45000)});
  if(r.status===401||r.status===403){location.replace('/admin');throw Error('Sign in again.')}
  const x=await r.json();if(!r.ok)throw Error(x.error||'Request unavailable.');return x;
 }
 setTimeout(()=>{document.body.replaceChildren();location.replace('/admin')},Math.max(0,exp-Date.now()));
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 function clearThread(){reading++;ref='';ticket='';version++;$('reader').replaceChildren(el('h2','Select a conversation'),el('p','Messages are shown only when opened here. Media and attachments remain in Instagram.'))}
 function renderAccounts(){
  const profile=$('profile').value,a=state.accounts.filter(a=>a.profile===profile);
  $('accounts').replaceChildren();
  if(!a.length)$('accounts').append(el('p','No connected Instagram professional account in this profile.'));
  for(const account of a){
   const row=el('div',null,'account'),identity=el('div');
   identity.append(el('b','@'+account.username),el('small','Instagram · '+(account.expires>Date.now()?'Connected':'Reconnect required')));
   row.append(identity,button('Open inbox',async()=>{active=account.id;await load(false)},'primary'),button('Disconnect',async()=>{
    if(!confirm('Remove local access? Revoke app permissions in Instagram separately if needed.'))return;
    await api('disconnect',{id:account.id,confirm:true});active='';clearThread();$('conversations').replaceChildren();await refresh();
   }));
   $('accounts').append(row);
  }
  $('connect').hidden=!state.configured;$('setup-status').textContent=state.configured?'Instagram app configured.':'Instagram app credentials not configured.';
 }
 async function refresh(){state=await api('state');renderAccounts();$('log').replaceChildren(...state.recent.map(x=>el('p',new Date(x.at).toLocaleString()+' · '+(x.status==='pending'?'Unconfirmed — check native inbox':x.status))))}
 async function load(more){
  if(!active)return;
  const selected=active,rev=++version;
  if(!more){clearThread();$('conversations').replaceChildren();next=null}
  const x=await api('inbox',{id:selected,...(more&&next?{cursor:next}:{})});
  if(selected!==active)return;
  if(!more)$('inbox-title').textContent='@'+x.account.username+' · Inbox';
  next=x.next;$('more').hidden=!next;
  for(const m of x.rows){
   const row=button('Conversation · '+(m.updated||'Time unavailable'),async()=>open(m.ref));
   row.classList.add('thread');$('conversations').append(row);
  }
  if(!$('conversations').children.length)$('conversations').append(el('p','No conversations returned by Instagram.'));
 }
 async function open(r){
  const n=++reading;ref='';ticket='';version++;
  const x=await api('thread',{ref:r});if(n!==reading||x.account.id!==active)return;
  const reader=$('reader');reader.replaceChildren(el('h2','@'+x.account.username+' · Conversation'));
  const messages=el('div',null,'messages');
  for(const m of [...x.messages].reverse()){const card=el('article',null,m.own?'bubble own':'bubble');card.append(el('small',m.name+' · '+(m.at?new Date(m.at).toLocaleString():'')),el('p',m.text));messages.append(card)}
  reader.append(messages);
  if(!x.reply){reader.append(el('p','No eligible unanswered inbound message in the standard 24-hour reply window. Use Instagram directly for other permitted replies.','muted'));return}
  ref=x.reply;
  const field=el('textarea');field.placeholder='Write your reply';field.rows=4;field.maxLength=1000;
  const review=el('section',null,'review');
  field.oninput=()=>{ticket='';version++;review.replaceChildren()};
  const previewButton=button('Review exact reply',async()=>{
   const rev=version,reviewRef=ref;
   const y=await api('review',{ref:reviewRef,text:field.value});if(rev!==version||reviewRef!==ref)return;
   ticket=y.ticket;review.replaceChildren(el('h3','Review before sending'),el('p','From @'+y.from+' to '+y.to),el('p',y.text,'bubble own'),button('Confirm and send',async()=>{
    if(!ticket||!confirm('Send this exact reply to '+y.to+'?'))return;
    const sendTicket=ticket;ticket='';const result=await api('approve',{ticket:sendTicket,confirm:true});
    note(result.status==='accepted'?'Instagram accepted your reply.':'Reply '+result.status+'. Check Instagram before attempting anything further.',result.status!=='accepted');
    await refresh();
    if(n===reading){review.replaceChildren();field.disabled=true;previewButton.disabled=true;ref='';}
   },'primary'));
  },'primary');
  reader.append(field,previewButton,review);
  if(matchMedia('(max-width:760px)').matches)reader.scrollIntoView({block:'start'});
 }
 $('profile').onchange=()=>{active='';next=null;clearThread();$('conversations').replaceChildren();$('inbox-title').textContent='Inbox';$('more').hidden=true;renderAccounts()};
 $('setup').onsubmit=async e=>{e.preventDefault();if(!confirm('Save this Instagram app configuration?'))return;const f=new FormData(e.target);
  try{await api('configure',{appId:f.get('appId'),secret:f.get('secret'),confirm:true});e.target.reset();await refresh();note('Instagram app configured. Connect an owned professional account.')}catch(e){note(e.message,true)}
 };
 $('connect').onclick=async()=>{try{location.assign((await api('connect',{profile:$('profile').value})).url)}catch(e){note(e.message,true)}};
 $('more').onclick=()=>load(true).catch(e=>note(e.message,true));
 $('reload').onclick=()=>load(false).catch(e=>note(e.message,true));
 refresh().then(()=>{const result=new URL(location.href).searchParams.get('connection');if(result)note(result==='linked'?'Instagram professional account connected. Choose the profile and open its inbox.':'Connection was not confirmed. Check the registered redirect URI, app role, account type and permissions.',result!=='linked')}).catch(e=>note(e.message,true));
}
export function socialScreen(exp){
 const nonce=randomBytes(18).toString('base64'),csp="default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'";
 const css="*{box-sizing:border-box}body{margin:0;background:#f6f2f7;color:#251c29;font:15px/1.6 system-ui,sans-serif}main{max-width:1200px;margin:auto;padding:20px 16px 72px}header{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#32172e;color:#fff;padding:14px 20px;border-radius:18px}header a{color:#fff}h1,h2,h3,p{margin:0}h1{font-size:clamp(26px,5vw,44px);letter-spacing:-.04em}h2{font-size:21px}a{color:#a00056;overflow-wrap:anywhere}small,.muted{font-size:13px;color:#756277}button,input,textarea,select{font:inherit;padding:10px 12px;min-height:44px;border:1px solid #e0d5e2;background:#fff;border-radius:12px;min-width:0;color:inherit}button{cursor:pointer;font-weight:650}button:disabled{opacity:.6}.primary{background:#b40060;color:#fff;border:none}input,select,textarea{width:100%}textarea{resize:vertical}.panel{background:#fff;border:1px solid #eee3ee;border-radius:18px;padding:18px;margin-top:14px;display:grid;gap:12px;min-width:0;overflow-wrap:anywhere}.split{display:grid;grid-template-columns:minmax(260px,.8fr) minmax(0,1.2fr);gap:15px}.account{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#faf4f8;padding:12px;border-radius:12px}.account div{margin-right:auto}.account small{display:block}.thread{text-align:left;width:100%;margin-bottom:6px}.messages,#conversations{max-height:48vh;overflow:auto;overscroll-behavior:contain}.messages{display:grid;gap:8px}.bubble{white-space:pre-wrap;padding:10px 13px;border-radius:15px;background:#f5edf6}.own{background:#fce6f0}.review{display:grid;gap:10px}.review:empty{display:none}.bad{color:#992e1e}#notice{padding:8px 2px;font-weight:600}#notice:empty{display:none}details summary{cursor:pointer;font-weight:700}form,label{display:grid;gap:8px}.providers{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}.provider{padding:12px;border:1px solid #eee3ee;border-radius:12px}.provider a{display:block}.kicker{color:#f0b5d1;text-transform:uppercase;font-size:11px;letter-spacing:.13em}:focus-visible{outline:3px solid #dc197e;outline-offset:2px}[hidden]{display:none!important}@media(max-width:760px){main{padding:12px}.split{grid-template-columns:1fr}header{flex-wrap:wrap;padding:14px}.panel{padding:14px}.messages,#conversations{max-height:42vh}}";
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Social Operator · Urban Gang Tour</title><style>'+css+'</style></head><body><main><header><div><div class="kicker">Control Room / Owner only</div><h1>Social Operator</h1><p>Separate personal and business conversations. Every reply requires approval.</p></div><a href="/admin">Back to Control Room</a></header><p role="status" id="notice"></p><section class="panel"><h2>Active profile</h2><select id="profile" aria-label="Select personal or business profile"><option value="ugt">Urban Gang Tour · Business</option><option value="personal">Eugine Micah · Personal creator</option></select><div id="accounts"></div><button id="connect" class="primary" hidden>Connect Instagram professional account</button><details><summary>Instagram app setup</summary><p id="setup-status"></p><p>In <a href="https://developers.facebook.com/apps/">Meta for Developers</a>, create or select a Business app, add Instagram API with Instagram Login, and register this exact OAuth redirect URL:</p><code>https://urbangangtour.co.ke/admin/social/callback/instagram</code><p>Use the Instagram App ID and App Secret from the Instagram product, not a password. Request instagram_business_basic and instagram_business_manage_messages. Meta app access and review may be required.</p><form id="setup"><label>Instagram App ID<input name="appId" required inputmode="numeric" autocomplete="off"></label><label>Instagram App Secret<input name="secret" type="password" required autocomplete="new-password"></label><button class="primary">Save encrypted app setup</button></form></details></section><div class="split"><section class="panel"><h2 id="inbox-title">Inbox</h2><button id="reload">Refresh inbox</button><div id="conversations"><p>Connect an Instagram professional account to browse customer messages.</p></div><button id="more" hidden>Load older conversations</button></section><section class="panel" id="reader"><h2>Select a conversation</h2><p>Messages stay at the provider until opened. The 24-hour standard reply window is enforced.</p></section></div><section class="panel"><h2>Other channels · readiness</h2><div class="providers"><div class="provider"><b>Facebook Page</b><p>Not connected. Messenger Page permissions and Meta App Review are required; personal Facebook inboxes are not supported.</p><a href="https://business.facebook.com/latest/inbox">Open Meta Business Suite</a></div><div class="provider"><b>Instagram personal consumer</b><p>Only Creator or Business accounts support this API.</p><a href="https://www.instagram.com/direct/inbox/">Open Instagram inbox</a></div><div class="provider"><b>TikTok</b><p>Not connected. Business Messaging API approval is separate from the organic comments API.</p><a href="https://www.tiktok.com/messages">Open TikTok messages</a></div><div class="provider"><b>X</b><p>Not connected. Pay-per-use API and X Chat encryption apply. No charges enabled here.</p><a href="https://x.com/messages">Open X messages</a></div><div class="provider"><b>YouTube</b><p>Not connected. Public comments only; no private DM inbox.</p><a href="https://studio.youtube.com/">Open YouTube Studio</a></div></div></section><section class="panel"><h2>Reply attempts</h2><p class="muted">Accepted is not confirmed delivery. Pending or unknown outcomes require a native inbox check. No automatic retries or unattended replies.</p><div id="log"></div></section></main><script nonce="'+nonce+'">('+socialClient.toString()+')('+Number(exp)+')</script></body></html>',{headers:{...socialHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp}});
}
