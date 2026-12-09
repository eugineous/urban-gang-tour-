import {beforeAll,afterAll,it,expect} from 'vitest';
import {chromium,type Browser} from 'playwright';
import {existsSync,readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {discoveryMessages} from '@/ui/i18n/catalogues/urban-discovery';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {INTERFACE_LOCALES} from '@/lib/i18n/locale';
const enabled=existsSync('/usr/bin/chromium');let browser:Browser,js='',css='';
beforeAll(async()=>{if(!enabled)return;
 const result=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import React from'react';import{createRoot}from'react-dom/client';import{UrbanNewsHome,UrbanNewsIndex,NewsSourcePanel}from'./app/_components/UrbanNews';import{AppShell}from'./app/_components/AppShell';import{CookieConsent}from'./app/_components/CookieConsent';import{LanguageProvider}from'./ui/i18n/LanguageProvider';const posts=Array.from({length:5},(_,i)=>({slug:'fixture-'+i,headline:'Fictional studio shares a community arts programme '+i,datePublished:'2026-11-17T12:00:00Z',section:'music',newsCountry:'KE',newsVerification:'attributed',image:'',description:'A fictional isolated local fixture for checking readable news cards.'}));const mode=new URLSearchParams(location.search).get('state');createRoot(document.getElementById('app')).render(<LanguageProvider><AppShell newsMode><UrbanNewsHome posts={mode==='empty'||mode==='outage'?[]:posts} newsCurrent={mode!=='outage'} events={[]} eventsCurrent={true} products={[]} productsCurrent={true} now={1794916800000}/><UrbanNewsIndex posts={mode==='empty'||mode==='outage'?[]:posts} query={{q:'',category:'music',country:'KE',page:1}} pageCount={2} current={mode!=='outage'} countries={['KE','UG']}/><NewsSourcePanel sources={[{id:'fixture',url:'https://example.test/fixture',title:'Fictional release',publisher:'Fixture Studio',publishedAt:null}]} verification="attributed" correction="Corrected the fictional programme title." disclosure="AI assisted this fixture draft; an editor reviewed it." published="2026-11-17T12:00:00Z" modified="2026-11-17T13:00:00Z"/></AppShell><CookieConsent/></LanguageProvider>);`},bundle:true,write:false,outdir:'/tmp/urban-news-browser',jsx:'automatic',define:{'process.env':'{}','process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture-navigation',setup(builder){builder.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({resolveDir:process.cwd(),contents:"export const useRouter=()=>({refresh:()=>{}});export const usePathname=()=>'/news';export const useSearchParams=()=>new URLSearchParams(location.search);"}));}}]});
 js=result.outputFiles.find(file=>file.path.endsWith('.js'))!.text;css=result.outputFiles.find(file=>file.path.endsWith('.css'))!.text;
 css=[...readFileSync('app/layout.tsx','utf8').matchAll(/import '\.\/([^']+\.css)'/g)].map(match=>readFileSync('app/'+match[1],'utf8')).join('\n')+'\n'+css;
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
},60000);
afterAll(async()=>{await browser?.close()});
it.skipIf(!enabled).each([320,360,390,430,768,1440])('keeps public news states, filters and five real destinations usable at %ipx',async width=>{
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>new URL(route.request().url()).pathname.startsWith('/api/')?route.fulfill({json:{campaigns:[],events:[],validForMs:1000,serverTime:Date.now()}}):new URL(route.request().url()).pathname==='/app.js'?route.fulfill({contentType:'text/javascript',body:js}):route.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="app"></div><script src="/app.js"></script>`}));
 try{for(const state of ['current','empty','outage']){await page.goto('http://urban-news-fixture.local/?state='+state);await page.waitForFunction(()=>document.querySelector('h1'),{},{timeout:5000}).catch(()=>{throw Error('Fixture render failed: '+errors.join('; '))});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const select=page.locator('select[name="category"]').first();expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44);await select.selectOption('screen');expect(await select.inputValue()).toBe('screen');
 if(state==='current'){
   const headlines=page.getByRole('navigation',{name:'Headlines'}).first();
   await headlines.getByRole('button',{name:'Previous headline'}).click();
   const story=headlines.getByRole('link');
   await story.focus();
   expect(await story.getAttribute('href')).toBe('/news/fixture-4');
   expect((await story.boundingBox())!.height).toBeGreaterThanOrEqual(44);
   expect(await story.evaluate(el=>document.activeElement===el&&getComputedStyle(el).animationName==='none')).toBe(true);
   if(width===390){
     await page.locator('input[name="q"]').first().focus();
     await page.mouse.move(5,5);
     await page.emulateMedia({reducedMotion:'no-preference'});
     await page.waitForFunction(()=>document.querySelector('li[data-headline-current] a')?.getAttribute('href')!=='/news/fixture-4');
     const holder=headlines.getByRole('button',{name:'Hold current headline'});
     await holder.click();
     const fixed=await headlines.getByRole('link').getAttribute('href');
     await page.locator('input[name="q"]').first().focus();
     await page.mouse.move(5,5);
     await page.waitForTimeout(1150);
     expect(await headlines.getByRole('link').getAttribute('href')).toBe(fixed);
     await page.emulateMedia({reducedMotion:'reduce'});
   }
   await page.screenshot({path:'/tmp/urban-news-'+width+'.png',fullPage:true});expect(await page.locator('[data-news-story]').count()).toBe(10);expect(await page.locator('main video').count()).toBeGreaterThan(0);expect(await page.locator('main a[href="/author/eugine-micah"] img').count()).toBeGreaterThan(0);await page.locator('input[name="q"]').first().focus();expect(await page.locator('input[name="q"]').first().evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe('none');}
 else{expect(await page.locator('[data-news-story]').count()).toBe(0);expect(await page.getByRole('status').first().textContent()).toContain(state==='outage'?'temporarily unavailable':'published yet');}
 if(width<768){expect(await page.locator('.mobile-search').getAttribute('href')).toBe('/search');expect((await page.locator('.mobile-search').boundingBox())!.height).toBeGreaterThanOrEqual(44);const dock=page.locator('[data-mobile-app-navigation]');expect(await dock.locator('a').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href')))).toEqual(['/news','/events','/','/shop','/my-tickets']);for(const link of await dock.locator('a').all())expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);expect(await dock.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');}
 }
 }finally{await page.close()}
},60000);

