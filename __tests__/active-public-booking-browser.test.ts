import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {expect,it} from 'vitest';
import {browserExecutable,browserAvailable} from './helpers/browser-executable';

it.skipIf(!browserAvailable)('keeps the compact home booking link and booking choices accessible without submitting or storing personal details on phone, tablet and desktop',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {LanguageProvider} from './ui/i18n/LanguageProvider';
 import HomeHero from './app/_components/HomeHero';
 import {BookingForm} from './app/_components/BookingForm';
 const route=new URL(location.href).searchParams.get('view');
 createRoot(document.getElementById('app')).render(<LanguageProvider><main id="main-content" data-public-surface className="application-content">
 {route==='book'?<BookingForm/>:<HomeHero compact hasUpcoming={route==='upcoming'} featured={null} now={0} current={true}/>}
 </main></LanguageProvider>);
 `},bundle:true,external:['/assets/*','/media-library/*','/fonts/*'],write:false,outdir:'/tmp/ugt-active-public-booking-fixture',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','process.env':'{}'},plugins:[{name:'offline-next',setup(builder){
 builder.onResolve({filter:/^next\/(navigation|link)$/},args=>({path:args.path,namespace:'fixture'}));
 builder.onLoad({filter:/.*/,namespace:'fixture'},args=>args.path.endsWith('navigation')?{contents:'export const usePathname=()=>location.pathname;'}:{loader:'tsx',resolveDir:process.cwd(),contents:'import React from "react"; export default function Link({children,href,...props}){return <a href={href} {...props}>{children}</a>}'});
 }}]});
 const css=Array.from(readFileSync('app/layout.tsx','utf8').matchAll(/^import '\.\/([^']+\.css)';/gm),match=>readFileSync('app/'+match[1],'utf8'));
 const browser=await chromium.launch({executablePath:browserExecutable,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});const page=await context.newPage();page.setDefaultTimeout(5000);
  const writes:string[]=[];
  await context.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.pathname.startsWith('/api/'))writes.push(req.method()+' '+url.pathname);
   if(url.origin==='http://127.0.0.1'&&url.pathname==='/fixture')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><body><div id="app"></div></body></html>'});
   return route.abort();
  });
  async function open(view:string){
   await page.goto('http://127.0.0.1/fixture?view='+view);
   await page.addStyleTag({content:css.join('\n')});
   await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text});
   await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text});
  }
  async function fit(){
   expect(await page.evaluate(()=>({bodyOverflow:Math.max(0,document.body.scrollWidth-document.documentElement.clientWidth),documentOverflow:Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth)}))).toEqual({bodyOverflow:0,documentOverflow:0});
  }
  for(const width of [320,360,390,768,1366]){
   await page.setViewportSize({width,height:900});
   for(const [view,label,href] of [['upcoming','See upcoming events','/events'],['archive','Browse the gallery','/gallery']]){
    await open(view);
    const book=page.getByRole('link',{name:'Book the tour',exact:true});
    const prior=page.getByRole('link',{name:label,exact:true});
    await book.waitFor();expect(await book.getAttribute('href')).toBe('/book');
    expect(await prior.getAttribute('href')).toBe(href);
    await book.click({trial:true});await prior.click({trial:true});
    await fit();
   }
   await open('book');
   const choices=page.getByRole('navigation',{name:'Booking enquiry',exact:true});
   const booking=page.locator('.booking2-form');
   await choices.waitFor();
   expect(await choices.locator('..').getAttribute('open')).not.toBeNull();
   for(const label of ['Book the tour','Book the hosts','Event production','Brand activations','Sponsors and agencies']){
    const choice=choices.getByRole('link',{name:label});expect(await choice.isVisible()).toBe(true);await choice.click({trial:true});
   }
   await fit();
   await choices.getByRole('link',{name:'Book the hosts'}).click();
   expect(await booking.locator('select').first().inputValue()).toBe('Media');
   expect(await booking.locator('[name=name]').inputValue()).toBe('');
   expect(await booking.locator('[name=email]').inputValue()).toBe('');
   expect(await booking.locator('[name=privacyAccepted]').isChecked()).toBe(false);
   const state=await page.evaluate(()=>({localDraft:localStorage.getItem('ugt-booking-draft-v2'),localLegacy:localStorage.getItem('ugt-booking-draft'),session:JSON.parse(sessionStorage.getItem('ugt-booking-draft-v2')||'null'),attempt:sessionStorage.getItem('ugt-booking-attempt-v2')}));
   expect(state.localDraft).toBeNull();expect(state.localLegacy).toBeNull();expect(state.attempt).toBeNull();
   expect(state.session.draft).toMatchObject({type:'Media',name:'',email:'',phone:'',org:'',message:''});
   expect(state.session.draft).not.toHaveProperty('privacyAccepted');expect(state.session.draft).not.toHaveProperty('schoolContactConfirmed');
   expect(writes).toEqual([]);
   await fit();
   await page.evaluate(()=>{localStorage.clear();sessionStorage.clear()});
   console.info('PASS booking choices, both hero routes, overflow and no data/write at',width);
  }
  await context.close();
 }finally{await browser.close()}
},120000);
