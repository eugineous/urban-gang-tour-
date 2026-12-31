// Build with node scripts/build-legacy-admin-client.mjs <dir>. Happy DOM may be installed separately.
import fs from 'node:fs';import assert from 'node:assert/strict';import {resolve} from 'node:path';
const {Window}=await import(process.env.HAPPY_DOM_MODULE||'happy-dom');
const output=resolve(process.argv[2]||'.admin-client-build');
const js=fs.readFileSync(resolve(output,'admin.js'),'utf8'),css=fs.readFileSync(resolve(output,'admin.css'),'utf8');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const draft=path=>({title:'Fixture page '+path,summary:'Fixture summary',body:['Earlier draft'],image:'',faqs:[]});
async function fixture(tab,{scope='super_admin',perms=[],canPublish=true,fail=true,width=320}={}){
 const w=new Window({url:'https://fixture.invalid/admin?tab='+tab,settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableIframePageLoading:true,enableJavaScriptEvaluation:true,disableComputedStyleRendering:false}});
 w.happyDOM.setViewport({width,height:844});w.document.body.innerHTML='<div id="ugt-admin-client"></div>';const style=w.document.createElement('style');style.textContent=css;w.document.head.appendChild(style);
 let writes=[],errors=[],paths=[],failed=fail,mutationFail=true;
 w.addEventListener('error',e=>errors.push(e.message));w.fetch=async (url,opts={})=>{const u=new URL(typeof url==='string'?url:url.url,'https://fixture.invalid'),p=u.pathname;paths.push(p+u.search);
 const result=(json,status=200)=>new w.Response(JSON.stringify(json),{status,headers:{'Content-Type':'application/json'}});
 if((opts.method||'GET')!=='GET'){
  if(p!=='/api/admin/website')throw Error('Unexpected fixture write '+p);
  const request=JSON.parse(opts.body);writes.push(request);
  if(mutationFail)return result({error:'website_unavailable'},503);
  return result({ok:true,page:{path:request.path,version:request.version+1,draft:request.content,published:request.action==='publish'?request.content:null}});
 }
 if(p==='/api/admin/me')return result({ok:true,scope,perms,email:'owner@example.org'});
 if(p==='/api/admin/website'){if(failed)return result({error:'website_unavailable'},503);const path=u.searchParams.get('path');return result({ok:true,page:{path,draft:draft(path),published:null,version:2},versions:[{version:2,action:'save',created_at:'2026-12-31T12:00:00Z'},{version:1,action:'save',created_at:'2026-12-31T11:00:00Z'}],canPublish});}
 if(p==='/api/admin/social'||p==='/api/admin/data')return result({error:'source_unavailable'},503);
 return result({error:'unexpected'},404);
 };
 w.eval(js);const doc=w.document,buttons=text=>[...doc.querySelectorAll('button')].filter(b=>b.textContent.trim().includes(text));async function until(fn){for(let i=0;i<60;i++){if(fn())return;await sleep(30)}throw Error('Fixture timeout: '+doc.body.textContent.slice(0,500));}
 return {w,doc,buttons,until,recover:()=>failed=false,allowMutation:()=>mutationFail=false,denyMutation:()=>mutationFail=true,writes,errors,paths};
}
for(const width of [320,390,768,1365]){
 const f=await fixture('Website',{width});
 await f.until(()=>f.doc.body.textContent.includes('This page could not be loaded'));
 assert.equal(f.buttons('Save private draft').length,0);assert.equal(f.buttons('Publish page').length,0);
 f.recover();f.buttons('Try loading again')[0].click();await f.until(()=>f.doc.body.textContent.includes('Saved draft · version 2'));
 assert.ok(!f.buttons('Save private draft')[0].disabled);assert.ok(!f.buttons('Publish page')[0].disabled);
 assert.ok(f.doc.body.textContent.includes('Version 1 · save'));assert.ok(f.buttons('Restore as a private draft')[0].disabled);
 assert.equal(f.errors.length,0);assert.equal(f.writes.length,0);await f.w.happyDOM.close();
 console.log(JSON.stringify({width,website:'fail closed, retry, draft, history',noWrites:true}));
}
const crew=await fixture('Website',{scope:'crew_admin',perms:['site_seo'],canPublish:false,fail:false});await crew.until(()=>crew.doc.body.textContent.includes('Saved draft · version 2'));assert.equal(crew.buttons('Publish page').length,0);assert.equal(crew.buttons('Save private draft').length,1);await crew.w.happyDOM.close();
const denied=await fixture('Website',{scope:'crew_admin',perms:['bookings'],fail:false});await denied.until(()=>denied.doc.body.textContent.includes('Bookings'));await sleep(150);assert.equal(denied.paths.some(p=>p.startsWith('/api/admin/website')),false);assert.equal(denied.buttons('Publish page').length,0);await denied.w.happyDOM.close();console.log('Scope fixtures passed: crew draft only, unauthorized no website reads.');

// Simulated server mutations, no real network request or live website change.
const m=await fixture('Website',{fail:false});
await m.until(()=>m.doc.body.textContent.includes('Saved draft · version 2'));
m.buttons('Save private draft')[0].click();await m.until(()=>m.doc.body.textContent.includes('The save could not be confirmed'));
assert.ok(m.doc.body.textContent.includes('Saved draft · version 2'));assert.equal(m.writes.length,1);assert.equal(m.writes[0].action,'save');
m.allowMutation();m.buttons('Save private draft')[0].click();await m.until(()=>m.doc.body.textContent.includes('Draft saved. The public page is unchanged.'));
assert.ok(m.doc.body.textContent.includes('Saved draft · version 3'));assert.equal(m.writes[1].version,2);
m.denyMutation();m.buttons('Publish page')[0].click();await m.until(()=>m.buttons('Confirm publication').length);
m.buttons('Confirm publication')[0].click();await m.until(()=>m.doc.body.textContent.includes('The save could not be confirmed'));
assert.ok(m.doc.body.textContent.includes('Saved draft · version 3'));assert.equal(m.writes[2].action,'publish');
m.allowMutation();m.buttons('Confirm publication')[0].click();await m.until(()=>m.doc.body.textContent.includes('Page published.'));
assert.ok(m.doc.body.textContent.includes('Saved draft · version 4'));assert.ok(m.doc.body.textContent.includes('Public version exists'));assert.equal(m.writes[3].version,3);
assert.equal(m.errors.length,0);await m.w.happyDOM.close();console.log('Website draft/publish synthetic rejected and confirmed acknowledgements passed; 4 intercepted fixture calls, zero external writes.');

