import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const origin='https://urbangangtour.co.ke';
const lead={revision:'a'.repeat(32),id:1,name:'Synthetic Lead',org:'Fixture School',phone:'',email:'',note:'',stage:'new',lost_reason:'',event_id:null,updated_at:'2026-12-20T08:00:00Z'};
const promo={revision:'b'.repeat(32),id:2,name:'Synthetic Promo',promo_type:'percent',discount:10,product_ids:[],starts_on:null,ends_on:null,banner_text:'',code:'',max_uses:null,uses:0,active:false};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(predicate,message){for(let i=0;i<50;i++){if(predicate())return;await wait(50)}assert.fail(message)}
async function start(tab,{scope='super_admin',perms=[],state='empty'}={}){
 const w=new Window({url:origin+'/admin?tab='+tab,width:360,height:760,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const calls=[],errors=[],mode={state,stale:false,uncertain:false},view=tab==='Pipeline'?'leads':'promos';
 let rows=[{...(tab==='Pipeline'?lead:promo)}];
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';w.confirm=()=>true;
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET',body=opts.body?JSON.parse(opts.body):undefined;
  calls.push({path:u.pathname,query:u.search,method,body});
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/ops'&&method==='GET'&&u.searchParams.get('view')===view){
   if(mode.state==='failed')return Response.json({error:'fixture_unavailable'},{status:503});
   if(mode.state==='malformed')return Response.json({ok:true,complete:true,rows:null});
   if(mode.state==='incomplete')return Response.json({ok:true,complete:false,rows});
   return Response.json({ok:true,complete:true,rows:mode.state==='row'?(mode.stale?rows.map(r=>({...r,name:'Updated elsewhere'})):rows):[]});
  }
  if(u.pathname==='/api/admin/ops'&&method==='POST'){
   if(tab==='Pipeline'){assert.equal(body.kind,'lead.move');assert.equal(body.data.id,1);assert.equal(body.data.stage,'contacted');assert.equal(body.data.expectedRevision,lead.revision);if(!mode.uncertain)rows=[{...lead,stage:'contacted',revision:'c'.repeat(32)}];return Response.json({ok:true,row:{...lead,stage:'contacted',revision:'c'.repeat(32)}});}
   assert.equal(body.kind,'promo.delete');assert.equal(body.data.id,2);assert.equal(body.data.expectedRevision,promo.revision);if(!mode.uncertain)rows=[];return Response.json({ok:true,id:promo.id,revision:promo.revision});
  }
  if(method!=='GET')throw Error('Unexpected synthetic mutation '+u.pathname);
  return Response.json({ok:true,rows:[]});
 };
 w.eval(js);
 const text=()=>w.document.body.textContent||'',button=t=>[...w.document.querySelectorAll('button')].find(x=>x.textContent===t);
 const finish=async()=>{assert.deepEqual(errors,[]);await w.happyDOM.close()};
 return {w,calls,mode,text,button,finish};
}
for(const tab of ['Pipeline','Promos']){
 const noun=tab==='Pipeline'?'Lead':'Promo',retry=tab==='Pipeline'?'Retry leads':'Retry promos',create=tab==='Pipeline'?'+ New lead':'+ New promo',empty=tab==='Pipeline'?'BOOKING PIPELINE (0)':'No promos yet.';
 const f=await start(tab,{state:'failed'});
 await until(()=>f.text().includes(noun+' records unavailable'),'failed '+tab+' read');
 assert(!f.text().includes(empty));assert(f.button(create)?.disabled);
 f.mode.state='malformed';f.button(retry).click();await until(()=>f.text().includes(noun+' records unavailable'),'malformed read fail closed');
 assert(f.button(create)?.disabled);assert(!f.text().includes(empty));
 f.mode.state='incomplete';f.button(retry).click();await until(()=>f.text().includes(noun+' records unavailable'),'incomplete read fail closed');
 assert(f.button(create)?.disabled);assert(!f.text().includes(empty));
 f.mode.state='empty';f.button(retry).click();await until(()=>f.text().includes(empty),'verified empty '+tab);
 assert(!f.button(create).disabled);assert(f.calls.every(c=>c.method==='GET'));await f.finish();
 console.log('PASS '+tab+' failed/malformed to verified empty');
}
for(const tab of ['Pipeline','Promos']){
 const isLead=tab==='Pipeline',action=isLead?'>':'Del',record=isLead?'Fixture School':'Synthetic Promo';
 const f=await start(tab,{state:'row'});
 await until(()=>f.text().includes(record)&&f.button(action),'fixture record');
 f.mode.stale=true;f.button(action).click();
 await until(()=>f.text().includes('No write was attempted'),'stale preflight');
 assert(f.calls.every(c=>c.method==='GET'));await f.finish();
 console.log('PASS '+tab+' live fixture row and stale preflight blocked');
 const s=await start(tab,{state:'row'});
 await until(()=>s.text().includes(record)&&s.button(action),'fixture record');
 s.button(action).click();await until(()=>s.text().includes('Saved and verified.'),'verified simulated write');
 assert.equal(s.calls.filter(c=>c.method==='POST').length,1);await s.finish();
 console.log('PASS '+tab+' acknowledged and verified synthetic write');
 const u=await start(tab,{state:'row'});
 await until(()=>u.text().includes(record)&&u.button(action),'fixture record');
 u.mode.uncertain=true;u.button(action).click();await until(()=>u.text().includes('Write not independently verified'),'readback mismatch');
 assert(u.button(action)?.disabled);assert(u.button('Review outcome'));assert.equal(u.calls.filter(c=>c.method==='POST').length,1);await u.finish();
 console.log('PASS '+tab+' ambiguous outcome disabled');
}
for(const tab of ['Pipeline','Promos']){
 const f=await start(tab,{scope:'crew_admin',perms:['bookings']});
 await until(()=>f.w.location.search.includes('tab=Bookings'),'scoped crew fallback');
 assert(!f.calls.some(c=>c.query.includes('view=leads')||c.query.includes('view=promos')));await f.finish();
 console.log('PASS '+tab+' unauthorized scoped route not requested');
}
