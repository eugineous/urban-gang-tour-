// Run against scripts/serve-flow-runtime.mjs. Browser requests stay on loopback.
import { readdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = new URL('http://127.0.0.1');
base.port = String(Number(process.env.FLOW_PORT || 4184));
const pages = readdirSync('app', { recursive: true })
  .filter(file => /[/\\]page\.tsx$/.test(file) && !file.includes('['))
  .map(file => '/' + file.replaceAll('\\', '/').replace(/\/page\.tsx$/, ''));
const routes = new Set([
  '/', '/play', '/trivia', '/admin/trivia', ...pages, '/welcome/en',
  '/shop/ugt-hoodie', '/shop/category/apparel', '/app?source=pwa', '/news?country=KE',
]);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let failed = 0;
try {
  for (const width of [320, 1440]) {
    const mobile = width === 320;
    const context = await browser.newContext({
      viewport: { width, height: 850 }, hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce',
    });
    await context.route('**/*', route => new URL(route.request().url()).origin === base.origin
      ? route.continue() : route.abort());
    if (mobile) await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    const page = await context.newPage();
    let checked = 0;
    for (const route of routes) {
      if (++checked % 20 === 0) console.log(width, checked, 'of', routes.size, route);
      const errors = new Set();
      const onError = e => errors.add(e.message);
      const onResponse = response => {
        const url = new URL(response.url());
        if (url.origin === base.origin && response.status() >= 400 &&
            ['image', 'script', 'stylesheet', 'font'].includes(response.request().resourceType())) {
          errors.add(response.status() + ' ' + url.pathname);
        }
      };
      page.on('pageerror', onError);
      page.on('response', onResponse);
      try {
        const response = await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded', timeout: 20000 });
        if (response?.status() !== (route === '/admin/trivia' ? 401 : 200)) errors.add('HTTP ' + response?.status());
        await page.waitForFunction(() => document.body.innerText.trim().length > 0, null, { timeout: 4000 });
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        const { overflow, crashed } = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          crashed: /Try that again|Application error|Internal Server Error/.test(document.body.innerText),
        }));
        if (crashed) errors.add('Error screen');
        if (overflow > 1) errors.add('Horizontal overflow of ' + overflow + 'px');
      } catch (error) {
        errors.add(error.message);
      } finally {
        page.off('pageerror', onError);
        page.off('response', onResponse);
      }
      if (errors.size) {
        failed++;
        console.error(width, route, [...errors]);
      }
    }
    await context.close();
    console.log('Checked', routes.size, 'routes at', width, 'px');
  }
} finally {
  await browser.close();
}
if (failed) throw Error(failed + ' page checks failed');
