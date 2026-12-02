import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({snapshot:{snapshotReadable:true,snapshotSource:'origin',snapshotLatestPublishedAt:null as string|null,snapshotLatestSourceDate:null as string|null},stories:[] as unknown[],db:false,latest:null as string|null,dbFails:false}));
vi.mock('@/lib/server/urban-news-briefs',()=>({getNewsSnapshotHealth:async()=>state.snapshot,getPublisherBriefs:async()=>state.stories,isFullNewsReport:()=>true}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>state.db,q:async()=>{if(state.dbFails)throw Error('db down');return [{latest:state.latest}]}}));
import {GET} from '@/app/api/health/news/route';
import {invalidate} from '@/lib/server/microcache';

const call=async()=>{const response=await GET(new Request('https://urbangangtour.co.ke/api/health/news',{headers:{'CF-Connecting-IP':'203.0.113.'+Math.floor(Math.random()*250)}}));return {status:response.status,body:await response.json()}};
const hoursAgo=(h:number)=>new Date(Date.now()-h*3600_000).toISOString();
beforeEach(()=>{vi.stubEnv('URBAN_NEWS_ENABLED','true');invalidate('urban-news:health-db-latest');Object.assign(state,{snapshot:{snapshotReadable:true,snapshotSource:'origin',snapshotLatestPublishedAt:null,snapshotLatestSourceDate:null},stories:[],db:false,latest:null,dbFails:false});vi.spyOn(console,'warn').mockImplementation(()=>{});});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});

it('#49 a quiet news window is 200 "quiet", not an outage',async()=>{
 state.snapshot.snapshotLatestPublishedAt=hoursAgo(80);
 expect(await call()).toMatchObject({status:200,body:{status:'quiet',fresh48h:false,fullReportCurrent:false,snapshotSource:'origin'}});
});
it('#22 an unreadable Git snapshot (origin and KV) is 503 "source_unreachable"',async()=>{
 state.snapshot={snapshotReadable:false,snapshotSource:'none',snapshotLatestPublishedAt:null,snapshotLatestSourceDate:null};
 expect(await call()).toMatchObject({status:503,body:{status:'source_unreachable',snapshotReadable:false}});
});
it('#9 serving from the KV mirror is visible as degraded',async()=>{
 state.snapshot={...state.snapshot,snapshotSource:'kv',snapshotLatestPublishedAt:hoursAgo(2)};
 expect(await call()).toMatchObject({status:200,body:{status:'degraded',snapshotSource:'kv'}});
});
it('#49 counts the database lane and reports a database failure',async()=>{
 state.db=true;state.latest=hoursAgo(3);
 expect(await call()).toMatchObject({status:200,body:{status:'current',fresh48h:true,dbReadable:true,dbLatestPublishedAt:state.latest}});
 invalidate('urban-news:health-db-latest');state.dbFails=true;
 expect(await call()).toMatchObject({status:200,body:{status:'degraded',snapshotReadable:true,dbReadable:false}});
});
it('#49 an unreadable snapshot with a healthy database is 200 "degraded"',async()=>{
 state.snapshot={snapshotReadable:false,snapshotSource:'none',snapshotLatestPublishedAt:null,snapshotLatestSourceDate:null};state.db=true;state.latest=hoursAgo(3);
 expect(await call()).toMatchObject({status:200,body:{status:'degraded',snapshotReadable:false,dbReadable:true}});
});
it('#49 both lanes unreadable is 503 "source_unreachable"',async()=>{
 state.snapshot={snapshotReadable:false,snapshotSource:'none',snapshotLatestPublishedAt:null,snapshotLatestSourceDate:null};state.db=true;state.dbFails=true;
 expect(await call()).toMatchObject({status:503,body:{status:'source_unreachable',snapshotReadable:false,dbReadable:false}});
});
it('is 200 "disabled" when Urban News is off',async()=>{
 vi.stubEnv('URBAN_NEWS_ENABLED','false');
 expect(await call()).toMatchObject({status:200,body:{status:'disabled'}});
});
