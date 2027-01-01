// Actual compiled native admin UI; all reads/writes intercepted.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const origin='https://urbangangtour.co.ke';
const photo={id:41,url:'/uploads/fixture-only.webp',caption:'Fixture photo',category:'Fixture event',alt_text:'Fixture description',published:false,folder_id:null,version:1,sort_order:0,removed_at:null,media_type:'image',created_at:'2026-12-15'};
const contact={id:61,name:'Fixture contact',org:'Fixture school',role:'Fixture role',phone:'000',email:'fixture@example.invalid',notes:'fixture private note',next_followup:null,last_contacted_at:null,status:'lead',contact_type:'school'};
const tick=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture(tab,{scope='super_admin',perms=[],mode='failed'}={}){
 const w=new Window({url:origin+'/admin?tab='+tab,width:360,height:800,settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true,disableIframePageLoading:true}});
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';const calls=[],errors=[],state={mode,write:'bad'};
 let media={...photo},person={...contact};
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));w.confirm=()=>true;
 w.fetch=async(input,options={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=options.method||input?.method||'GET',body=options.body&&JSON.parse(options.body);calls.push({path:u.pathname,query:u.search,method,body});
  const res=(j,status=200)=>Response.json(j,{status});
  if(u.pathname==='/api/admin/me')return res({ok:true,scope,perms,email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/media-library'){
   if(method==='GET')return state.mode==='failed'?res({error:'unavailable'},503):state.mode==='invalid'?res({ok:true,rows:[],folders:[]}):state.mode==='large'?res({ok:true,window:1,rows:u.searchParams.get('after')==='0:40'?[media]:Array.from({length:40},(_,i)=>({...media,id:i+1,caption:'Fixture '+(i+1)})),folders:[],canPublish:scope==='super_admin',next:u.searchParams.has('after')?null:'0:40'}):res({ok:true,window:1,rows:state.mode==='empty'?[]:[media],folders:[],canPublish:scope==='super_admin',next:null});
   assert.equal(body.action,'photo.save');assert.equal(body.id,41);assert.equal(body.version,1);
   if(state.write==='bad')return res({ok:true,row:{...media,version:1}});
   media={...media,caption:body.caption,category:body.category,alt_text:body.altText,version:2};return res({ok:true,row:media});
  }
  if(u.pathname==='/api/admin/ops'&&u.searchParams.get('view')==='contacts')return state.mode==='failed'?res({error:'unavailable'},503):state.mode==='invalid'?res({ok:true,allowedTypes:['school'],rows:[{...person,contact_type:'talent'}]}):res({ok:true,allowedTypes:['school'],rows:state.mode==='empty'?[]:[person]});
  if(u.pathname==='/api/admin/ops'&&method==='POST'){
   assert.equal(body.kind,'contact.save');assert.equal(body.data.id,61);
   if(state.write==='bad')return res({ok:true});
   person={...person,name:body.data.name};return res({ok:true,row:person});
  }
  if(method!=='GET')throw Error('Unexpected simulated mutation '+u.pathname);return res({error:'fixture_unavailable'},503);
 };
 w.eval(js);
 const text=()=>w.document.body.textContent||'';
 const button=(name)=>[...w.document.querySelectorAll('button')].find(x=>x.textContent.trim()===name&&!x.closest('[hidden]'));
 const until=async(fn,label)=>{for(let i=0;i<90;i++){if(fn())return;await tick(35)}throw Error(label+' '+text().slice(0,500))};
 const change=(el,value)=>{assert.ok(el);Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value')?.set.call(el,value);el.dispatchEvent(new w.Event('input',{bubbles:true}));el.dispatchEvent(new w.Event('change',{bubbles:true}));};
 const nav=tab=>{w.history.pushState(null,'','/admin?tab='+tab);w.dispatchEvent(new w.PopStateEvent('popstate'))};
 const finish=async()=>{assert.deepEqual(errors,[]);await w.happyDOM.close()};
 return {w,calls,state,text,button,until,change,nav,finish};
}
{
 const f=await fixture('Gallery');await f.until(()=>f.text().includes('Media records unavailable.'),'failed gallery');
 assert.ok(!f.text().includes('No media in this view'));assert.ok(f.button('Upload photos or video').disabled);assert.equal(f.button('Publish photo'),undefined);
 f.state.mode='invalid';const beforeInvalid=f.calls.filter(c=>c.path==='/api/admin/media-library'&&c.method==='GET').length;f.button('Retry media library').click();await f.until(()=>f.calls.filter(c=>c.path==='/api/admin/media-library'&&c.method==='GET').length>beforeInvalid,'invalid GET requested');await tick(100);await f.until(()=>f.button('Retry media library')&&!f.button('Retry media library').disabled,'malformed read');
 assert.ok(!f.text().includes('No media in this view'));
 await tick(100);f.state.mode='empty';f.button('Retry media library').click();await f.until(()=>f.text().includes('No media in this view'),'verified empty');
 f.state.mode='row';f.button('Refresh photos').click();await f.until(()=>f.button('Edit media'),'row');f.button('Edit media').click();
 const caption=()=>[...f.w.document.querySelectorAll('section[aria-label="Photo editor"] label')].find(el=>el.textContent.includes('Caption'))?.querySelector('input');
 await f.until(()=>caption(),'caption');f.change(caption(),'Updated fixture caption');await f.until(()=>!f.button('Save photo details').disabled,'draft');
 f.nav('Website');await f.until(()=>f.w.document.querySelector('.cr-media-desk')?.closest('[hidden]'),'navigate away');f.nav('Gallery');await f.until(()=>caption()?.value==='Updated fixture caption'&&!caption().closest('[hidden]'),'draft retained');
 f.button('Save photo details').click();await f.until(()=>f.text().includes('Media records unavailable.'),'malformed write fails closed');
 assert.ok(!f.text().includes('No media in this view'));await tick(100);f.button('Retry media library').click();await f.until(()=>caption()?.value==='Updated fixture caption'&&f.button('Save photo details')&&!f.button('Save photo details').disabled,'draft restored');await tick(100);
 f.state.write='ok';f.button('Save photo details').click();await f.until(()=>f.text().includes('Showing saved photo details.'),'verified save');
 assert.equal(f.calls.filter(c=>c.method==='POST').length,2);await f.finish();
}
{
 const f=await fixture('Gallery',{scope:'crew_admin',perms:['gallery'],mode:'row'});await f.until(()=>f.button('Edit media'),'scoped gallery');f.button('Edit media').click();await f.until(()=>f.button('Save photo details'),'editor');assert.equal(f.button('Publish photo'),undefined);assert.ok(!f.calls.some(c=>c.method==='POST'));await f.finish();
}
{
 const f=await fixture('Gallery',{mode:'large'});await f.until(()=>f.button('Next page')&&!f.button('Next page').disabled,'first page next cursor');assert.equal(f.w.document.querySelectorAll('.cr-photo-card').length,40);assert.equal(f.button('First page').disabled,true);
 f.button('Next page').click();await f.until(()=>f.button('First page')&&!f.button('First page').disabled&&f.w.document.querySelectorAll('.cr-photo-card').length===1,'second page');assert.ok(f.calls.some(c=>c.query.includes('after=0%3A40')));
 assert.ok(f.button('Next page').disabled);
 f.button('First page').click();await f.until(()=>f.w.document.querySelectorAll('.cr-photo-card').length===40&&f.button('First page').disabled,'first page reset');
 f.state.mode='empty';f.change(f.w.document.querySelector('input[placeholder="Caption, school or description"]'),'Fixture term');f.button('Search media').click();await f.until(()=>f.text().includes('No media in this view'),'global search');assert.ok(f.calls.some(c=>c.query.includes('q=Fixture+term')&&!c.query.includes('after=')));assert.equal(f.calls.filter(c=>c.method==='POST').length,0);await f.finish();
}
console.log('Native gallery window, failure, scope, history, draft and verified acknowledgement tests; no actual records or external requests.');
