import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {socialScreen} from '../social/screen.mjs';

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const origin='https://urbangangtour.co.ke',res=socialScreen(Date.now()+600000),pageHtml=await res.text();
const a={id:'fixture-account',username:'ugt_fixture',profile:'ugt',expires:Date.now()+86400000},personal={id:'fixture-personal',username:'personal_fixture',profile:'personal',expires:Date.now()+86400000};
try{
 for(const width of [320,390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:850}}),errors=[],apiCalls=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/admin/social')return route.fulfill({status:200,headers:Object.fromEntries(res.headers),body:pageHtml});
   if(u.pathname!=='/admin/social/action')return route.abort();
   const req=route.request().postDataJSON();apiCalls.push(req);let data;
   switch(req.action){
    case 'state':data={configured:true,accounts:[a,personal],recent:[]};break;
    case 'inbox':data={account:a,rows:[{ref:'thread-ref',updated:'2026-12-31T08:00:00Z'}],next:null};break;
    case 'thread':data={account:a,messages:[{name:'Guest',text:'School tour question',at:Date.now(),own:false}],reply:'reply-ref'};break;
    case 'review':data={from:a.username,to:'Guest',text:req.text,ticket:'approval-ref'};break;
    default:return route.fulfill({status:400,contentType:'application/json',body:'{"error":"Fixture did not allow this action"}'});
   }
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto(origin+'/admin/social');
  await page.getByText('@ugt_fixture').waitFor();
  assert(!await page.getByText('@personal_fixture').count());
  await page.getByRole('button',{name:'Open inbox'}).click();
  await page.getByRole('button',{name:/Conversation ·/}).click();
  await page.getByText('School tour question').waitFor();
  await page.getByPlaceholder('Write your reply').fill('Thanks for getting in touch.');
  await page.getByRole('button',{name:'Review exact reply'}).click();
  await page.getByRole('button',{name:'Confirm and send'}).waitFor();
  assert.equal(apiCalls.filter(c=>c.action==='approve').length,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.locator('#profile').selectOption('personal');
  await page.getByText('@personal_fixture').waitFor();
  assert(!await page.getByText('School tour question').count());
  assert(!await page.getByRole('button',{name:'Confirm and send'}).count());
  assert.deepEqual(errors,[]);
  console.log('PASS Social Operator',width,'px, profile separation, inbox, exact review, no send, no overflow.');
  await page.close();
 }
}finally{await browser.close()}
