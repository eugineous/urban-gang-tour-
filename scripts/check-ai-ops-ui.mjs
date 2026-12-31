import {chromium} from 'playwright';
import {opsScreen} from '../ai-ops/screen.mjs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
try{
const page=await browser.newPage({viewport:{width:320,height:760}});
const html=opsScreen();let status='pending',active=false;const accounts=[{id:'a',provider:'gmail',email:'booking@example.org',addresses:['booking@example.org']},{id:'b',provider:'zoho',email:'admin@example.org',addresses:['admin@example.org']}];let selected=[];
const item={id:'one',type:'email',department:'Communications',status,from:'booking@example.org',to:'school@example.org',subject:'Hello school',body:'This is a fixture email.'};
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await page.route('https://urbangangtour.co.ke/**',async route=>{
 const req=route.request(),url=new URL(req.url());
 if(url.pathname==='/admin/ai-ops')return route.fulfill({status:200,headers:Object.fromEntries(html.headers),body:await html.clone().text()});
 if(url.pathname==='/admin/ai-ops/action'){
 const data=req.postDataJSON();
 let result={};
 if(data.action==='state')result={watch:{paused:[],briefs:[],checked:Date.now(),pages:[{path:'/api/site-data/events',count:3,warning:''},{path:'/api/site-data/products',warning:'HTTP 503'}]},config:active?{mailboxes:selected,connected:false}:null,accounts,work:[{...item,status}],audit:[]};
 if(data.action==='activate'){selected=data.mailboxes;active=true;result={active:true}}
 if(data.action==='revoke'){active=false;result={ok:true}}
 if(data.action==='review')result={item,html:'<p>Example</p>'};
 if(data.action==='approve')status='approved';
 if(data.action==='send_next'){status='accepted';result={job:{entries:[{status}]}}}
 return route.fulfill({json:result});
 }
 return route.abort();
});
await page.route('https://chatgpt.com/plugins/**',route=>route.fulfill({contentType:'text/html',body:'<p>Plugin setup</p>'}));
await page.goto('https://urbangangtour.co.ke/admin/ai-ops');await page.getByText('Hello school').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
await page.getByText('Shop catalogue · HTTP 503').waitFor();
await page.getByText('Event listings · 3 listed').waitFor();
await page.getByText(/Last checked · /).waitFor();
assert.equal(await page.getByRole('switch').getAttribute('aria-checked'),'false');
assert.equal(await page.locator('.allow:checked,.read:checked').count(),0);
await page.getByText('Department controls').click();
await page.getByRole('button',{name:'Pause Events'}).click();
await page.waitForTimeout(150);
for(const input of await page.locator('.allow,.read').all())await input.check();
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
assert.equal(await page.locator('#token').count(),0);
await page.getByRole('switch').click();await page.getByText('Plugin setup').waitFor();assert.equal(selected.length,2);assert.ok(selected.every(a=>a.canRead));
await page.goto('https://urbangangtour.co.ke/admin/ai-ops');await page.getByText('Enabled · awaiting ChatGPT consent').waitFor();assert.equal(await page.getByRole('switch').getAttribute('aria-checked'),'true');
await page.getByRole('switch').click();await page.getByText('Dot has no website access').waitFor();assert.equal(await page.getByRole('switch').getAttribute('aria-checked'),'false');
await page.getByRole('button',{name:'Review email'}).click();await page.getByText('Review sender:',{exact:false}).waitFor();
await page.getByRole('button',{name:'Approve and send this email'}).click();await page.getByText('Mail status: accepted',{exact:false}).waitFor();assert.equal(status,'accepted');assert.deepEqual(errors,[]);
console.log('Pass: mobile 320px layout, two-mailbox activation toggle, no copy key, OAuth redirect, revocation and email review.');
}finally{await browser.close()}
