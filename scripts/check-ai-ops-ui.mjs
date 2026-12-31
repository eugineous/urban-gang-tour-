import {chromium} from 'playwright';
import {opsScreen} from '../ai-ops/screen.mjs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
try{
const page=await browser.newPage({viewport:{width:320,height:760}});
const html=opsScreen();let status='pending',lastAction;
const item={id:'one',type:'email',department:'Communications',status,from:'booking@example.org',to:'school@example.org',subject:'Hello school',body:'This is a fixture email.'};
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await page.route('https://urbangangtour.co.ke/**',async route=>{
 const req=route.request(),url=new URL(req.url());
 if(url.pathname==='/admin/ai-ops')return route.fulfill({status:200,headers:Object.fromEntries(html.headers),body:await html.clone().text()});
 if(url.pathname==='/admin/ai-ops/action'){
 const data=req.postDataJSON();lastAction=data.action;
 let result={};
 if(data.action==='state')result={config:{expires:Date.now()+3600000},accounts:[{id:'a',provider:'gmail',addresses:[item.from]}],work:[{...item,status}],audit:[]};
 if(data.action==='review')result={item,html:'<p>Example</p>'};
 if(data.action==='approve')status='approved';
 if(data.action==='send_next'){status='accepted';result={job:{entries:[{status}]}}}
 return route.fulfill({json:result});
 }
 return route.abort();
});
await page.goto('https://urbangangtour.co.ke/admin/ai-ops');await page.getByText('Hello school').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
await page.getByRole('button',{name:'Review email'}).click();await page.getByText('Review sender:',{exact:false}).waitFor();
await page.getByRole('button',{name:'Approve and send this email'}).click();await page.getByText('Mail status: accepted',{exact:false}).waitFor();assert.equal(status,'accepted');assert.deepEqual(errors,[]);
console.log('Pass: mobile 320px operations layout, email review and explicit approve/send interaction.');
}finally{await browser.close()}
