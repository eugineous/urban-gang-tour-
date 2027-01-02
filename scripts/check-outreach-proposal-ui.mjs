import assert from 'node:assert/strict';
import {opsScreen} from '../ai-ops/screen.mjs';
import {chromium} from 'playwright';
const res=opsScreen(),html=await res.text(),from='admin@urbangangtour.co.ke',proposalId='00000000-0000-4000-8000-000000000001',print='f'.repeat(64);
const mailbox={id:'fixture-box',provider:'zoho',email:from,from,addresses:[from],canRead:true};const rows=Array.from({length:10},(_,i)=>({id:'fixture-'+i,kind:i<5?'company':'international-school',organization:'Fixture organization '+i,source:'https://example.invalid/contact/'+i,from,to:'contact'+i+'@example.invalid',subject:'Synthetic subject '+i,body:'Synthetic exact body '+i+' <script>no execution</script>'}));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const width of [320,390,768,1280]){
 const page=await browser.newPage({viewport:{width,height:850}}),calls=[],errors=[];let approved=false;page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{throw Error('Unexpected dialog '+d.message())});
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.pathname==='/admin/ai-ops')return route.fulfill({headers:Object.fromEntries(res.headers),body:html});if(u.pathname!=='/admin/ai-ops/action')return route.abort();
  const d=route.request().postDataJSON();calls.push(d);
  if(d.action==='state')return route.fulfill({json:{accessRevision:'fixture-revision',workflowRevision:'fixture-workflow',accounts:[mailbox],mailAvailable:true,socialAvailable:true,socialAccounts:[],config:{connected:true,mailboxes:[mailbox],socialAccounts:[],financeLedger:false},watch:{paused:[],pages:[],briefs:[]},audit:[],work:[],outreach:null}});
  if(d.action==='outreach_proposal_review'){assert.equal(d.proposal_id,proposalId);return route.fulfill({json:{proposal:{id:proposalId,expires:Date.now()+600000},fingerprint:print,expectedRevision:'fixture-revision',mailbox:mailbox.id,rows}})}
  if(d.action==='outreach_proposal_approve'){assert.deepEqual(d,{action:'outreach_proposal_approve',proposal_id:proposalId,fingerprint:print,expectedRevision:'fixture-revision',confirm:true});assert.equal(approved,false);approved=true;return route.fulfill({json:{grant:{id:'fixture-approved'}}});}
  return route.fulfill({status:400,json:{error:'unexpected fixture action'}});
 });
 await page.goto('https://urbangangtour.co.ke/admin/ai-ops?outreach='+proposalId);const panel=page.locator('#outreach-proposal-review');await panel.getByText('Exact outreach batch · owner approval').waitFor();await panel.getByText('Synthetic subject 9').waitFor();assert.equal(await panel.locator('.card').count(),10);assert.equal(calls.filter(c=>c.action==='outreach_proposal_approve').length,0);
 await panel.getByText('Review exact message',{exact:true}).first().click();assert.match(await panel.locator('pre').first().textContent(),/<script>no execution<\/script>/);assert.equal(await panel.locator('script').count(),0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'overflow at '+width);
 await panel.getByRole('button',{name:'Approve this exact batch'}).click();await panel.getByText('Exact batch approved.',{exact:false}).waitFor();assert.equal(calls.filter(c=>c.action==='outreach_proposal_approve').length,1);assert.equal(calls.filter(c=>/send/.test(c.action)).length,0);assert.equal(errors.length,0,errors.join(';'));await page.close();console.log('PASS exact owner one-click proposal review at '+width+'px, no real send');
}}finally{await browser.close()}
