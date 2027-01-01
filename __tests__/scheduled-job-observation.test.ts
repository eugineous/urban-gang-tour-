import {afterEach,expect,it,vi} from 'vitest';
// @ts-expect-error The Worker wrapper is an unbundled ES module.
import {createWorker} from '../worker-runtime.mjs';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
// Current operational contract: four quarter-hour jobs; Search Console only every six hours.
// Retired newsroom jobs must remain absent, even with old flags or tokens.
const names=['payment-reconcile','ticket-sweeper','email-delivery','magazine'];
const quarter={scheduledTime:Date.UTC(2026,11,3,9,15)};
const worker=createWorker({fetch:async()=>new Response('fixture')});
const ctx=()=>({waitUntil:vi.fn()});
it('reports failed scheduled HTTP responses without exposing their bodies or replaying jobs',async()=>{
 const warning=vi.spyOn(console,'warn').mockImplementation(()=>{});
 const fetch=vi.fn(async(_request:Request)=>new Response('private customer/database detail',{status:503}));
 await expect(worker.scheduled(quarter,{UGT_CRON_SECRET:'fictional-secret',WORKER_SELF_REFERENCE:{fetch}},ctx())).rejects.toThrow('scheduled_job_failed');
 expect(fetch).toHaveBeenCalledTimes(names.length);
 const paths=fetch.mock.calls.map(call=>new URL((call[0] as Request).url).pathname);
 expect(paths.sort()).toEqual(names.map(name=>'/api/internal/cron/'+name).sort());
 for(const [request] of fetch.mock.calls as unknown as [Request][]){
  expect(request.method).toBe('POST');expect(request.headers.get('x-ugt-cron')).toBe('fictional-secret');
 }
 for(const name of names)expect(warning).toHaveBeenCalledWith('[scheduled-job]',name,'http_failure',503,'no_code');
 expect(JSON.stringify(warning.mock.calls)).not.toMatch(/private customer|fictional-secret/);
});
it('keeps all other natural dispatches when one transport throws, without raw errors',async()=>{
 const warning=vi.spyOn(console,'warn').mockImplementation(()=>{});vi.spyOn(console,'log').mockImplementation(()=>{});
 const fetch=vi.fn((request:Request)=>{if(request.url.endsWith('/ticket-sweeper'))throw Error('private driver detail');return Promise.resolve(new Response('ok'));});
 await expect(worker.scheduled(quarter,{UGT_CRON_SECRET:'fictional-secret',WORKER_SELF_REFERENCE:{fetch}},ctx())).rejects.toThrow('scheduled_job_failed');
 expect(fetch).toHaveBeenCalledTimes(names.length);
 expect(warning).toHaveBeenCalledTimes(1);expect(warning).toHaveBeenCalledWith('[scheduled-job]','ticket-sweeper','transport_failure');
 expect(JSON.stringify(warning.mock.calls)).not.toContain('private driver');
});
it('does not dispatch when scheduled authorization is not configured',async()=>{
 const fetch=vi.fn(),waitUntil=vi.fn();await worker.scheduled(quarter,{WORKER_SELF_REFERENCE:{fetch}},{waitUntil});
 expect(fetch).not.toHaveBeenCalled();expect(waitUntil).not.toHaveBeenCalled();
});
it('bounds concurrent self-requests, registers each job with waitUntil and waits for all of them',async()=>{
 vi.spyOn(console,'log').mockImplementation(()=>{});
 let open=0,peak=0,complete=0;
 const fetch=vi.fn(async()=>{open++;peak=Math.max(peak,open);await new Promise(r=>setTimeout(r,5));open--;complete++;return new Response('{"ok":true}')});
 const context=ctx();
 await worker.scheduled(quarter,{UGT_CRON_SECRET:'fixture',WORKER_SELF_REFERENCE:{fetch}},context);
 expect(peak).toBe(2);expect(complete).toBe(names.length);expect(context.waitUntil).toHaveBeenCalledTimes(names.length);
});
it('skips all jobs and retired publisher or KV mirror on an off-slot tick',async()=>{
 vi.spyOn(console,'log').mockImplementation(()=>{});
 const fetch=vi.fn(async(_request:Request)=>Response.json({ok:true})),put=vi.fn(),external=vi.fn(),context=ctx();
 vi.stubGlobal('fetch',external);
 await worker.scheduled({scheduledTime:Date.UTC(2026,11,3,9,20)},{UGT_CRON_SECRET:'fixture',WORKER_SELF_REFERENCE:{fetch},URBAN_NEWS_ENABLED:'true',GH_DISPATCH_TOKEN:'fixture-token',UGT_MEDIA:{put}},context);
 expect(fetch).not.toHaveBeenCalled();expect(external).not.toHaveBeenCalled();expect(put).not.toHaveBeenCalled();expect(context.waitUntil).not.toHaveBeenCalled();
});
it('keeps Search Console due only at the six-hour boundary without restoring legacy jobs',async()=>{
 vi.spyOn(console,'log').mockImplementation(()=>{});
 const fetch=vi.fn(async(_request:Request)=>Response.json({ok:true})),put=vi.fn(),external=vi.fn(),context=ctx();
 vi.stubGlobal('fetch',external);
 await worker.scheduled({scheduledTime:Date.UTC(2026,11,3,12,0)},{UGT_CRON_SECRET:'fixture',WORKER_SELF_REFERENCE:{fetch},URBAN_NEWS_ENABLED:'true',GH_DISPATCH_TOKEN:'fixture-token',UGT_MEDIA:{put}},context);
 expect(fetch.mock.calls.map(([request])=>new URL(request.url).pathname)).toEqual([...names,'search-console'].map(name=>'/api/internal/cron/'+name));
 expect(fetch.mock.calls.every(([request])=>request.method==='POST'&&request.body===null)).toBe(true);
 expect(context.waitUntil).toHaveBeenCalledTimes(5);expect(external).not.toHaveBeenCalled();expect(put).not.toHaveBeenCalled();
});
it('hands HTTP job ownership to Node without reactivating the retired snapshot or GitHub dispatch',async()=>{
 vi.spyOn(console,'log').mockImplementation(()=>{});
 const dispatch=vi.fn(),self=vi.fn(),put=vi.fn(),context=ctx();
 vi.stubGlobal('fetch',dispatch);
 await worker.scheduled({scheduledTime:Date.UTC(2026,11,3,12,0)}, {
   UGT_JOB_RUNNER:'local-node',UGT_CRON_SECRET:'fixture',WORKER_SELF_REFERENCE:{fetch:self},
   GH_DISPATCH_TOKEN:'fixture-token',URBAN_NEWS_ENABLED:'true',UGT_MEDIA:{put},
 },context);
 expect(self).not.toHaveBeenCalled();expect(put).not.toHaveBeenCalled();expect(dispatch).not.toHaveBeenCalled();expect(context.waitUntil).not.toHaveBeenCalled();
});
