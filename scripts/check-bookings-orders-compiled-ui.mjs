import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const origin='https://urbangangtour.co.ke';
const booking={id:'fixture-booking',name:'Fixture Contact',email:'fixture@example.invalid',type:'school',org:'Fixture School',status:'new',message:'Synthetic enquiry',created_at:'2026-12-20T08:00:00Z'};
const order={id:'fixture-order',total:1200,status:'paid',ticket_fulfillment_status:'issued',name:'Synthetic Customer',phone:'',mpesa_receipt:'',items:[]};
const ticket={order_id:order.id,position:0,code:'fixture-ticket',tier_name:'General',used_at:null};
const tick=ms=>new Promise(r=>setTimeout(r,ms));
const good=rows=>Response.json({ok:true,rows});
const unavailable=()=>Response.json({error:'fixture_unavailable'},{status:503});
async function until(predicate,message){for(let i=0;i<40;i++){if(predicate())return;await tick(50)}assert.fail(message)}
async function start(tab,{scope='super_admin',perms=[],bookings='empty',orders='empty',tickets='empty',tiers='empty',history='ready',gmail='ready'}={}){
 const w=new Window({url:origin+'/admin?tab='+encodeURIComponent(tab),width:360,height:760,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const calls=[],errors=[],mode={bookings,orders,tickets,tiers,history,gmail};
 const currentBooking={...booking},currentOrder={...order};
 w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,opts={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href),method=opts.method||input?.method||'GET';
  const body=opts.body?JSON.parse(opts.body):undefined;
  calls.push({path:u.pathname,query:u.search,method,body});
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/data'){
   const view=u.searchParams.get('view'),k=view==='eventTiers'?'tiers':view;
   if(mode[k]==='failed')return unavailable();
   const data=mode[k]==='row'?view==='bookings'?[currentBooking]:view==='orders'?[currentOrder]:view==='tickets'?[ticket]:view==='eventTiers'?[{id:'fixture-event',name:'Synthetic Event',tiers:['General']}]:[]:[];
   return good(data);
  }
  if(u.pathname==='/api/admin/gmail')return mode.gmail==='failed'?unavailable():Response.json({ok:true,connected:true,email:'fixture@example.invalid'});
  if(u.pathname==='/api/admin/bookings/reply'&&method==='GET')return mode.history==='failed'?unavailable():Response.json({ok:true,replies:[]});
  if(u.pathname==='/api/admin/reply-drafts'&&method==='GET')return Response.json({ok:true,draft:null});
  if(u.pathname==='/api/admin/save'&&method==='POST'){
   if(body.kind==='bookingStatus'){assert.equal(body.data.id,booking.id);assert.equal(body.data.status,'review');currentBooking.status='review';return Response.json({ok:true});}
   if(body.kind==='orderStatus'){assert.equal(body.data.id,order.id);assert.equal(body.data.expectedStatus,'paid');assert.equal(body.data.status,'fulfilled');currentOrder.status='fulfilled';return Response.json({ok:true});}
  }
  if(method!=='GET')throw Error('Unexpected simulated mutation: '+u.pathname);
  return unavailable();
 };
 w.eval(js);
 const text=()=>w.document.body.textContent||'';
 const button=label=>[...w.document.querySelectorAll('button')].find(x=>x.textContent===label);
 const change=(el,value)=>{assert(el);el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}));};
 const finish=async()=>{assert.deepEqual(errors,[]);await w.happyDOM.close()};
 return {w,calls,mode,text,button,change,finish};
}
{
 const f=await start('Bookings',{bookings:'failed'});
 await until(()=>f.text().includes('Booking records unavailable'),'unavailable booking display');
 assert(!f.text().includes('No bookings match this view'));assert(!f.button('Send reply'));
 f.mode.bookings='empty';f.button('Retry bookings').click();
 await until(()=>f.text().includes('No bookings match this view'),'verified empty booking view');
 assert(!f.text().includes('Booking records unavailable'));assert(f.calls.every(c=>c.method==='GET'));await f.finish();
 console.log('PASS Bookings unavailable -> verified empty/retry');
}
{
 const f=await start('Bookings',{bookings:'row',history:'ready'});
 await until(()=>f.text().includes('Fixture Contact')&&f.button('Send reply')&&!f.button('Send reply').disabled,'booking row and verified history');
 f.change(f.w.document.querySelector('select[aria-label="Booking status"]'),'review');
 await until(()=>f.calls.some(c=>c.body?.kind==='bookingStatus')&&f.w.document.querySelector('select[aria-label="Booking status"]')?.value==='review','fixture booking update');
 assert(f.calls.filter(c=>c.method!=='GET').length===1);await f.finish();
 console.log('PASS Bookings verified record + simulated update');
}
{
 const f=await start('Bookings',{bookings:'row',history:'failed',gmail:'failed'});
 await until(()=>f.text().includes('Reply history unavailable')&&f.text().includes('Gmail connection status unavailable'),'independent read failures');
 assert(f.button('Send reply')?.disabled);f.button('Send reply').click();
 f.mode.history='ready';f.mode.gmail='ready';f.button('Retry reply history').click();f.button('Retry Gmail status').click();
 await until(()=>f.button('Send reply')&&!f.button('Send reply').disabled,'verified history and Gmail recovery');
 assert(f.calls.every(c=>c.method==='GET'));await f.finish();
 console.log('PASS Bookings unavailable reply history/Gmail fail closed');
}
{
 const f=await start('Orders',{orders:'failed',tickets:'failed',tiers:'failed'});
 await until(()=>f.text().includes('Order records unavailable'),'unavailable orders');
 assert(!f.text().includes('Nothing here yet.'));assert(!f.text().includes('Issue Free Ticket'));assert(!f.w.document.querySelector('select[aria-label="Order fulfillment status"]'));
 f.mode.orders='empty';f.mode.tickets='empty';f.mode.tiers='empty';f.button('Retry orders').click();
 await until(()=>f.text().includes('Nothing here yet.')&&f.text().includes('Issue Free Ticket'),'verified empty orders');
 assert(f.calls.every(c=>c.method==='GET'));await f.finish();
 console.log('PASS Orders unavailable -> verified empty/retry');
}
{
 const f=await start('Orders',{orders:'row',tickets:'failed',tiers:'failed'});
 await until(()=>f.text().includes('Ticket records unavailable')&&f.text().includes('Event tiers unavailable')&&f.text().includes('Synthetic Customer'),'independent child sources unavailable');
 assert(!f.text().includes('Issue Free Ticket'));assert(!f.text().includes('fixture-ticket'));
 f.mode.tickets='row';f.mode.tiers='row';f.button('Retry ticket records').click();
 await until(()=>f.text().includes('fixture-ticket')&&f.text().includes('Issue Free Ticket'),'verified ticket and event tier recovery');
 f.change(f.w.document.querySelector('select[aria-label="Order fulfillment status"]'),'fulfilled');
 await until(()=>f.calls.some(c=>c.body?.kind==='orderStatus')&&f.w.document.querySelector('select[aria-label="Order fulfillment status"]')?.value==='fulfilled','fixture order fulfillment update');
 assert(f.calls.filter(c=>c.method!=='GET').length===1);await f.finish();
 console.log('PASS Orders child-source recovery + simulated fulfillment update');
}
{
 const f=await start('Orders',{scope:'crew_admin',perms:['bookings']});
 await until(()=>f.w.location.search.includes('tab=Bookings')&&f.text().includes('No bookings match this view'),'scoped crew fallback');
 f.w.history.pushState(null,'','/admin?tab=Orders');f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));
 await until(()=>f.w.location.search.includes('tab=Bookings'),'scoped popstate redirection');
 assert(!f.calls.some(c=>c.query.includes('view=orders')));await f.finish();
 console.log('PASS scoped crew fallback and history route; 360px synthetic viewport (no layout geometry)');
}
