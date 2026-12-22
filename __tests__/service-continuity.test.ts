import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import timeline from '../ui/data/tour-timeline.json';

it('keeps completed visits searchable without presenting them as live inventory', async () => {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:320,height:740}});
    await page.route('**/*',route=>route.request().resourceType()==='document'
      ?route.fulfill({contentType:'text/html',body:'<header class="site-header"></header><main><input id="event-search"><section class="EventDiscovery_empty__sample"><button>Try again</button></section></main>'})
      :route.abort());
    await page.goto('https://example.test/events');
    await page.addScriptTag({path:'public/installed-app-navigation.js'});
    expect(await page.locator('.tour-history').count()).toBe(0);
    await page.locator('header').evaluate(el=>el.setAttribute('data-elevated','false'));
    await page.waitForSelector('.tour-history a',{timeout:3000});
    const links=await page.locator('.tour-history a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')).sort());
    expect(links).toEqual(timeline.entries.filter(e=>e.status==='completed'&&e.image).map(e=>'/gallery/school-'+e.id).sort());
    await page.fill('#event-search','Lari');
    await page.waitForFunction(()=>document.querySelectorAll('.tour-history a:not([hidden])').length===1);
    expect(await page.locator('.tour-history a:visible').getAttribute('href')).toBe('/gallery/school-lari');
    expect(await page.locator('.tour-history button').count()).toBe(0);
  }finally{await browser.close()}
},12000);
