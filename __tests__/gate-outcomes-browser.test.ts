import {browserExecutable,browserAvailable} from './helpers/browser-executable';
import QRCode from 'qrcode';
import {afterAll,beforeAll,expect,it} from 'vitest';
import {build} from 'esbuild';
import {chromium,type Browser} from 'playwright';
const enabled=browserAvailable;let browser:Browser,script:string;
const code='TKT-AAAAAAAAAA-AAAA';
beforeAll(async()=>{if(!enabled)return;const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import React from 'react';import {createRoot} from 'react-dom/client';import GateApp from './app/admin/gate/GateApp';createRoot(document.getElementById('app')).render(<GateApp/>);`},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});script=bundle.outputFiles[0].text;browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']})},30000);
afterAll(async()=>{await browser?.close()});
async function open(reply:{status?:number;body?:unknown;network?:boolean}={network:true},me=200,camera=false){
 const context=await browser.newContext({viewport:{width:320,height:640},serviceWorkers:'block',reducedMotion:'reduce'}),page=await context.newPage();let checks=0,status=me;const sent:unknown[]=[];
 if(camera){
  await page.addInitScript(()=>{
   const canvas=document.createElement('canvas');canvas.width=canvas.height=480;
   Object.assign(window,{fixtureCamera:canvas});
   Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>canvas.captureStream(12)}});
  });
 }else await page.addInitScript(()=>{Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{throw Error('Fixture: no camera')}}})});
 await context.route('**/*',route=>{const req=route.request(),url=new URL(req.url());if(url.origin!=='http://127.0.0.1')return route.abort();if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:script});if(url.pathname==='/admin/gate')return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script src="/fixture.js"></script>'});if(url.pathname==='/api/admin/me')return route.fulfill({status,json:{ok:status===200,scope:'crew_admin',perms:['gate_scanner']}});if(url.pathname==='/api/tickets/verify'){sent.push(req.postDataJSON());checks++;return reply.network?route.abort():route.fulfill({status:reply.status||200,json:reply.body})}return route.abort()});
 await page.goto('http://127.0.0.1/admin/gate');if(me===200){
  await page.getByLabel('Event ID',{exact:true}).fill('tour-main');
  await page.getByText('Start checking tickets').click();
 }
 return{context,page,sent,count:()=>checks,setAccess:(value:number)=>{status=value}};
}
it.skipIf(!enabled)('pauses on a lost check-in result without declaring invalidity or counting a verified scan',async()=>{const{context,page,count}=await open();try{await page.getByPlaceholder('Type code:',{exact:false}).fill(code);await page.clock.install();await page.getByRole('button',{name:'Check',exact:true}).click();await page.getByRole('heading',{name:'Check-in not confirmed',exact:true}).waitFor();expect(count()).toBe(1);await page.clock.fastForward(4000);expect(await page.getByRole('heading',{name:'Check-in not confirmed'}).isVisible()).toBe(true);expect(await page.getByText('Verified checks: 0',{exact:true}).isVisible()).toBe(true);expect(await page.getByRole('button',{name:'Retry check',exact:true}).isEnabled()).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}finally{await context.close()}},20000);
it.skipIf(!enabled)('preserves a genuine rejection from the admission server',async()=>{const{context,page}=await open({body:{result:'invalid',reason:'bad_code'}});try{await page.getByPlaceholder('Type code:',{exact:false}).fill(code);await page.getByRole('button',{name:'Check',exact:true}).click();await page.getByRole('heading',{name:'Invalid ticket',exact:true}).waitFor();expect(await page.getByText('Verified checks: 1',{exact:true}).isVisible()).toBe(true)}finally{await context.close()}},20000);
it.skipIf(!enabled)('requires an explicit retry after response loss and preserves an already-used denial',async()=>{
 const reply={network:true,body:{result:'used',ticket:{event:'Fixture event',eventDate:'2027-01-20 10:00',tier:'General',holder:'Fixture holder',position:1,ofCount:1},usedAt:'2027-01-20T07:00:00Z'}};
 const{context,page,count,sent}=await open(reply);try{
  await page.getByRole('textbox',{name:'Ticket code'}).fill(code);await page.getByRole('button',{name:'Check',exact:true}).click();await page.getByRole('heading',{name:'Check-in not confirmed'}).waitFor();expect(count()).toBe(1);
  reply.network=false;await page.getByRole('button',{name:'Retry check',exact:true}).click();await page.getByRole('heading',{name:'Already used',exact:true}).waitFor();expect(count()).toBe(2);expect(sent).toEqual(Array(2).fill({code,eventId:'tour-main',eventKind:'tour'}));expect(await page.getByRole('heading',{name:'Valid ticket',exact:true}).count()).toBe(0);
 }finally{await context.close()}
},20000);
it.skipIf(!enabled)('offers a retry for a failed access check without demanding another login',async()=>{const{context,page,setAccess}=await open({},503);try{await page.getByRole('button',{name:'Retry access check',exact:true}).waitFor();setAccess(200);await page.getByRole('button',{name:'Retry access check',exact:true}).click();await page.getByLabel('Event ID',{exact:true}).fill('tour-main');await page.getByText('Start checking tickets').click();await page.getByRole('button',{name:'Check',exact:true}).waitFor();expect(await page.getByRole('button',{name:'Check',exact:true}).isEnabled()).toBe(true)}finally{await context.close()}},20000);

it.skipIf(!enabled)('scopes a changed gate to the organiser event and distinguishes a different event',async()=>{
 const {context,page,sent}=await open({body:{result:'invalid',reason:'wrong_event'}});
 try{
  await page.getByText('Change event',{exact:false}).click();
  const input=page.getByLabel('Event ID',{exact:true});
  await input.fill(code);
  expect(await page.getByText('Start checking tickets').isEnabled()).toBe(false);
  expect(await page.getByLabel('Ticket code').count()).toBe(0);
  await input.fill('mkt-fixture');
  await page.getByText('Start checking tickets').click();
  await page.getByLabel('Ticket code').fill(code);
  await page.getByRole('button',{name:'Check',exact:true}).click();
  await page.getByRole('heading',{name:'Wrong event'}).waitFor();
  expect(sent).toEqual([{code,eventKind:'marketplace',eventId:'mkt-fixture'}]);
 }finally{await context.close()}
},20000);

it.skipIf(!enabled)('keeps the exception lane accessible in landscape and never retries on reconnect',async()=>{
 const {context,page,count}=await open();
 try{
  await page.setViewportSize({width:640,height:320});
  await page.getByLabel('Ticket code').fill(code);
  await page.getByRole('button',{name:'Check',exact:true}).click();
  const retry=page.getByRole('button',{name:'Retry check'});
  await retry.waitFor();
  await context.setOffline(true);
  await page.getByText('Offline. Keep this ticket aside',{exact:false}).waitFor();
  expect(await retry.isDisabled()).toBe(true);
  const heading=page.getByRole('heading',{name:'Check-in not confirmed'});
  await heading.scrollIntoViewIfNeeded();
  expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await context.setOffline(false);
  await page.waitForFunction(()=>navigator.onLine);
  await page.getByRole('button',{name:'Set aside and continue'}).click();
  expect(count()).toBe(1);
  expect(await page.getByText('Verified checks: 0').count()).toBe(1);
 }finally{await context.close()}
},20000);

it.skipIf(!enabled)('does not resubmit a stationary QR after setting it aside and accepts the next code',async()=>{
 const {context,page,count,sent}=await open({network:true},200,true);
 try{
  page.setDefaultTimeout(5000);
  const show=async(text:string)=>page.evaluate(async url=>{
   const image=new Image();image.src=url;await image.decode();
   const canvas=(window as Window & {fixtureCamera?:HTMLCanvasElement}).fixtureCamera!;
   canvas.getContext('2d')!.drawImage(image,0,0);
  },await QRCode.toDataURL(text,{width:480}));
  await show(code);
  await page.getByRole('button',{name:'Set aside and continue'}).click();
  await page.evaluate(async()=>{
   for(let i=0;i<12;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
  });
  expect(count()).toBe(1);
  const next='TKT-BBBBBBBBBB-BBBB';
  await show(next);
  await page.getByRole('heading',{name:'Check-in not confirmed'}).waitFor();
  expect(count()).toBe(2);
  expect(sent[1]).toMatchObject({code:next});
 }finally{await context.close()}
},20000);
