import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {homePrefix} from '../home-renderer-routing.mjs';

const origin='https://urbangangtour.co.ke',id=process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE,prefix=homePrefix(id);
assert(prefix);
const mf=new Miniflare(convertV4MiniflareOptions({
 name:'home-browser',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 modules:true,scriptPath:resolve('.open-next/home-output/home-renderer.js'),
 bindings:{UGT_HOME_RENDERER_RELEASE:id},
 assets:{directory:resolve('.open-next/home-assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},
 serviceBindings:{LIVE_CATALOGUE:async req=>Response.json(JSON.parse(await readFile(process.argv[2]+'-'+req.url.split('/').pop(),'utf8')))},
 outboundService:async()=>{throw Error('No external requests allowed')}
}));
const browser=await chromium.launch({executablePath:process.env.UGT_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{
 for(const width of [320,360,390,430,768,1366]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width<768,hasTouch:width<1000,serviceWorkers:'block',reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message.slice(0,160)));
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(req.headers().rsc||url.searchParams.has('_rsc'))errors.push('flight '+p);
   if(req.method()!=='GET'||url.origin!==origin)return route.abort();
   if(p==='/'||p.startsWith(prefix+'/')){
    const r=await mf.dispatchFetch(req.url());
    if(!r.ok)errors.push('HTTP '+r.status+' '+p);
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
   }
   if(req.resourceType()==='document')return route.fulfill({contentType:'text/html',body:'<h1>Destination</h1>'});
   if(p.startsWith('/api/'))return route.fulfill({status:503,json:{ok:false}});
   const file=p.replace(/^\/cdn-cgi\/image\/[^/]+/,'');
   if(!file.includes('..')&&/^\/(assets|events|merch|media-library|design-assets|uploads)\//.test(file)){
    try{return await route.fulfill({path:resolve(file.startsWith('/assets/')?'.':'public','.'+decodeURIComponent(file))})}catch{}
   }
   return route.abort();
  });
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.locator('[data-home-release]').waitFor({timeout:10000});
  await page.waitForTimeout(550);
  await page.locator('a.brand img').first().evaluate(img=>img.decode());
  if(process.env.HOME_SCREENSHOTS)await page.screenshot({path:'/tmp/hero-'+width+'.jpg'});
  const action=page.locator('nav[aria-label="Start here"] a').first();
  assert(await action.isVisible());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width);
  if(width<=430)assert.equal(await page.locator('[data-mobile-app-navigation] a[aria-current=page]').count(),1);
  const notice=page.locator('#home-privacy-slot [data-privacy-preferences]');
  await notice.waitFor({timeout:5000});
  assert(await notice.evaluate(el=>{
   const box=el.getBoundingClientRect();
   return getComputedStyle(el).position==='static'&&
    [...document.querySelectorAll('nav[aria-label="Start here"] a')].every(a=>a.getBoundingClientRect().bottom<=box.top)
    &&box.bottom<=document.querySelector('#home-search').getBoundingClientRect().top;
  }),'privacy notice must not cover hero links or search');
  const options=notice.getByRole('button',{name:/^(Accept|Reject)$/});
  assert.equal(await options.count(),2);
  for(const option of await options.all())assert((await option.boundingBox()).height>=44);
  assert.equal(await page.evaluate(()=>localStorage.getItem('ugt-consent')),null);
  await notice.getByRole('button',{name:'Reject',exact:true}).click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('ugt-consent')),'no');
  await page.getByRole('button',{name:'Cookie settings',exact:true}).click({timeout:6000});
  const manual=page.locator('[data-privacy-preferences]');
  assert.equal(await manual.evaluate(el=>getComputedStyle(el).position),'fixed');
  await manual.getByRole('button',{name:'Reject',exact:true}).click();
  await page.evaluate(()=>scrollTo(0,0));
  const href=await action.getAttribute('href');
  await action.focus();await page.keyboard.press('Enter');
  await page.waitForURL(origin+href,{timeout:6000});
  await page.goBack({waitUntil:'domcontentloaded'});
  const query=page.getByRole('searchbox',{name:'Search events, schools and merchandise'});
  await query.fill('campus shows');
  await query.press('Enter');
  await page.waitForURL(url=>url.pathname==='/search'&&url.searchParams.get('q')==='campus shows',{timeout:6000});
  await page.goBack({waitUntil:'domcontentloaded'});
  const filters=page.locator('nav[aria-label="Browse by type"] a');
  await filters.first().waitFor({timeout:6000});
  const destinations=await filters.evaluateAll(links=>links.map(link=>link.getAttribute('href')));
  assert(destinations.length>=1&&destinations.every(path=>/^\/(?!\/)/.test(path)));
  const choice=filters.last();
  if(width<768)await choice.tap();else await choice.click();
  await page.waitForURL(origin+destinations.at(-1),{timeout:6000});
  assert.deepEqual(errors,[]);
  console.log(width,'native',href);
  await page.close();
 }
}finally{await browser.close();await mf.dispose()}
