import {browserExecutable,browserAvailable} from './helpers/browser-executable';
import {it,expect} from 'vitest';
import {build} from 'esbuild';
import {chromium} from 'playwright';

it.skipIf(!browserAvailable)('bounds the phone photo grid, retries outages and rechecks earlier photos',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {LanguageProvider} from './ui/i18n/LanguageProvider';
  import TourPhotoStream from './app/_components/TourPhotoStream';
  createRoot(document.getElementById('app')).render(<LanguageProvider><TourPhotoStream first={null}/></LanguageProvider>);
 `},bundle:true,write:false,outfile:'gallery.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','process.env':'{}'}});
 const browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
  page.setDefaultTimeout(3500);
  let fail=true,withdrawn=false;
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<div id="app"></div>'});
   if(url.pathname==='/fixture-photo.svg')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'});
   if(url.pathname!=='/api/site-data/gallery')return route.abort();
   if(fail){fail=false;return route.fulfill({status:503,json:{ok:false}})}
   const after=Number(url.searchParams.get('after')?.split(':')[1]||0);
   const photos=Array.from({length:40},(_,i)=>i+1+after).filter(i=>!withdrawn||i!==1)
    .map(i=>({id:String(i),url:'/fixture-photo.svg',caption:'Photo '+i,category:'',altText:'Fixture '+i}));
   return route.fulfill({json:{ok:true,verified:true,photos,next:'0:'+(after+40)}});
  });
  await page.goto('http://127.0.0.1/');
  await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text+'.ugt-photo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.ugt-photo-grid img{display:block;height:60px}'});
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text});
  const retry=page.getByRole('button',{name:'Retry'});
  await retry.click();
  await page.getByText('Photos could not load.').waitFor();
  await retry.click();
  const images=page.locator('.ugt-photo-grid img');
  const more=page.getByRole('button',{name:'Show more photos'});
  for(const count of [40,80,120]){
   await expect.poll(()=>images.count()).toBe(count);
   await more.scrollIntoViewIfNeeded();
  }
  fail=true;
  await more.click();
  await retry.waitFor();
  expect(await images.count()).toBe(120);
  await retry.click();
  await page.getByText('Photo 121',{exact:true}).waitFor();
  expect(await images.count()).toBe(40);
  withdrawn=true;
  await page.getByRole('button',{name:'Previous photos'}).click();
  await page.getByText('Photo 2',{exact:true}).waitFor();
  expect(await page.getByText('Photo 1',{exact:true}).count()).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await browser.close()}
},25000);
