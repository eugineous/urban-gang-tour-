import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-expect-error The scheduler is an unbundled ES module shared with the Worker.
import {GITHUB_DISPATCH_URL,SITE_JOBS,classifyJobResult,responseCode,runScheduledTick,scheduleSlot} from '../scheduler.mjs';

const at=(h:number,m:number)=>Date.UTC(2026,11,3,h,m);
const paths=(fetch:ReturnType<typeof vi.fn>)=>fetch.mock.calls.map(call=>new URL((call[0] as Request).url).pathname.replace('/api/internal/cron/',''));
beforeEach(()=>{vi.spyOn(console,'log').mockImplementation(()=>{});vi.spyOn(console,'warn').mockImplementation(()=>{});});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('slot selection',()=>{
 it('runs urban-news every tick, 15-minute work once per quarter hour and the dispatch once per half hour on a */5 cron',()=>{
  const ticks=Array.from({length:12},(_,i)=>scheduleSlot(at(10,i*5)));
  expect(ticks.every(slot=>slot.news)).toBe(true);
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
  for(const value of [undefined,null,Number.NaN,'0'])expect(scheduleSlot(value)).toMatchObject({news:true,every15:true,every30:false});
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
 it('finishes as a success when jobs are switched off or the news lease is busy',async()=>{
  const fetch=vi.fn(async(request:Request)=>request.url.endsWith('/content-announcements')
   ?new Response('{"error":"automation_disabled"}',{status:503})
   :request.url.endsWith('/urban-news')?new Response('{"ok":false,"state":"processing","code":"news_job_busy"}'):new Response('{"ok":true}'));
  await expect(runScheduledTick({scheduledTime:at(10,15)},env(fetch),{waitUntil:vi.fn()})).resolves.toBeUndefined();
  expect(paths(fetch).sort()).toEqual(['urban-news',...SITE_JOBS].sort());
  expect(console.warn).not.toHaveBeenCalled();
  expect(console.log).toHaveBeenCalledWith('[scheduled-job]','urban-news','skipped',200,'news_job_busy');
  expect(console.log).toHaveBeenCalledWith('[scheduled-job]','content-announcements','skipped',503,'automation_disabled');
 });
 it('throws only after every job finished when one really failed, logging job/status/code but never the body',async()=>{
  let finished=0;
  const fetch=vi.fn(async(request:Request)=>{await new Promise(r=>setTimeout(r,request.url.endsWith('/editorial')?1:10));finished++;
   return request.url.endsWith('/editorial')?new Response('{"error":"editorial_check_failed","detail":"private row"}',{status:503}):new Response('{}');});
  await expect(runScheduledTick({scheduledTime:at(10,30)},env(fetch),{waitUntil:vi.fn()})).rejects.toThrow('scheduled_job_failed');
  expect(finished).toBe(SITE_JOBS.length+1);
  expect(console.warn).toHaveBeenCalledWith('[scheduled-job]','editorial','http_failure',503,'editorial_check_failed');
  expect(JSON.stringify([...(console.warn as any).mock.calls,...(console.log as any).mock.calls])).not.toMatch(/private row|fixture-secret/);
 });
 it('skips the GitHub dispatch without GH_DISPATCH_TOKEN',async()=>{
  const github=vi.fn();vi.stubGlobal('fetch',github);
  await runScheduledTick({scheduledTime:at(10,0)},env(vi.fn(async()=>new Response('{}'))),{waitUntil:vi.fn()});
  expect(github).not.toHaveBeenCalled();
 });
 it('dispatches news-source-refresh once per 30-minute slot with the token, even when two ticks of the hour run',async()=>{
  const github=vi.fn(async(_url:string,_init:RequestInit)=>new Response(null,{status:204}));vi.stubGlobal('fetch',github);
  const withToken=env(vi.fn(async()=>new Response('{}')),{GH_DISPATCH_TOKEN:'fixture-token'});
  for(let m=0;m<60;m+=5)await runScheduledTick({scheduledTime:at(11,m)},withToken,{waitUntil:vi.fn()});
  expect(github).toHaveBeenCalledTimes(2);
  const [url,init]=github.mock.calls[0];
  expect(url).toBe(GITHUB_DISPATCH_URL);
  expect(url).toBe('https://api.github.com/repos/eugineous/urban-gang-tour-/actions/workflows/news-source-refresh.yml/dispatches');
  expect(init.method).toBe('POST');expect(init.body).toBe('{"ref":"main"}');
  const headers=new Headers(init.headers);
  expect(headers.get('authorization')).toBe('Bearer fixture-token');
  expect(headers.get('accept')).toBe('application/vnd.github+json');
  expect(headers.get('user-agent')).toBeTruthy();
  expect(JSON.stringify((console.log as any).mock.calls)).not.toContain('fixture-token');
 });
 it('makes the same single dispatch decision when two invocations of one tick run at once (the workflow concurrency group absorbs the overlap)',async()=>{
  const github=vi.fn(async()=>new Response(null,{status:204}));vi.stubGlobal('fetch',github);
  const withToken=env(vi.fn(async()=>new Response('{}')),{GH_DISPATCH_TOKEN:'fixture-token'});
  await Promise.all([runScheduledTick({scheduledTime:at(12,5)},withToken,{}),runScheduledTick({scheduledTime:at(12,10)},withToken,{})]);
  expect(github).not.toHaveBeenCalled();
 });
 it('dispatches even when the site-job secret is missing, and reports a rejected token as a failure',async()=>{
  const github=vi.fn(async()=>new Response('{"message":"Bad credentials"}',{status:401}));vi.stubGlobal('fetch',github);
  await expect(runScheduledTick({scheduledTime:at(12,30)},{GH_DISPATCH_TOKEN:'expired-token'},{waitUntil:vi.fn()})).rejects.toThrow('scheduled_job_failed');
  expect(github).toHaveBeenCalledTimes(1);
  expect(console.warn).toHaveBeenCalledWith('[scheduled-job]','github-dispatch','http_failure',401,'no_code');
  expect(JSON.stringify((console.warn as any).mock.calls)).not.toMatch(/Bad credentials|expired-token/);
 });
 it('runs the KV mirror only on 15-minute slots and after the jobs',async()=>{
  const order:string[]=[];
  const fetch=vi.fn(async()=>{order.push('job');return new Response('{}')});
  const mirror=vi.fn(async()=>{order.push('mirror')});
  await runScheduledTick({scheduledTime:at(13,5)},env(fetch),{},{mirror});
  expect(mirror).not.toHaveBeenCalled();
  order.length=0;
  await runScheduledTick({scheduledTime:at(13,15)},env(fetch),{},{mirror});
  expect(mirror).toHaveBeenCalledTimes(1);expect(order.at(-1)).toBe('mirror');
 });
});
