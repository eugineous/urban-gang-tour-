import {chromium} from 'playwright';
import {whatsappScreen} from '../whatsapp/screen.mjs';
import assert from 'node:assert/strict';
const response=whatsappScreen(),html=await response.text(),csp=response.headers.get('Content-Security-Policy');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{for(const width of [320,390,768,1280]){
 const page=await browser.newPage({viewport:{width,height:800}});let configured=false,approvals=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://urbangangtour.co.ke/**',async route=>{const req=route.request();if(req.method()==='GET')return route.fulfill({status:200,contentType:'text/html',body:html,headers:{'Content-Security-Policy':csp}});let d=req.postDataJSON(),result;
 if(d.action==='state')result={account:configured?{name:'UGT mock',number:'254700000000',mode:'business',verifiedAt:Date.now(),verifyToken:'A'.repeat(64)}:null};
 if(d.action==='configure'){configured=true;result={ok:true}}
 if(d.action==='inbox')result={messages:[{from:'254711111111',key:'a'.repeat(64),open:true,at:Date.now(),text:'Hello <script>alert(1)</script>'+'x'.repeat(400)}]};
 if(d.action==='review')result={nonce:'test',to:'254711111111',text:d.text};
 if(d.action==='approve'){approvals++;assert.equal(d.noPayment,true);result={message:'Meta accepted mock reply.'}}
 return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
 });
 await page.goto('https://urbangangtour.co.ke/admin/whatsapp');await page.locator('select[name=mode]').selectOption('business');
 for(const name of ['appId','waba','phone','expectedNumber','secret','token'])await page.locator('[name='+name+']').fill('123456789');
 await page.locator('[name=businessConsent]').check();await page.locator('[name=noPayment]').check();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'Verify and connect'}).click();await page.getByRole('button',{name:'Prepare reply'}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'Prepare reply'}).click();await page.locator('#text').fill('Mock response');await page.getByRole('button',{name:'Review exact reply'}).click();await page.getByRole('button',{name:'Send reviewed reply'}).waitFor();assert.equal(await page.locator('#send').isDisabled(),true);
 await page.locator('#confirm').check();assert.equal(await page.locator('#send').isDisabled(),true);await page.locator('#no-payment').check();await page.locator('#send').click();await page.getByText('Meta accepted mock reply.').waitFor();assert.equal(approvals,1);assert.deepEqual(errors,[]);await page.close();console.log(width+' px passed (setup, review, approval, no overflow, CSP)');}}
 finally{await browser.close()}
