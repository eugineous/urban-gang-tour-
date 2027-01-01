import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const campaign={id:'CAM-FIXTURE-1234',version:1,name:'Fixture campaign',headline:'Fixture banner',description:'',format:'banner',kind:'announcement',status:'draft',image:'',href:'/shop',ctaLabel:'Explore',startsAt:null,endsAt:null,targets:['/shop'],priority:0,cooldownHours:24,delaySeconds:12,promoId:null,sponsored:false};
const text=w=>w.document.body.textContent||'';
const button=(w,label)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label&&!b.closest('[hidden]'));
const wait=async(fn,label)=>{for(let n=0;n<80;n++){if(fn())return;await new Promise(r=>setTimeout(r,40))}throw Error(label)};
function harness(tab,scope='super_admin',perms=[]){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+tab,width:360,height:800,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const state={campaign:'failed',events:'failed',items:'failed',template:'failed',ack:'failed',rows:[campaign],checklist:[{id:11,label:'Confirm crew',done_at:null}],writes:[],calls:[],errors:[]};
 w.process={env:{NODE_ENV:'production'}};w.confirm=()=>true;w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.addEventListener('error',e=>state.errors.push(e.message));w.addEventListener('unhandledrejection',e=>state.errors.push(String(e.reason)));
 const failure=()=>Response.json({error:'fixture_unavailable'},{status:503});
 const list=(mode,rows,key='rows')=>mode==='failed'?failure():mode==='malformed'?Response.json({ok:true}):Response.json({ok:true,[key]:mode==='empty'?[]:rows});
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET',view=u.searchParams.get('view');state.calls.push([u.pathname,method,view]);
  if(method==='POST'){
   const d=JSON.parse(opts.body);state.writes.push(d);
   if(state.ack==='failed')return failure();
   if(state.ack==='wrong')return Response.json({ok:true});
   if(u.pathname==='/api/admin/campaigns'){
    const row={...d,id:campaign.id,version:2};
    if(state.ack==='readback')return Response.json({campaign:row});
    state.rows=[row];return Response.json({campaign:row});
   }
   if(d.kind==='checklist.item.toggle'){
    assert.equal(d.data.protocol,2);assert.equal(d.data.eventId,1);assert.equal(d.data.expectedLabel,'Confirm crew');assert.equal(d.data.expectedDoneAt,null);assert.equal(d.data.done,true);
    const row={...state.checklist[0],done_at:'2027-01-01'};
    if(state.ack!=='readback')state.checklist=[row];
    return Response.json({ok:true,row});
   }
   throw Error('unexpected mutation '+JSON.stringify(d));
  }
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/campaigns')return list(state.campaign,state.rows,'campaigns');
  if(u.pathname==='/api/admin/ops'&&view==='events')return list(state.events,[{id:1,name:'Fixture event',school:'Fixture school'}]);
  if(u.pathname==='/api/admin/ops'&&view==='event')return list(state.items,state.checklist,'checklist');
  if(u.pathname==='/api/admin/ops'&&view==='checklist_templates')return list(state.template,[{id:1,label:'Confirm crew'}]);
  return failure();
 };
 w.eval(js);return {w,state};
}
const change=(w,sel,value)=>{sel.value=value;sel.dispatchEvent(new w.Event('change',{bubbles:true}));};
{
 const {w,state}=harness('Campaigns');
 try{
  await wait(()=>text(w).includes('Campaign records are unavailable'),'failure missing');
  assert(button(w,'New campaign').disabled);assert(!text(w).includes('No campaigns yet'));
  state.campaign='malformed';button(w,'Reload').click();await wait(()=>state.calls.filter(c=>c[0]==='/api/admin/campaigns').length===2&&button(w,'Reload')&&!button(w,'Reload').disabled,'malformed failure');
  await new Promise(r=>setTimeout(r,150));state.campaign='empty';button(w,'Reload').click();await wait(()=>text(w).includes('No campaigns yet'),'confirmed empty missing');
  assert(!button(w,'New campaign').disabled);assert.equal(state.writes.length,0);
 }catch(e){console.log(text(w).slice(0,3000),state.calls,state.errors);throw e;}finally{w.happyDOM.abort();w.close();}
}
for(const ack of ['wrong','readback','ok']){
 const {w,state}=harness('Campaigns');state.campaign='ready';state.ack=ack;
 try{
  // Initial fetch can happen before mode switched; reload on either result.
  await wait(()=>button(w,'Pause')||button(w,'Reload'),'campaign load');
  if(button(w,'Reload'))button(w,'Reload').click();
  await wait(()=>button(w,'Pause')&&!button(w,'Pause').disabled,'campaign ready');
  button(w,'Pause').click();
  if(ack==='ok')await wait(()=>text(w).includes('Saved and verified'),'verified save missing');
  else await wait(()=>text(w).includes('could not be')&&button(w,'Pause').disabled,'unverified write exposed');
  assert.equal(state.writes.length,1);
  assert.equal(state.writes[0].version,1);
 }catch(e){console.log(text(w).slice(0,3000),state.calls,state.errors);throw e;}finally{w.happyDOM.abort();w.close();}
}
for(const ack of ['wrong','readback','ok']){
 const {w,state}=harness('Checklists');state.ack=ack;
 try{
  await wait(()=>text(w).includes('Event records unavailable'),'events error missing');
  assert(!text(w).includes('No events recorded'));
  state.events='ready';button(w,'Retry loading records').click();
  await wait(()=>[...w.document.querySelectorAll('select')].some(s=>s.textContent.includes('Fixture event')),'event picker');
  const sel=[...w.document.querySelectorAll('select')].find(s=>s.textContent.includes('Fixture event'));
  change(w,sel,'1');
  await wait(()=>text(w).includes('Checklist records unavailable'),'checklist failure missing');
  assert(!text(w).includes('0 / 0 done'));assert(button(w,'Add item').disabled);
  state.items='empty';button(w,'Retry loading records').click();
  await wait(()=>text(w).includes('No checklist items recorded'),'empty checklist missing');
 }catch(e){console.log(text(w).slice(0,3000),state.calls,state.errors);throw e;}finally{w.happyDOM.abort();w.close();}
 const h=harness('Checklists');h.state.events='ready';h.state.items='ready';h.state.ack=ack;
 try{
  await wait(()=>h.w.document.querySelector('select')||button(h.w,'Retry loading records'),'event selection');
  if(button(h.w,'Retry loading records'))button(h.w,'Retry loading records').click();
  await wait(()=>[...h.w.document.querySelectorAll('select')].some(s=>s.textContent.includes('Fixture event')),'event picker 2');
  change(h.w,[...h.w.document.querySelectorAll('select')].find(s=>s.textContent.includes('Fixture event')),'1');
  await wait(()=>h.w.document.querySelector('input[aria-label="Confirm crew"]'),'fixture item');
  h.w.document.querySelector('input[aria-label="Confirm crew"]').click();
  if(ack==='ok')await wait(()=>text(h.w).includes('1 / 1 done'),'confirmed checked state');
  else await wait(()=>text(h.w).includes('Checklist records unavailable'),'unconfirmed should disable');
  assert.equal(h.state.writes.length,1);
 }finally{h.w.happyDOM.abort();h.w.close();}
}
for(const [tab,perms,endpoint] of [['Campaigns',['ops_checklists'],'/api/admin/campaigns'],['Checklists',['ops_promos'],'events']]){
 const {w,state}=harness(tab,'staff',perms);
 try{await new Promise(r=>setTimeout(r,300));assert(!state.calls.some(c=>c[0]===endpoint||c[2]===endpoint));assert.equal(state.writes.length,0);}
 finally{w.happyDOM.abort();w.close();}
}
console.log('Campaign and checklist compiled UI synthetic checks passed (no live requests).');
