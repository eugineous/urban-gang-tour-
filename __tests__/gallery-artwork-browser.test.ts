import {it,expect} from 'vitest';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {browserExecutable,browserAvailable} from './helpers/browser-executable';
import {GALLERY_COLLECTIONS} from '@/data/gallery-collections';
import {libraryVideos,youtubeThumbnail} from '@/lib/shared/video-library';

it('preserves the exact published choir cover and owned video thumbnail relationships',()=>{
 const choir=GALLERY_COLLECTIONS.find(c=>c.slug==='nairobi-choirs');
 expect(choir?.cover.src).toBe('/media-library/6b3ccb72a8e7f23d.webp');
 expect(choir?.films).toHaveLength(5);
 const loreto=libraryVideos().find(v=>v.id==='yt-P7a9iFNE33g');
 expect(loreto?.source).toEqual({type:'youtube',id:'P7a9iFNE33g'});
 expect(youtubeThumbnail('P7a9iFNE33g','hq')).toBe('https://i.ytimg.com/vi/P7a9iFNE33g/hqdefault.jpg');
});

it.skipIf(!browserAvailable)('uses recorded artwork when it decodes and a named graphic only when absent or broken',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import {createRoot} from 'react-dom/client';
 import GalleryArtwork from './app/gallery/GalleryArtwork';
 createRoot(document.getElementById('app')).render(<><GalleryArtwork title="Choir archive" category="Live event" src="/good.svg"/><GalleryArtwork title="Original retry" category="Album" src="/missing-derivative.svg" originalSrc="/good.svg"/><GalleryArtwork title="Loreto episode" category="Film" src="/broken.svg"/><GalleryArtwork title="Unverified record" category="Album"/></>);
 `},bundle:true,write:false,outfile:'artwork.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','process.env':'{}'}});
 const browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:800}});
  await page.route('**/*',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<div id="app"></div>'});
   if(path==='/good.svg')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#a00061"/></svg>'});
   return route.fulfill({status:404,body:'not found'});
  });
  await page.goto('http://127.0.0.1/');
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text});
  const good=page.locator('[data-artwork-title="Choir archive"]');
  await expect.poll(()=>good.locator('img').evaluate((i:HTMLImageElement)=>i.complete&&i.naturalWidth>0)).toBe(true);
  expect(await good.getAttribute('data-artwork-state')).toBe('recorded');
  const original=page.locator('[data-artwork-title="Original retry"]');
  await expect.poll(()=>original.getAttribute('data-artwork-origin')).toBe('original');
  await expect.poll(()=>original.locator('img').evaluate((i:HTMLImageElement)=>i.complete&&i.naturalWidth>0)).toBe(true);
  const broken=page.locator('[data-artwork-title="Loreto episode"]');
  await expect.poll(()=>broken.getAttribute('data-artwork-state')).toBe('fallback');
  expect(await broken.locator('img').count()).toBe(0);
  expect(await broken.textContent()).toContain('Loreto episode');
  expect(await page.locator('[data-artwork-title="Unverified record"]').getAttribute('data-artwork-state')).toBe('fallback');
 }finally{await browser.close()}
},20000);
