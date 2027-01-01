// Test actual compiled AdminApp with current Comms integration; no fixture request leaves the process.
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.HAPPY_DOM_MODULE||'happy-dom');
const code=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture({owner=true,perms=['comms'],status=503,width=320,settings={notify_on_new_order:true,notify_email:'owner@example.org',notify_on_whatsapp_message:true}}={}){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Comms',settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,enableJavaScriptEvaluation:true}});w.happyDOM.setViewport({width,height:844});w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 const writes=[],requests=[];let state={...settings},readStatus=status,writeStatus=503,saveWithoutEffect=false;
 w.fetch=async(path,opts={})=>{
  const u=new URL(typeof path==='string'?path:path.url||String(path),w.location.href),verb=opts.method||path?.method||'GET';requests.push(verb+' '+u.pathname+u.search);
  const response=(json,status=200)=>new w.Response(JSON.stringify(json),{status,headers:{'Content-Type':'application/json'}});
  if(verb==='GET'&&u.pathname==='/api/admin/me')return response({ok:true,scope:owner?'super_admin':'crew_admin',perms,email:'fixture@example.invalid'});
  if(verb==='GET'&&u.pathname==='/api/admin/data'&&u.searchParams.get('view')==='settings')return readStatus===200?response({ok:true,rows:Object.entries(state).map(([key,value])=>({key,value}))}):response({error:'unavailable'},readStatus);
  if(verb==='POST'&&u.pathname==='/api/admin/save'){const payload=JSON.parse(opts.body);writes.push(payload);if(writeStatus!==200)return response({error:'unavailable'},writeStatus);if(!saveWithoutEffect)state[payload.data.key]=payload.data.value;return response({ok:true});}
  if(verb==='GET')return response({error:'fixture_unavailable'},503);
  throw Error('Unexpected fixture request '+verb+' '+u.pathname);
 };
 w.eval(code);const doc=w.document,find=(label)=>[...doc.querySelectorAll('section[aria-label="Owner notifications"] button')].find(b=>b.textContent.trim()===label),input=(label)=>[...doc.querySelectorAll('section[aria-label="Owner notifications"] label')].find(l=>l.textContent.includes(label))?.querySelector('input');
 const until=async fn=>{for(let i=0;i<90;i++){if(fn())return;await sleep(25)}throw Error('Timed out: '+doc.body.textContent.slice(0,500));};
 return {w,doc,find,input,until,writes,requests,setRead:s=>readStatus=s,setWrite:s=>writeStatus=s,setState:(k,v)=>state[k]=v,noEffect:v=>saveWithoutEffect=v};
}
for(const width of [320,390,768,1365]){
 const f=await fixture({width});await f.until(()=>f.doc.body.textContent.includes('No defaults are assumed'));
 assert.equal(f.doc.querySelectorAll('section[aria-label="Owner notifications"] input').length,0);assert.equal(f.find('Save setting'),undefined);assert.equal(f.writes.length,0);
 assert.deepEqual([...f.doc.querySelectorAll('section[aria-label="Announcements and communications"] a')].map(a=>a.getAttribute('href')),['/admin/mail','/admin/social','/admin?tab=Site%20%26%20SEO','/api/admin/export?kind=subscribers']);
 f.setRead(200);f.find('Refresh settings').click();await f.until(()=>f.input('New order'));
 assert.equal(f.input('New order').checked,true);assert.equal(f.input('New booking').checked,false);assert.equal(f.doc.body.textContent.includes('WhatsApp message comes in'),false);assert.equal(f.doc.querySelector('a[href="/admin/whatsapp"]'),null);assert.equal(f.find('Save setting'),undefined);
 await f.w.happyDOM.close();console.log('Comms fail-closed/read retry at nominal width '+width);
}
const f=await fixture({status:200});await f.until(()=>f.input('New order'));f.input('New order').click();await f.until(()=>f.find('Save setting'));f.find('Save setting').click();
await f.until(()=>f.doc.body.textContent.includes('Save not confirmed'));assert.equal(f.writes.length,1);assert.equal(f.find('Save setting').disabled,true);assert.equal(f.input('New order').checked,false);
f.setWrite(200);f.find('Refresh settings').click();await f.until(()=>f.find('Save setting').disabled===false);f.find('Save setting').click();await f.until(()=>f.doc.body.textContent.includes('Setting saved and verified from the server.'));
assert.deepEqual(f.writes,[{kind:'setting',data:{key:'notify_on_new_order',value:false}},{kind:'setting',data:{key:'notify_on_new_order',value:false}}]);assert.equal(f.find('Save setting'),undefined);
f.input('New booking').click();await f.until(()=>f.find('Save setting'));
// Navigate away and back without reloading: the mounted draft must survive.
f.w.history.pushState(null,'','/admin?tab=Orders');f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));await f.until(()=>f.doc.querySelector('section[aria-label="Owner notifications"]').closest('[hidden]'));
f.w.history.pushState(null,'','/admin?tab=Comms');f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));await f.until(()=>!f.doc.querySelector('section[aria-label="Owner notifications"]').closest('[hidden]')&&f.find('Save setting'));assert.equal(f.input('New booking').checked,true);
f.setState('notify_on_new_booking',false);f.find('Save setting').click();await f.until(()=>f.doc.body.textContent.includes('This setting changed since'));
assert.equal(f.writes.length,2);assert.equal(f.find('Save setting').disabled,true);f.find('Discard edit').click();await f.until(()=>!f.find('Save setting'));
f.input('New booking').click();await f.until(()=>f.find('Save setting'));f.noEffect(true);f.find('Save setting').click();await f.until(()=>f.doc.body.textContent.includes('saved value could not be confirmed'));
assert.equal(f.writes.length,3);assert.ok(f.find('Save setting'));assert.equal(f.requests.some(x=>/broadcast|social/.test(x)),false);await f.w.happyDOM.close();
const c=await fixture({owner:false,status:200});await c.until(()=>c.doc.body.textContent.includes('require owner access'));assert.ok(!c.requests.some(x=>/view=settings|POST \/api\/admin\/save/.test(x)));assert.equal(c.doc.querySelectorAll('section[aria-label="Announcements and communications"] a').length,0);assert.equal(c.doc.querySelectorAll('section[aria-label="Owner notifications"] input').length,0);await c.w.happyDOM.close();
const denied=await fixture({owner:false,perms:['bookings'],status:200});await denied.until(()=>new URL(denied.w.location.href).searchParams.get('tab')!=='Comms');assert.equal(denied.doc.querySelector('section[aria-label="Owner notifications"]'),null);assert.ok(!denied.requests.some(x=>x.includes('view=settings')));await denied.w.happyDOM.close();
console.log('Full Comms AdminApp error, retry, history preservation, permission and verified writes; no external requests.');

