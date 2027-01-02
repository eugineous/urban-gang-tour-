import assert from 'node:assert/strict';
import {opsScreen} from '../ai-ops/screen.mjs';
import {chromium} from 'playwright';
const response=opsScreen(),html=await response.text(),from='admin@urbangangtour.co.ke';
const mailbox={id:'fixture-zoho',provider:'zoho',email:from,from,addresses:[from],canRead:true,routineEligible:true};
const drafts=[{id:'fixture-1',department:'Communications',type:'email',status:'pending',mailbox:mailbox.id,from,to:'one@example.invalid',subject:'Fixture one',body:'Synthetic body one'},{id:'fixture-2',department:'Communications',type:'email',status:'pending',mailbox:mailbox.id,from,to:'two@example.invalid',subject:'Fixture two',body:'Synthetic body two'}];
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const width of [320,390,768,1280]){
 const page=await browser.newPage({viewport:{width,height:850}}),errors=[],calls=[];let work=drafts.map(x=>({...x})),active=null,stateReads=0;
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.clock.install();
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.pathname==='/admin/ai-ops')return route.fulfill({headers:Object.fromEntries(response.headers),body:html});if(u.pathname!=='/admin/ai-ops/action')return route.abort();const d=route.request().postDataJSON();calls.push(d);
  if(d.action==='state'){stateReads++;return route.fulfill({json:{accessRevision:'fixture-revision',workflowRevision:'fixture-workflow',accounts:[mailbox],mailAvailable:true,socialAvailable:true,socialAccounts:[],config:{connected:true,mailboxes:[mailbox],socialAccounts:[],financeLedger:false},watch:{paused:[],pages:[],briefs:[]},audit:[],work,outreach:active}})}
  if(d.action==='outreach_grant'){assert.equal(d.expectedRevision,'fixture-revision');assert.deepEqual(d.rows,[{id:'fixture-1',kind:'company',organization:'Fixture Company',source:'https://example.invalid/contact'}]);assert.equal(d.confirm,true);assert.equal(d.mailbox_id,mailbox.id);active={day:'2027-01-02',rows:[{id:'fixture-1',kind:'company',organization:'Fixture Company',status:'approved'}]};return route.fulfill({json:{grant:active}})}
  return route.fulfill({status:400,json:{error:'Unexpected fixture action'}});
 });
 await page.goto('https://urbangangtour.co.ke/admin/ai-ops');await page.getByText('Approve a bounded outreach batch',{exact:true}).click();
 await page.locator('#outreach-batch fieldset').nth(0).waitFor();
 for(let i=0;i<2;i++){const field=page.locator('#outreach-batch fieldset').nth(i);await field.locator('input[type=checkbox]').check();await field.getByLabel('Prospect type').selectOption(i?'international-school':'company');await field.getByLabel('Verified organization').fill(i?'Fixture School':'Fixture Company');await field.getByLabel('Source URL').fill('https://example.invalid/contact')}
 work[1].body='Changed second synthetic draft';
 const before=stateReads;await page.clock.runFor(31000);await page.waitForFunction(()=>document.querySelectorAll('#outreach-batch fieldset')[1]?.textContent.includes('Changed second synthetic draft'));
 assert.ok(stateReads>before);
 const first=page.locator('#outreach-batch fieldset').nth(0),second=page.locator('#outreach-batch fieldset').nth(1);assert.ok(await first.locator('input[type=checkbox]').isChecked());assert.equal(await first.getByLabel('Verified organization').inputValue(),'Fixture Company');assert.equal(await first.getByLabel('Prospect type').inputValue(),'company');assert.equal(await first.getByLabel('Source URL').inputValue(),'https://example.invalid/contact');assert.equal(await second.locator('input[type=checkbox]').isChecked(),false);assert.equal(await second.getByLabel('Verified organization').inputValue(),'');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'overflow at '+width);
 await page.getByRole('button',{name:'Approve selected exact batch for today'}).click();await page.getByText('Active batch · 2027-01-02').waitFor();assert.equal(calls.filter(c=>c.action==='outreach_grant').length,1);assert.equal(errors.length,0,errors.join(';'));await page.close();
 console.log('PASS outreach owner consent input preservation, changed-draft invalidation, exact grant request, no actual sends at '+width);
}}finally{await browser.close()}
