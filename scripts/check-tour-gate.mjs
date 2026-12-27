// No real session or check-in. Only the built HTML, JS and logo may use GET.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,copyFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const origin='https://urbangangtour.co.ke';
const dir=mkdtempSync(join(tmpdir(),'gate-ui-'));
const browser=await chromium.launch(existsSync('/usr/bin/chromium')?{executablePath:'/usr/bin/chromium'}:{});
try{
 let worker;
 if(!process.env.LIVE){
  copyFileSync('scheduler.mjs',join(dir,'scheduler.mjs'));
  const module=join(dir,'tour-public.mjs');
  execFileSync(process.execPath,['scripts/build-gate-release.mjs',module]);
  worker=(await import(module)).tourPublic({});
 }
 for(const width of [320,390,768]){
  const page=await browser.newPage({viewport:{width,height:640},serviceWorkers:'block'});
  const calls=[],errors=[];
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{throw Error('No camera')}}}));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/api/admin/me')return route.fulfill({json:{ok:true,scope:'crew_admin',perms:width===768?[]:['gate_scanner']}});
   if(url.pathname==='/api/site-data/events')return route.fulfill({json:{ok:true,events:[
    {id:'tour-a',status:'published',name:'Fixture',eventDate:'2027-01-20'},
    {id:'tour-b',status:'cancelled',name:'Cancelled'}]}});
   if(url.pathname==='/api/tickets/verify'){
    calls.push(request.postDataJSON());
    return route.fulfill({json:{result:'invalid',reason:'wrong_event'}});
   }
   if(request.method()!=='GET')return route.abort();
   if(url.pathname==='/admin/gate'||url.pathname==='/admin/gate/scanner.js'){
    if(process.env.LIVE)return route.continue();
    const response=await worker.fetch(new Request(url));
    return route.fulfill({body:await response.text(),headers:Object.fromEntries(response.headers)});
   }
   return route.abort();
  });
  const res=await page.goto(origin+'/admin/gate');
  assert.match(res.headers()['cache-control'],/no-store/);
  if(width===768){
   await page.getByText(/isn't authorised/).waitFor();
   assert.equal(await page.locator('input').count(),0);
   assert.equal(calls.length,0);
  }else{
   const start=page.getByText('Start checking tickets');
   await page.getByRole('combobox').waitFor();
   assert.equal(await page.locator('option').count(),2);
   assert(await start.isDisabled());
   assert.equal(await page.locator('video').count(),0);
   await page.getByRole('combobox').selectOption('tour-a');
   await start.click();
   const code='TKT-AAAAAAAAAA-AAAA';
   await page.getByLabel('Ticket code').fill(code);
   await page.getByRole('button',{name:'Check',exact:true}).click();
   await page.getByRole('heading',{name:'Wrong event'}).waitFor();
   assert.deepEqual(calls,[{eventId:'tour-a',eventKind:'tour',code}]);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(width,'gate simulation passed');
 }
}finally{await browser.close();rmSync(dir,{recursive:true,force:true})}
