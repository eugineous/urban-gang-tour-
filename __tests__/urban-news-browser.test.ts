import {beforeAll,afterAll,it,expect} from 'vitest';
import {chromium,type Browser,type Page} from 'playwright';
import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {build} from 'esbuild';
import {browserExecutable,browserAvailable} from './helpers/browser-executable';
import {discoveryMessages} from '@/ui/i18n/catalogues/urban-discovery';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {marketingMessages} from '@/ui/i18n/catalogues/marketing';
import {commerceMessages} from '@/ui/i18n/catalogues/commerce';
import {INTERFACE_LOCALES} from '@/lib/i18n/locale';
import {VIEWPORT_BOOTSTRAP} from '@/lib/client/viewport-bootstrap';
import {tourPublic} from '../tour-public.mjs';

const enabled=browserAvailable;
let browser:Browser,js='',css='';
const origin='http://ugt-public-browser-fixture.local';
const dockPaths=['/events','/gallery','/','/shop','/book'];
const primaryPaths=['/','/events','/gallery','/shop','/about','/book'];
const retiredPath=/^\/(?:news|urban-news|newsroom|gallery\/urban-news|jobs|careers|blog|for-you|news-preferences|editorial-policy|ownership)(?:[/?#]|$)|^\/(?:feed|news-sitemap)\.xml/;
const content=`import React from 'react';import{createRoot}from'react-dom/client';
import{AppShell}from'./app/_components/AppShell';import{CookieConsent}from'./app/_components/CookieConsent';
import{LanguageProvider}from'./ui/i18n/LanguageProvider';import HomeHero,{HomeDiscoveryFilters}from'./app/_components/HomeHero';
import{HomeEvents,HomeMerch}from'./ui/components/HomeDiscovery';
const mode=new URLSearchParams(location.search).get('state');
const home=location.pathname==='/',current=mode!=='outage',now=Date.parse('2026-10-22T12:00:00+03:00');
const events=mode==='current'?[{id:'fixture-event',slug:'fixture-event',kind:'ticketed',name:'Fictional campus event',status:'published',eventDate:'2026-10-23',sellable:false}]:[];
const products=mode==='current'?[{id:'fixture-tee',name:'Fictional tour tee',price:1000,image:'/assets/ugt-logo.png',category:'T-shirts',variants:[]}]:[];
createRoot(document.getElementById('app')).render(<LanguageProvider><AppShell>{home?<><HomeHero compact hasUpcoming={events.length>0} featured={null} now={now} current={current}/><div id="home-privacy-slot"/><HomeDiscoveryFilters chips={[{href:'/events',label:'All events'},{href:'/events?kind=school',label:'School tour'},{href:'/gallery',label:'Gallery'}]} queries={[]}/></>:<h1 id="retained-events-heading">Events</h1>}<HomeEvents events={events} now={now} current={current}/><HomeMerch products={products} current={current}/></AppShell><CookieConsent/></LanguageProvider>);`;
beforeAll(async()=>{
 if(!enabled)return;
 const result=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:content},bundle:true,write:false,external:['/assets/*','/media-library/*','/uploads/*'],outdir:'/tmp/ugt-public-browser',jsx:'automatic',define:{'process.env':'{}','process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE':'"fixture"'},plugins:[{name:'fixture-navigation',setup(builder){builder.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({resolveDir:process.cwd(),contents:"export const useRouter=()=>({refresh:()=>{}});export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(location.search);"}));}}]});
 js=result.outputFiles.find(file=>file.path.endsWith('.js'))!.text;css=result.outputFiles.find(file=>file.path.endsWith('.css'))!.text;
 css=[...readFileSync('app/layout.tsx','utf8').matchAll(/import '\.\/([^']+\.css)'/g)].map(match=>readFileSync('app/'+match[1],'utf8')).join('\n')+'\n'+css;
 browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']});
},60000);
afterAll(async()=>{await browser?.close()});

