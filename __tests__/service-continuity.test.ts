import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GALLERY_COLLECTIONS } from '../data/gallery-collections';

it('keeps completed visits searchable without presenting them as live inventory', async () => {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:320,height:740}});
    await page.route('**/*',route=>route.request().resourceType()==='document'
      ?route.fulfill({contentType:'text/html',body:'<header class="site-header"></header><main><h2 id="explore-events-title">Upcoming</h2><input id="event-search"><section class="EventDiscovery_empty__sample"><button>Try again</button></section></main>'})
      :route.abort());
    await page.goto('https://example.test/events');
    await page.addScriptTag({path:'public/installed-app-navigation.js'});
    expect(await page.locator('.tour-history').count()).toBe(0);
    await page.locator('header').evaluate(el=>el.setAttribute('data-elevated','false'));
    await page.waitForSelector('.tour-history a',{timeout:3000});
    const links=await page.locator('.tour-history a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')).sort());
    expect(links).toEqual(GALLERY_COLLECTIONS.filter(e=>e.category!=='Hosts').map(e=>'/gallery/'+e.slug).sort());
    expect(await page.locator('#mku-end-of-year-bash-2026').innerText()).toContain('Cancelled');
    expect(await page.locator('#mr-miss-uon-2026 img').getAttribute('src')).toContain('mr-miss-uon-2026.jpg');
    expect(await page.locator('#explore-events-title').innerText()).toBe('Past events');
    expect(await page.locator('.tour-posters a').count()).toBe(7);
    await page.fill('#event-search','UoN');
    await page.waitForFunction(()=>document.querySelectorAll('.tour-posters a:not([hidden])').length===4);
    await page.fill('#event-search','SATUK');
    await page.waitForFunction(()=>document.querySelectorAll('.tour-posters a:not([hidden])').length===1);
    expect(await page.locator('.tour-posters a:visible').innerText()).toContain('Date disputed');
    await page.fill('#event-search','Lari');
    await page.waitForFunction(()=>document.querySelectorAll('.tour-history a:not([hidden])').length===1);
    expect(await page.locator('.tour-history a:visible').getAttribute('href')).toBe('/gallery/school-lari');
    expect(await page.locator('.tour-history button').count()).toBe(0);
  }finally{await browser.close()}
},12000);
