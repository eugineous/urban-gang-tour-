import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import seed from '../data/urban-news-local-briefs.json';
const kv=vi.hoisted(()=>({copies:new Map<string,string>()}));
vi.mock('@opennextjs/cloudflare',()=>({getCloudflareContext:()=>({env:{UGT_MEDIA:{get:async(key:string)=>kv.copies.get(key)??null}}})}));
// Retract the fourth bundled brief only.
vi.mock('../data/urban-news-retractions.json',async()=>{const rows=(await import('../data/urban-news-local-briefs.json')).default;return {default:{ids:[rows[3].id]}}});
import {getBriefArchive,getNewsSnapshotHealth,getPublisherBrief,getPublisherBriefStatus,getPublisherBriefs,isRetractedBrief,parsePublisherBriefs,publisherBriefHref} from '../lib/server/urban-news-briefs';
import {newsSnapshotKey} from '../news-snapshot.mjs';
import {invalidate} from '../lib/server/microcache';

type Brief=Parameters<typeof publisherBriefHref>[0];
const live=seed[2] as Brief,gone=seed[3] as Brief;
const [day,id]=publisherBriefHref(live).split('/').slice(-2);
const [goneDay,goneId]=publisherBriefHref(gone).split('/').slice(-2);
const otherId='ab'.repeat(12);
function reset(){for(const key of ['urban-news:local-edition','urban-news:brief-archive','urban-news:snapshot-health','urban-news:edition:'+day,'urban-news:edition:'+goneDay])invalidate(key);kv.copies.clear();}
beforeEach(()=>{reset();vi.useFakeTimers({toFake:['Date']}).setSystemTime(new Date(Date.parse(live.publishedAt)+60000));vi.spyOn(console,'warn').mockImplementation(()=>{});});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();vi.restoreAllMocks();reset();});

it('#26 a retracted Git-lane id never renders from the feed, the bundled copy or its URL',async()=>{
 expect(isRetractedBrief(gone.id)).toBe(true);
 expect(parsePublisherBriefs([live,gone]).map(brief=>brief.id)).toEqual([live.id]);
 // Even when the live feed (stale branch copy) still carries it.
 vi.stubGlobal('fetch',async(url:string)=>Response.json(url.endsWith('latest-briefs.json')||url.endsWith('archive-briefs.json')?[live,gone]:{day:goneDay,stories:[gone]}));
 expect((await getPublisherBriefs()).some(brief=>brief.id===gone.id)).toBe(false);
 expect((await getBriefArchive()).some(brief=>brief.id===gone.id)).toBe(false);
 expect(await getPublisherBrief(goneDay,goneId)).toBeUndefined();
 expect(await getPublisherBriefStatus(goneDay,goneId)).toEqual({missing:true});
});

it('#25 tells a confirmed absence apart from a failed read',async()=>{
 // Edition file 404: a real absence.
 vi.stubGlobal('fetch',async(url:string)=>url.endsWith('latest-briefs.json')?Response.json([]):new Response('',{status:404}));
 expect(await getPublisherBriefStatus(day,otherId)).toEqual({missing:true});
 reset();
 // Every origin read fails and there is no KV copy: unavailable, not a 404.
 vi.stubGlobal('fetch',async()=>new Response('',{status:503}));
 expect(await getPublisherBriefStatus(day,otherId)).toEqual({unavailable:true});
 // A bundled story still renders during the outage.
 expect(await getPublisherBriefStatus(day,id)).toMatchObject({brief:{id:live.id}});
 expect(await getPublisherBrief(day,id)).toMatchObject({id:live.id});
 expect(await getPublisherBriefStatus('2026-02-31x',otherId)).toEqual({missing:true});
});

it('#9/#22 logs a swallowed latest-briefs failure before serving the bundled copy',async()=>{
 vi.stubGlobal('fetch',async()=>new Response('',{status:500}));
 expect((await getPublisherBriefs()).some(brief=>brief.id===live.id)).toBe(true);
 expect(console.warn).toHaveBeenCalledWith('[urban-news] latest-briefs unavailable, serving bundled copy','news_edition_unavailable');
});

it('#49 snapshot health reports which source answered and never the bundled copy',async()=>{
 vi.stubGlobal('fetch',async()=>Response.json([live]));
 expect(await getNewsSnapshotHealth()).toEqual({snapshotReadable:true,snapshotSource:'origin',snapshotLatestPublishedAt:live.publishedAt,snapshotLatestSourceDate:live.sourceDate});
 reset();
 vi.stubGlobal('fetch',async()=>new Response('',{status:503}));
 expect(await getNewsSnapshotHealth()).toMatchObject({snapshotReadable:false,snapshotSource:'none',snapshotLatestPublishedAt:null});
 reset();
 kv.copies.set(newsSnapshotKey('latest-briefs.json'),JSON.stringify([live]));
 expect(await getNewsSnapshotHealth()).toMatchObject({snapshotReadable:true,snapshotSource:'kv'});
});

it('backs off failed public feeds while keeping health checks independent and recovering promptly', async () => {
 const fetch = vi.fn(async () => new Response(null, {status:503}));
 vi.stubGlobal('fetch',fetch);
 await getBriefArchive();
 await getBriefArchive();
 expect(fetch).toHaveBeenCalledTimes(2); // one each for latest and archive
 expect((await getNewsSnapshotHealth()).snapshotReadable).toBe(false);
 expect(fetch).toHaveBeenCalledTimes(3);
 vi.setSystemTime(Date.now()+30001);
 fetch.mockImplementation(async()=>Response.json([]));
 vi.mocked(console.warn).mockClear();
 await getPublisherBriefs();
 await getBriefArchive();
 expect(fetch).toHaveBeenCalledTimes(5);
 expect(console.warn).not.toHaveBeenCalled();
});
