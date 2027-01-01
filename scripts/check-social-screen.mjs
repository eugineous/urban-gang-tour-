import assert from 'node:assert/strict';
const {chromium}=await import(process.env.UGT_PLAYWRIGHT_MODULE||'playwright');
import {socialScreen} from '../social/screen.mjs';

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const origin='https://urbangangtour.co.ke';
const fixtureOwner='owner@example.org',fixtureSite=origin+'/admin/social';
const res=process.env.SOCIAL_RUNTIME?await (await import(process.env.SOCIAL_RUNTIME)).handleSocial(new Request(fixtureSite),{email:fixtureOwner,id:'fixture',token:'mock',exp:Date.now()+600000},{fetch:()=>Response.json({ok:true,scope:'super_admin',email:fixtureOwner})},{UGT_RATE_LIMITER:{idFromName:n=>n,get:()=>({})},SESSION_SECRET:'fixture-secret',CONTROL_ROOM_APPROVER:fixtureOwner},{}):socialScreen(Date.now()+600000);
assert.equal(res.status,200);
const pageHtml=await res.text();
const a={id:'fixture-account',username:'ugt_fixture',profile:'ugt',expires:Date.now()+86400000},personal={id:'fixture-personal',username:'personal_fixture',profile:'personal',expires:Date.now()+86400000},fb={id:'fixture-facebook',username:'UGT Facebook Page',profile:'ugt',provider:'facebook',capabilities:{posts:true,comments:true,publish:true},expires:Date.now()+86400000};
try{
 for(const width of [320,390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:850}}),errors=[],apiCalls=[];let selected=false,coverageFixture=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/admin/social')return route.fulfill({status:200,headers:Object.fromEntries(res.headers),body:pageHtml});
   if(u.pathname!=='/admin/social/action')return route.abort();
   const req=route.request().postDataJSON();apiCalls.push(req);let data;
   switch(req.action){
    case 'state':data={configured:true,facebookConfigured:true,facebookPending:selected?null:{profile:'ugt',pages:[{id:'11111',name:'UGT Facebook Page'}]},accounts:selected?[a,fb,personal]:[a,personal],recent:[{account:a.id,actor:'Dot connector',status:'accepted',kind:'message',at:Date.now(),recipient:'Fixture School',text:'Exact mock reply to booking enquiry.'},{account:personal.id,actor:'Control Room',status:'unknown',kind:'message',at:Date.now(),recipient:'Private Fixture',text:'Separate mock personal text.'}]};break;
    case 'select-facebook':assert.equal(req.page,'11111');assert.equal(req.profile,'ugt');assert.equal(req.confirm,true);selected=true;data={ok:true};break;
    case 'desk-list':if(coverageFixture){
     assert.equal(req.id,personal.id);
     if(req.cursor)assert.equal(req.cursor,'private-next');
     data={account:personal,rows:[],next:req.cursor?null:'private-next',coverage:req.cursor?'continuation-unavailable':'more',pagesChecked:3};
     break;
    }data={account:req.id===fb.id?fb:req.id===personal.id?personal:a,rows:[{key:req.id,contact:'Guest '+req.id,ref:req.id===fb.id?'fb-thread-ref':req.id===personal.id?'personal-ref':'thread-ref',updated:'2026-12-31T08:00:00Z'}],next:null};break;
    case 'desk-thread':data={account:req.ref==='fb-thread-ref'?fb:req.ref==='personal-ref'?personal:a,key:req.ref==='fb-thread-ref'?fb.id:req.ref==='personal-ref'?personal.id:a.id,messages:[{key:'message',name:'Guest',text:req.ref==='fb-thread-ref'?'Facebook school question':req.ref==='personal-ref'?'Personal conversation':'School tour question',at:Date.now(),own:false}],reply:req.ref==='fb-thread-ref'?'fb-reply-ref':'reply-ref'};break;
    case 'review':data={from:req.ref==='fb-reply-ref'?fb.username:a.username,provider:req.ref==='fb-reply-ref'?'facebook':'instagram',to:'Guest',text:req.text,ticket:'approval-ref'};break;
    case 'facebook-posts':data={account:fb,rows:[{text:'UGT published fixture',at:'2026-12-31T08:00:00Z',ref:'postref'}],next:null};break;
    case 'facebook-comments':data={account:fb,post:'UGT published fixture',rows:[{text:'Can we book a tour?',name:'Guest',at:'2026-12-31T08:00:00Z',ref:'commentref'}],next:null};break;
    case 'facebook-review':data={from:fb.username,to:req.kind==='comment'?'Guest':'Public Page feed',text:req.text,link:req.link||'',ticket:'facebook-approval-ref'};break;
    default:return route.fulfill({status:400,contentType:'application/json',body:'{"error":"Fixture did not allow this action"}'});
   }
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  page.on('dialog',d=>d.accept());
  await page.goto(origin+'/admin/social?connection=pending-facebook');
  await page.locator('#desk-account').waitFor();await page.getByText('School tour question').waitFor();await page.locator('details').filter({has:page.locator('#accounts')}).evaluate(x=>x.open=true);
  assert(!await page.locator('#accounts').getByText('@personal_fixture').count());assert(await page.getByText('Exact mock reply to booking enquiry.').isVisible());assert(!await page.getByText('Separate mock personal text.').count());
  await page.getByRole('button',{name:'Connect UGT Facebook Page',exact:true}).click();
  await page.locator('#accounts').getByText('UGT Facebook Page',{exact:true}).waitFor();
  await page.locator('.account').filter({hasText:'UGT Facebook Page'}).getByRole('button',{name:'Open inbox'}).click();
  await page.getByText('Facebook school question').waitFor();if(process.env.UGT_COMPACT_PREVIEW_DIR){await page.locator('details').filter({has:page.locator('#accounts')}).evaluate(x=>x.open=false);await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:process.env.UGT_COMPACT_PREVIEW_DIR+'/social-'+width+'.png',fullPage:true});await page.locator('details').filter({has:page.locator('#accounts')}).evaluate(x=>x.open=true);}
  await page.getByPlaceholder('Write your reply').fill('Facebook reply for review.');
  await page.getByRole('button',{name:'Review exact reply'}).click();
  await page.getByText('From UGT Facebook Page to Guest').waitFor();
  assert.equal(apiCalls.filter(c=>c.action==='approve').length,0);
  await page.getByRole('button',{name:'Posts & comments'}).click();
  await page.getByRole('button',{name:/UGT published fixture/}).click();
  await page.getByText('Can we book a tour?').waitFor();
  await page.getByRole('button',{name:'Write public reply'}).click();
  await page.getByPlaceholder('Write a public comment reply').fill('Public comment reply draft.');
  await page.getByRole('button',{name:'Review public reply',exact:true}).click();
  await page.getByRole('button',{name:'Confirm and publish reply'}).waitFor();
  assert.equal(apiCalls.filter(c=>c.action==='facebook-approve').length,0);
  await page.getByRole('button',{name:'Create Page post'}).click();
  await page.getByPlaceholder('Write the public Page post').fill('New Page post draft.');
  await page.getByPlaceholder('Optional public HTTPS link').fill('https://urbangangtour.co.ke/');
  await page.getByRole('button',{name:'Review public post',exact:true}).click();
  await page.getByText('Public audience · review carefully').waitFor();
  await page.getByText('Link: https://urbangangtour.co.ke/').waitFor();
  assert.equal(apiCalls.filter(c=>c.action==='facebook-approve').length,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.locator('.account').filter({hasText:'@ugt_fixture'}).getByRole('button',{name:'Open inbox'}).click();
  await page.getByText('School tour question').waitFor();
  await page.getByPlaceholder('Write your reply').fill('Thanks for getting in touch.');
  await page.getByRole('button',{name:'Review exact reply'}).click();
  await page.getByRole('button',{name:'Confirm and send'}).waitFor();
  assert.equal(apiCalls.filter(c=>c.action==='approve').length,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.locator('#profile').selectOption('personal');
  await page.getByText('Personal conversation').waitFor();assert(await page.getByText('Separate mock personal text.').isVisible());assert(!await page.getByText('Exact mock reply to booking enquiry.').count());if(width<=760){await page.locator('#desk-back').click();assert(await page.locator('#desk-list-pane').isVisible());}
  assert(!await page.getByText('School tour question').count());
  assert(!await page.getByRole('button',{name:'Confirm and send'}).count());
  assert.equal(apiCalls.filter(c=>['inbox','thread'].includes(c.action)).length,0);
  coverageFixture=true;
  await page.locator('#desk-refresh').click();
  await page.locator('#desk-status').filter({hasText:'Meta has more pages to check.'}).waitFor();
  await page.getByRole('button',{name:'Load more conversations',exact:true}).click();
  await page.locator('#desk-status').filter({hasText:'Meta stopped paging.'}).waitFor();
  assert(!await page.getByRole('button',{name:'Load more conversations',exact:true}).isVisible());
  assert.deepEqual(errors,[]);
  console.log('PASS Social Operator',width,'px, profile separation, message inbox, public posts and comments, exact review, no send, no overflow.');
  await page.close();
 }
}finally{await browser.close()}
