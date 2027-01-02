// Render the actual owner hub handler through isolated loopback, with only
// synthetic fixture authority. No browser request can reach live providers.
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handleSchoolDocuments} from '../school-documents/hub.mjs';
const owner='owner@example.invalid',current={version:2,email:owner,token:'fixture-only'};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1').pathname;
 const result=handleSchoolDocuments(new Request('https://urbangangtour.co.ke'+path,{method:req.method}),current,owner);
 if(!result){res.writeHead(404);res.end();return;}
 res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const address='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const proof=[];await mkdir('school-documents-hub-preview',{recursive:true});
try{
 for(const width of [200,320,360,390,768,1366]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{if(!route.request().url().startsWith(address+'/')){external.push('blocked');return route.abort()}return route.continue()});
  try{
   const response=await page.goto(address+'/admin/documents');
   assert.equal(response.status(),200);
   assert.equal(await page.locator('h1').innerText(),'Documents');
   assert.equal(await page.locator('.card').count(),4);
   const measurements=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth,buttons:[...document.querySelectorAll('a.action')].map(x=>({href:x.getAttribute('href'),height:x.getBoundingClientRect().height,width:x.getBoundingClientRect().width}))}));
   assert.ok(measurements.scroll<=width+1,JSON.stringify(measurements));
   assert.ok(measurements.buttons.every(x=>x.height>=44&&x.width>=44),JSON.stringify(measurements));
   assert.equal(await page.locator('a[href="/admin?tab=Documents"]').count(),1);
   assert.equal(await page.locator('a[href="/admin/document-vault"]').count(),1);
   assert.match(await page.locator('body').innerText(),/PREVIEW · Not issuing documents/);
   await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'A');
   assert.equal(errors.length,0);assert.equal(external.length,0);
   await page.screenshot({path:'school-documents-hub-preview/documents-'+width+'.png',fullPage:true});
   proof.push({width,...measurements,errors,external});
  }finally{await page.close()}
 }
 await writeFile('school-documents-hub-preview/proof.json',JSON.stringify(proof,null,2));
 console.log('PASS actual isolated hub GET and keyboard/44px/reflow in',proof.length,'widths');
}finally{await browser.close();await new Promise(r=>server.close(r))}
