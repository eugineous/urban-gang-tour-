import {browserExecutable,browserAvailable} from './helpers/browser-executable';
import {chromium} from 'playwright';
import {expect,it} from 'vitest';
import {publishedNewsImage,realNewsImage} from '@/lib/shared/urban-news-editing';

const cover='/media/news/'+'f'.repeat(64)+'/music-in-nairobi-2.webp';

it('displays published covers without expanding draft image permissions',()=>{
  expect(publishedNewsImage(cover)).toBe(cover);
  expect(realNewsImage(cover)).toBe('');
  for(const path of [cover+'?redirect',cover.replace('music','../music'),cover.replace('webp','html'),'//example.com'+cover]){
    expect(publishedNewsImage(path)).toBe('');
  }
});

it.skipIf(!browserAvailable)('keeps current gallery media, never resurrects retired news, fixes fan links and restores the cart after an addition',async()=>{
  const browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:360,height:720}});
    page.setDefaultTimeout(4000);
    const galleryCover='/media/gallery/fixture-tour.webp';
    const retiredRequests:string[]=[];
    await page.route('**/*',route=>{
      const path=new URL(route.request().url()).pathname;
      if(path===galleryCover)return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"/>'});
      if(path.startsWith('/news')||path.startsWith('/media/news')){retiredRequests.push(path);return route.abort();}
      if(!['/','/shop'].includes(path))return route.abort();
      return route.fulfill({contentType:'text/html',body:`<header class="site-header" data-elevated="false"><div class="header-content"><a class="cart-link"><span class="cart-count">0</span></a></div></header>
      <main>${path==='/'?'<div data-home-front><section data-section="gallery"><a href="/gallery"><img src="'+galleryCover+'" alt="Tour gallery fixture"></a></section></div>':
      '<a href="/shop#fan-merch">Back</a><p data-design-collection-note>Designs are not on sale.</p><div id="shop-product-grid"><article data-shop-product></article><article data-shop-design></article></div>'}</main>`});
    });
    await page.goto('https://example.test/');
    await page.addScriptTag({path:'public/installed-app-navigation.js'});
    await page.locator('#ugt-phone-navigation').waitFor({state:'attached'});
    const image=page.locator('[data-home-front] [data-section="gallery"] img');
    await image.waitFor();
    expect(await image.getAttribute('src')).toBe(galleryCover);
    expect(await page.locator('[data-home-story], [data-section="news"], #ugt-phone-navigation a[href^="/news"]').count()).toBe(0);
    expect(retiredRequests).toEqual([]);
    await page.goto('https://example.test/shop');
    await page.addScriptTag({path:'public/installed-app-navigation.js'});
    expect(await page.locator('main a').getAttribute('href')).toBe('/shop/lookbook#fan-merch');
    expect(await page.locator('[data-design-collection-note]').innerText()).toContain('Add to cart');
    await page.evaluate(()=>{
      document.documentElement.setAttribute('data-tour-away','');
      document.querySelector('.cart-count')!.textContent='1';
    });
    await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-tour-away')&&document.querySelector('.ugt-phone-cart span')?.textContent==='1');
    expect(await page.locator('html').getAttribute('data-tour-away')).toBeNull();
    expect(await page.locator('.ugt-phone-cart span').innerText()).toBe('1');
    expect(retiredRequests).toEqual([]);
  }finally{await browser.close()}
},20000);
