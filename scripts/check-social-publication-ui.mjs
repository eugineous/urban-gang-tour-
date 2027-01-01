import assert from 'node:assert/strict';
const {chromium}=await import(process.env.UGT_PLAYWRIGHT_MODULE||'playwright');
import {opsScreen} from '../ai-ops/screen.mjs';
const response=opsScreen(),html=await response.text(),aid='a'.repeat(64),at=Date.now()+86400000;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{for(const width of [320,390,768,1280]){
 const page=await browser.newPage({viewport:{width,height:850}}),errors=[],calls=[];let status='pending';
 const account={id:aid,provider:'facebook',profile:'ugt',username:'UGT fixture',expires:at+86400000,capabilities:{publish:true}};
 const work={id:'draft-1',department:'Communications',type:'social-publication',title:'Public post · UGT fixture',details:'Exact fixture caption',source:'Dot publication draft',socialAccount:aid,socialProvider:'facebook',socialProfile:'ugt',socialUsername:account.username,publication:{text:'Exact fixture caption',at,image:'',link:'',aiGenerated:false}};
 const job={id:'schedule-1',account:aid,profile:'ugt',provider:'facebook',username:account.username,text:work.details,at,image:'',link:'',aiGenerated:false,status:'queued'};
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.pathname==='/admin/ai-ops')return route.fulfill({headers:Object.fromEntries(response.headers),body:html});
 if(u.pathname!=='/admin/ai-ops/action')return route.abort();const d=route.request().postDataJSON();calls.push(d);let body;
 if(d.action==='state')body={accessRevision:'fixture-access',workflowRevision:'fixture-workflow',accounts:[],mailAvailable:true,socialAvailable:true,socialAccounts:[account],config:{mailboxes:[],socialAccounts:[{...account,canReply:true}],connected:true},audit:[],work:[{...work,status}]};
 else if(d.action==='social_review_publication')body={item:work,job};
 else if(d.action==='social_approve_publication'){assert.equal(d.confirm,true);status='scheduled';body={job}}
 else return route.fulfill({status:400,contentType:'application/json',body:'{"error":"Unexpected fixture action"}'});
 return route.fulfill({contentType:'application/json',body:JSON.stringify(body)})});
 await page.goto('https://urbangangtour.co.ke/admin/ai-ops');const review=page.getByRole('button',{name:'Review public post',exact:true});await review.waitFor();assert(!calls.some(c=>c.action==='social_approve_publication'));
 await review.click();const exact=page.locator('#review');await exact.getByRole('button',{name:'Approve exact scheduled publication'}).waitFor();assert((await exact.innerText()).includes('Urban Gang Tour · facebook · UGT fixture'));assert((await exact.innerText()).includes('Exact fixture caption'));assert((await exact.innerText()).includes('EAT'));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert(!calls.some(c=>c.action==='social_approve_publication'));
 await exact.getByRole('button',{name:'Approve exact scheduled publication'}).click();await page.getByText('Scheduling recorded. Check Social Operator for publication status.').waitFor();assert.equal(calls.filter(c=>c.action==='social_approve_publication').length,1);assert.deepEqual(errors,[]);console.log('PASS',width,'exact account, caption, date, explicit owner confirmation and visible schedule status');await page.close();
}}finally{await browser.close()}
