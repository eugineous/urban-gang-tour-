import {createHash} from 'node:crypto';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('@opennextjs/cloudflare',()=>({getCloudflareContext:()=>({env:{}})}));
import reports from '../data/urban-news-reports.json';
import repairs from '../data/urban-news-archive-repairs.json';
import merges from '../data/urban-news-merges.json';
import {briefContentHash,briefMergeTarget,briefModifiedAt,bundledReportIdValid,getBriefArchive,getBriefEventKeys,getPublisherBrief,getPublisherBriefRedirect,getPublisherBriefs,newsMergeTarget,parsePublisherBriefs,publisherBriefHref,type PublisherBrief} from '../lib/server/urban-news-briefs';
import {invalidate} from '../lib/server/microcache';

const bundled=[...reports,...repairs] as (PublisherBrief&{originUrl?:string;contentHash?:string})[];
const byId=(id:string)=>bundled.find(row=>row.id===id)!;
const caches=['urban-news:local-edition','urban-news:brief-archive','urban-news:brief-index','urban-news:brief-event-keys'];
const sha=(url:string)=>createHash('sha256').update(url).digest('hex').slice(0,24);
let feed:{latest:unknown;archive:unknown}={latest:[],archive:[]};
beforeEach(()=>{
 for(const key of caches)invalidate(key);
 feed={latest:[],archive:[]};
 vi.spyOn(console,'warn').mockImplementation(()=>{});vi.spyOn(console,'info').mockImplementation(()=>{});
 vi.stubGlobal('fetch',async(url:string)=>url.endsWith('latest-briefs.json')?Response.json(feed.latest):url.endsWith('archive-briefs.json')?Response.json(feed.archive):new Response('',{status:404}));
});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();vi.restoreAllMocks();for(const key of caches)invalidate(key);});

it('C2 maps the Apple track of each brief/chart pair to the brief that survives',async()=>{
 const keys=await getBriefEventKeys();
 expect(keys.get('chart|6824504051')).toBe('/news/brief/2026-11-27/bea1c1bd2577f0853377069a');
 expect(keys.get('chart|6825750250')).toBe('/news/brief/2026-11-27/3d086ab8596c1128b2c67c80');
 expect(keys.get('chart|6816237760')).toBe('/news/brief/2026-11-27/ad20f3c20a11ff05d0936f2f');
 // The 2Baba album and every merged track brief's article point at the album story.
 expect(keys.get('album|6832381363')).toBe('/news/brief/2026-11-29/fdfd3dec834c728d5b1ac4f4');
 expect(keys.get('url|https://notjustok.com/lyrics/permit-me-lyrics-by-2baba')).toBe('/news/brief/2026-11-29/fdfd3dec834c728d5b1ac4f4');
 // Chart pages are cited by many stories and never identify one.
 expect([...keys.keys()].some(key=>key.includes('chartstats.com')||key.includes('rss.marketingtools'))).toBe(false);
});

it('applies the owner-approved merge map with redirects and keeps every record',async()=>{
 for(const [from,row] of Object.entries(merges.briefs)){
  const source=byId(from),target=bundled.find(brief=>publisherBriefHref(brief)===row.to);
  expect(source,from).toBeTruthy();
  expect(target,row.to).toBeTruthy();
  expect(briefMergeTarget(from)).toBe(row.to);
  const [day]=publisherBriefHref(source).split('/').slice(-2);
  expect(await getPublisherBriefRedirect(day,from)).toBe(row.to);
  // The record still resolves for anyone who asks for it directly.
  expect((await getPublisherBrief(day,from))?.id).toBe(from);
 }
 const listed=new Set([...(await getBriefArchive()),...(await getPublisherBriefs())].map(brief=>brief.id));
 for(const from of Object.keys(merges.briefs))expect(listed.has(from),from).toBe(false);
 expect(listed.has('fdfd3dec834c728d5b1ac4f4')).toBe(true);
 expect(listed.has('a718e86203b96bd82f16ecb4')).toBe(true);
 // The surviving story is untouched by a redirect.
 expect(await getPublisherBriefRedirect('2026-11-29','fdfd3dec834c728d5b1ac4f4')).toBeUndefined();
});

it('the three brief/chart pairs keep the richer brief: chart posts redirect to it',()=>{
 expect(newsMergeTarget('ibraah-s-usela-ranks-no-1-on-apple-music-s-tanzania-songs-chart-31f0c682')).toBe('/news/brief/2026-11-27/bea1c1bd2577f0853377069a');
 expect(newsMergeTarget('bien-s-i-ll-be-okay-leads-apple-music-s-kenya-songs-chart-5b009a26')).toBe('/news/brief/2026-11-27/ad20f3c20a11ff05d0936f2f');
 expect(Object.keys(merges.posts)).toHaveLength(3);
 for(const row of Object.values(merges.posts))expect(bundled.some(brief=>publisherBriefHref(brief)===row.to)).toBe(true);
 // Proposals are listed only: nothing in them redirects.
 expect(newsMergeTarget('asake-s-forgiveness-ranks-no-2-on-apple-music-s-nigeria-songs-chart-bea159e4')).toBeUndefined();
});

