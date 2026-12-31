// In-browser UI regression, with all API traffic intercepted by fixtures.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {mailScreen} from '../mail/screen.mjs';
import {defaults} from '../mail/letter.mjs';
const base='https://urbangangtour.co.ke';
const response=mailScreen({},Date.now()+1200000,false),html=await response.text();
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
const box={id:'school-mail',email:'admin@urbangangtour.co.ke',addresses:['admin@urbangangtour.co.ke'],provider:'zoho'};
const date=Date.now(),msg=(i)=>({from:'School '+i+' <school'+i+'@example.org>',subject:'School booking enquiry '+i,date:date-i*10000,snippet:'We would like to learn more about upcoming workshops.',ref:'fixture-'+i});
const subscribers=Array.from({length:30},(_,i)=>({school:'School '+i,email:'school'+i+'@example.org',source:'Written agreement',status:i===29?'unsubscribed':'subscribed',active:i!==29}));
const job={id:'test-campaign',subject:'2027 school update',created:date,from:box.email,group:true,entries:Array.from({length:100},(_,i)=>({email:'school'+i+'@example.org',status:i<2?'accepted':i===2?'unknown':i===3?'failed':'ready',error:i===3?'Provider declined':' '}))};
try{
 for(const width of [320,390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:850}}),errors=[],calls=[];
  let current=structuredClone(job);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==base)return route.abort();
   if(url.pathname==='/assets/ugt-logo.png'&&process.env.MAIL_PREVIEW_LOGO)return route.fulfill({status:200,contentType:'image/png',body:readFileSync(process.env.MAIL_PREVIEW_LOGO)});
   if(url.pathname==='/admin/mail')return route.fulfill({status:200,headers:Object.fromEntries(response.headers),body:html});
   if(url.pathname!=='/admin/mail/action')return route.abort();
   const data=req.postDataJSON();calls.push(data);
   let body;
   switch(data.action){
    case 'state':body={style:defaults,accounts:[box],providers:[{name:'zoho',ready:true,editable:true}],jobs:[current]};break;
    case 'inbox':body={messages:Array.from({length:25},(_,i)=>msg(i+(data.cursor?25:0))),next:data.cursor?null:'next-page'};break;
    case 'history':body={messages:[{...msg(44),stableId:'historic1',duplicateKey:'one',direction:'inbound'},{...msg(45),stableId:'historic2',duplicateKey:'two',direction:'sent'}],next:null};break;
    case 'read':body={body:'Hello. A genuine booking enquiry.\n'.repeat(50)};break;
    case 'newsletter_list':body={rows:subscribers,next:null};break;
    case 'newsletter_prepare':body={emails:data.emails};break;
    case 'sample':body={html:'<!doctype html><p>Preview</p>'};break;
    case 'review':body={job:{group:!!data.group,theme:'classic',entries:data.to.split(/[,;\n]/).filter(Boolean).map(email=>({email}))},ticket:'fixture-ticket',html:'<!doctype html><p>Reviewed preview</p>'};break;
    case 'cancel':current={...current,entries:current.entries.map(e=>e.status==='ready'?{...e,status:'cancelled'}:e)};body={job:current};break;
    default:body={error:'Fixture does not allow this action'};return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify(body)});
   }
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  });
  await page.goto(base+'/admin/mail');
  await page.locator('#list .message').first().waitFor();
  assert.equal(await page.locator('#list .message').count(),25);
  const bounded=await page.locator('#list').evaluate(e=>({h:e.clientHeight,scroll:e.scrollHeight}));
  assert(bounded.scroll>bounded.h&&bounded.h<650);
  if(process.env.MAIL_PREVIEW_DIR&&[390,1280].includes(width))await page.screenshot({path:process.env.MAIL_PREVIEW_DIR+'/inbox-'+width+'.png',fullPage:true});
  await page.locator('#more').click();await page.waitForFunction(()=>document.querySelectorAll('#list .message').length===50);
  assert(await page.locator('#more').isHidden());
  assert.match(await page.locator('#mail-count').innerText(),/50 loaded/);
  await page.locator('#search').fill('enquiry 44');
  assert.equal(await page.locator('#list .message').count(),1);
  await page.locator('#list .message').click();
  await page.locator('#reader .body').waitFor();assert.match(await page.locator('#reader h2').innerText(),/44/);
  await page.locator('#reader').getByRole('button',{name:'History',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#history-count').textContent.includes('2 unique messages'));
  assert.match(await page.locator('#history-count').innerText(),/1 received · 1 sent/);
  await page.locator('#history-list button').first().click();await page.locator('#history-reader .body').waitFor();
  assert.equal(await page.locator('#history-reader').getByRole('button',{name:'Reply',exact:true}).count(),0);
  await page.locator('#history-list button').last().click();await page.waitForFunction(()=>document.querySelector('#history-reader h2').textContent.includes('44'));
  assert.equal(await page.locator('#history-reader').getByRole('button',{name:'Reply',exact:true}).count(),1);
  assert.equal(await page.locator('body').evaluate(e=>e.scrollWidth<=innerWidth),true);
  await page.locator('#history-reader').getByRole('button',{name:'Reply',exact:true}).click();
  assert.equal(await page.locator('[name=to]').inputValue(),'school44@example.org');
  assert(await page.locator('[name=to]').evaluate(e=>e.readOnly));
  await page.locator('[name=body]').fill('Thanks for getting in touch.');
  await page.locator('#review').click();
  await page.locator('#approve').waitFor();
  assert.equal(calls.filter(c=>c.action==='approve'||c.action==='next').length,0);
  await page.locator('#discard').click();
  await page.locator('#bulk-compose').click();
  await page.locator('[name=to]').fill(Array.from({length:100},(_,i)=>'school'+i+'@example.org').join('\n'));
  assert(await page.locator('#consent').isVisible());
  assert(await page.locator('[name=consent]').evaluate(e=>e.required));
  await page.locator('[name=consent]').check();
  await page.locator('[name=subject]').fill('School update');
  await page.locator('[name=body]').fill('An opted-in school newsletter.');
  await page.locator('#review').click();
  await page.getByRole('button',{name:'Confirm send to 100'}).waitFor();
  await page.locator('#discard').click();
  await page.locator('[data-tab=newsletter]').click();
  await page.locator('#newsletter-list .subscriber').first().waitFor();
  assert.equal(await page.locator('#newsletter-list .subscriber').count(),30);
  await page.locator('#newsletter-select').click();
  assert.match(await page.locator('#newsletter-count').innerText(),/29 selected/);
  await page.locator('#newsletter-compose').click();
  await page.locator('#letter h2').getByText('School newsletter').waitFor();
  assert.equal((await page.locator('[name=to]').inputValue()).split('\n').length,29);
  await page.locator('#discard').click();
  await page.locator('[data-tab=activity]').click();
  await page.locator('#jobs details summary').click();
  assert.equal(await page.locator('.results-table tbody tr').count(),100);
  if(process.env.MAIL_PREVIEW_DIR&&width===1280)await page.screenshot({path:process.env.MAIL_PREVIEW_DIR+'/activity-'+width+'.png',fullPage:true});
  assert(await page.getByRole('button',{name:'Continue send'}).isVisible());
  await page.getByRole('button',{name:'Cancel remaining'}).click();
  await page.waitForFunction(()=>!document.querySelector('#jobs').textContent.includes('Continue send'));
  for(const key of ['inbox','send','newsletter','activity','brand','settings']){
    await page.locator('[data-tab='+key+']').click();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,key+' overflow '+width);
  }
  assert.deepEqual(errors,[]);assert.equal(calls.filter(c=>['approve','next'].includes(c.action)).length,0);
  console.log('PASS',width,'px: bounded list, pagination, search/reply, 100-recipient review, newsletter consent/selection, activity table/cancel, no page overflow or errors.');
  await page.close();
 }
}finally{await browser.close()}
