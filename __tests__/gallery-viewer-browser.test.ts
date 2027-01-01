import {it,expect} from 'vitest';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {browserExecutable,browserAvailable} from './helpers/browser-executable';

it.skipIf(!browserAvailable)('opens only deliberate album/video overlays, preserves real fallback links, back/focus and player lifetime',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import {createRoot} from 'react-dom/client';
 import {LanguageProvider} from './ui/i18n/LanguageProvider';
 import GalleryEntryLightbox from './app/gallery/GalleryEntryLightbox';
 import GalleryVideoOverlay from './app/gallery/GalleryVideoOverlay';
 const image=(id)=>({id,src:'/fixture-'+id+'.svg',display:'/derivative-'+id+'.svg',srcSet:'',width:120,height:80,alt:'Fixture '+id,caption:'Photo '+id,kind:'photograph',objectPosition:'center'});
 const collection={slug:'fixture-album',title:'Fixture album',category:'Campus',description:'Synthetic photos',images:[image('one'),image('two')]};
 const video={id:'fixture-video',title:'Fixture film',date:'2027-01-01',source:{type:'youtube',id:'abcdefghijk'},poster:'',width:720,height:480,duration:20,category:'Event films',origin:'fixture'};
 createRoot(document.getElementById('app')).render(<LanguageProvider><GalleryEntryLightbox collection={collection}>Open album</GalleryEntryLightbox><GalleryVideoOverlay video={video}>Open film</GalleryVideoOverlay><GalleryVideoOverlay video={video} ariaLabel="Play duplicate">Duplicate film</GalleryVideoOverlay><GalleryVideoOverlay video={{...video,id:'fixture-reel',title:'Fixture reel',source:{type:'instagram',src:'/fixture-reel.mp4',permalink:'https://www.instagram.com/reel/fixture/'},width:480,height:720}}>Open reel</GalleryVideoOverlay></LanguageProvider>);
 `},bundle:true,write:false,outfile:'viewer.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','process.env':'{}'}});
 const browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']});
 try{
  for(const width of [320,1366]){
   const page=await browser.newPage({viewport:{width,height:740}});
   let embeds=0;
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.host==='www.youtube-nocookie.com'){embeds++;return route.fulfill({contentType:'text/html',body:'<button>Mock provider control</button>'});}
    if(url.pathname==='/gallery')return route.fulfill({contentType:'text/html',body:'<div id="app"></div>'});
    if(url.pathname.startsWith('/fixture-'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80"/></svg>'});
    return route.abort();
   });
   await page.goto('http://127.0.0.1/gallery');
   await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text});
   await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text});
   const album=page.getByRole('link',{name:'Open album'}),film=page.getByRole('link',{name:'Play Fixture film'});
   expect(await album.getAttribute('href')).toBe('/gallery/fixture-album');expect(await album.getAttribute('data-archive-link')).toBe('fixture-album');
   expect(await film.getAttribute('href')).toBe('https://www.youtube.com/watch?v=abcdefghijk');
   expect(embeds).toBe(0);
   await album.click();
   const photo=page.getByRole('dialog',{name:'Fixture album photo album'});
   await photo.waitFor();
   expect(new URL(page.url()).pathname).toBe('/gallery/fixture-album');
   await expect.poll(()=>photo.locator('figure img').getAttribute('alt')).toBe('Fixture one');
   await page.keyboard.press('ArrowRight');
   await expect.poll(()=>photo.locator('figure img').getAttribute('alt')).toBe('Fixture two');
   await photo.getByRole('button',{name:'View photo 1'}).click();
   await expect.poll(()=>photo.locator('figure img').getAttribute('alt')).toBe('Fixture one');
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect.poll(()=>photo.getByRole('button',{name:'View photo 1'}).locator('img').getAttribute('src')).toBe('/fixture-one.svg');
   await page.keyboard.press('Escape');
   await expect.poll(()=>new URL(page.url()).pathname).toBe('/gallery');
   await expect.poll(()=>album.evaluate(e=>document.activeElement===e)).toBe(true);
   await album.click();await photo.waitFor();await page.goBack();
   await expect.poll(()=>photo.count()).toBe(0);
   await page.goForward();await photo.waitFor();await photo.getByRole('button',{name:'Close album'}).click();await expect.poll(()=>photo.count()).toBe(0);
   await film.click();
   const player=page.getByRole('dialog',{name:'Fixture film'});
   await player.waitFor();await expect.poll(()=>embeds).toBe(1);
   const frame=player.locator('iframe');await frame.evaluate(e=>e.setAttribute('data-player-instance','same'));
   await player.getByRole('button',{name:'Minimize video'}).click();
   await expect.poll(()=>frame.getAttribute('data-player-instance')).toBe('same');
   expect(embeds).toBe(1);expect(await page.evaluate(()=>document.body.style.overflow)).not.toBe('hidden');
   await player.getByRole('button',{name:'Expand video'}).click();
   expect(await frame.getAttribute('data-player-instance')).toBe('same');expect(embeds).toBe(1);
   await player.getByRole('button',{name:'Close video'}).click();
   await expect.poll(()=>frame.count()).toBe(0);await expect.poll(()=>film.evaluate(e=>document.activeElement===e)).toBe(true);
   await film.click();await player.waitFor();await player.getByRole('button',{name:'Minimize video'}).click();
   await page.getByRole('link',{name:'Play duplicate'}).click();await expect.poll(()=>page.locator('iframe').count()).toBe(1);await page.getByRole('dialog',{name:'Fixture film'}).getByRole('button',{name:'Close video'}).click();
   await page.getByRole('link',{name:'Play Fixture reel'}).click();const reel=page.getByRole('dialog',{name:'Fixture reel'});await reel.waitFor();
   expect(await reel.locator('video').getAttribute('controls')).not.toBeNull();await reel.getByLabel('Playback speed').selectOption('1.5');
   expect(await reel.locator('video').evaluate((v:HTMLVideoElement)=>v.playbackRate)).toBe(1.5);
   expect(await reel.getByRole('link',{name:'Watch on Instagram ↗'}).getAttribute('href')).toBe('https://www.instagram.com/reel/fixture/');await reel.getByRole('button',{name:'Close video'}).click();
   await page.close();
  }
 }finally{await browser.close();}
},30000);
