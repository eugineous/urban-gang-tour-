// Non-mutating smoke test against a running local or preview deployment.
// Usage: UGT_BASE_URL=http://localhost:3000 node scripts/mobile-layout-regression.mjs
import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.UGT_BASE_URL || 'http://localhost:3000';
const routes = ['/', '/news', '/events', '/shop', '/my-tickets'];
const widths = [320, 360, 375, 390, 412, 430, 768, 1024, 1440];
const failures = [];

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const width of widths) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, hasTouch: width < 768 });
      const page = await context.newPage();
      for (const route of routes) {
        try {
          const response = await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded' });
          assert(response && response.status() < 400, 'Route returned an error');
          await page.locator('#main-content').waitFor({ state: 'visible' });
          await page.evaluate(() => document.fonts.ready);
          if (route === '/') {
            await page.locator('[data-home-news-loading]').waitFor({state:'detached', timeout: 15000});
          }
          const result = await page.evaluate(() => {
            const rect = el => el.getBoundingClientRect();
            const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
            const overlap = (a,b) => Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
            const cards = [...document.querySelectorAll('[data-home-story]')].filter(visible);
            const collisions = cards.filter(card => {
              const label = card.querySelector('[class*="newsKicker"]');
              const text = card.querySelector('[class*="newsText"]');
              return label && text && overlap(rect(label),rect(text));
            }).length;
            const dock = document.querySelector('[data-mobile-app-navigation]');
            return {
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              collisions,
              activeTabs: dock ? dock.querySelectorAll('[aria-current="page"]').length : 0,
            };
          });
          assert(result.overflow <= 1, 'Horizontal overflow: ' + result.overflow + 'px');
          assert.equal(result.collisions, 0, 'News category/headline collision');
          assert(result.activeTabs <= 1, 'Multiple active dock tabs');
          if (width < 768) {
            const menu = page.locator('#site-menu');
            const toggle = page.locator('.site-header .menu-toggle');
            // Do not bypass active dialogs or change consent preferences.
            if (await toggle.isVisible() && await page.locator('dialog[open]').count() === 0 && await toggle.isEnabled()) {
              await toggle.click({timeout: 5000});
              await menu.waitFor({state:'visible'});
              const bounds = await menu.boundingBox();
              assert(bounds && bounds.y >= -1 && bounds.y + bounds.height <= 845, 'Drawer exceeds viewport');
              await page.keyboard.press('Escape');
              await menu.waitFor({state:'hidden'});
            }
          }
          console.log('PASS', engine.name(), width, route);
        } catch (error) {
          failures.push(engine.name() + ' ' + width + ' ' + route + ': ' + error.message);
          console.error('FAIL', failures.at(-1));
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
