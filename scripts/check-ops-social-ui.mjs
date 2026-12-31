import {chromium} from 'playwright';import assert from 'node:assert/strict';import {opsScreen} from '../ai-ops/screen.mjs';
const response=opsScreen(),html=await response.text(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox']});
try{for(const width of [320,390,768,1280]){
 const page=await browser.newPage({viewport:{width,height:850}}),errors=[],calls=[];let config=null;
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 const accounts=[{id:'fixture',provider:'gmail',email:'mail@example.test',addresses:['mail@example.test']}],socialAccounts=[{id:'a'.repeat(64),username:'example_creator',provider:'instagram',profile:'personal',expires:Date.now()+86400000},{id:'b'.repeat(64),username:'UGT fixture',provider:'facebook',profile:'ugt',expires:Date.now()+86400000}];
 await page.route('**/*',async route=>{const u=new URL(route.request().url());
 if(u.pathname==='/admin/ai-ops')return route.fulfill({headers:Object.fromEntries(response.headers),body:html});
 if(u.pathname==='/admin/ai-ops/action'){const d=route.request().postDataJSON();calls.push(d);let body;
 if(d.action==='state')body={accounts,socialAccounts,config,work:[],audit:[]};
 else if(d.action==='activate'){config={mailboxes:d.mailboxes,socialAccounts:d.socialAccounts,connected:false};body={active:true,connected:false};}
 else return route.fulfill({status:400,contentType:'application/json',body:'{"error":"fixture"}'});
 return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});}
 if(u.hostname==='chatgpt.com')return route.fulfill({contentType:'text/html',body:'<p>consent fixture</p>'});
 return route.abort()});
 await page.goto('https://urbangangtour.co.ke/admin/ai-ops');const reader=page.getByRole('checkbox',{name:'Allow instagram example_creator'}),writer=page.getByRole('checkbox',{name:'Allow reviewed replies for example_creator'});
 await reader.waitFor();assert.equal(await reader.isChecked(),false);assert.equal(await writer.isEnabled(),false);
 await reader.check();assert(await writer.isEnabled());await writer.check();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('#toggle').click();await page.waitForURL('https://chatgpt.com/plugins/**');
 const request=calls.find(d=>d.action==='activate');assert.deepEqual(request.socialAccounts,[{id:'a'.repeat(64),canReply:true}]);assert.deepEqual(errors,[]);console.log('PASS',width,'explicit read/reply selection and one-time consent');await page.close();
 }}finally{await browser.close()}