it('the Sawe pair is one updated story',()=>{
 const sawe=byId('a718e86203b96bd82f16ecb4');
 expect(sawe.paragraphs!.join(' ')).toContain('59 minutes and one second');
 expect(briefModifiedAt(sawe)).toBe('2026-12-03T11:45:00+00:00');
});

it('every bundled report keeps the id of the article it was first built from',()=>{
 for(const row of bundled)expect(bundledReportIdValid(row),row.id).toBe(true);
 // 1c87bd1d was a concert preview rewritten in place after the show: its id comes from the preview URL.
 const kodong=byId('1c87bd1df16d7af93e559445');
 expect(sha(kodong.originUrl!)).toBe(kodong.id);
 expect(bundledReportIdValid({...kodong,originUrl:undefined})).toBe(false);
});

it('dateModified moves only with the content: every bundled report carries its content hash',()=>{
 for(const row of bundled)expect(row.contentHash,row.id).toBe(briefContentHash(row));
 // A story nobody edited has no revision date.
 const untouched=byId('3d086ab8596c1128b2c67c80');
 expect(untouched.updatedAt).toBeUndefined();
 expect(briefModifiedAt(untouched)).toBe(untouched.publishedAt);
});

const publishedAt='2026-12-03T10:00:00+03:00';
function feedBrief(url:string,extra:Partial<PublisherBrief>={}){
 return {id:sha(url),country:'NG',topic:'Music',publisher:'NotJustOk',url,sourceHeadline:'Fixture act releases new album ‘Fixture’',
  headline:'Fixture act releases “Fixture”',body:'Fixture act released “Fixture” this week, the catalogue shows.',sourceDate:'2026-12-03T08:00:00+03:00',publishedAt,
  paragraphs:['One fixture paragraph for the release.','Two fixture paragraph for the release.'],
  references:[{url:'https://music.apple.com/ng/album/fixture/9990001',label:'Apple Music · Fixture tracklist'}],photo:'2baba-idoma-2014',kind:'reported',...extra};
}

it('two outlets reporting the same album collapse into one brief whose URL the other redirects to',async()=>{
 vi.useFakeTimers({toFake:['Date']}).setSystemTime(new Date('2026-12-03T09:00:00Z'));
 const first=feedBrief('https://notjustok.com/songs/albums/fixture-act-fixture');
 const second=feedBrief('https://notjustok.com/lyrics/fixture-song-lyrics-by-fixture-act',{paragraphs:['Only one paragraph here.','And a second.'],body:'A shorter fixture body.'});
 expect(parsePublisherBriefs([first,second])).toHaveLength(2);
 feed.latest=[first,second];feed.archive=[first,second];
 const live=(await getPublisherBriefs()).filter(brief=>brief.id===first.id||brief.id===second.id);
 expect(live.map(brief=>brief.id)).toEqual([first.id]);
 expect(await getPublisherBriefRedirect('2026-12-03',second.id)).toBe('/news/brief/2026-12-03/'+first.id);
 expect(await getPublisherBriefRedirect('2026-12-03',first.id)).toBeUndefined();
 expect((await getBriefEventKeys()).get('album|9990001')).toBe('/news/brief/2026-12-03/'+first.id);
});

it('accepts the Kenya, Uganda and Tanzania engine feeds the brief lane now reads, on their own hosts only',()=>{
 const tuko=feedBrief('https://www.tuko.co.ke/entertainment/123-fixture',{country:'KE',publisher:'Tuko'});
 const nile=feedBrief('https://nilepost.co.ug/entertainment/456/fixture',{country:'UG',publisher:'Nile Post'});
 const daily=feedBrief('https://dailynews.co.tz/fixture-story',{country:'TZ',publisher:'Daily News Tanzania'});
 const wrongHost=feedBrief('https://www.standardmedia.co.ke/entertainment/789',{country:'KE',publisher:'Tuko'});
 vi.useFakeTimers({toFake:['Date']}).setSystemTime(new Date('2026-12-03T09:00:00Z'));
 expect(parsePublisherBriefs([tuko,nile,daily,wrongHost]).map(brief=>brief.publisher)).toEqual(['Tuko','Nile Post','Daily News Tanzania']);
});
