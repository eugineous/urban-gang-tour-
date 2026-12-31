// Run with the actual rebuilt direct client; all network is fixture-only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const wait=async(predicate,label)=>{for(let i=0;i<80;i++){const value=predicate();if(value)return value;await new Promise(r=>setTimeout(r,25))}throw Error('Fixture timeout: '+label)};
async function scenario(malformed){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab=Budgeter',settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const calls=[],errors=[];w.addEventListener('error',e=>errors.push(e.message));w.alert=()=>{};w.confirm=()=>true;
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 const event={id:7,name:'Fixture School Tour',school:'Fixture School',event_date:'2027-01-01',distance_band:'near',budget_revision:'100.000000'};
 w.fetch=async(input,options={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=options.method||input?.method||'GET';
  const body=method==='POST'?JSON.parse(options.body):null;calls.push({path:u.pathname,view:u.searchParams.get('view'),method,body});
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',perms:[],email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/data'&&u.searchParams.get('view')==='today')return Response.json({ok:true,today:{day:'2027-01-01',paidOrders:0,revenue:0,pendingOrders:0,ticketsIssued:0,complimentaryTickets:0,partial:false}});
  if(u.pathname==='/api/admin/data'&&u.searchParams.get('view')==='worklist')return Response.json({ok:true,rows:[]});
  if(u.pathname==='/api/admin/ops'){
   if(method==='GET'&&u.searchParams.get('view')==='events')return Response.json({rows:[event]});
   if(method==='GET'&&u.searchParams.get('view')==='event')return Response.json({event,access:{budgets:true},budgets:malformed?[{id:9,version:''}]:[],latestBudget:malformed?{id:9,version:'',data:{eventName:'Wrong draft'}}:null});
   if(method==='POST'&&body?.kind==='budget.save'&&!malformed)return Response.json({error:'budget_version_conflict'},{status:409});
  }
  if(method!=='GET')throw Error('Unexpected synthetic mutation '+u.pathname);
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);
 const picker=await wait(()=>[...w.document.querySelectorAll('select')].find(el=>[...el.options].some(o=>o.value==='7')),'event selector');
 picker.value='7';picker.dispatchEvent(new w.Event('change',{bubbles:true}));
 const save=()=>[...w.document.querySelectorAll('button')].find(el=>el.textContent==='Save as new version');
 if(malformed){
  await wait(()=>w.document.body.textContent.includes('Event budget data could not be verified'),'malformed version fail closed');
  assert.ok(save()?.disabled);save().click();await new Promise(r=>setTimeout(r,50));assert.ok(calls.every(x=>x.method==='GET'));
 }else{
  await wait(()=>!save()?.disabled&&w.document.querySelector('input[placeholder="e.g. Lari Boys Colour Fest"]')?.value===event.name,'verified event');
  save().click();await wait(()=>w.document.body.textContent.includes('Reload the verified event before saving again'),'stale server conflict');
  const write=calls.filter(x=>x.method==='POST');assert.equal(write.length,1);assert.deepEqual([write[0].body.kind,write[0].body.data.eventId,write[0].body.data.expectedVersion,write[0].body.data.expectedEventRevision],['budget.save',7,0,'100.000000']);
  assert.ok(save().disabled);save().click();await new Promise(r=>setTimeout(r,50));assert.equal(calls.filter(x=>x.method==='POST').length,1);
 }
 assert.deepEqual(errors,[]);await w.happyDOM.close();console.log('PASS rebuilt Budgeter '+(malformed?'malformed version blocked':'verified version compare token and stale-save lock'));
}
await scenario(false);await scenario(true);
