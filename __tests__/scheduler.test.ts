import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-expect-error The scheduler is an unbundled ES module shared with the Worker.
import {SITE_JOBS,classifyJobResult,responseCode,runScheduledTick,scheduleSlot} from '../scheduler.mjs';

const at=(h:number,m:number)=>Date.UTC(2026,11,3,h,m);
const paths=(fetch:ReturnType<typeof vi.fn>)=>fetch.mock.calls.map(call=>new URL((call[0] as Request).url).pathname.replace('/api/internal/cron/',''));
beforeEach(()=>{vi.spyOn(console,'log').mockImplementation(()=>{});vi.spyOn(console,'warn').mockImplementation(()=>{});});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('slot selection',()=>{
 it('keeps quarter-hour operations and disables publishing at every tick',()=>{
  const ticks=Array.from({length:12},(_,i)=>scheduleSlot(at(10,i*5)));
  expect(ticks.every(slot=>!slot.news)).toBe(true);
  expect(ticks.map(slot=>slot.every15)).toEqual([true,false,false,true,false,false,true,false,false,true,false,false]);
  expect(ticks.map(slot=>slot.every30)).toEqual([true,false,false,false,false,false,true,false,false,false,false,false]);
 });
 it('keeps the same cadence on the current */15 cron',()=>{
  const ticks=[0,15,30,45].map(m=>scheduleSlot(at(10,m)));
  expect(ticks.map(slot=>slot.every15)).toEqual([true,true,true,true]);
  expect(ticks.map(slot=>slot.every30)).toEqual([true,false,true,false]);
 });
 it('decides from scheduledTime, not the wall clock, so a late run of a tick makes the same choice',()=>{
  vi.useFakeTimers();vi.setSystemTime(at(10,7));
  expect(scheduleSlot(at(10,0))).toMatchObject({every15:true,every30:true});
  vi.useRealTimers();
 });
 it('never dispatches without a usable scheduledTime but still runs the 15-minute work',()=>{
  for(const value of [undefined,null,Number.NaN,'0'])expect(scheduleSlot(value)).toMatchObject({news:false,every15:true,every30:false});
 });
});

describe('job outcomes',()=>{
 it('treats switched-off jobs and a held news lease as skips',()=>{
  expect(classifyJobResult(503,'automation_disabled')).toBe('skipped');
  expect(classifyJobResult(503,'news_scheduler_not_configured')).toBe('skipped');
  expect(classifyJobResult(503,'email_not_configured')).toBe('skipped');
  expect(classifyJobResult(200,'news_job_busy')).toBe('skipped');
  expect(classifyJobResult(200,'news_mode_disabled')).toBe('skipped');
  expect(classifyJobResult(200,null)).toBe('ok');
 });
 it('treats a real 5xx, a 4xx and an unknown 503 as failures',()=>{
  expect(classifyJobResult(503,'editorial_check_failed')).toBe('failed');
  expect(classifyJobResult(503,'news_job_unavailable')).toBe('failed');
  expect(classifyJobResult(500,null)).toBe('failed');
  expect(classifyJobResult(401,'unauthorized')).toBe('failed');
  expect(classifyJobResult(503,'disabled_feature_failed')).toBe('failed');
 });
 it('extracts only a short machine code from a body',()=>{
  expect(responseCode('{"ok":false,"state":"processing","code":"news_job_busy"}')).toBe('news_job_busy');
  expect(responseCode('{"error":"automation_disabled"}')).toBe('automation_disabled');
  expect(responseCode('{"error":"postgres://user:secret@host/db"}')).toBeNull();
  expect(responseCode('<html>private</html>')).toBeNull();
  expect(responseCode('null')).toBeNull();
 });
});

