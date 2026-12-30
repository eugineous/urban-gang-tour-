import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { interactions, pageFeedback } from '../control-feedback.mjs';

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try {
 for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:840}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setContent(`<main class="cr-shell"><div class="cr-main">
   <header class="cr-page-head"><h1>Bookings</h1></header>
   <div class="cr-panel"><form><input required aria-label="Name"><button class="cr-primary">Save</button></form>
   <button disabled>Disabled</button><div class="cr-loading">Loading</div></div></div></main>`);
  await page.addStyleTag({path:'app/admin/control-room.css'});
  await page.addStyleTag({content:pageFeedback});
  await page.addScriptTag({content:interactions});
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('input').evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.tagName),'INPUT');
  assert.ok(await page.locator('input').evaluate(el=>el.getAnimations().length));
  assert.equal(await page.locator('.cr-loading').evaluate(el=>getComputedStyle(el,'::before').animationName),'tourSpin');
  await page.evaluate(()=>{
   document.querySelector('.cr-panel').insertAdjacentHTML('beforeend','<button id="dynamic">Details</button><div role="status" data-kind="success">Saved</div>');
   document.querySelector('#dynamic').click();
  });
  assert.ok(await page.locator('#dynamic').evaluate(el=>el.getAnimations().length));
  assert.equal(await page.locator('[role=status]').evaluate(el=>getComputedStyle(el,'::before').animationName),'tourCheck');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForTimeout(450);
  await page.locator('#dynamic').click();
  assert.equal(await page.locator('#dynamic').evaluate(el=>el.getAnimations().length),0);
  assert.equal(await page.locator('.cr-loading').evaluate(el=>getComputedStyle(el,'::before').animationName),'none');
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Control Room feedback passed at',width);
 }
} finally {await browser.close()}
