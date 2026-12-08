import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

const s=vi.hoisted(()=>({q:vi.fn(),position:vi.fn(),remember:vi.fn(),recall:vi.fn(),briefKeys:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:s.q,qSchema:async()=>undefined,hasDb:()=>true}));
vi.mock('@/lib/server/microcache',()=>({invalidate:()=>{},cached:async(_k:string,_t:number,fn:()=>unknown)=>fn()}));
vi.mock('@/lib/server/urban-news-store',()=>({ensureUrbanNewsSchema:async()=>undefined}));
vi.mock('@/lib/server/news-engine/intake',()=>({nextFeedPosition:s.position,rememberHeadlines:s.remember,recallHeadlines:s.recall}));
vi.mock('@/lib/server/urban-news-briefs',()=>({getBriefEventKeys:s.briefKeys}));

function rss(items:{title:string;link:string;minutesAgo:number}[]){
 return '<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>'+items.map(item=>`<item><title>${item.title}</title><link>${item.link}</link><pubDate>${new Date(Date.now()-item.minutesAgo*60_000).toUTCString()}</pubDate></item>`).join('')+'</channel></rss>';
}
beforeEach(()=>{for(const fn of Object.values(s))fn.mockReset();s.briefKeys.mockResolvedValue(new Map())});
afterEach(()=>{vi.unstubAllGlobals()});

describe('claimed sources (Group C)',()=>{
 it('claims a URL a brief already cites, and a re-linked (www / bbc.co.uk) report already used',async()=>{
  const {claimedSourceUrls}=await import('@/lib/server/news-engine/store');
  s.q.mockResolvedValue([{url:'https://www.bbc.co.uk/news/entertainment-1',normalized:'https://bbc.com/news/entertainment-1'}]);
  s.briefKeys.mockResolvedValue(new Map([['url|https://nation.africa/kenya/life/sawe-award','/news/brief/2026-11-30/a718e86203b96bd82f16ecb4']]));
  const claimed=await claimedSourceUrls(['https://www.bbc.com/news/entertainment-1','https://www.nation.africa/kenya/life/sawe-award?utm_source=x','https://www.tuko.co.ke/new-story']);
  expect([...claimed].sort()).toEqual(['https://www.bbc.com/news/entertainment-1','https://www.nation.africa/kenya/life/sawe-award?utm_source=x']);
  const [sql,params]=s.q.mock.calls.at(-1)!;
  expect(sql).toContain('normalized_url=ANY($2::text[])');
  expect(params[1]).toContain('https://bbc.com/news/entertainment-1');
 });
 it('claims an Apple track a brief already covers',async()=>{
  const {claimedSourceUrls}=await import('@/lib/server/news-engine/store');
  s.q.mockResolvedValue([]);
  s.briefKeys.mockResolvedValue(new Map([['chart|1790000002','/news/brief/2026-11-27/ad20f3c20a11ff05d0936f2f']]));
  expect([...await claimedSourceUrls(['https://music.apple.com/ke/album/finale/1790000001?i=1790000002'])]).toHaveLength(1);
 });
 it('works before the brief lane ships getBriefEventKeys',async()=>{
  const {briefEventKeys}=await import('@/lib/server/news-engine/store');
  s.briefKeys.mockRejectedValue(Error('not yet'));
  expect((await briefEventKeys()).size).toBe(0);
 });
});

