// Release 6.1: first-party Urban News story cards for stories without a photo
// (Google News, Top Stories and Discover need an article image).
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import sharp from 'sharp';
import {renderToStaticMarkup} from 'react-dom/server';

const state=vi.hoisted(()=>({brief:null as unknown,photo:undefined as unknown}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:vi.fn()}));
vi.mock('@/lib/server/urban-news-briefs',async original=>{
 const actual=await original<typeof import('@/lib/server/urban-news-briefs')>();
 return {...actual,getPublisherBrief:async()=>state.brief,briefPhoto:()=>state.photo,getBriefArchive:async()=>[],getKenyaXLinks:async()=>[]};
});
vi.mock('@/app/_components/ReadNextStories',()=>({default:()=>null}));
vi.mock('next/navigation',()=>({notFound:()=>{throw Error('NEXT_NOT_FOUND')},usePathname:()=>'/news/brief/x',useRouter:()=>({refresh:vi.fn()}),useSearchParams:()=>new URLSearchParams()}));

import BriefPage,{generateMetadata as briefMetadata} from '@/app/news/brief/[day]/[id]/page';
import StoryCard from '@/app/news/[slug]/StoryCard';
import {NEWS_CARD_CROPS,NEWS_CARD_KINDS,NEWS_CARD_SMALL,isChartStory,newsCardAlt,newsCardCrops,newsCardKind,newsCardPath,newsCardSmallPath,storyImageCrops,storyOgImage} from '@/app/_lib/seo';

const ldBlocks=(html:string)=>[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match=>JSON.parse(match[1]));
const brief=(extra:Record<string,unknown>={})=>({
 id:'0123456789abcdef01234567',url:'https://example.com/story',publisher:'Fixture Daily',country:'KE',topic:'Music',
 sourceHeadline:'Fixture source headline',headline:'Fictional Nairobi festival adds a second night',body:'A fixture summary of the story for the test.',
 sourceDate:'2026-12-03',publishedAt:'2026-12-03T08:14:22.220618+03:00',paragraphs:['One paragraph of fixture copy.'],...extra,
});
const params={params:Promise.resolve({day:'2026-12-03',id:'0123456789abcdef01234567'})};
beforeEach(()=>{vi.stubEnv('URBAN_NEWS_ENABLED','true');state.brief=brief();state.photo=undefined});
afterEach(()=>vi.unstubAllEnvs());

describe('committed card files',()=>{
 it.each(NEWS_CARD_KINDS.flatMap(kind=>NEWS_CARD_CROPS.map(crop=>[kind,crop] as const)))('%s %o is a small JPEG of the declared size',async(kind,crop)=>{
  const file=join(process.cwd(),'public',newsCardPath(kind,crop.ratio));
  expect(existsSync(file)).toBe(true);
  const meta=await sharp(file).metadata();
  expect(meta.format).toBe('jpeg');
  expect([meta.width,meta.height]).toEqual([crop.width,crop.height]);
  expect(crop.width).toBeGreaterThanOrEqual(1200);
  expect(statSync(file).size).toBeLessThan(150*1024);
 });
 it.each(NEWS_CARD_KINDS)('%s has an 800x450 on-page variant for phones',async kind=>{
  const file=join(process.cwd(),'public',newsCardSmallPath(kind));
  expect(existsSync(file)).toBe(true);
  const meta=await sharp(file).metadata();
  expect(meta.format).toBe('jpeg');
  expect([meta.width,meta.height]).toEqual([NEWS_CARD_SMALL.width,NEWS_CARD_SMALL.height]);
  expect(statSync(file).size).toBeLessThan(40*1024);
  // The small variant is for the page only: structured data and og stay at 1200px or wider.
  expect(newsCardCrops(kind).map(crop=>crop.url).join(' ')).not.toContain(NEWS_CARD_SMALL.file);
 });
});

describe('story card markup',()=>{
 it('is fetched at high priority, and phones get the 800px variant',()=>{
  const html=renderToStaticMarkup(StoryCard({kind:'kenya'}));
  expect(html).toContain('fetchPriority="high"');
  expect(html).toContain('srcSet="/news-cards/kenya-v1-16x9-800.jpg 800w, /news-cards/kenya-v1-16x9.jpg 1600w"');
  expect(html).toContain('sizes="(max-width:600px) 94vw, 560px"');
  expect(html).toContain('src="/news-cards/kenya-v1-16x9.jpg"');
 });
 it('outranks the brief route’s `.report figure` frame, so the card has no second border',()=>{
  const css=readFileSync(join(process.cwd(),'app/news/[slug]/StoryCard.module.css'),'utf8');
  const rule=css.match(/\.card\.card\{([^}]*)\}/)?.[1]??'';
  expect(rule).toMatch(/padding:0/);
  expect(rule).toMatch(/border:0/);
 });
});

