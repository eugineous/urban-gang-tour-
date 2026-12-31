import {chromium} from 'playwright';import assert from 'node:assert/strict';import {mailScreen} from '../mail/screen.mjs';import {defaults} from '../mail/letter.mjs';
const base='https://urbangangtour.co.ke',response=mailScreen({},Date.now()+500000,false),html=await response.text();
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{for(const width of [390,1280]){
 const p=await b.newPage({viewport:{width,height:850}});const state={accounts:[{id:'zoho',email:'admin@urbangangtour.co.ke',provider:'zoho',addresses:['admin@urbangangtour.co.ke']}],style:defaults,providers:[],jobs:[]};let contacts=[],calls=[];
 await p.route(base+'/**',async r=>{const u=new URL(r.request().url());if(u.pathname==='/admin/mail')return r.fulfill({status:200,headers:Object.fromEntries(response.headers),body:html});if(u.pathname!=='/admin/mail/action')return r.abort();const q=r.request().postDataJSON();calls.push(q);let o={};if(q.action==='state')o=state;if(q.action==='inbox')o={messages:[{from:'Head <head@example.org>',subject:'Inquiry',ref:'fixture',date:Date.now(),snippet:'School inquiry'}]};if(q.action==='read')o={body:'Please discuss a school tour.'};if(q.action==='prospect_list')o={rows:contacts,next:null};if(q.action==='prospect_import'){contacts=q.rows.map(x=>({...x,evidence:[{source:x.source,date:x.date}]}));o={added:contacts.length,updated:0}}if(q.action==='prospect_save'){o={school:q.school,email:'head@example.org'}}return r.fulfill({json:o})});
 await p.goto(base+'/admin/mail?tab=prospects');await p.locator('#prospect-rows').waitFor();
 await p.locator('#prospect-rows').fill('Example School | head@example.org | warm | 2026-12-01 | Verified appointment');
 await p.locator('#prospect-verified').check();await p.getByRole('button',{name:'Save school contacts'}).click();
 await p.getByText('Example School',{exact:true}).waitFor();assert.equal(calls.find(c=>c.action==='prospect_import').verified,true);
 await p.getByRole('button',{name:'Prepare follow-up'}).click();assert.equal(await p.locator('[name=to]').inputValue(),'head@example.org');assert.equal(await p.locator('[name=sender]').inputValue(),'zoho|admin@urbangangtour.co.ke');
 await p.locator('[data-tab=inbox]').click();await p.locator('#list .message').first().click();await p.getByRole('button',{name:'Save school contact'}).waitFor();p.on('dialog',d=>d.accept('Verified School'));
 await p.getByRole('button',{name:'Save school contact'}).click();await p.getByText(/Saved Verified School/).waitFor();assert.equal(calls.find(c=>c.action==='prospect_save').ref,'fixture');
 assert(!calls.some(x=>['approve','next','newsletter_import'].includes(x.action)));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);console.log('School contact import, secure inbox save, draft follow-up',width);await p.close();
}}finally{await b.close()}
