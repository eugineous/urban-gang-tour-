// Actual isolated owner-only Studio document via loopback: no providers,
// credentials, database, real pupils or issued documents.
import {createServer} from 'node:http';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {handleSchoolDocuments} from '../school-documents/hub.mjs';
const owner='owner@example.invalid',current={version:2,email:owner,token:'fixture-only'};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 const result=handleSchoolDocuments(new Request('https://urbangangtour.co.ke'+url.pathname+url.search,{method:req.method}),current,owner);
 if(!result){res.writeHead(404);res.end();return;}
 res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const address='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const proof=[];await mkdir('school-documents-hub-preview',{recursive:true});
const screenshots='school-documents-hub-preview';
try{
 for(const width of [200,320,360,390,768,1366]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',acceptDownloads:true});
  const errors=[],external=[],mutations=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|Refused to|violates/i.test(m.text()))errors.push(m.text())});
  await page.route('**/*',route=>{if(!route.request().url().startsWith(address+'/')){external.push('blocked');return route.abort()}if(!['GET','HEAD'].includes(route.request().method())){mutations.push('blocked');return route.abort()}return route.continue()});
  try{
   const response=await page.goto(address+'/admin/documents');assert.equal(response.status(),200);
   assert.equal(await page.locator('h1').innerText(),'Documents');
   const studio=page.locator('#documents-studio'),paper=studio.locator('#studio-paper'),picker=studio.locator('#studio-template');
   assert.match(await studio.innerText(),/1\. Choose and edit a template/);
   assert.equal(await picker.locator('option').count(),7);
   assert.match(await paper.innerText(),/Not valid/i);
   assert.match(await paper.innerText(),/Dear School Administrator/,'nonce script must load template copy');
   assert.equal(await page.getByRole('button',{name:'Save draft'}).isDisabled(),true);
   assert.equal(await page.locator('a[href="/admin?tab=Documents"]').count(),1);
   assert.equal(await page.locator('a[href="/admin/document-vault"]').count(),1);
   assert.match(await page.locator('body').innerText(),/PREVIEW · Not issuing documents/);
   await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'A');
   const measure=async()=>{
    const m=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth,controls:[...document.querySelectorAll('a.action,.studio-actions button,.studio-field,.studio-select')].filter(x=>x.getBoundingClientRect().width>0&&x.getBoundingClientRect().height>0).map(x=>({name:x.id||x.getAttribute('href')||x.textContent,height:x.getBoundingClientRect().height,width:x.getBoundingClientRect().width}))}));
    assert.ok(m.scroll<=width+1,JSON.stringify(m));assert.ok(m.controls.every(x=>x.height>=44&&x.width>=44),JSON.stringify(m));return m;
   };
   await measure();
   await picker.selectOption('parent');assert.match(await paper.innerText(),/PARENT \/ GUARDIAN NOTICE/);
   await studio.locator('#studio-school').fill('Demo Test Academy');await studio.locator('#studio-body').fill('Synthetic notice copy');await studio.locator('#studio-amount').fill('125.00');
   assert.match(await paper.innerText(),/Demo Test Academy/);assert.match(await paper.innerText(),/Synthetic notice copy/);assert.match(await paper.innerText(),/KES 125.00/);
   await measure();
   if([390,1366].includes(width)){await page.screenshot({path:screenshots+'/parent-'+width+'.png',fullPage:true});}
   for(const [type,heading] of [['concept','REQUEST FOR SCHOOL CULTURAL DAY'],['quotation','QUOTATION'],['contract','DRAFT SERVICE AGREEMENT'],['budget','INTERNAL EVENT BUDGET'],['programme','EVENT PROGRAMME']]){
    await picker.selectOption(type);assert.match(await paper.innerText(),new RegExp(heading));await measure();
   }
   if([390,1366].includes(width)){await page.screenshot({path:screenshots+'/programme-'+width+'.png',fullPage:true});}
   if(width===1366)await page.pdf({path:screenshots+'/programme-print.pdf',preferCSSPageSize:true,printBackground:true});
   await picker.selectOption('award');
   const mode=studio.locator('#studio-award-mode');
   const headings={participation:'Certificate of Participation',achievement:'Certificate of Achievement',excellence:'Certificate of Excellence',winner:'Winner · 1st Place',first_runner_up:'First Runner-up · 2nd Place',second_runner_up:'Second Runner-up · 3rd Place',school_title:'Miss Sample School',most_innovative:'Most Innovative Student',custom:'Custom distinction'};
   assert.equal(await mode.locator('option').count(),Object.keys(headings).length);
   for(const [m,heading] of Object.entries(headings)){
    await mode.selectOption(m);
    assert.equal(await paper.locator('#studio-paper-title').innerText(),heading);
    const p=await paper.locator('#studio-paper-body-copy').innerText();
    if(m==='first_runner_up'){assert.match(p,/second place/);assert.doesNotMatch(p,/first place/)}
    if(m==='second_runner_up'){assert.match(p,/third place/);assert.doesNotMatch(p,/first place/)}
    if(m==='winner')assert.match(p,/first place/);
    await measure();
   }
   await mode.selectOption('school_title');await studio.locator('#studio-title-kind').selectOption('Mr');assert.equal(await paper.locator('#studio-paper-title').innerText(),'Mr Sample School');
   await mode.selectOption('custom');await studio.locator('#studio-custom').fill('Creative contribution');assert.equal(await paper.locator('#studio-paper-title').innerText(),'Creative contribution');
   await mode.selectOption('first_runner_up');await studio.locator('#studio-recipient').fill('Demo <img src=x onerror=alert(1)>');
   assert.match(await paper.locator('#studio-paper-recipient').innerText(),/<img src=x/);
   assert.equal(await paper.locator('img').count(),0,'untrusted input is text, not DOM');
   if(width===1366){
    const dl=page.waitForEvent('download');await studio.locator('#studio-download').click();const download=await dl;assert.equal(download.suggestedFilename(),'ugt-demo-award.html');
    const downloaded=await readFile(await download.path(),'utf8');assert.match(downloaded,/DEMO \/ Not valid \/ Not issued/);assert.match(downloaded,/&lt;img/);assert.doesNotMatch(downloaded,/<img src=x|<script|fixture-only/);
    assert.match(downloaded,/First Runner-up · 2nd Place/);
    await page.evaluate(()=>{window.__printed=0;window.print=()=>window.__printed++});await studio.locator('#studio-print').click();assert.equal(await page.evaluate(()=>window.__printed),1);
   }
   await studio.locator('#studio-recipient').fill('Sample Student');await measure();
   await page.screenshot({path:screenshots+'/documents-'+width+'.png',fullPage:true});
   if([390,1366].includes(width))await paper.screenshot({path:screenshots+'/award-paper-'+width+'.png'});
   if(width===1366)await page.pdf({path:screenshots+'/award-print.pdf',preferCSSPageSize:true,printBackground:true});
   await studio.locator('#studio-reset').click();assert.equal(await paper.locator('#studio-paper-title').innerText(),'Certificate of Participation');
   await page.reload();assert.equal(await picker.inputValue(),'concept');assert.doesNotMatch(await paper.innerText(),/Demo Test Academy/);
   assert.equal(errors.length,0,JSON.stringify(errors));assert.equal(external.length,0);assert.equal(mutations.length,0);
   proof.push({width,measurement:await measure(),templates:7,awardModes:9,errors,external,mutations});
  }finally{await page.close()}
 }
 await writeFile(screenshots+'/proof.json',JSON.stringify(proof,null,2));
 console.log('PASS actual isolated Documents Studio template edits, 9 award modes, print/download, no persistence/external I/O, keyboard/44px/reflow in',proof.length,'widths');
}finally{await browser.close();await new Promise(r=>server.close(r))}
