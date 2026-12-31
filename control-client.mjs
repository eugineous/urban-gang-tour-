export const approvalClient=String.raw`
const el=id=>document.getElementById(id);
const errors={wait:'Please wait a minute before trying again.',google:'Google could not verify your account. Try again.',directory:'Staff access checks are offline. Only the owner can sign in.',denied:'This account does not have access.',invalid:'Check the code and try again.',delivery:'Email delivery failed. Try again shortly.',already_paired:'Google Authenticator is already paired.'};
let stage='start',method='mail',busy=false,request,interval,offset=0,deadline=0,cycle=0;
const now=()=>Date.now()+offset;
function show(name){
 stage=name;document.body.dataset.step=name;
 for(const id of ['start','verify','setup','success','expired'])el(id).hidden=id!==name;
 el('clock').hidden=!['verify','setup'].includes(name);
 const step=name==='start'?0:name==='verify'||name==='expired'?1:2;
 document.querySelectorAll('nav b').forEach((node,i)=>{
  node.className=i<step||name==='success'?'done':i===step?'active':'';
  if(i===step)node.setAttribute('aria-current','step');else node.removeAttribute('aria-current');
 });
 el('error').textContent='';
}
function wipe(){
 clearInterval(interval);deadline=0;request=null;
 el('code').value=el('proof').value=el('secret').textContent='';
 el('qr').width=0;el('ref').textContent=el('timer').textContent='';
}
function enter(){
 wipe();
 if(new URL(location.href).searchParams.get('return')==='mail'){location.replace('/admin/mail');return}
 const url=new URL(location.href);url.searchParams.delete('signin');if(url.href===location.href)location.reload();else location.replace(url.href);
}
function expire(){
 const enrolled=stage==='setup'||stage==='success';
 wipe();show('expired');
 el('reason').textContent=enrolled?'Setup closed. Sign in again to pair your device.':'This code is no longer valid. Request a fresh one to continue.';
 el('again').textContent=enrolled?'Open Control Room':'Start again';
 el('again').onclick=enrolled?enter:()=>location.reload();
}
function tick(){
 const t=now(),left=deadline-t;
 if(left<=0){expire();return}
 const seconds=Math.ceil(left/1000);
 const app=stage==='verify'&&method==='app';
 if(app&&cycle!==Math.floor(t/30000)){
  cycle=Math.floor(t/30000);fill(el('code'),'');
 }
 el('timer').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')+' left';
 el('bar').style.transform='scaleX('+Math.min(1,left/300000)+')';
 if(app)el('help').textContent='Current code changes in '+Math.ceil((30000-t%30000)/1000)+' seconds. Use the owner’s app.';
}
function countdown(r){
 clearInterval(interval);offset=r.now-Date.now();deadline=r.expires;
 tick();if(deadline)interval=setInterval(tick,250);
}
function loading(text){
 el('status').textContent=text;
 document.querySelectorAll('button').forEach(b=>b.disabled=!!text);
 el('google').inert=!!text;
 document.querySelector('main').setAttribute('aria-busy',String(!!text));
}
async function call(action,data,success){
 if(busy)return;
 busy=true;el('error').textContent='';
 loading({begin:'Checking Google and requesting approval…',verify:'Verifying your code…',pair:'Generating your private QR code…',confirm:'Confirming Authenticator…'}[action]);
 let result;
 try{
  const res=await fetch('/api/control-approval/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(26000)});
  const r=await res.json();
  if(res.ok)result=r;
  else if(r.error==='expired')expire();
  else el('error').textContent=errors[r.error]||'Sign-in unavailable. Try again shortly.';
 }catch{el('error').textContent='Could not connect. Check your connection and try again.'}
 finally{busy=false;loading('')}
 if(result)success(result);
 else if(action==='pair')expire();
}
function fill(input,value){
 const n=input.id==='proof'||method==='app'?6:8;
 input.value=value.replace(/\D/g,'').slice(0,n);
 if(input.id==='code')el('copy').hidden=input.value.length!==n;
}
function autoSubmit(input,value){
 const expected=input.id==='proof'?6:method==='app'?6:8;
 if(busy||!deadline||now()>=deadline||!/^\d[\d\s-]*$/.test(String(value).trim())||String(value).replace(/\D/g,'').length!==expected||input.value.length!==expected)return;
 const applicable=input.id==='proof'?stage==='setup':stage==='verify';
 if(applicable)(input.id==='proof'?el('confirm'):el('verify')).requestSubmit();
}
async function paste(input){
 try{
  const value=await navigator.clipboard.readText();
  if(!deadline||now()>=deadline)return;
  if(!/^[\d\s-]+$/.test(value)||value.replace(/\D/g,'').length!==(input.id==='proof'||method==='app'?6:8))throw Error();
  fill(input,value);el('error').textContent='';autoSubmit(input,value);
 }catch{el('error').textContent='Tap the field and paste the code using your keyboard.'}
 input.focus();
}
async function copy(button,value){
 const original=button.textContent;
 try{
  await navigator.clipboard.writeText(value);button.textContent='Copied ✓';
  setTimeout(()=>button.textContent=original,1400);
 }catch{el('error').textContent='Select the text and use Copy on your device.'}
}
el('paste').onclick=()=>paste(el('code'));el('pasteProof').onclick=()=>paste(el('proof'));
el('copyKey').onclick=e=>copy(e.currentTarget,el('secret').textContent);
el('copy').onclick=e=>copy(e.currentTarget,el('code').value);
for(const id of ['proof','code']){
 const input=el(id);
 input.oninput=e=>{const value=e.target.value;fill(e.target,value);autoSubmit(e.target,value)};
 input.onpaste=e=>{const value=e.clipboardData?.getData('text')||'',n=id==='proof'||method==='app'?6:8;
  e.preventDefault();
  if(!/^[\d\s-]+$/.test(value.trim())||value.replace(/\D/g,'').length!==n){el('error').textContent='Paste exactly '+n+' digits.';return}
  fill(input,value);autoSubmit(input,value);
 };
}
function codeForm(){
 show('verify');cycle=0;
 const mail=method==='mail';
 el('ref').textContent='Request '+request.reference;
 el('switch').hidden=!(request.paired&&request.mail);
 el('switch').textContent=mail?'Use Google Authenticator':'Use email code';
 el('opt').hidden=!request.canPair||!mail;
 el('title').textContent=mail?(request.isOwner?'Check your Gmail':'Request approval'):'Open Authenticator';
 el('help').textContent=request.isOwner?'Paste or type the complete code sent to your Gmail inbox. It submits automatically.':'Ask the owner for the matching code. It submits automatically.';
 el('label').textContent=mail?'8-digit email code':'6-digit Authenticator code';
 el('code').pattern=mail?'[0-9]{8}':'[0-9]{6}';
 fill(el('code'),'');el('code').focus();
 if(deadline)tick();
}
function draw(r){
 show('setup');
 const {bits,size}=r.qr,canvas=el('qr');
 canvas.width=canvas.height=(size+8)*6;
 const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle='#100916';
 for(let i=0;i<bits.length;i++)if(bits[i]==='1')ctx.fillRect((i%size+4)*6,(Math.floor(i/size)+4)*6,6,6);
 el('secret').textContent=r.setup;el('ref').textContent='Setup expires';countdown(r);
}
function accepted(pair,paired=false){
 wipe();show('success');
 el('accepted').textContent=paired?'Authenticator paired':'Access approved';
 el('next').textContent=pair?'Preparing Authenticator…':'Opening the Control Room…';
 setTimeout(()=>pair?call('pair',{},draw):enter(),850);
}
el('switch').onclick=()=>{method=method==='app'?'mail':'app';codeForm()};
el('reset').onclick=()=>{wipe();location.reload()};
el('open').onclick=enter;
el('verify').onsubmit=e=>{
 e.preventDefault();
 const expected=method==='app'?6:8;
 if(busy||stage!=='verify'||!deadline||now()>=deadline||el('code').value.length!==expected)return;
 const enrol=el('enrol').checked;
 call('verify',{method,code:el('code').value},r=>accepted(r.canPair&&enrol));
 fill(el('code'),'');
};
el('confirm').onsubmit=e=>{
 e.preventDefault();if(busy||stage!=='setup'||!deadline||now()>=deadline||el('proof').value.length!==6)return;call('confirm',{code:el('proof').value},()=>accepted(false,true));el('proof').value='';
};
window.addEventListener('pagehide',wipe);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&deadline)tick()});
// Google owns its iframe. Observe focus without reading its contents.
window.addEventListener('blur',()=>setTimeout(()=>{
 if(!busy&&stage==='start'&&el('google').contains(document.activeElement)){
  el('status').textContent='Continue in the Google window…';
 }
},0));
window.addEventListener('focus',()=>{if(!busy&&stage==='start')el('status').textContent=''});
const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';
script.onload=()=>{
 const gis=google.accounts.id;
 gis.initialize({client_id:googleClient,callback:({credential})=>{
  if(stage!=='start')return;
  call('begin',{credential},r=>{request=r;method=r.mail?'mail':'app';codeForm();countdown(r)});
 }});
 gis.renderButton(el('google'),{theme:'filled_black',shape:'pill',size:'large',width:Math.min(390,el('google').clientWidth)});
};
script.onerror=()=>el('error').textContent='Google could not load. Check your connection and reload.';
document.head.appendChild(script);
`;