describe('choosing a card',()=>{
 it('recognises automated chart stories by source, slug or headline',()=>{
  expect(isChartStory({newsSources:[{id:'chart-track'}]})).toBe(true);
  expect(isChartStory({slug:'jose-chameleone-tubonge-no-4-tz-apple-music-chart-f98b34af'})).toBe(true);
  expect(isChartStory({slug:'no-12-ke-apple-music-chart-0a1b2c3d'})).toBe(true);
  expect(isChartStory({headline:'Fixture artist’s “Song” ranks No. 4 on the Tanzania songs chart'})).toBe(true);
  expect(isChartStory({slug:'fictional-artist-confirms-nairobi-show-1a2b3c4d',headline:'Fictional artist confirms Nairobi show'})).toBe(false);
 });
 it('falls back to the brief card, or the story’s edition card',()=>{
  expect(newsCardKind({slug:'x',newsSources:[{id:'chart-track'}],newsCountry:'KE'})).toBe('chart');
  expect(newsCardKind({brief:true,newsCountry:'KE'})).toBe('brief');
  expect(newsCardKind({})).toBe('brief');
  expect(newsCardKind({newsCountry:'KE'})).toBe('kenya');
  expect(newsCardKind({newsCountry:'UG'})).toBe('east-africa');
  expect(newsCardKind({newsCountry:'GB'})).toBe('global');
 });
 it('names no third party in alt text and serves every crop from our domain',()=>{
  for(const kind of NEWS_CARD_KINDS){
   expect(newsCardAlt(kind)).toMatch(/^Urban News .*graphic$/);
   expect(newsCardAlt(kind)).not.toMatch(/apple|spotify|boomplay|audiomack|youtube/i);
   for(const crop of newsCardCrops(kind))expect(crop.url).toMatch(/^https:\/\/urbangangtour\.co\.ke\/news-cards\//);
  }
 });
 it('keeps a story’s own photo ahead of any card',()=>{
  expect(storyImageCrops({image:'/news/photos/story.webp',newsSources:[{id:'chart-track'}]})[0].url).toContain('/cdn-cgi/image/width=1200,height=675');
  expect(storyOgImage({image:'',newsSources:[{id:'chart-track'}]})).toEqual({url:'https://urbangangtour.co.ke/news-cards/chart-v1-16x9.jpg',width:1600,height:900});
 });
});

describe('newsroom brief route',()=>{
 it('carries the brief card in JSON-LD, og and twitter, with +03:00 dates and no fractional seconds',async()=>{
  const meta=await briefMetadata(params);
  const wide='https://urbangangtour.co.ke/news-cards/brief-v1-16x9.jpg';
  expect(meta.openGraph).toMatchObject({images:[{url:wide,width:1600,height:900,alt:'Urban News daily brief graphic'}],publishedTime:'2026-12-03T08:14:22+03:00',modifiedTime:'2026-12-03T08:14:22+03:00'});
  expect(meta.twitter).toMatchObject({images:[wide]});
  expect(JSON.stringify(meta)).not.toContain('poster.png');

  const html=renderToStaticMarkup(await BriefPage(params));
  const article=ldBlocks(html).find(block=>block['@type']==='NewsArticle');
  expect(article.image).toEqual(['16x9','4x3','1x1'].map(crop=>`https://urbangangtour.co.ke/news-cards/brief-v1-${crop}.jpg`));
  expect(article.datePublished).toBe('2026-12-03T08:14:22+03:00');
  expect(article.dateModified).toBe('2026-12-03T08:14:22+03:00');
  expect(JSON.stringify(article)).not.toMatch(/\d{2}:\d{2}:\d{2}\.\d+/);
  expect(html).toContain('data-news-card="brief"');
  expect(html).toContain('alt="Urban News daily brief graphic"');
  expect(html).toMatch(/<img[^>]*src="\/news-cards\/brief-v1-16x9\.jpg"[^>]*width="1600"[^>]*height="900"[^>]*decoding="async"/);
  expect(html).not.toContain('poster.png');
 });
 it('uses the chart card for a chart brief',async()=>{
  state.brief=brief({headline:'Fixture artist’s “Song” ranks No. 2 on the Kenya songs chart'});
  const html=renderToStaticMarkup(await BriefPage(params));
  expect(ldBlocks(html).find(block=>block['@type']==='NewsArticle').image[0]).toBe('https://urbangangtour.co.ke/news-cards/chart-v1-16x9.jpg');
  expect(html).toContain('alt="Urban News chart graphic"');
 });
 it('keeps the story’s own photo when it has one',async()=>{
  state.photo={path:'/news/brief/2026-12-03/0123456789abcdef01234567/photo/960',alt:'Fixture photo',credit:'Fixture',source:'https://example.com/p',license:'https://creativecommons.org/licenses/by/4.0/',licenseLabel:'CC BY 4.0'};
  const meta=await briefMetadata(params);
  expect(meta.openGraph).toMatchObject({images:[{url:'https://urbangangtour.co.ke/news/brief/2026-12-03/0123456789abcdef01234567/photo/960',alt:'Fixture photo'}]});
  const html=renderToStaticMarkup(await BriefPage(params));
  expect(ldBlocks(html).find(block=>block['@type']==='NewsArticle').image).toEqual(['https://urbangangtour.co.ke/news/brief/2026-12-03/0123456789abcdef01234567/photo/960']);
  expect(html).not.toContain('data-news-card');
 });
});
