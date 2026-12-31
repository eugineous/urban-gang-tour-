// Exercise the real Worker with local secrets. No provider receives a request.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {resolveTheme,defaults,renderLetter} from '../mail/letter.mjs';

const root=process.argv[2],origin='https://urbangangtour.co.ke';
assert.ok(root,'Pass a private staged Worker directory');
const modules=['worker.js',...readdirSync(root,{recursive:true}).filter(name=>name.endsWith('.mjs'))]
 .map(path=>({type:'ESModule',path,contents:readFileSync(root+'/'+path,'utf8')}));
const sent=[],gmail=[],zoho=[],aliases=[],outlook=[];
let code;
const mf=new Miniflare(convertV4MiniflareOptions({name:'mail-test',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},
 bindings:{CONTROL_ROOM_APPROVER:'fixture@gmail.com',GOOGLE_OAUTH_CLIENT_ID:'fixture',GOOGLE_OAUTH_CLIENT_SECRET:'test',SESSION_SECRET:'local-only',ADMIN_ACCESS_CODE:'fixture-only',RESEND_API_KEY:'mock'},
 modules,
 outboundService:async req=>{
  const url=new URL(req.url);
  if(url.pathname==='/tokeninfo')return Response.json({aud:'fixture',sub:'fixture',iss:'https://accounts.google.com',email_verified:true,exp:Math.floor(Date.now()/1000)+600,email:'fixture@gmail.com'});
  if(req.url==='https://api.resend.com/emails'){
   const data=await req.json();
   if(!code)code=data.text.match(/code: (\d+)/)[1];
   else {sent.push(data);if(data.to[0]==='timeout@example.org')return new Response('',{status:504})}
   return Response.json({id:'fixture'});
  }
  if(url.pathname.endsWith('/token'))return Response.json({refresh_token:'private-refresh',access_token:'private-access'});
  if(url.pathname.endsWith('/profile'))return Response.json({emailAddress:'sender@example.org'});
  if(url.pathname.endsWith('/sendAs'))return Response.json({sendAs:[{sendAsEmail:'bookings@urbangangtour.co.ke',verificationStatus:'accepted'},{sendAsEmail:'pending@example.org',verificationStatus:'pending'}]});
  if(url.hostname==='gmail.googleapis.com'){
   if(url.pathname.endsWith('/send')){gmail.push(await req.json());return Response.json({id:'accepted'})}
   if(url.pathname.endsWith('/messages'))return Response.json({messages:[{id:'abcd'}]});
   return Response.json({id:'abcd',threadId:'abc',internalDate:Date.now(),payload:{mimeType:'text/plain',body:{data:Buffer.from('Hello there').toString('base64url')},headers:[{name:'From',value:'Guest <guest@example.org>'},{name:'Subject',value:'School event'},{name:'Message-ID',value:'<test@example.org>'}]}});
  }
  if(url.hostname==='mail.zoho.com'){
   if(req.method==='PUT'){
    aliases.push(await req.json());
    return Response.json({status:{code:200},data:[{'bookings@urbangangtour.co.ke':'123'}]});
   }
   if(req.method==='POST'){zoho.push(await req.json());return Response.json({status:{code:200}})}
   if(url.pathname.endsWith('/accounts'))return Response.json({data:[{type:'ZOHO_ACCOUNT',accountId:'123',primaryEmailAddress:'team@urbangangtour.co.ke',policyId:{zoid:9},zuid:123}]});
   if(url.pathname.endsWith('/folders'))return Response.json({data:[{folderName:'Inbox',folderId:'100'}]});
   if(url.pathname.endsWith('/view'))return Response.json({data:[{messageId:'321',folderId:'100',fromAddress:'guest@example.org',subject:'School event',receivedTime:Date.now()}]});
   return Response.json({data:{content:'<p>Hello there</p>'}});
  }
  if(url.hostname==='graph.microsoft.com'){
   if(req.method==='POST'){outlook.push(await req.json());return new Response(null,{status:202})}
   if(url.pathname.endsWith('/me'))return Response.json({mail:'office@example.org'});
   if(url.pathname.endsWith('/messages'))return Response.json({value:[{id:'xyz',subject:'School event',from:{emailAddress:{address:'guest@example.org'}},receivedDateTime:new Date().toISOString()}]});
   return Response.json({body:{content:'<p>Hello there</p>'}});
  }
  return new Response('',{status:403});
 }}));
