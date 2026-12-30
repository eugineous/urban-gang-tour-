import {randomBytes} from 'node:crypto';
import {feedback} from './control-feedback.mjs';
import {approvalClient} from './control-client.mjs';

const css=`
@font-face{font-family:Cabinet;src:url(/assets/fonts/display/cabinet-grotesk-700-v1.woff2);font-weight:700;font-display:swap}
@font-face{font-family:Inter;src:url(/fonts/inter.woff2);font-display:swap}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;min-height:100svh;display:grid;place-items:center;padding:28px 14px;color:#241326;font:15px/1.48 Inter,system-ui,sans-serif;background:radial-gradient(ellipse at 9% 0,#ffd7e9,transparent 62%),radial-gradient(ellipse at 96% 94%,#ded7ff,transparent 58%),#fcf9f7}
main{width:min(100%,454px);min-width:0;border-radius:26px;background:white;box-shadow:0 30px 80px #39062f20;overflow:hidden;animation:rise .5s both}
header{isolation:isolate;position:relative;color:white;background:#420323;overflow:hidden;padding:24px 28px;display:grid;gap:44px}
header:before{content:'';position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,#16032855,#3e002288 56%,#21001bea),url(/media-library/archive/v25-hero-main-poster.webp) center 44%/cover;animation:zoom 14s ease-out both}
header img{width:91px;height:58px;object-fit:contain;filter:drop-shadow(0 4px 8px #26052d55)}
.row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.badge{display:flex;align-items:center;gap:7px;font:700 10px/1 Inter,system-ui;letter-spacing:1.4px;background:#25142abf;padding:10px 12px;border-radius:22px;border:1px solid #ffffff55}
.badge:before{content:'';height:7px;width:7px;background:#ff69ae;border-radius:50%;animation:pulse 2s infinite}
h1,h2{margin:0;font:700 30px/1.04 Cabinet,system-ui;letter-spacing:-1px}
h1{font-size:clamp(33px,10vw,46px);letter-spacing:-1.6px}
.bars{height:32px;display:flex;align-items:center;gap:3px}
.bars i{width:4px;border-radius:4px;height:100%;background:#ff62b4;animation:sound .8s alternate infinite}
.bars i:nth-child(2n){animation-delay:-.45s;height:60%;background:#ffc954}.bars i:nth-child(3n){animation-delay:-.2s;height:80%}
.content{padding:24px 28px 26px}
nav{display:flex;align-items:center;gap:10px;font-size:12px;font-weight:650;color:#715e70;margin-bottom:24px}
nav b{display:flex;align-items:center;gap:6px}
nav b:before{content:attr(data-n);display:grid;place-items:center;width:23px;height:23px;background:#f3edf3;border-radius:50%}
nav .active{color:#ad0056}nav .active:before{background:#b9005e;color:white}
nav .done:before{content:'✓';color:#087154;background:#ddf6ec}
nav span{flex:1;height:2px;background:#eee6ed}
p{color:#655668;margin:8px 0 18px}
button,input{font:inherit;color:inherit;border-radius:14px;min-height:46px}
button{width:100%;border:none;cursor:pointer;background:#b5005b;color:white;font-weight:650;padding:12px;transition:scale .16s,box-shadow .16s}
button:hover{box-shadow:0 5px 16px #9b004525}
button:disabled{opacity:.6;cursor:wait}
.light{color:#96084f;background:#fff0f7;margin-top:10px}
.plain{color:#675268;background:none;font-size:14px}
.link{background:none;color:#a30055;width:auto;font-size:13px;padding:4px 8px;min-height:42px}
#google{min-height:44px;display:grid;place-items:center;overflow:hidden;border-radius:25px;transition:scale .16s}
#google:active{scale:.98}
#google:empty{background:linear-gradient(100deg,#f9f3f7 30%,#fff,#f9f3f7 70%) 0/220%;animation:shimmer 1s linear infinite}
#status:not(:empty){margin-top:12px;display:flex;align-items:center;gap:10px;color:#95004c;font-weight:600;font-size:14px}
#status:not(:empty):before{content:'';width:14px;height:14px;border:2px solid #f5cbdf;border-top-color:#ae0055;border-radius:50%;animation:spin .7s linear infinite}
#error:not(:empty){background:#fff1ef;color:#8e192a;padding:12px;border-radius:12px;font-size:14px;animation:rise .2s both;margin-top:10px}
section:not([hidden]),form:not([hidden]){animation:rise .35s both}
input:not([type=checkbox]){width:100%;min-width:0;border:1px solid #d8ccd7;background:#fdfafd;color:#271524;font:650 clamp(19px,6vw,26px)/1.4 monospace;text-align:center;letter-spacing:.22em;padding:10px 4px 10px .22em;min-height:58px}
input:focus-visible{outline:3px solid #f9c1de;border-color:#c60067}
label{font-size:13px;font-weight:650}
#opt{display:flex;align-items:center;gap:8px;min-height:48px}
#opt input{accent-color:#ac0054;width:18px;min-height:18px;height:18px}
.time{color:#ae005a;font:700 15px monospace}
.track{height:4px;border-radius:10px;background:#f4edf2;margin:7px 0 18px;overflow:hidden}
.track div{height:100%;background:#c40067;transform-origin:left;transition:transform .4s linear}
#clock{font-size:13px;color:#6e596c}
#entry{margin-bottom:12px}
#success{text-align:center;padding:22px 0}
#success svg{width:82px;color:#007e62;margin-bottom:14px;animation:rise .3s both}
#success path{stroke-dasharray:54;animation:tick .48s ease-out both}
canvas{display:block;width:min(100%,208px);height:auto;margin:auto;image-rendering:pixelated}
details{margin:10px 0}summary{font-size:14px;color:#a00053;cursor:pointer;padding:10px 0}
code{display:block;overflow-wrap:anywhere;user-select:all;background:#f8f3f8;padding:9px}
footer{border-top:1px dashed #dacdda;color:#736374;display:flex;align-items:center;justify-content:center;gap:6px;padding:16px;font-size:12px}
@keyframes tick{from{stroke-dashoffset:54}to{stroke-dashoffset:0}}
@keyframes zoom{from{transform:scale(1.12)}}
@keyframes sound{to{transform:scaleY(.32)}}
@keyframes pulse{50%{box-shadow:0 0 0 5px #ff68ad40}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes shimmer{to{background-position:-220%}}
@keyframes rise{from{opacity:0;transform:translateY(9px)}}
body[data-step=verify] header,body[data-step=setup] header{gap:14px;padding-block:16px}
body[data-step=setup] header{display:none}
@media(max-width:480px),(max-height:720px){.content,header{padding:19px}header{gap:32px}body{padding:12px}nav{gap:6px;margin-bottom:18px}h2{font-size:26px}}
@media(max-height:580px){header,footer{display:none}}
@media(prefers-reduced-motion:reduce){*,*:before{animation:none!important;transition:none!important}}
`;
export function loginPage(env){
 const nonce=randomBytes(18).toString('base64');
 const client=JSON.stringify(env.GOOGLE_OAUTH_CLIENT_ID||env.NEXT_PUBLIC_GOOGLE_CLIENT_ID||'').replaceAll('<','\\u003c');
 const policy="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; font-src 'self'; img-src 'self' https://*.googleusercontent.com; script-src 'nonce-"+nonce+"' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com; style-src 'unsafe-inline' https://accounts.google.com";
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Control Room · Urban Gang Tour</title><style>${feedback}${css}</style></head><body><main>
 <header><div class="row"><img alt="Urban Gang Tour" src="/assets/ugt-logo.png"><span class="badge">STAFF ACCESS</span></div>
 <div class="row"><h1>Control Room</h1><span class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></div></header>
 <div class="content">
 <nav aria-label="Sign-in progress"><b class="active" data-n="1">Google</b><span></span><b data-n="2">Approval</b><span></span><b data-n="3">Access</b></nav>
 <section id="start"><h2>Welcome back</h2><p>Use your staff Google account to request an approval code from the owner.</p><div id="google"></div></section>
 <div id="clock" hidden><div class="row"><span id="ref"></span><span id="timer" role="timer" class="time"></span></div><div class="track"><div id="bar"></div></div></div>
 <form hidden id="verify"><h2 id="title"></h2><p id="help"></p>
 <div class="row"><label for="code" id="label">Email code</label><div><button type="button" class="link" id="copy" hidden>Copy</button><button type="button" class="link" id="paste">Paste</button></div></div>
 <div id="entry"><input id="code" autocomplete="one-time-code" inputmode="numeric" maxlength="12" required></div>
 <label id="opt" hidden><input type="checkbox" id="enrol">Set up Google Authenticator after approval</label>
 <button>Verify and sign in →</button><button type="button" class="light" id="switch" hidden></button>
 <button type="button" class="plain" id="reset">Start again</button></form>
 <section id="success" hidden><svg aria-hidden="true" viewBox="0 0 80 80"><circle cx="40" cy="40" r="39" fill="#dff8ed"/><path d="M22 40l12 12 24-25" stroke="currentColor" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg><h2 id="accepted">Access approved</h2><p id="next">Opening the Control Room…</p></section>
 <section id="setup" hidden><h2>Pair Authenticator</h2><p>In Google Authenticator, tap + and scan this QR code. Keep it private.</p>
 <canvas id="qr" aria-label="Google Authenticator setup QR code"></canvas>
 <details><summary>On this phone? Use the setup key</summary><code id="secret"></code><button type="button" class="link" id="copyKey">Copy setup key</button><p>Choose a time-based account named Urban Gang Tour.</p></details>
 <form id="confirm"><div class="row"><label for="proof">6-digit code from the app</label><button type="button" class="link" id="pasteProof">Paste</button></div>
 <input id="proof" required pattern="[0-9]{6}" maxlength="8" inputmode="numeric" autocomplete="off"><button style="margin-top:12px">Confirm pairing</button></form>
 <button class="plain" id="open">Skip and open Control Room</button></section>
 <section hidden id="expired"><h2>Request closed</h2><p id="reason"></p><button id="again">Start again</button></section>
 <div id="status" role="status"></div><div id="error" role="alert"></div></div>
 <footer><svg width="14" height="16" viewBox="0 0 16 18" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="8" width="12" height="9" rx="2"/><path d="M4 8V5a4 4 0 0 1 8 0v3M8 11v3"/></svg>Urban Gang Tour · Staff only</footer></main>
 <script nonce="${nonce}">const googleClient=${client};${approvalClient}</script></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':policy,'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex','Referrer-Policy':'strict-origin-when-cross-origin','Cross-Origin-Opener-Policy':'same-origin-allow-popups'}});
}