describe('engine intake without feeds.json',()=>{
 it('reads the next 8 feeds from the Postgres cursor, remembers them, and ignores a stale mirror',async()=>{
  const {ENGINE_FEEDS,readEngineHeadlines}=await import('@/lib/server/urban-news-market-sources');
  s.position.mockResolvedValue(8);
  s.remember.mockResolvedValue(undefined);
  const stored={url:'https://www.ghafla.co.ke/stored/',title:'Khaligraph Jones unveils Invisible Currency album',publisher:'Ghafla Kenya',country:'KE',language:'English',observedAt:new Date(Date.now()-50*60_000).toISOString(),publishedAt:new Date(Date.now()-50*60_000).toISOString(),provider:'publisher_feed' as const,feedId:'ghafla-kenya',owner:'ghafla'};
  const sensitive={...stored,url:'https://www.ghafla.co.ke/s/',title:'Singer arrested after Nairobi show',sensitive:true};
  s.recall.mockResolvedValue([stored,sensitive]);
  const requested:string[]=[];
  vi.stubGlobal('fetch',async(url:string)=>{
   requested.push(url);
   // A day-old mirror: none of it may reach the engine.
   if(url.includes('raw.githubusercontent.com'))return new Response(JSON.stringify({charts:{},press:{'tuko-entertainment':rss([{title:'Old mirror story about Sauti Sol',link:'https://www.tuko.co.ke/entertainment/old',minutesAgo:24*60}])}}),{headers:{'Content-Type':'application/json'}});
   if(url===ENGINE_FEEDS[8].url)return new Response(rss([{title:'Diamond Platnumz announces Nairobi concert date',link:'https://www.matookerepublic.com/x/',minutesAgo:5}]),{headers:{'Content-Type':'application/rss+xml'}});
   return new Response('missing',{status:404,headers:{'Content-Type':'text/html'}});
  });
  const tainted:string[]=[];
  const rows=await readEngineHeadlines(0,8,undefined,tainted);
  expect(s.position).toHaveBeenCalledWith(8,ENGINE_FEEDS.length);
  expect(requested.filter(url=>!url.includes('raw.githubusercontent.com'))).toEqual(ENGINE_FEEDS.slice(8,16).map(feed=>feed.url));
  expect(ENGINE_FEEDS[8].id).toBe('matooke-entertainment');
  // Sensitive titles are story material now (owner decision, 3 Dec 2026); the publication policy decides.
  expect(rows.map(row=>row.url).sort()).toEqual(['https://www.ghafla.co.ke/s/','https://www.ghafla.co.ke/stored/','https://www.matookerepublic.com/x/']);
  expect(s.remember).toHaveBeenCalledWith([expect.objectContaining({url:'https://www.matookerepublic.com/x/',feedId:'matooke-entertainment'})]);
  expect(tainted).toEqual([]);
  expect(rows.find(row=>row.url==='https://www.ghafla.co.ke/s/')).not.toHaveProperty('sensitive');
 });
 it('uses a fresh mirror (generatedAt under 45 minutes) as an extra source',async()=>{
  const {readEngineHeadlines}=await import('@/lib/server/urban-news-market-sources');
  vi.resetModules();
  s.position.mockResolvedValue(0);s.remember.mockResolvedValue(undefined);s.recall.mockResolvedValue([]);
  vi.stubGlobal('fetch',async(url:string)=>url.includes('raw.githubusercontent.com')
   ?new Response(JSON.stringify({generatedAt:new Date(Date.now()-10*60_000).toISOString(),charts:{},press:{'tuko-entertainment':rss([{title:'Sauti Sol announce reunion tour dates',link:'https://www.tuko.co.ke/entertainment/s',minutesAgo:120}])}}),{headers:{'Content-Type':'application/json'}})
   :new Response('missing',{status:404,headers:{'Content-Type':'text/html'}}));
  const fresh=await (await import('@/lib/server/urban-news-market-sources')).readEngineHeadlines(0,2);
  expect(fresh.map(row=>row.url)).toEqual(['https://www.tuko.co.ke/entertainment/s']);
  expect(typeof readEngineHeadlines).toBe('function');
 });
});

describe('C4 event table and run log',()=>{
 it('returns the owning event instead of claiming a key another story holds',async()=>{
  const {claimEvent,findEvent,touchEvent,slugFromRef,candidateFromRef}=await import('@/lib/server/news-events');
  s.q.mockResolvedValueOnce([{event_key:'chart|1',story_ref:'/news/brief/2026-11-27/ad20f3c2',lane:'brief',first_published:'2026-11-27T00:00:00Z',last_updated:'2026-11-27T00:00:00Z',inserted:false}]);
  expect(await claimEvent(['chart|1','url|https://x.example/a'],'/news/song-1','chart')).toEqual({claimed:false,event:expect.objectContaining({storyRef:'/news/brief/2026-11-27/ad20f3c2',lane:'brief'})});
  s.q.mockResolvedValueOnce([{event_key:'chart|1',story_ref:'/news/song-1',lane:'chart',first_published:'2026-12-03T00:00:00Z',last_updated:'2026-12-03T00:00:00Z',inserted:true}]);
  expect(await claimEvent(['chart|1'],'/news/song-1','chart')).toEqual({claimed:true,keys:1});
  s.q.mockResolvedValueOnce([]);
  expect(await findEvent(['not a key',''])).toBeNull();
  expect(s.q).toHaveBeenCalledTimes(2);
  s.q.mockResolvedValueOnce([]);
  expect(await touchEvent('chart|1','/news/song-1')).toBe(false);
  expect(s.q.mock.calls.at(-1)![0]).toMatch(/^UPDATE urban_news_events/);
  await expect(claimEvent(['chart|1'],'/news/x','other' as never)).rejects.toThrow('invalid_news_event');
  expect(slugFromRef('/news/khaligraph-jones-1')).toBe('khaligraph-jones-1');
  expect(slugFromRef('/news/brief/2026-11-27/ad20f3c2')).toBeNull();
  expect(candidateFromRef('candidate:b2222222-2222-4222-8222-222222222222')).toBe('b2222222-2222-4222-8222-222222222222');
 });
 it('logs a pass with counts only and never throws',async()=>{
  const {startEngineRun,finishEngineRun,lastEngineRunAt}=await import('@/lib/server/news-events');
  s.q.mockResolvedValue([]);
  const id=await startEngineRun();
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await finishEngineRun(id,'complete',{engine_published:1,engine_code:'daily_story_limit',secret:{nested:true},'bad key':1});
  const [sql,params]=s.q.mock.calls.find(call=>String(call[0]).startsWith('UPDATE urban_news_engine_runs'))!;
  expect(sql).toContain('finished_at=now()');
  expect(JSON.parse(params[2])).toEqual({engine_published:1,engine_code:'daily_story_limit'});
  s.q.mockResolvedValueOnce([{id,started_at:'2026-12-03T11:00:00Z',finished_at:null,state:'running',counts:{}}]);
  expect(await lastEngineRunAt()).toBe('2026-12-03T11:00:00.000Z');
  s.q.mockRejectedValue(Error('db down'));
  expect(await startEngineRun()).toBeNull();
  expect(await lastEngineRunAt()).toBeNull();
 });
});