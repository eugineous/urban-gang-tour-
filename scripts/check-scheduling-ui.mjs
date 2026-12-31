import {chromium} from 'playwright';import assert from 'node:assert/strict';import {socialScreen} from '../social/screen.mjs';
const response=socialScreen(Date.now()+3600000),html=await response.text(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox']});
const accounts=[{id:'fb',provider:'facebook',username:'UGT fixture',profile:'ugt',expires:Date.now()+86400000,capabilities:{publish:true,posts:true,comments:true}},{id:'ig',provider:'instagram',username:'fixture_creator',profile:'personal',expires:Date.now()+86400000,capabilities:{publish:true,posts:true,comments:true}}],at=Date.now()+3600000;
try{for(const width of [320,390,768,1280]){
 const page=await browser.newPage({viewport:{width,height:850}}),errors=[],calls=[],jobs=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('https://urbangangtour.co.ke/**',async route=>{
  const u=new URL(route.request().url());if(u.pathname==='/admin/social')return route.fulfill({headers:Object.fromEntries(response.headers),body:html});
  if(u.pathname!=='/admin/social/action')return route.abort();
  const d=route.request().postDataJSON();calls.push(d);let body;
  if(d.action==='state')body={accounts,recent:[],notifications:[],webhooks:{},configured:true,facebookConfigured:true,whatsapp:{status:'not-connected'}};
  else if(d.action==='schedule-list')body={jobs};
  else if(d.action==='schedule-review')body={jobs:d.targets.map(t=>({...t,account:t.id,profile:t.id==='fb'?'ugt':'personal',provider:t.id==='fb'?'facebook':'instagram',username:t.id==='fb'?'UGT fixture':'fixture_creator',ticket:'fixture-'+t.id}))};
  else if(d.action==='schedule-approve'){const prior=calls.find(x=>x.action==='schedule-review');const target=prior.targets.find(t=>'fixture-'+t.id===d.ticket);const job={...target,provider:'facebook',username:'UGT fixture',profile:'ugt',status:'queued',id:'queued-fb'};jobs.push(job);body=job;}
  else if(d.action==='schedule-cancel'){jobs[0].status='cancelled';body=jobs[0];}
  else return route.fulfill({status:400,contentType:'application/json',body:'{"error":"fixture"}'});
  return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('https://urbangangtour.co.ke/admin/social');await page.getByText('2 active Meta accounts · 2 with publishing permission').waitFor();assert(await page.getByText('Not connected',{exact:true}).count()>0);await page.locator('#schedule-targets textarea').first().waitFor();
 assert.equal(await page.locator('#connection-grid .connection-card').count(),8);const cards=page.locator('#schedule-targets section');assert.equal(await cards.count(),2);
 const card=cards.first();await card.getByRole('checkbox').first().check();await card.locator('textarea').fill('Test content, not published');await card.locator('input[type=datetime-local]').fill(new Date(at).toISOString().slice(0,16));await card.locator('select').selectOption('original');
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));assert.equal(await card.locator('textarea').inputValue(),'Test content, not published');await page.getByRole('button',{name:'Review target publications'}).click();await page.getByRole('button',{name:'Approve this scheduled publication'}).waitFor();
 assert.equal(calls.filter(d=>d.action==='schedule-approve').length,0);
 await page.getByRole('button',{name:'Approve this scheduled publication'}).click();await page.getByRole('button',{name:'Cancel scheduled publication'}).waitFor();
 assert.equal(calls.filter(d=>d.action==='schedule-approve').length,1);assert(calls.find(d=>d.action==='schedule-approve').confirm);
 await page.getByRole('button',{name:'Cancel scheduled publication'}).click();await page.waitForFunction(()=>document.querySelector('#schedule-list').textContent.includes('cancelled'));
 assert.deepEqual(errors,[]);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));console.log('PASS',width,'review → approved schedule → cancel; no overflow');await page.close();
 }}finally{await browser.close()}
