import {it,expect} from 'vitest';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {browserAvailable,browserExecutable} from './helpers/browser-executable';

it.skipIf(!browserAvailable)('only selected, exact school album gets verified public downloads; restricted availability never gates public images',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {LanguageProvider} from './ui/i18n/LanguageProvider';
  import GalleryEntryLightbox from './app/gallery/GalleryEntryLightbox';
  import {GalleryLightbox} from './ui/components/GalleryLightbox';
  import SchoolAlbumAccess from './app/gallery/SchoolAlbumAccess';
  const image={id:'archive-only',src:'/fixture-recap.svg',display:'/fixture-recap.svg',srcSet:'',width:100,height:80,alt:'Existing recap',caption:'Public recap',kind:'photograph',objectPosition:'center'};
  const school=(slug,title)=>({slug,title,category:'High schools',images:[image]});
  createRoot(document.getElementById('app')).render(<LanguageProvider>{location.pathname==='/gallery/school-lari'?<><GalleryLightbox images={[image]} title="Lari fixture" schoolSlug="school-lari"/><SchoolAlbumAccess slug="school-lari"/></>:<><GalleryEntryLightbox collection={school('school-lari','Lari fixture')}>Open Lari</GalleryEntryLightbox><GalleryEntryLightbox collection={school('school-loreto','Loreto fixture')}>Open Loreto</GalleryEntryLightbox></>}</LanguageProvider>);
 `},bundle:true,write:false,outfile:'album.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','process.env':'{}'}});
 const browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']});
 try{for(const width of [320,1366]){
  const page=await browser.newPage({viewport:{width,height:800}});let albums:string[]=[],availability:string[]=[],individual:string[]=[];
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/gallery'||u.pathname==='/gallery/school-lari')return route.fulfill({contentType:'text/html',body:'<div id="app"></div>'});
   if(u.pathname.endsWith('.svg')||u.pathname==='/media/gallery/approved.webp')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><rect width="100" height="80"/></svg>'});
   if(u.pathname==='/api/site-data/gallery-engagement'&&u.searchParams.has('album')){
    const slug=u.searchParams.get('album')!;albums.push(slug);return route.fulfill({json:{ok:true,verified:true,photos:slug==='school-lari'?[{id:'7',url:'/media/gallery/approved.webp',caption:'Owner-approved school event',altText:'Approved photo',downloadable:true}]:[],next:null}});
   }
   if(u.pathname==='/api/site-data/gallery-engagement'&&u.searchParams.has('id')){individual.push(u.searchParams.get('id')!);return route.fulfill({json:{ok:true,eligible:false,downloadable:true,downloadUrl:'/api/site-data/gallery-engagement?id=7&download=1'}});}
   if(u.pathname.startsWith('/school-photos/availability/')){availability.push(u.pathname.split('/').at(-1)!);return route.fulfill({json:{ok:true,available:u.pathname.endsWith('school-loreto')}});}
   if(u.pathname.startsWith('/school-photos/album/'))return route.fulfill({status:401,json:{ok:false}});
   return route.abort();
  });
  await page.goto('http://127.0.0.1/gallery');
  await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text});
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text});
  await page.getByRole('link',{name:'Open Lari'}).waitFor();expect(albums).toEqual([]);expect(availability).toEqual([]);
  await page.getByRole('link',{name:'Open Lari'}).click();const album=page.getByRole('dialog',{name:'Lari fixture photo album'});
  await album.waitFor();await expect.poll(()=>albums).toEqual(['school-lari']);await expect.poll(()=>availability).toEqual(['school-lari']);
  await album.getByRole('button',{name:'View photo 2'}).waitFor();expect(await album.getByRole('link',{name:/Download/}).count()).toBe(0);
  expect(await album.getByRole('button',{name:'Have a school photo code?'}).count()).toBe(0);
  await album.getByRole('button',{name:'View photo 2'}).click();const download=album.getByRole('link',{name:/Download/});await download.waitFor();expect(await download.getAttribute('href')).toBe('/api/site-data/gallery-engagement?id=7&download=1');expect(individual).toEqual(['7']);
  expect(await album.getByRole('button',{name:/like|comments/i}).count()).toBe(0);
  await album.getByRole('button',{name:'View photo 1'}).click();await expect.poll(()=>download.count()).toBe(0);
  await album.getByRole('button',{name:'Close album'}).click();await expect.poll(()=>album.count()).toBe(0);
  await page.getByRole('link',{name:'Open Loreto'}).click();const second=page.getByRole('dialog',{name:'Loreto fixture photo album'});await second.waitFor();
  const code=second.getByRole('button',{name:'Have a school photo code?'});await code.waitFor();await code.click();await second.getByRole('textbox',{name:'School access code'}).waitFor();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await second.locator('figure img').first().getAttribute('alt')).toBe('Existing recap');expect(await second.getByRole('link',{name:/Download/}).count()).toBe(0);
  await page.goto('http://127.0.0.1/gallery/school-lari');
  await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text});
  await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text});
  const directPhoto=page.getByRole('button',{name:/Open Lari fixture photo 2/i});
  await directPhoto.waitFor();await directPhoto.click();
  const directDownload=page.getByRole('dialog').getByRole('link',{name:/Download/});
  await directDownload.waitFor();expect(await directDownload.getAttribute('href')).toBe('/api/site-data/gallery-engagement?id=7&download=1');
  expect(await page.getByRole('button',{name:'Have a school photo code?'}).count()).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.close();
 }}finally{await browser.close()}
},45000);
