// Isolated compiled communication workspace, no requests leave the fixture.
import assert from 'node:assert/strict';import {build} from 'esbuild';import {resolve} from 'node:path';
const {Window}=await import(process.env.HAPPY_DOM_MODULE||'happy-dom');
const source=await build({stdin:{contents:`import {createRoot} from 'react-dom/client';import CommsWorkspace from './app/admin/CommsWorkspace';createRoot(document.getElementById('root')).render(<CommsWorkspace owner={window.fixtureOwner} onExpired={()=>window.expired=true}/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',format:'iife',platform:'browser',alias:{'@':resolve('.')},define:{'process.env.NODE_ENV':'"production"'}});
const code=source.outputFiles[0].text,sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture({owner=true,status=503,width=320,settings={notify_on_new_order:true,notify_email:'owner@example.org',notify_on_whatsapp_message:true}}={}){
 const w=new Window({url:'https://fixture.invalid/admin?tab=Comms',settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,enableJavaScriptEvaluation:true}});w.happyDOM.setViewport({width,height:844});w.fixtureOwner=owner;w.document.body.innerHTML='<div id="root"></div>';
 const writes=[],requests=[];let state={...settings},readStatus=status,writeStatus=503,saveWithoutEffect=false;
 w.fetch=async(path,opts={})=>{
  const u=new URL(path,w.location.href),verb=opts.method||'GET';requests.push(verb+' '+u.pathname);
  const response=(json,status=200)=>new w.Response(JSON.stringify(json),{status,headers:{'Content-Type':'application/json'}});
  if(verb==='GET'&&u.pathname==='/api/admin/data'&&u.searchParams.get('view')==='settings')return readStatus===200?response({ok:true,rows:Object.entries(state).map(([key,value])=>({key,value}))}):response({error:'unavailable'},readStatus);
  if(verb==='POST'&&u.pathname==='/api/admin/save'){const payload=JSON.parse(opts.body);writes.push(payload);if(writeStatus!==200)return response({error:'unavailable'},writeStatus);if(!saveWithoutEffect)state[payload.data.key]=payload.data.value;return response({ok:true});}
  throw Error('Unexpected fixture request '+verb+' '+u.pathname);
 };
 w.eval(code);const doc=w.document,find=(label)=>[...doc.querySelectorAll('button')].find(b=>b.textContent.trim()===label),input=(label)=>[...doc.querySelectorAll('label')].find(l=>l.textContent.includes(label))?.querySelector('input');
 const until=async fn=>{for(let i=0;i<90;i++){if(fn())return;await sleep(25)}throw Error('Timed out: '+doc.body.textContent.slice(0,500));};
 return {w,doc,find,input,until,writes,requests,setRead:s=>readStatus=s,setWrite:s=>writeStatus=s,setState:(k,v)=>state[k]=v,noEffect:v=>saveWithoutEffect=v};
}
for(const width of [320,390,768,1365]){
 const f=await fixture({width});await f.until(()=>f.doc.body.textContent.includes('No defaults are assumed'));
 assert.equal(f.doc.querySelectorAll('input').length,0);assert.equal(f.find('Save setting'),undefined);assert.equal(f.writes.length,0);
 assert.deepEqual([...f.doc.querySelectorAll('a')].map(a=>a.getAttribute('href')),['/admin/mail','/admin/social','/admin?tab=Site%20%26%20SEO','/api/admin/export?kind=subscribers']);
 f.setRead(200);f.find('Refresh settings').click();await f.until(()=>f.input('New order'));
 assert.equal(f.input('New order').checked,true);assert.equal(f.input('New booking').checked,false);assert.equal(f.doc.body.textContent.includes('WhatsApp message comes in'),false);assert.equal(f.find('Save setting'),undefined);
 await f.w.happyDOM.close();console.log('Comms fail-closed/read retry at nominal width '+width);
}
const f=await fixture({status:200});await f.until(()=>f.input('New order'));f.input('New order').click();await f.until(()=>f.find('Save setting'));f.find('Save setting').click();
await f.until(()=>f.doc.body.textContent.includes('Save not confirmed'));assert.equal(f.writes.length,1);assert.equal(f.find('Save setting').disabled,true);assert.equal(f.input('New order').checked,false);
f.setWrite(200);f.find('Refresh settings').click();await f.until(()=>f.find('Save setting').disabled===false);f.find('Save setting').click();await f.until(()=>f.doc.body.textContent.includes('Setting saved and verified from the server.'));
assert.deepEqual(f.writes,[{kind:'setting',data:{key:'notify_on_new_order',value:false}},{kind:'setting',data:{key:'notify_on_new_order',value:false}}]);assert.equal(f.find('Save setting'),undefined);
f.input('New booking').click();await f.until(()=>f.find('Save setting'));f.setState('notify_on_new_booking',false);f.find('Save setting').click();await f.until(()=>f.doc.body.textContent.includes('This setting changed since'));
assert.equal(f.writes.length,2);assert.equal(f.find('Save setting').disabled,true);f.find('Discard edit').click();await f.until(()=>!f.find('Save setting'));
f.input('New booking').click();await f.until(()=>f.find('Save setting'));f.noEffect(true);f.find('Save setting').click();await f.until(()=>f.doc.body.textContent.includes('saved value could not be confirmed'));
assert.equal(f.writes.length,3);assert.ok(f.find('Save setting'));assert.equal(f.requests.some(x=>/broadcast|social/.test(x)),false);await f.w.happyDOM.close();
const c=await fixture({owner:false,status:200});await c.until(()=>c.doc.body.textContent.includes('require owner access'));assert.deepEqual(c.requests,[]);assert.equal(c.doc.querySelectorAll('a').length,0);assert.equal(c.doc.querySelectorAll('input').length,0);await c.w.happyDOM.close();
console.log('Comms write failure/verified acknowledgement/conflict/missing effect, owner scope; no external sends or writes.');

