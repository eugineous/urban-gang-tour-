// Isolated browser test with a synthetic scenario and no live sessions.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const fs=require('node:fs');
(async()=>{
 const bundle=buildSync({
   stdin:{contents:`
    import {createRoot} from 'react-dom/client';
    import Planner from './app/admin/ops/FlagshipPlanner';
    createRoot(document.getElementById('root')).render(<Planner/>);
   `,loader:'tsx',resolveDir:process.cwd()},
   jsx:'automatic',platform:'browser',bundle:true,write:false,outdir:'out',
   define:{'process.env.NODE_ENV':'"production"'}
 });
 const browser=await chromium.launch(fs.existsSync('/usr/bin/chromium')?{executablePath:'/usr/bin/chromium'}:{});
 try{
  const page=await browser.newPage({viewport:{width:320,height:740},acceptDownloads:true});
  page.setDefaultTimeout(5000);
  await page.route('**/*',route=>route.abort());
  await page.setContent('<div id="root"></div>');
  for(const f of bundle.outputFiles){
   if(f.path.endsWith('.css'))await page.addStyleTag({content:f.text});
   else await page.addScriptTag({content:f.text});
  }
  await page.locator('summary').click();
  const fields=page.locator('input:not([type=file])');
  const values=['100','10','10000','1000','115','15'];
  for(const [index,value] of values.entries())await fields.nth(index).fill(value);
  assert.match(await page.locator('output').innerText(),/90 of 90/);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [draft]=await Promise.all([page.waitForEvent('download'),page.locator('button').click()]);
  await fields.last().fill('16');
  assert.match(await page.locator('output').innerText(),/Over capacity/);
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('input[type=file]').setInputFiles(await draft.path());
  await page.getByText(/Draft loaded/).waitFor();
  assert.equal(await fields.last().inputValue(),'15');
  await page.locator('input[type=file]').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await page.getByText(/Unable to open/).waitFor();
  assert.equal(await fields.last().inputValue(),'15');
  console.log('Planner mobile layout, break-even, download, restore and invalid-file protection passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