describe('runScheduledTick',()=>{
 const env=(fetch:ReturnType<typeof vi.fn>,extra:Record<string,unknown>={})=>({UGT_CRON_SECRET:'fixture-secret',WORKER_SELF_REFERENCE:{fetch},...extra});
 it('keeps the operational jobs including paid delivery while skipping disabled services',async()=>{
  const fetch=vi.fn(async(request:Request)=>request.url.endsWith('/magazine')
   ?new Response('{"error":"magazine_disabled"}',{status:503})
   :new Response('{"ok":true}'));
  await expect(runScheduledTick({scheduledTime:at(10,15)},env(fetch),{waitUntil:vi.fn()})).resolves.toBeUndefined();
  expect(paths(fetch)).toEqual(['payment-reconcile','ticket-sweeper','email-delivery','magazine']);
  expect(console.warn).not.toHaveBeenCalled();
  expect(console.log).toHaveBeenCalledWith('[scheduled-job]','magazine','skipped',503,'magazine_disabled');
 });
 it('throws only after every job finished when one really failed, logging job/status/code but never the body',async()=>{
  let finished=0;
  const fetch=vi.fn(async(request:Request)=>{await new Promise(r=>setTimeout(r,request.url.endsWith('/payment-reconcile')?1:10));finished++;
   return request.url.endsWith('/payment-reconcile')?new Response('{"error":"reconcile_failed","detail":"private row"}',{status:503}):new Response('{}');});
  await expect(runScheduledTick({scheduledTime:at(12,0)},env(fetch),{waitUntil:vi.fn()})).rejects.toThrow('scheduled_job_failed');
  expect(finished).toBe(SITE_JOBS.length);
  expect(console.warn).toHaveBeenCalledWith('[scheduled-job]','payment-reconcile','http_failure',503,'reconcile_failed');
  expect(JSON.stringify([...(console.warn as any).mock.calls,...(console.log as any).mock.calls])).not.toMatch(/private row|fixture-secret/);
 });
 it('skips the GitHub dispatch without GH_DISPATCH_TOKEN',async()=>{
  const github=vi.fn();vi.stubGlobal('fetch',github);
  await runScheduledTick({scheduledTime:at(10,0)},env(vi.fn(async()=>new Response('{}'))),{waitUntil:vi.fn()});
  expect(github).not.toHaveBeenCalled();
 });
 it('ignores legacy tokens and mirror callbacks across a full hour',async()=>{
  const github=vi.fn(), mirror=vi.fn();
  vi.stubGlobal('fetch',github);
  const fetch=vi.fn(async()=>new Response('{}'));
  const withToken=env(fetch,{GH_DISPATCH_TOKEN:'fixture-token'});
  for(let m=0;m<60;m+=5)await runScheduledTick({scheduledTime:at(11,m)},withToken,{},{mirror});
  expect(paths(fetch)).toEqual(Array.from({length:4},()=>SITE_JOBS.filter((job:string)=>job!=='search-console')).flat());
  expect(github).not.toHaveBeenCalled();
  expect(mirror).not.toHaveBeenCalled();
  expect(JSON.stringify((console.log as any).mock.calls)).not.toContain('fixture-token');
 });
 it.each([5,15])('calls Search Console four times per day for */%i cron',async(step)=>{
  const fetch=vi.fn(async()=>new Response('{}'));
  for(let h=0;h<24;h++)for(let m=0;m<60;m+=step)await runScheduledTick({scheduledTime:at(h,m)},env(fetch),{});
  const jobs=paths(fetch);
  expect(jobs.filter(j=>j==='search-console')).toHaveLength(4);
  for(const job of SITE_JOBS.filter((j:string)=>j!=='search-console'))expect(jobs.filter(j=>j===job)).toHaveLength(96);
  expect(jobs).toHaveLength(388);
 });
 it('preserves explicit/manual tick behavior',async()=>{
  const fetch=vi.fn(async()=>new Response('{}'));await runScheduledTick({},env(fetch),{});expect(paths(fetch)).toEqual(SITE_JOBS);
 });
 it('never dispatches when credentials are absent or jobs are delegated to Node',async()=>{
  const github=vi.fn(), fetch=vi.fn(), mirror=vi.fn();
  vi.stubGlobal('fetch',github);
  const controller={scheduledTime:at(12,30)};
  await runScheduledTick(controller,{GH_DISPATCH_TOKEN:'old-token'},{},{mirror});
  await runScheduledTick(controller,env(fetch),{},{runJobs:false,mirror});
  expect(fetch).not.toHaveBeenCalled();
  expect(github).not.toHaveBeenCalled();
  expect(mirror).not.toHaveBeenCalled();
 });
});

describe('bounded and explicit scheduled diagnostics',()=>{
 it('never treats arbitrary lowercase identifiers or suffixes as safe machine codes',()=>{
  expect(responseCode('{"error":"private_customer_reference_07"}')).toBeNull();
  expect(responseCode('{"error":"random_not_configured"}')).toBeNull();
  expect(classifyJobResult(503,'random_not_configured')).toBe('failed');
  expect(responseCode('{"error":"database_unavailable"}')).toBe('database_unavailable');
  expect(responseCode('{"error":"magazine_disabled"}')).toBe('magazine_disabled');
  expect(responseCode('{"error":"database_unavailable","detail":"'+('x'.repeat(65536))+'"}')).toBeNull();
 });
 it.each(['known-size','streamed'])('cancels oversized %s error body, logs no private code and still finishes all jobs',async kind=>{
  const cancel=vi.fn();let calls=0;
  const transport=vi.fn(async(request:Request)=>{
   calls++;
   if(!request.url.endsWith('/payment-reconcile'))return Response.json({ok:true});
   const body=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode(kind==='known-size'?'{"error":"private_identifier"}':'x'.repeat(65537)))},cancel});
   return new Response(body,{status:503,headers:kind==='known-size'?{'Content-Length':'65537'}:undefined});
  });
  await expect(runScheduledTick({scheduledTime:at(12,0)},{UGT_CRON_SECRET:'fixture-secret',WORKER_SELF_REFERENCE:{fetch:transport}},{waitUntil:vi.fn()})).rejects.toThrow('scheduled_job_failed');
  expect(calls).toBe(SITE_JOBS.length);expect(cancel).toHaveBeenCalledTimes(1);
  expect(console.warn).toHaveBeenCalledWith('[scheduled-job]','payment-reconcile','http_failure',503,'no_code');
  expect(JSON.stringify((console.warn as any).mock.calls)).not.toMatch(/private_identifier|fixture-secret/);
 });
 it('does not mask a failed job or leak a body code shaped like a private reference',async()=>{
  const fetch=vi.fn(async(request:Request)=>request.url.endsWith('/ticket-sweeper')?Response.json({error:'customer_123_not_configured'},{status:503}):Response.json({ok:true}));
  await expect(runScheduledTick({scheduledTime:at(12,0)}, {UGT_CRON_SECRET:'fixture',WORKER_SELF_REFERENCE:{fetch}},{})).rejects.toThrow('scheduled_job_failed');
  expect(console.warn).toHaveBeenCalledWith('[scheduled-job]','ticket-sweeper','http_failure',503,'no_code');
 });
});
