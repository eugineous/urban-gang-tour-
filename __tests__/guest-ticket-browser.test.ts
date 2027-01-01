import {browserExecutable,browserAvailable} from './helpers/browser-executable';
import {afterAll,beforeAll,expect,it} from 'vitest';
import {build} from 'esbuild';
import {chromium,type Browser} from 'playwright';
import {existsSync,readFileSync} from 'node:fs';
import {VIEWPORT_BOOTSTRAP} from '@/lib/client/viewport-bootstrap';
const enabled=browserAvailable;let browser:Browser,script:string,css:string;
const globalCss=['globals','design','modern','refinements','interaction-foundations','premium-implementation','navigation'].map(file=>readFileSync('app/'+file+'.css','utf8')).join('\n');
beforeAll(async()=>{if(!enabled)return;const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {LanguageProvider} from './ui/i18n/LanguageProvider';import LanguageChooser from './app/_components/LanguageChooser';import GuestTicketAccess from './app/my-tickets/GuestTicketAccess';import OrderLookup from './app/orders/track/OrderLookup';createRoot(document.getElementById('app')).render(<LanguageProvider><LanguageChooser path="/my-tickets"/>{location.pathname==='/orders/track'?<OrderLookup/>:<GuestTicketAccess/>}</LanguageProvider>);`},bundle:true,write:false,outfile:'/tmp/ugt-guest-ticket-test.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(builder){builder.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const usePathname=()=>"/my-tickets";'}))}}]});script=bundle.outputFiles.find(file=>file.path.endsWith('.js'))!.text;css=bundle.outputFiles.find(file=>file.path.endsWith('.css'))!.text;browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']})},30000);
afterAll(async()=>{await browser?.close()});
async function open(width=390,wide=false){const context=await browser.newContext({viewport:{width,height:wide?2122:844},...(wide?{screen:{width:393,height:851},hasTouch:true}:{}),reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage(),requests:string[]=[];
 await context.route('**/*',route=>{const request=route.request(),url=new URL(request.url());requests.push(request.method()+' '+url.pathname);if(url.origin!=='http://127.0.0.1'||request.method()!=='GET')return route.abort();if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:script});if(url.pathname==='/fixture.css')return route.fulfill({contentType:'text/css',body:css});if(url.pathname==='/my-tickets'||url.pathname==='/orders/track')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+globalCss+'</style><link rel="stylesheet" href="/fixture.css"><main class="application-content" data-public-surface="public"><div id="app"></div></main><script src="/fixture.js"></script>'});if(url.pathname.startsWith('/tickets/'))return route.fulfill({contentType:'text/html',body:'<h1>Existing entitlement route</h1>'});if(url.pathname.startsWith('/fonts/')&&existsSync('public'+url.pathname))return route.fulfill({body:readFileSync('public'+url.pathname)});return route.abort()});
 await page.goto('http://127.0.0.1/my-tickets');await page.getByRole('button',{name:'Open tickets',exact:true}).waitFor();return{context,page,requests};}
it.skipIf(!enabled).each([320,390,1440])('keeps guest access readable, above the phone dock and inside the viewport (%s)',async width=>{const{context,page,requests}=await open(width);try{const button=await page.getByRole('button',{name:'Open tickets',exact:true}).boundingBox();expect(button!.height).toBeGreaterThanOrEqual(44);expect(button!.y+button!.height).toBeLessThan(760);expect(await page.locator('#guest-ticket-reference').evaluate(node=>parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);expect(requests.some(request=>request.startsWith('POST '))).toBe(false)}finally{await context.close()}},20000);
it.skipIf(!enabled)('stacks guest access above the account card in the Android wide-viewport fallback',async()=>{const{context,page}=await open(980,true);try{await page.evaluate(script=>{const node=document.createElement('script');node.textContent=script;document.head.append(node)},VIEWPORT_BOOTSTRAP);const boxes=await page.locator('[data-guest-ticket-access]>div').evaluate(node=>[...node.children].map(child=>{const r=child.getBoundingClientRect();return{top:r.top,bottom:r.bottom}}));expect(boxes[1].top).toBeGreaterThan(boxes[0].bottom);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}finally{await context.close()}},20000);
it.skipIf(!enabled)('rejects an external link, focuses the field and leaves the open control stationary',async()=>{const{context,page}=await open();try{const input=page.getByLabel('Ticket link or order reference');await input.fill('https://evil.invalid/t/TKT-ABC');const before=await page.getByRole('button',{name:'Open tickets',exact:true}).boundingBox();await input.press('Enter');await page.getByRole('alert').waitFor();expect(await input.getAttribute('aria-invalid')).toBe('true');expect(await input.evaluate(node=>node===document.activeElement)).toBe(true);expect(new URL(page.url()).pathname).toBe('/my-tickets');const after=await page.getByRole('button',{name:'Open tickets',exact:true}).boundingBox();expect(Math.abs(before!.y-after!.y)).toBeLessThan(1)}finally{await context.close()}},20000);
it.skipIf(!enabled)('opens the existing order entitlement URL on Enter without authentication, query data or persistent reference storage',async()=>{const{context,page,requests}=await open();try{const id='ORD-A1B2C3D4E5F60718293A4B5C6D7E8F90';await page.getByLabel('Ticket link or order reference').fill(id);expect(await page.evaluate(value=>Object.values(localStorage).some(item=>item.includes(value)),id)).toBe(false);await page.getByLabel('Ticket link or order reference').press('Enter');await page.waitForURL('http://127.0.0.1/tickets/'+id);expect(new URL(page.url()).search).toBe('');expect(requests.some(request=>request.includes('/api/auth'))).toBe(false)}finally{await context.close()}},20000);

it.skipIf(!enabled)('changes recovery actions and an active validation error in all six languages',async()=>{
 const {formatMessage}=await import('@/lib/i18n/messages');
 const {INTERFACE_LOCALES}=await import('@/lib/i18n/locale');
 const {ticketAccessMessages}=await import('@/ui/i18n/catalogues/ticket-access');
 const {shellMessages}=await import('@/ui/i18n/catalogues/shell');
 const {context,page,requests}=await open(320);
 try{
  const input=page.locator('#guest-ticket-reference');
  await input.fill('invalid');
  await input.press('Enter');
  for(const locale of INTERFACE_LOCALES){
   await page.getByRole('combobox').selectOption(locale);
   await page.getByRole('heading',{name:formatMessage(shellMessages,locale,'nav.findTicket').text,exact:true}).waitFor();
   expect(await page.getByRole('alert').innerText()).toBe(formatMessage(ticketAccessMessages,locale,'invalid').text);
   expect(await page.getByRole('link',{name:formatMessage(ticketAccessMessages,locale,'gate').text,exact:true}).getAttribute('href')).toBe('/support#gate');
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),locale).toBe(true);
  }
  expect(requests.some(request=>request.startsWith('POST '))).toBe(false);
 }finally{await context.close()}
},20000);

it.skipIf(!enabled)('requests a copy privately on mobile and keeps input for retry without asserting delivery',async()=>{
 const {context,page}=await open(320);
 try{
  const calls:unknown[]=[];
  await page.route('**/api/tickets/resend',route=>{
   const req=route.request();
   calls.push([req.method(),new URL(req.url()).search,req.headers().referer,req.postDataJSON()]);
   return calls.length===1?route.fulfill({status:503,json:{error:'unavailable'}}):route.fulfill({json:{ok:true}});
  });
  await page.getByText('Request a receipt by email',{exact:true}).click();
  await page.getByLabel('Order reference',{exact:true}).fill('ord-test1234');
  const contact=page.getByLabel('Email or Kenyan phone used at checkout');
  await contact.fill('buyer@example.test');
  const send=page.getByRole('button',{name:'Request a copy'});
  await send.click();
  await page.getByText('Request unconfirmed.',{exact:false}).waitFor();
  expect(await contact.inputValue()).toBe('buyer@example.test');
  await send.click();
  await page.getByText('If the details match',{exact:false}).waitFor();
  expect(await contact.inputValue()).toBe('');
  expect(calls).toEqual(Array(2).fill(['POST','',undefined,{orderId:'ORD-TEST1234',contact:'buyer@example.test'}]));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }finally{await context.close()}
},15000);

it.skipIf(!enabled)('lets guests track an order without copying the typed reference into browser history',async()=>{
 const {context,page}=await open(320);
 try{
  await page.route('**/api/orders/tracking?*',route=>{
   const id=new URL(route.request().url()).searchParams.get('id');
   return id==='ORD-TEST1234'?route.fulfill({status:401,json:{error:'sign_in_required'}}):route.fulfill({json:{paymentStatus:'paid',fulfillment:{status:'in_production'},history:[]}});
  });
  await page.goto('http://127.0.0.1/orders/track');
  const input=page.locator('#tracking-reference');
  await input.fill('ord-test1234');await input.press('Enter');
  await page.getByText('For older orders',{exact:false}).waitFor();
  await input.fill('ORD-ABC123456789012345678901234');await input.press('Enter');
  await page.getByText('In production',{exact:true}).waitFor();
  expect(page.url()).toBe('http://127.0.0.1/orders/track');
  await input.clear();
  expect(await page.getByText('In production',{exact:true}).count()).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }finally{await context.close()}
},15000);