it.skipIf(!enabled)('keeps the actual header and dock usable in all six languages on a320px phone',async()=>{
 const page=await browser.newPage({viewport:{width:320,height:900},reducedMotion:'reduce'});
 await page.route('**/*',route=>new URL(route.request().url()).pathname.startsWith('/api/')?route.fulfill({json:{campaigns:[],events:[],validForMs:1000,serverTime:Date.now()}}):new URL(route.request().url()).pathname==='/app.js'?route.fulfill({contentType:'text/javascript',body:js}):route.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="app"></div><script src="/app.js"></script>`}));
 try{await page.goto('http://urban-news-fixture.local/?state=empty');for(const locale of INTERFACE_LOCALES){await page.evaluate(locale=>{localStorage.setItem('ugt-interface-language-v1',locale);dispatchEvent(new StorageEvent('storage',{key:'ugt-interface-language-v1'}))},locale);await page.waitForFunction(locale=>document.documentElement.lang===(locale==='en'?'en-KE':locale),locale);const dock=page.locator('[data-mobile-app-navigation]');expect(await dock.locator('a').first().textContent()).toContain(shellMessages[locale]['nav.dockNews']);expect(await page.locator('.mobile-search').getAttribute('aria-label')).toBe(discoveryMessages[locale].search);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);const ticket=await page.locator('.mobile-search').boundingBox();expect(ticket!.x+ticket!.width).toBeLessThanOrEqual(320);await page.locator('.menu-toggle').click();expect(await page.locator('#site-menu').evaluate(el=>(el as HTMLDialogElement).open)).toBe(true);await page.keyboard.press('Escape');expect(await page.locator('.menu-toggle').evaluate(el=>document.activeElement===el)).toBe(true);}}finally{await page.close()}
},60000);
import {VIEWPORT_BOOTSTRAP} from '@/lib/client/viewport-bootstrap';
it.skipIf(!enabled)('keeps news controls within Android’s real wide-layout phone viewport',async()=>{
 const context=await browser.newContext({viewport:{width:980,height:1800},screen:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),page=await context.newPage();
 await page.route('**/*',route=>new URL(route.request().url()).pathname.startsWith('/api/')?route.fulfill({json:{campaigns:[],events:[],validForMs:1000,serverTime:Date.now()}}):new URL(route.request().url()).pathname==='/app.js'?route.fulfill({contentType:'text/javascript',body:js}):route.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width,initial-scale=1"><script>${VIEWPORT_BOOTSTRAP}</script><style>${css}</style><div id="app"></div><script src="/app.js"></script>`}));
 try{await page.goto('http://urban-news-fixture.local/?state=empty');await page.locator('h1').first().waitFor();expect(await page.evaluate(()=>innerWidth)).toBeLessThanOrEqual(981);const nav=await page.locator('[data-mobile-app-navigation]').boundingBox();expect(nav!.y+nav!.height).toBeLessThanOrEqual(1801);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(981);await page.locator('[data-privacy-preferences]').waitFor();await page.locator('[data-mobile-app-navigation] a[href="/news"]').click({timeout:3000});await page.waitForURL('**/news');expect(await page.evaluate(()=>localStorage.getItem('ugt-consent'))).toBeNull()}finally{await context.close()}
},30000);
