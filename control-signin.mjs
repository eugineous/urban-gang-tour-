import {randomBytes} from 'node:crypto';
export function loginPage(env){
 const nonce=randomBytes(18).toString('base64');
 const client=JSON.stringify(env.GOOGLE_OAUTH_CLIENT_ID||env.NEXT_PUBLIC_GOOGLE_CLIENT_ID||'').replaceAll('<','\\u003c');
 const policy="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; img-src 'self' https://*.googleusercontent.com; script-src 'nonce-"+nonce+"' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com; style-src 'unsafe-inline' https://accounts.google.com";
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Control Room · Urban Gang Tour</title><style>
 *{box-sizing:border-box}body{margin:0;min-height:100svh;background:#f8f5f7;color:#211420;display:grid;place-items:center;padding:16px;font:16px/1.5 system-ui}
 main{width:min(100%,410px);min-width:0;background:white;border:1px solid #ece3e9;border-radius:24px;padding:clamp(16px,5vw,32px);box-shadow:0 16px 54px #5710360c}
 h1{font-size:29px;letter-spacing:-1px;margin:10px 0 4px}p{margin:0 0 18px;color:#615360}
 img{display:block;width:87px;height:58px;object-fit:contain}
 input,button{font:inherit;width:100%;border:1px solid #bbadba;border-radius:12px;padding:12px;margin:6px 0}
 button{background:#ab0059;color:white;border:none;font-weight:650;cursor:pointer}button.secondary{background:#f7eff4;color:#930147}
 input{letter-spacing:.22em;font-size:20px}button:disabled{opacity:.55}small{display:block;margin:12px 0;color:#655160}
 #error{color:#99052c;margin-top:12px}#google{overflow:hidden}code{display:block;overflow-wrap:anywhere;margin-block:12px}
 </style></head><body><main><img alt="Urban Gang Tour" src="/assets/ugt-logo.png"><h1>Control Room</h1>
 <section id="start"><p>Sign in with your staff Google account, then enter the owner's approval code.</p><div id="google"></div></section>
 <form hidden id="verify"><p id="help"></p><label for="code" id="label">Email code</label>
 <input id="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6,8}" maxlength="8" required>
 <button>Verify and sign in</button><button type="button" class="secondary" id="switch" hidden></button>
 <button type="button" class="secondary" id="reset">Start again</button></form>
 <section hidden id="setup"><p>You're signed in. Pair Google Authenticator for future approvals.</p>
 <button id="pair">Set up Google Authenticator</button>
 <form id="confirm" hidden><small>In Google Authenticator, tap +, then Enter a setup key. Name it Urban Gang Tour and choose Time based. Keep this key private.</small>
 <code id="secret"></code><label for="proof">Enter the 6-digit code</label>
 <input id="proof" required pattern="[0-9]{6}" maxlength="6" inputmode="numeric" autocomplete="off"><button>Confirm pairing</button></form>
 <button class="secondary" id="open">Open Control Room</button></section>
 <div id="status" role="status"></div><div id="error" role="alert"></div></main>
 <script nonce="${nonce}">
 const el=id=>document.getElementById(id);
 let method='mail',busy=false,request;
 const errors={wait:'Please wait a minute before trying again.',google:'Google could not verify your account. Try again.',directory:'Staff access checks are offline. Only the designated owner can sign in.',denied:'This account does not have access.',expired:'This request has expired. Start again.',invalid:'Check the code and try again.',delivery:'Email delivery failed. Try again shortly.',already_paired:'Google Authenticator is already paired.'};
 async function call(action,data,success){
  if(busy)return;
  busy=true;el('error').textContent='';el('status').textContent=action==='begin'?'Checking your account…':'Checking…';
  try{
   const res=await fetch('/api/control-approval/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(26000)});
   const result=await res.json();
   if(res.ok)success(result);
   else el('error').textContent=errors[result.error]||'Sign-in unavailable. Try again shortly.';
  }catch{el('error').textContent='Could not connect. Please try again.'}
  finally{busy=false;el('status').textContent=''}
 }
 function showCode(){
  el('start').hidden=true;el('verify').hidden=false;
  el('help').textContent='Request '+request.reference+' · '+(method==='mail'?'Ask the owner for the matching email code. It expires in five minutes.':'Enter the current code from the owner’s Google Authenticator.');
  el('switch').hidden=!(request.paired&&request.mail);
  el('switch').textContent=method==='app'?'Use email code':'Use Google Authenticator';
  el('label').textContent=method==='mail'?'8-digit email code':'6-digit Authenticator code';
  el('code').value='';el('code').focus();
 }
 el('switch').onclick=()=>{method=method==='app'?'mail':'app';showCode()};
 el('reset').onclick=()=>location.reload();
 const enter=()=>{const target=new URL(location.href);target.searchParams.delete('signin');location.replace(target.href)};
 el('open').onclick=enter;
 el('verify').onsubmit=e=>{e.preventDefault();call('verify',{method,code:el('code').value},r=>{
  if(!r.canPair||request.paired)return enter();
  el('verify').hidden=true;el('setup').hidden=false;
 })};
 el('pair').onclick=()=>call('pair',{},r=>{el('pair').hidden=true;el('confirm').hidden=false;el('secret').textContent=r.setup});
 el('confirm').onsubmit=e=>{e.preventDefault();call('confirm',{code:el('proof').value},enter)};
 window.init=()=>{const gis=google.accounts.id;gis.initialize({client_id:${client},callback:({credential})=>call('begin',{credential},r=>{request=r;method=r.mail?'mail':'app';showCode()})});gis.renderButton(el('google'),{theme:'outline',size:'large',width:Math.min(340,el('google').clientWidth)})};
 const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.onload=window.init;script.onerror=()=>el('error').textContent='Google could not load. Check your connection and reload.';document.head.appendChild(script);
 </script></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':policy,'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Referrer-Policy':'strict-origin-when-cross-origin','Cross-Origin-Opener-Policy':'same-origin-allow-popups'}});
}
