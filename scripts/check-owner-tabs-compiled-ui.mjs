// Actual compiled AdminApp regression; every request intercepted. No real account, session, mail or maintenance change.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.HAPPY_DOM_MODULE||'happy-dom');
const code=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ownerRow={email:'fixture@example.invalid',role:'crew_admin',perms:['events'],added_at:'2027-01-01'};
const security={ok:true,customPasswordSet:false,envBackupSet:true,googleLoginConfigured:true,gmail:{connected:true,email:'mail@example.invalid'}};
async function fixture(tab,{owner=true,width=390,readStatus=503}={}){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+encodeURIComponent(tab),settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,enableJavaScriptEvaluation:true}});
 w.happyDOM.setViewport({width,height:844});w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';w.confirm=()=>true;
 const calls=[],writes=[];let rows=[structuredClone(ownerRow)],write={},reported=structuredClone(security); 
 // Explicit fixture defaults: malformed acknowledgements must not imply success.
 write={status:200,data:{},apply:false};let malformed=false;
 const reply=(json,status=200)=>new w.Response(JSON.stringify(json),{status,headers:{'Content-Type':'application/json'}});
 w.fetch=async(path,opts={})=>{
  const u=new URL(typeof path==='string'?path:path.url||String(path),w.location.href),method=opts.method||path?.method||'GET';calls.push(method+' '+u.pathname);
  if(method==='GET'&&u.pathname==='/api/admin/me')return reply({ok:true,scope:owner?'super_admin':'crew_admin',perms:owner?[]:['bookings'],email:'owner@example.invalid'});
  if(method==='GET'&&u.pathname==='/api/admin/accounts')return readStatus===200?reply(malformed?{ok:true}:{ok:true,rows,moduleKeys:['events','bookings']}):reply({error:'fixture_unavailable'},readStatus);
  if(method==='GET'&&u.pathname==='/api/admin/security')return readStatus===200?reply(malformed?{ok:true}:reported):reply({error:'fixture_unavailable'},readStatus);
  if(method==='POST'&&u.pathname==='/api/admin/accounts'){const body=JSON.parse(opts.body);writes.push([u.pathname,body]);if(write.apply&&body.kind==='remove')rows=rows.filter(r=>r.email!==body.data.email);return reply(write.data,write.status);}
  if(method==='POST'&&u.pathname==='/api/admin/security'){writes.push([u.pathname]);if(write.apply)reported.customPasswordSet=true;return reply(write.data,write.status);}
  if(method==='DELETE'&&u.pathname==='/api/admin/gmail'){writes.push([u.pathname]);if(write.apply)reported.gmail={connected:false};return reply(write.data,write.status);}
  if(method==='POST'&&u.pathname==='/api/admin/setup'){writes.push([u.pathname]);return reply(write.data,write.status);}
  if(method==='GET')return reply({error:'fixture_unavailable'},503);
  throw Error('Unexpected fixture request '+method+' '+u.pathname);
 };
 w.eval(code);
 const doc=w.document,find=(t)=>[...doc.querySelectorAll('button')].find(b=>b.textContent.trim()===t);
 const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await sleep(30)}throw Error('Timed out: '+JSON.stringify(calls)+' '+doc.body.textContent.slice(-1400));};
 const history=(tab)=>{w.history.pushState(null,'','/admin?tab='+encodeURIComponent(tab));w.dispatchEvent(new w.PopStateEvent('popstate'));};
 return {w,doc,find,until,history,calls,writes,read:s=>readStatus=s,malformed:s=>malformed=s,write:v=>write=v,rows:v=>rows=v,text:()=>doc.body.textContent};
}
for(const width of [320,390]){
 const a=await fixture('Admins',{width});await a.until(()=>a.text().includes('Admin directory unavailable'));
 assert.equal(a.find('+ Add admin'),undefined);assert.equal(a.find('Remove'),undefined);
 a.read(200);a.malformed(true);a.find('Reload admin directory').click();await a.until(()=>a.text().includes('Admin directory unavailable'));assert.equal(a.find('+ Add admin'),undefined);
 a.malformed(false);a.find('Reload admin directory').click();await a.until(()=>a.find('Remove'));a.find('Edit').click();await a.until(()=>a.find('Save admin'));assert.equal(a.doc.querySelector('input[placeholder="name@example.com"]').disabled,true);a.find('Cancel').click();await a.until(()=>a.find('Remove'));
 a.find('Remove').click();await a.until(()=>a.text().includes('Removal not confirmed'));assert.equal(a.writes.length,1);assert.equal(a.text().includes('Removed and confirmed'),false);
 a.write({status:200,data:{ok:true},apply:true});a.find('Remove').click();await a.until(()=>a.text().includes('Removed and confirmed'));assert.ok(a.text().includes('No accounts yet'));assert.equal(a.writes.length,2);
 a.history('Security');await a.until(()=>a.doc.querySelector('[aria-label="Owner security"]'));a.history('Admins');await a.until(()=>a.find('+ Add admin'));assert.equal(a.writes.length,2);await a.w.happyDOM.close();
}
const s=await fixture('Security');await s.until(()=>s.text().includes('Security settings unavailable'));
assert.equal(s.find('Set my password'),undefined);assert.equal(s.find('Connect Gmail'),undefined);assert.equal(s.find('Disconnect Gmail'),undefined);
s.read(200);s.malformed(true);s.find('Refresh security settings').click();await s.until(()=>s.calls.filter(x=>x==='GET /api/admin/security').length>=2&&s.text().includes('Security settings unavailable')&&s.find('Refresh security settings')&&!s.find('Refresh security settings').disabled);assert.equal(s.find('Disconnect Gmail'),undefined);
await sleep(100);s.malformed(false);s.find('Refresh security settings').click();await s.until(()=>s.find('Disconnect Gmail')&&!s.find('Disconnect Gmail').disabled);assert.equal(s.find('Set my password').disabled,true);
s.find('Disconnect Gmail').click();await s.until(()=>s.text().includes('Disconnect result not confirmed'));assert.equal(s.writes.length,1);assert.ok(s.find('Disconnect Gmail'));
s.write({status:200,data:{ok:true},apply:true});s.find('Disconnect Gmail').click();await s.until(()=>s.text().includes('Disconnect acknowledged'));assert.equal(s.find('Disconnect Gmail'),undefined);assert.ok(s.text().includes('No stored mailbox connection reported'));assert.equal(s.writes.length,2);
const fillPassword=async()=>{for(const input of s.doc.querySelectorAll('[aria-label="Owner security"] input[type="password"]')){const setter=Object.getOwnPropertyDescriptor(s.w.HTMLInputElement.prototype,'value').set;setter.call(input,'FixturePassword12');input.dispatchEvent(new s.w.Event('input',{bubbles:true}));}await s.until(()=>!s.find('Set my password').disabled);};
s.write({status:200,data:{ok:true},apply:false});await fillPassword();s.find('Set my password').click();await s.until(()=>s.text().includes('Password result could not be confirmed'));assert.equal(s.writes.length,3);assert.equal(s.find('Set my password').disabled,true);
s.write({status:200,data:{ok:true,reauthenticate:false},apply:true});await fillPassword();s.find('Set my password').click();await s.until(()=>s.text().includes('Password update acknowledged'));assert.equal(s.writes.length,4);assert.equal(s.text().includes('other password sessions ended'),false);await s.w.happyDOM.close();
const sys=await fixture('System');await sys.until(()=>sys.find('Run database repair'));
assert.equal(sys.find('Run database repair').disabled,true);assert.equal(sys.find('Urban News engine'),undefined);
const checkbox=sys.doc.querySelector('[aria-label="Owner system"] input[type="checkbox"]');checkbox.click();await sys.until(()=>!sys.find('Run database repair').disabled);
sys.find('Run database repair').click();await sys.until(()=>sys.text().includes('Maintenance result not confirmed'));assert.equal(sys.writes.length,1);assert.equal(sys.find('Run database repair').disabled,true);
sys.write({status:200,data:{ok:true,tables:['fixture']},apply:false});checkbox.click();await sys.until(()=>!sys.find('Run database repair').disabled);sys.find('Run database repair').click();await sys.until(()=>sys.text().includes('Maintenance acknowledged: 1 tables reported'));assert.equal(sys.writes.length,2);assert.ok(sys.text().includes('record recovery and integrity are not verified'));await sys.w.happyDOM.close();
for(const tab of ['Admins','Security','System']){
 const c=await fixture(tab,{owner:false,readStatus:200});await c.until(()=>new URL(c.w.location.href).searchParams.get('tab')!==tab);
 assert.equal(c.doc.querySelector('[aria-label="Owner security"],[aria-label="Owner system"]'),null);assert.ok(!c.calls.some(x=>["/api/admin/accounts","/api/admin/security","/api/admin/setup","/api/admin/gmail"].some(p=>x.endsWith(p))));assert.equal(c.writes.length,0);await c.w.happyDOM.close();
}
console.log('Owner tabs status, malformed reads/acknowledgements, fake write confirmation, history and scoped crew denial; no external requests.');
