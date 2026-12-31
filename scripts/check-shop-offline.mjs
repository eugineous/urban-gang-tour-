import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{
 const p=await browser.newPage();
 const code=readFileSync('public/installed-app-navigation.js','utf8');
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('https://example.test/shop',r=>r.fulfill({contentType:'text/html',body:`<!doctype html>
 <header class="site-header" data-elevated></header>
 <main id="main-content"><section class="ShopCatalogue_page__fixture">
 <header class="ShopCatalogue_hero__fixture"><div class="ShopCatalogue_heroCopy__fixture"><h1>Shop</h1>
 <nav class="ShopCatalogue_heroActions__fixture"><a class="ShopCatalogue_primaryLink__fixture" href="#merchandise-catalogue">Shop all</a></nav></div></header>
 <p class="Commerce_loading__fixture" role="status">Loading the live catalogue</p>
 <div class="modern-alert" role="alert">We could not load the live catalogue. <button>Reload</button></div>
 <div id="merchandise-catalogue"></div></section></main>`}));
 await p.goto('https://example.test/shop');
 await p.addStyleTag({path:'public/installed-app.css'});
 await p.addScriptTag({content:code});
 const preview=p.locator('.tour-browse');
 await preview.waitFor({timeout:4000});
 for(const width of [320,360,390,768,1280]){
  await p.setViewportSize({width,height:800});
  assert.equal(await preview.getAttribute('href'),'/shop/lookbook');
  assert.equal(await p.getByText('Shop all',{exact:true}).isVisible(),false);
  assert.equal(await p.getByRole('status').count(),0);
 }
 await p.locator('.modern-alert').evaluate(n=>n.remove());
 await preview.waitFor({state:'detached',timeout:4000});
 assert(await p.getByText('Shop all',{exact:true}).isVisible());
 assert.equal(await p.getByRole('status').count(),1);
 assert.deepEqual(errors,[]);
 console.log('Shop preview, retry and catalogue restoration passed at five widths.');
}finally{await browser.close()}