async function attachFixture(page:Page){
 const apiRequests:string[]=[];
 let upstreamRetired=0;
 const retired=tourPublic({fetch:async()=>{upstreamRetired++;return new Response('Legacy upstream')}},null);
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  if(retiredPath.test(url.pathname)){
   const response=await retired.fetch(new Request(url.href),{},{});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(url.pathname.startsWith('/api/')){apiRequests.push(url.pathname);return route.fulfill({json:{campaigns:[],events:[],validForMs:1000,serverTime:Date.now()}})}
  if(url.pathname==='/app.js')return route.fulfill({contentType:'text/javascript',body:js});
  if(route.request().resourceType()==='document')return route.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width,initial-scale=1"><script>${VIEWPORT_BOOTSTRAP}</script><style>${css}</style><div id="app"></div><script src="/app.js"></script>`});
  const file=resolve('public','.'+url.pathname);
  if(!file.startsWith(resolve('public')+'/'))return route.abort();
  try{return route.fulfill({body:await readFile(file),contentType:({'.mp4':'video/mp4','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'} as Record<string,string>)[extname(file)]||'application/octet-stream'})}catch{return route.abort()}
 });
 return {apiRequests,retiredUpstream:()=>upstreamRetired};
}
async function ready(page:Page){await page.locator('#home-front-title').waitFor();await page.evaluate(()=>document.fonts.ready)}
async function noRetiredLinks(page:Page){
 const links=await page.locator('a[href]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')||''));
 expect(links.filter(href=>retiredPath.test(href))).toEqual([]);
 expect(await page.locator('[data-news-story], [data-headline-current], select[name="category"], select[name="country"]').count()).toBe(0);
}
async function dockChecks(page:Page){
 const dock=page.locator('[data-mobile-app-navigation]');
 expect(await dock.locator('a').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href')))).toEqual(dockPaths);
 expect(await dock.locator('a[aria-current="page"]').getAttribute('href')).toBe('/');
 for(const link of await dock.locator('a').all()){
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect((await link.boundingBox())!.width).toBeGreaterThanOrEqual(44);
 }
 expect(await dock.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
}

it.skipIf(!enabled).each([320,360,390,430,768,1440])('keeps retirement, genuine homepage current/empty/outage states and retained navigation usable at %ipx',async width=>{
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const fixture=await attachFixture(page);
 try{
  for(const path of ['/news','/news/fixture']){const response=await page.goto(origin+path);expect(response?.status()).toBe(410);expect(response?.headers()['x-robots-tag']).toBe('noindex');expect(response?.headers()['cache-control']).toContain('no-store');expect(await page.locator('h1').textContent()).toContain('closed');expect(await page.locator('a[href="/events"]').count()).toBe(1);expect(await page.locator('a[href="/gallery"]').count()).toBe(1)}
  expect(fixture.retiredUpstream()).toBe(0);
  for(const state of ['current','empty','outage']){
   await page.goto(origin+'/?state='+state);await ready(page);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   await noRetiredLinks(page);
   const form=page.getByRole('search',{name:'Search the site'});const search=form.locator('input[name="q"]');
   expect(await form.getAttribute('action')).toBe('/search');expect(await form.getAttribute('method')).toBe('get');
   await search.fill('school tour');expect(await search.inputValue()).toBe('school tour');await search.focus();expect(await search.evaluate(el=>document.activeElement===el)).toBe(true);
   expect(await page.locator('nav[aria-label="Browse by type"] a[href="/events?kind=school"]').count()).toBe(1);
   expect(await page.locator('main video').count()).toBeGreaterThan(0);
   expect(await page.locator('[data-home-event]').count()).toBe(state==='current'?1:0);
   expect(await page.locator('[data-home-product]').count()).toBe(state==='current'?1:0);
   if(state==='current'){expect(await page.locator('[data-home-event="fixture-event"]').textContent()).toContain('Fictional campus event');expect(await page.locator('[data-home-product="fixture-tee"]').textContent()).toContain('Fictional tour tee')}
   else{expect(await page.locator('#home-events').textContent()).toContain(marketingMessages.en[state==='outage'?'home.events.unavailable':'home.events.exploreSummary']);if(state==='outage'){expect(await page.locator('#home-shop [role="status"]').textContent()).toContain(commerceMessages.en['catalogue.loadFailed']);expect(await page.locator('[data-home-design]').count()).toBe(0)}else expect(await page.locator('[data-home-design]').count()).toBeGreaterThan(0)}
   if(width<768){expect(await page.locator('.mobile-search').getAttribute('href')).toBe('/search');expect(await page.locator('.mobile-search').isVisible()).toBe(false);expect((await form.getByRole('button').boundingBox())!.height).toBeGreaterThanOrEqual(44);await dockChecks(page)}
   if(width>=1024)expect(await page.locator('.desktop-nav a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')))).toEqual(primaryPaths);
   if(state==='current')await page.screenshot({path:'/tmp/ugt-public-'+width+'.png',fullPage:true});
  }
  expect(fixture.apiRequests.filter(path=>/^\/api\/site-data\/(?:news-|posts|breaking)/.test(path))).toEqual([]);
  expect(errors).toEqual([]);
 }finally{await page.close()}
},90000);

