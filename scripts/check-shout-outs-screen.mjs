import assert from 'node:assert/strict';
const {chromium}=await import(process.env.UGT_PLAYWRIGHT_MODULE||'playwright');
import {shoutScreen} from '../social/shout-outs-screen.mjs';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const origin='https://urbangangtour.co.ke',res=shoutScreen(Date.now()+600000),html=await res.text(),today=new Date(Date.now()+3*3600000).toISOString().slice(0,10),now=Date.now();
const fixtures=[['facebook','ugt','Urban Gang Tour Page','Amina Example','Please shout out to our amazing team on the show!'],['instagram','personal','eugine_fixture','Brian Example','Please give a shout-out on air to everyone watching the show today.'],['instagram','ugt','ugt_fixture','Cynthia Example','Please shout out to the crew on live TV!'],['facebook','personal','Eugine Page','David Example','Please mention us on the show; we love watching the programme.']];
const sources=fixtures.map(([provider,profile,username],i)=>({provider,profile,status:'stored-grant',account:{id:'fixture-'+i,provider,profile,username,capabilities:{comments:i!==3}},scan:{at:now-5000,loaded:6,hasMore:true}}));
const rows=fixtures.map(([provider,profile,username,name,text],i)=>({id:'request-'+i,itemTicket:'ticket-'+i,status:'unread',pinned:false,provider,profile,username,kind:i%2?'comment':'message',name,text,at:now-60000+i*1000}));
const fresh={...rows[0],id:'new-request',itemTicket:'ticket-new',name:'New arrival',text:'Please give a shoutout to a new team on the show!',at:now+10};
try{for(const width of [320,390,768,1280]){
 const page=await browser.newPage({viewport:{width,height:900}}),calls=[],errors=[];let done=false,displays=0;const records=structuredClone(rows);
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();if(u.pathname==='/admin/social/shout-outs')return route.fulfill({status:200,headers:Object.fromEntries(res.headers),body:html});if(u.pathname!=='/admin/social/action')return route.abort();const d=route.request().postDataJSON();calls.push(d);let result;
  if(d.action==='shout-list'){displays++;result={rows:done?[fresh]:records.filter(r=>r.status==='unread'),sources,reviewCount:2,more:false,showDate:today,snapshot:done?'new-frozen-token':'original-frozen-token'};}
  else if(d.action==='shout-done'){assert.equal(d.snapshot,'original-frozen-token');assert.equal(d.confirm,true);done=true;const already=records.filter(r=>r.status==='read').length;for(const r of records){r.status='read';r.readAt=now;r.showDate=today;}result={archived:4-already,already,skipped:0,showDate:today};}
  else if(d.action==='shout-item-done'){assert.equal(d.confirm,true);const r=records.find(x=>x.itemTicket===d.ticket);assert(r);const already=r.status==='read'?1:0;r.status='read';r.readAt=now;r.showDate=today;result={archived:1-already,already,skipped:0,showDate:today,item:{...r}};}
  else if(d.action==='shout-pin'){const r=records.find(x=>x.itemTicket===d.ticket);assert(r);r.pinned=d.pinned;result={id:r.id,pinned:r.pinned,status:r.status,item:{...r}};}
  else if(d.action==='shout-important'){result={rows:records.filter(r=>r.pinned),next:null};}
  else if(d.action==='shout-history'){assert.equal(d.date,today);result={date:today,rows:records.filter(r=>r.status==='read'),next:null};}
  else if(d.action==='shout-scan'){result={account:sources[0].account,status:{at:now,loaded:12,hasMore:true},cursor:'fixture-continuation'};}
  else throw Error('Unexpected fixture action '+d.action);
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
 });
 await page.goto(origin+'/admin/social/shout-outs');
 await page.getByText('Amina Example',{exact:true}).waitFor();
 assert.equal(await page.locator('#requests .request').count(),4);assert.deepEqual(await page.locator('#requests h2').allTextContents(),rows.map(r=>r.name));
 assert.equal(await page.locator('#requests .message').first().innerText(),rows[0].text);assert.match(await page.locator('#review-count').innerText(),/2 flagged/);
 assert.equal(await page.locator('#done').isEnabled(),true);const density=await page.locator('#requests .request').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));assert(Math.max(...density)<(width<=600?166:width<=820?145:125),'fixture rows must be compact at '+width+': '+density);assert.equal(await page.locator('#done').evaluate(b=>b.getBoundingClientRect().height>=44),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 if(process.env.SHOUT_PREVIEW_DIR)await page.screenshot({path:process.env.SHOUT_PREVIEW_DIR+'/shout-outs-'+width+'.png',fullPage:true});
 await page.locator('details').first().evaluate(x=>x.open=true);assert.equal(await page.locator('#sources .source').count(),4);
 await page.locator('#sources button').first().click();await page.getByText(/Bounded scan verified/).waitFor();
 assert.equal(displays,1,'scan must not replace active reading batch');assert.equal(await page.getByText('New arrival',{exact:true}).count(),0);
 await page.locator('#requests .item-menu summary').first().click();await page.locator('#requests .item-menu button').first().click();await page.locator('#requests .pinned-star').first().waitFor();
 const read=page.locator('#requests .read-one').first();if(width<=600)await read.click();else{await read.focus();await read.press('Space');}
 assert.equal(calls.filter(c=>c.action==='shout-item-done').length,0);assert.match(await read.innerText(),/Confirm read/);if(process.env.SHOUT_PREVIEW_DIR&&width===390){await page.locator('main>details').evaluate(x=>x.open=false);await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:process.env.SHOUT_PREVIEW_DIR+'/shout-confirm-390.png',fullPage:true});}
 if(width<=600)await read.click();else await read.press('Enter');
 await page.waitForFunction(()=>document.querySelectorAll('#requests .request').length===3);assert.equal(displays,1);assert.equal(await page.locator('#requests h2').first().innerText(),'Brian Example');assert.equal(await page.getByText('New arrival',{exact:true}).count(),0);
 await page.locator('#important-tab').click();await page.locator('#important-list .request').first().waitFor();assert.equal(await page.locator('#important-list h2').first().innerText(),'Amina Example');assert.equal(await page.locator('#important-list .read-status').count(),1);
 if(process.env.SHOUT_PREVIEW_DIR&&width===390)await page.screenshot({path:process.env.SHOUT_PREVIEW_DIR+'/shout-important-390.png',fullPage:true});
 await page.locator('#important-list .item-menu summary').first().click();await page.locator('#important-list .item-menu button').first().click();await page.waitForFunction(()=>document.querySelectorAll('#important-list .request').length===0);
 await page.locator('#unread-tab').click();await page.locator('#done').click();await page.getByText('New arrival',{exact:true}).waitFor();assert.equal(await page.locator('#requests .request').count(),1);
 await page.locator('#archive-tab').click();await page.locator('#history-open').click();await page.locator('#archive .request').first().waitFor();assert.equal(await page.locator('#archive .request').count(),4);
 assert.equal(calls.filter(c=>c.action==='shout-done').length,1);assert.equal(calls.filter(c=>c.action==='shout-item-done').length,1);assert.equal(calls.filter(c=>c.action==='shout-pin').length,2);assert.equal(calls.filter(c=>/send|publish|approve/.test(c.action)).length,0);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 console.log('PASS Shout-outs',width,'px · frozen batch, exact order/text, account source scan, EAT archive, no sends/overflow');await page.close();
}}finally{await browser.close()}
