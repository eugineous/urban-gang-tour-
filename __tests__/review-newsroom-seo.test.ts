import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import seed from '../data/urban-news-local-briefs.json';
const state=vi.hoisted(()=>({post:null as null|Record<string,unknown>,brief:null as unknown}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:vi.fn()}));
vi.mock('@/app/_lib/blog',async original=>{const actual=await original<typeof import('@/app/_lib/blog')>();return {...actual,getBlogPost:async()=>state.post,getBlogPosts:async()=>[]};});
vi.mock('@/lib/server/urban-news-briefs',async original=>{const actual=await original<typeof import('@/lib/server/urban-news-briefs')>();return {...actual,getPublisherBrief:async()=>state.brief,getBriefArchive:async()=>[],getKenyaXLinks:async()=>[]};});
vi.mock('next/navigation',()=>({notFound:()=>{throw Error('NEXT_NOT_FOUND')},permanentRedirect:(to:string)=>{throw Error('NEXT_REDIRECT '+to)},useRouter:()=>({refresh:vi.fn()}),usePathname:()=>'/news',useSearchParams:()=>new URLSearchParams()}));
import {generateMetadata as storyMetadata} from '@/app/news/[slug]/page';
import {generateMetadata as briefMetadata} from '@/app/news/brief/[day]/[id]/page';
import {generateMetadata as indexMetadata} from '@/app/news/page';
import {articleJsonLd,newsPublisher,type BlogPost} from '@/app/_lib/blog';
import {NEWS_PUBLISHER_ID} from '@/app/_lib/jsonld';
import {parsePublisherBriefs} from '@/lib/server/urban-news-briefs';
import sitemap from '@/app/sitemap';
import {SITE} from '@/lib/site';

const chart:BlogPost={slug:'asake-s-gratitude-no-4-ke-apple-music-chart-d0845f5f',headline:'Asake’s “Gratitude” ranks No. 4',datePublished:'2026-12-01T09:00:00.000Z',dateModified:'2026-12-01T09:00:00.000Z',section:'music',image:'',description:'Chart dek',body:['One.']};
beforeEach(()=>{vi.stubEnv('URBAN_NEWS_ENABLED','true');state.post=chart;});
afterEach(()=>vi.unstubAllEnvs());

it('#12 an article without a photo still has og/twitter images, site name and locale',async()=>{
 const meta=await storyMetadata({params:Promise.resolve({slug:chart.slug})});
 // Release 6.1: a chart story without a photo uses the Urban News chart card (16:9), never the event poster.
 const card='https://urbangangtour.co.ke/news-cards/chart-v1-16x9.jpg';
 expect(meta.openGraph).toMatchObject({siteName:SITE.name,locale:'en_KE',images:[expect.objectContaining({url:card,width:1600,height:900})]});
 expect(meta.twitter).toMatchObject({card:'summary_large_image',images:[card]});
 expect(JSON.stringify(meta)).not.toContain('poster.png');
 state.post={...chart,image:'/news/photos/test.webp'};
 // Release 6: og:image is the 16:9 crop of the story's own photo.
 expect((await storyMetadata({params:Promise.resolve({slug:chart.slug})})).openGraph).toMatchObject({images:[expect.objectContaining({url:'https://urbangangtour.co.ke/cdn-cgi/image/width=1200,height=675,fit=cover,gravity=auto,quality=82,format=jpeg/news/photos/test.webp',width:1200,height:675})]});
});

it('#12 brief pages restate site name and locale and always carry an image',async()=>{
 state.brief=parsePublisherBriefs([seed[2]])[0];
 const meta=await briefMetadata({params:Promise.resolve({day:'2026-11-27',id:seed[2].id})});
 expect(meta.openGraph).toMatchObject({siteName:SITE.name,locale:'en_KE'});
 expect((meta.openGraph as {images:string[]}).images).toHaveLength(1);
 expect((meta.twitter as {images:string[]}).images).toHaveLength(1);
 expect(JSON.stringify(meta)).not.toContain('poster.png');
});

it('#36 the article publisher is a full node that resolves on the article page',()=>{
 const publisher=articleJsonLd(chart).publisher as Record<string,unknown>;
 expect(publisher).toMatchObject({'@id':NEWS_PUBLISHER_ID,'@type':'NewsMediaOrganization',name:'Urban News',logo:expect.objectContaining({url:expect.any(String)})});
 expect(publisher).not.toHaveProperty('@context');
 expect(newsPublisher()).toEqual(publisher);
});

it('#14/#32/#51 canonicals: Kenya is /news, unknown codes fall back to it, later pages get their own title',async()=>{
 const meta=(params:Record<string,string>)=>indexMetadata({searchParams:Promise.resolve(params)});
 expect((await meta({country:'KE'})).alternates?.canonical).toBe('https://urbangangtour.co.ke/news');
 expect((await meta({country:'ZZ'})).alternates?.canonical).toBe('https://urbangangtour.co.ke/news');
 expect((await meta({country:'ZZ'})).title).toBe('Urban News | Kenya entertainment, sport and culture');
 const second=await meta({page:'2'});
 expect(second.title).toBe('Urban News | Kenya entertainment, sport and culture | Page 2');
 expect(second.description).toMatch(/Page 2\.$/);
 // /news?country=SO 308s to /news/east-africa (see r2-newsfront-editions); /news metadata stays Kenya's.
 expect((await meta({country:'SO'})).alternates?.canonical).toBe('https://urbangangtour.co.ke/news');
});

it('keeps discovery on current public routes even when the legacy news flag is set',async()=>{
 for(const mode of ['true','false']){
  vi.stubEnv('URBAN_NEWS_ENABLED',mode);
  const urls=(await sitemap()).map(page=>page.url);
  expect(urls.filter(url=>/^\/+(?:news|urban-news|newsroom|jobs|careers|blog|editorial-policy|ownership|gallery\/urban-news)(?:\/|$)/.test(new URL(url).pathname))).toEqual([]);
  expect(urls.some(url=>url.includes('?country='))).toBe(false);
  for(const path of ['/events','/shop','/gallery','/about','/book','/experiences/schools','/author/eugine-micah','/author/lucy-ogunde'])expect(urls).toContain(SITE.domain+path);
  for(const path of ['/admin','/account'])expect(urls).not.toContain(SITE.domain+path);
 }
});
