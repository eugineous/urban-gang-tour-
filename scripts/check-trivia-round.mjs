// Only target the local app. The dedicated context has no existing account.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL('http://127.0.0.1');
base.port = String(Number(process.env.PORT || 3000));
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
try {
  const page = await browser.newPage({viewport:{width:375,height:740},isMobile:true,hasTouch:true});
  await page.route('**/*', route => new URL(route.request().url()).origin === base.origin
    ? route.continue() : route.abort());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/hydrat(ion|ed|ing)|React error #4(18|23|25)/i.test(message.text())) errors.push(message.text().slice(0,160));
  });
  await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
  await page.goto(base.href, {waitUntil:'domcontentloaded',timeout:180000});
  await page.locator('#ugt-phone-navigation .ugt-phone-bar').waitFor();
  await page.locator('main a[href="/play"]').first().tap();
  await page.waitForURL(new URL('/play',base).href);
  assert.deepEqual(errors,[]);
  await page.locator('#trivia-play').waitFor();
  for (let i = 0; i < 5; i++) {
    const question = page.locator('#trivia-play fieldset:visible');
    assert.equal(await question.count(), 1);
    assert.equal(await page.locator('#trivia-progress').innerText(), 'Question ' + (i+1) + ' of 5');
    assert.equal(await page.locator('#trivia-next').isDisabled(), true);
    await question.locator('label').first().tap();
    await page.locator('#trivia-next').tap();
  }
  await page.locator('#trivia-result[open]').waitFor();
  const score = await page.locator('#trivia-total').innerText();
  const review = await page.locator('#trivia-review li').allTextContents();
  assert.equal(review.length, 5);
  assert.ok(/^(0|10|20|30|40|50)$/.test(score));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#trivia-review').waitFor();
  assert.equal(await page.locator('#trivia-total').innerText(), score);
  assert.deepEqual(await page.locator('#trivia-review li').allTextContents(), review);
  assert.equal(await page.locator('#trivia-play').isHidden(), true);
  // Trigger the recovery path separately so its reload cannot interrupt the quiz.
  await page.goto(base.href,{waitUntil:'domcontentloaded'});
  await page.locator('#ugt-phone-navigation .ugt-phone-bar').waitFor();
  const recovered = page.waitForEvent('framenavigated', {predicate:frame=>frame===page.mainFrame()});
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.type = 'application/json';
    script.src = '/_next/static/chunks/app/page-test.js';
    document.head.append(script);
    script.dispatchEvent(new Event('error'));
    script.remove();
  });
  assert.equal(await page.evaluate(()=>window.__ugtStartupChunkFailed),true);
  await recovered;
  await page.locator('main a[href="/play"]').first().waitFor();
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(key=>key.startsWith('ugt-app-recovered:'))),true);
  console.log('PASS mobile guest round, results and saved review after reload');
} finally {
  await browser.close();
}
