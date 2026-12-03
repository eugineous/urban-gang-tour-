import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ENGINE_BLOCKED,ENGINE_FEEDS,ENGINE_SENSITIVE} from '@/lib/server/urban-news-market-sources';

afterEach(()=>{vi.unstubAllGlobals();vi.resetModules()});

function rss(items:{title:string;link:string;minutesAgo:number}[]){
 return '<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>'+items.map(item=>`<item><title>${item.title}</title><link>${item.link}</link><pubDate>${new Date(Date.now()-item.minutesAgo*60_000).toUTCString()}</pubDate></item>`).join('')+'</channel></rss>';
}

describe('engine feed allowlist',()=>{
 it('has unique ids, https URLs and Kenya, East Africa and global coverage',()=>{
  const ids=ENGINE_FEEDS.map(feed=>feed.id);
  expect(new Set(ids).size).toBe(ids.length);
  for(const feed of ENGINE_FEEDS){expect(feed.url).toMatch(/^https:\/\//);expect(feed.owner).toMatch(/^[a-z0-9-]+$/)}
  const countries=new Set(ENGINE_FEEDS.map(feed=>feed.country));
  for(const code of ['KE','UG','TZ','RW','BI','SS','SO','ET','GB','US','NG'])expect(countries.has(code)).toBe(true);
  expect(ENGINE_FEEDS.filter(feed=>feed.country==='KE').length).toBeGreaterThanOrEqual(6);
 });
 it('matches the collector script feed list exactly',()=>{
  const python=readFileSync('scripts/collect-news-feeds.py','utf8');
  const block=python.slice(python.indexOf('ENGINE_FEEDS = {'),python.indexOf('}',python.indexOf('ENGINE_FEEDS = {')));
  const collected=Object.fromEntries([...block.matchAll(/'([a-z0-9-]+)': '([^']+)'/g)].map(match=>[match[1],match[2]]));
  expect(collected).toEqual(Object.fromEntries(ENGINE_FEEDS.map(feed=>[feed.id,feed.url])));
 });
 it('blocks gambling, betting and adult material but keeps the BET Awards',()=>{
  for(const text of ['Tushinde Bingo winner','SportPesa jackpot','Betting firm signs artist','Casino night','porn star','OnlyFans creator'])expect(ENGINE_BLOCKED.test(text)).toBe(true);
  expect(ENGINE_BLOCKED.test('Burna Boy wins at the BET Awards')).toBe(false);
  expect(ENGINE_SENSITIVE.test('Singer arrested in Kampala')).toBe(true);
  expect(ENGINE_SENSITIVE.test('Jose Chameleone dies at 47')).toBe(false);
 });
});

describe('engine intake',()=>{
 it('reads the collector mirror, cleans titles and drops blocked or stale items without fetching article pages',async()=>{
  const press={
   'tuko-entertainment':rss([
    {title:'Khaligraph Jones drops &amp;amp; celebrates &#39;Invisible Currency&#39; album',link:'https://www.tuko.co.ke/entertainment/1-k',minutesAgo:30},
    {title:'Tushinde Bingo names weekly winner',link:'https://www.tuko.co.ke/entertainment/2-b',minutesAgo:20},
    {title:'Old album story from last week',link:'https://www.tuko.co.ke/entertainment/3-o',minutesAgo:60*60},
    {title:'Off-host story',link:'https://elsewhere.example/story',minutesAgo:10},
   ]),
   'ghafla-kenya':rss([{title:'Khaligraph Jones unveils Invisible Currency album',link:'https://www.ghafla.co.ke/khaligraph/',minutesAgo:15}]),
  };
  const requested:string[]=[];
  vi.stubGlobal('fetch',async(url:string)=>{
   requested.push(url);
   if(url.includes('raw.githubusercontent.com'))return new Response(JSON.stringify({charts:{},press}),{headers:{'Content-Type':'application/json'}});
   return new Response('missing',{status:404,headers:{'Content-Type':'text/html'}});
  });
  const {readEngineHeadlines}=await import('@/lib/server/urban-news-market-sources');
  const rows=await readEngineHeadlines(0,2);
  expect(rows.map(row=>row.url).sort()).toEqual(['https://www.ghafla.co.ke/khaligraph/','https://www.tuko.co.ke/entertainment/1-k']);
  const tuko=rows.find(row=>row.feedId==='tuko-entertainment')!;
  expect(tuko).toMatchObject({owner:'tuko',publisher:'Tuko',country:'KE',provider:'publisher_feed'});
  expect(tuko.title).toBe("Khaligraph Jones drops & celebrates 'Invisible Currency' album");
  expect(requested.filter(url=>!url.includes('raw.githubusercontent.com'))).toHaveLength(2);
  expect(requested.every(url=>url.includes('raw.githubusercontent.com')||ENGINE_FEEDS.some(feed=>feed.url===url))).toBe(true);
 });
});