let browser,cookie;
const call=(path,data,session=cookie)=>mf.dispatchFetch(origin+path,{redirect:'manual',method:data?'POST':'GET',headers:{Origin:origin,'X-Tour-Mail':'1','Content-Type':'application/json',cookie:session||''},body:data?JSON.stringify(data):undefined});
async function action(name,args={},expect=200){
 const res=await call('/admin/mail/action',{...args,action:name});
 const body=await res.json();
 assert.equal(res.status,expect,body.error);
 assert(!JSON.stringify(body).includes('private-refresh'));
 return body;
}
async function nextReady(id){
 for(let i=0;i<4;i++){const r=await action('next',{id});if(!r.retryAfterMs||r.halt)return r;if(r.retryAfterMs>1500)throw Error('Unexpected long cooldown in fixture');await new Promise(resolve=>setTimeout(resolve,r.retryAfterMs+30))}
 throw Error('Dispatch still waiting');
}
try{
 const example={style:defaults,subject:'Test',body:'Hello',theme:'classic',from:'a@example.org'};
 const visual=renderLetter(example);
 assert(visual.html.includes('banner.jpg')&&visual.html.includes('<video'));
 assert(!renderLetter({...example,reply:{}}).html.includes('banner.jpg'));
 assert(!renderLetter({...example,style:{...defaults,layout:'compact'}}).html.includes('studio.mp4'));
 for(const clip of ['school','studio']){
  const path='/mail-media/v2/'+clip+'.mp4';
  assert(visual.html.includes('/mail-media/v4/'+clip+'.gif')&&visual.html.includes('/mail-media/v4/'+clip+'.mp4')&&visual.text.includes('/mail-media/v4/'+clip+'.mp4'));
  const range=await mf.dispatchFetch(origin+path,{headers:{Range:'bytes=0-1'}});
  assert.equal(range.status,206);
  assert.equal(range.headers.get('Content-Type'),'video/mp4');
  assert.equal((await range.arrayBuffer()).byteLength,2);
 }
 assert.equal(resolveTheme(defaults,'2027-10-20'),'mashujaa');
 assert.equal(resolveTheme(defaults,'2027-01-01'),'newyear');
 assert.equal(resolveTheme({...defaults,start:'2027-01-01',end:'2027-01-06'},'2027-01-01'),'custom');
 assert(!renderLetter({style:defaults,subject:'<img>',body:'<script>',theme:'classic',from:'a@example.org'}).html.includes('<script>'));
 assert.equal((await call('/admin/mail')).status,303);
 assert.equal((await call('/admin/social')).status,303);
 assert.equal((await call('/admin/mail/action',{action:'state'})).status,401);
 const begin=await call('/api/control-approval/begin',{credential:'x'.repeat(32)});
 const verify=await call('/api/control-approval/verify',{method:'mail',code},begin.headers.get('set-cookie').split(';')[0]);
 cookie=verify.headers.get('set-cookie').split(';')[0];
 const social=await call('/admin/social');assert.equal(social.status,200);assert.match(await social.text(),/Social Operator/);
 const noSocial=await mf.dispatchFetch(origin+'/admin/social/action',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'state'})});assert.equal(noSocial.status,403);
 const socialState=await mf.dispatchFetch(origin+'/admin/social/action',{method:'POST',headers:{cookie,Origin:origin,'X-Tour-Social':'1','Content-Type':'application/json'},body:JSON.stringify({action:'state'})});assert.equal(socialState.status,200);assert.deepEqual((await socialState.json()).accounts,[]); const page=await call('/admin/mail');
 assert.equal(page.status,200);assert.match(page.headers.get('cache-control'),/no-store/);
 assert.equal((await mf.dispatchFetch(origin+'/admin/mail/action',{method:'POST',headers:{cookie}})).status,403);
 const state=await action('state');
 assert.equal(state.accounts.length,1);
 assert.equal((await call('/mail-media/v1/studio.mp4')).status,200);
 const banner=readFileSync('public/mail-media/v2/banner.jpg');
 const art=await action('banner',{image:banner.toString('base64')});
 const imagePath='/admin/mail/banner/'+art.id;
 assert((await action('sample',{style:defaults})).html.includes(imagePath));
 await action('banner',{restore:true});
 assert((await action('sample',{style:defaults})).html.includes('/v2/banner.jpg'));
 assert.deepEqual(Buffer.from(await (await call(imagePath,null,'')).arrayBuffer()),banner);
 await action('banner',{image:'invalid'},400);
 const input={id:'official',from:state.accounts[0].email,subject:'Hello',body:'Test',to:'one@example.org, TWO@example.org,one@example.org'};
 await action('review',input,400);
 await action('review',{...input,from:'bad@example.org',consent:true},400);
 const draft=await action('review',{...input,consent:true});
 assert.equal(draft.job.entries.length,2);assert.equal(sent.length,0);
 const approved=await action('approve',{ticket:draft.ticket});
 const id=approved.job.id;
 assert.equal((await action('approve',{ticket:draft.ticket})).job.id,id);
 await Promise.all(Array.from({length:4},()=>action('next',{id})));
 await nextReady(id);
 assert.equal(sent.length,2);assert.equal(sent[0].to.length,1);assert(!JSON.stringify(sent[0]).includes('two@example.org'));
 const path=new URL(sent[0].headers['List-Unsubscribe'].slice(1,-1)).pathname;
 assert.equal((await call(path,undefined,'')).status,200);
 assert.equal((await call(path,{},'')).status,200);
 const next=await action('review',{...input,subject:'Another',consent:true});
 await action('approve',{ticket:next.ticket});
 const update=await nextReady(next.job.id);
 assert.equal(update.job.entries[0].status,'unsubscribed');
 const unknown=await action('review',{...input,to:'timeout@example.org'});
 await action('approve',{ticket:unknown.ticket});
 for(let i=0;i<2;i++)assert.equal((await nextReady(unknown.job.id)).job.entries[0].status,'unknown');
 assert.equal(sent.length,4);
 assert.deepEqual((await action('state')).providers.map(p=>p.name),['gmail','zoho']);
 await action('provider',{provider:'outlook',clientId:'fixture',secret:'never-return-secret'},400);
 await action('connect',{provider:'outlook',code:'fixture-code'},400);
 for(const provider of ['gmail','zoho']){
  if(provider!=='gmail'){
   await action('provider',{provider,clientId:'fixture',secret:'never-return-secret',region:'com'});
   const check=await action('state');
   assert(check.providers.find(p=>p.name===provider).ready);
   assert(!JSON.stringify(check).includes('never-return-secret'));
  }
  const result=await action('connect',{provider,code:'fixture-code'});
  if(provider!=='gmail'){
   const nonce=new URL(result.url).searchParams.get('state');
   const url='/admin/mail/callback?code=fixture-code&state='+nonce;
   assert.equal((await call(url)).headers.get('location'),'/admin/mail?connection=linked');
   assert.equal((await call(url)).headers.get('location'),'/admin/mail?connection=failed');
  }
  const account=(await action('state')).accounts.find(a=>a.provider===provider);
  assert(!account.addresses.includes('pending@example.org'));
  await action('sync',{id:account.id});
  if(provider==='zoho'){
   await action('connect',{id:account.id,provider,alias:'visitor@example.org',confirm:true},400);
   const req=await action('connect',{id:account.id,provider,alias:'bookings@urbangangtour.co.ke',confirm:true});
   assert.equal(aliases.length,0);
   const state=new URL(req.url).searchParams.get('state');
   const callback='/admin/mail/callback?code=fixture-code&state='+state;
   assert.equal((await call(callback)).headers.get('location'),'/admin/mail?connection=alias');
   assert.equal((await call(callback)).headers.get('location'),'/admin/mail?connection=failed');
   assert.deepEqual(aliases,[{zuid:'123',mode:'addEmailAlias',emailAlias:['bookings@urbangangtour.co.ke']}]);
  }
  const {messages}=await action('inbox',{id:account.id});
  const ref=messages[0].ref;
  assert.equal((await action('read',{id:account.id,ref})).body,'Hello there');
  const draft=await action('review',{id:account.id,from:account.email,ref,to:'guest@example.org',subject:'Re: School event '+provider,body:'Thank you'});
  await action('approve',{ticket:draft.ticket});
  assert.equal((await nextReady(draft.job.id)).job.entries[0].status,'accepted');
  await action('disconnect',{id:account.id});
  if(provider!=='gmail')await action('provider',{provider,remove:true});
 }
 assert.equal(gmail[0].threadId,'abc');assert.equal(zoho[0].action,'reply');assert.equal(outlook.length,0);
 console.log('Passed mocked Gmail and Zoho, blocked Outlook, group approval, opt-out and replay checks.');
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const content=await page.text();
 for(const width of [320,390,1280]){
  const tab=await browser.newPage({viewport:{width,height:820}});
  tab.setDefaultTimeout(12000);
  const errors=[];tab.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  await tab.route('**/*',async route=>{
   const request=route.request(),path=new URL(request.url()).pathname;
   if(path==='/admin/mail')return route.fulfill({headers:Object.fromEntries(page.headers),body:content});
   if(path==='/admin/mail/action'){
    const r=await call(path,request.postDataJSON());
    return route.fulfill({status:r.status,contentType:'application/json',body:await r.text()});
   }
   return route.abort();
  });
  await tab.goto(origin+'/admin/mail');
  await tab.getByRole('button',{name:'Link a mailbox',exact:true}).waitFor();
  await tab.locator('#compose').click();
  await tab.locator('[name=to]').fill('visitor@example.org');
  await tab.locator('[name=subject]').fill('Fixture '+width);
  await tab.locator('[name=body]').fill('How are you?');
  await tab.locator('#review').click();
  await tab.locator('#approve').waitFor();
  await tab.locator('#approve').click();
  await tab.getByText('✓ Accepted by the sending provider.').waitFor();
  for(const key of ['activity','settings','brand','send','inbox']){
   await tab.locator('[data-tab='+key+']').click();
   assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth),width,key+' overflow');
  }
  if(width===390){
   await tab.locator('[data-tab=brand]').click();
   await tab.locator('[name=theme]').selectOption('mashujaa');
   await tab.getByRole('button',{name:'Save signature & theme'}).click();
   await tab.getByText('✓ Signature and theme saved.').waitFor();
   await tab.frameLocator('#sample').getByText('Happy Mashujaa Day').waitFor();
  }
  assert.deepEqual(errors,[]);await tab.close();
 }
 console.log('Mail studio at 320, 390 and 1280 passed.');
}finally{await browser?.close();await mf.dispose()}