it.skipIf(!enabled)('keeps the actual retained header and dock usable in all six languages on a 320px phone',async()=>{
 const page=await browser.newPage({viewport:{width:320,height:900},reducedMotion:'reduce'});
 await attachFixture(page);
 try{
  await page.goto(origin+'/?state=empty');await ready(page);
  for(const locale of INTERFACE_LOCALES){
   await page.evaluate(locale=>{localStorage.setItem('ugt-interface-language-v1',locale);dispatchEvent(new StorageEvent('storage',{key:'ugt-interface-language-v1'}))},locale);
   await page.waitForFunction(locale=>document.documentElement.lang===(locale==='en'?'en-KE':locale),locale);
   await dockChecks(page);
   const dock=page.locator('[data-mobile-app-navigation]');
   expect(await dock.locator('a').allTextContents()).toEqual(['nav.dockEvents','nav.gallery','nav.home','nav.shop','nav.contact'].map(key=>shellMessages[locale][key as keyof typeof shellMessages.en]));
   expect(await page.locator('.mobile-search').getAttribute('aria-label')).toBe(discoveryMessages[locale].search);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   const box=await page.getByRole('search',{name:'Search the site'}).getByRole('button').boundingBox();expect(box!.height).toBeGreaterThanOrEqual(44);expect(box!.x+box!.width).toBeLessThanOrEqual(320);
   await page.locator('.menu-toggle').click();expect(await page.locator('#site-menu').evaluate(el=>(el as HTMLDialogElement).open)).toBe(true);
   for(const href of primaryPaths)expect(await page.locator('#site-menu .studio-menu a[href="'+href+'"]').isVisible()).toBe(true);
   if(!await page.locator('.studio-more').evaluate(node=>(node as HTMLDetailsElement).open))await page.locator('.studio-more summary').click();const drawerSearch=page.locator('.studio-more a[href="/search"]');expect(await drawerSearch.isVisible()).toBe(true);expect(await drawerSearch.textContent()).toBe(discoveryMessages[locale].search);expect(await page.locator('.studio-more a[href="/my-tickets"]').isVisible()).toBe(true);
   await noRetiredLinks(page); await page.keyboard.press('Escape');expect(await page.locator('.menu-toggle').evaluate(el=>document.activeElement===el)).toBe(true);
  }
  // The home intentionally hides its duplicate search icon; ordinary retained routes keep it in the header.
  await page.goto(origin+'/events?state=empty');await page.locator('#retained-events-heading').waitFor();
  for(const locale of INTERFACE_LOCALES){
   await page.evaluate(locale=>{localStorage.setItem('ugt-interface-language-v1',locale);dispatchEvent(new StorageEvent('storage',{key:'ugt-interface-language-v1'}))},locale);
   await page.waitForFunction(locale=>document.documentElement.lang===(locale==='en'?'en-KE':locale),locale);
   const search=page.locator('.site-header .mobile-search');expect(await search.isVisible()).toBe(true);expect(await search.getAttribute('aria-label')).toBe(discoveryMessages[locale].search);const bounds=await search.boundingBox();expect(bounds!.height).toBeGreaterThanOrEqual(44);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(320);
   await page.locator('.menu-toggle').click();expect(await page.locator('#site-menu').evaluate(el=>(el as HTMLDialogElement).open)).toBe(true);
   for(const href of [...primaryPaths,'/my-tickets','/orders/track','/account'])expect(await page.locator('#site-menu a[href="'+href+'"]').isVisible()).toBe(true);
   await noRetiredLinks(page);await page.keyboard.press('Escape');expect(await page.locator('.menu-toggle').evaluate(el=>document.activeElement===el)).toBe(true);
  }
 }finally{await page.close()}
},90000);

it.skipIf(!enabled)('keeps retained controls within Android’s real wide-layout phone viewport without forced consent',async()=>{
 const context=await browser.newContext({viewport:{width:980,height:1800},screen:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage();
 await attachFixture(page);
 try{
  await page.goto(origin+'/?state=empty');await ready(page);
  expect(await page.evaluate(()=>innerWidth)).toBeLessThanOrEqual(981);
  const nav=await page.locator('[data-mobile-app-navigation]').boundingBox();expect(nav!.y+nav!.height).toBeLessThanOrEqual(1801);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(981);
  await page.locator('[data-privacy-preferences]').waitFor();await noRetiredLinks(page);
  await page.locator('[data-mobile-app-navigation] a[href="/events"]').click({timeout:3000});await page.waitForURL('**/events');
  expect(await page.evaluate(()=>localStorage.getItem('ugt-consent'))).toBeNull();
 }finally{await context.close()}
},30000);
