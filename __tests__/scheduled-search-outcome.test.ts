import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({google:vi.fn()}));
vi.mock('@/lib/server/search-console',()=>({SITE_SITEMAPS:['/sitemap.xml','/image-sitemap.xml','/video-sitemap.xml'],submitSitemapsToSearchConsole:state.google}));
import {POST} from '@/app/api/internal/cron/search-console/route';
import {pingIndexNow,sendIndexNow} from '@/lib/server/indexnow';
const request=(secret='fixture-scheduler-not-real')=>new Request('https://urbangangtour.co.ke/api/internal/cron/search-console',{method:'POST',headers:{'x-ugt-cron':secret}});
const feeds=['/sitemap.xml','/image-sitemap.xml','/video-sitemap.xml'];
beforeEach(()=>{
 vi.useFakeTimers();vi.setSystemTime(Date.UTC(2027,0,1,6,0));
 vi.stubEnv('UGT_CRON_SECRET','fixture-scheduler-not-real');
 state.google.mockReset();state.google.mockResolvedValue({state:'submitted',submitted:feeds});
 vi.spyOn(console,'warn').mockImplementation(()=>{});vi.spyOn(console,'info').mockImplementation(()=>{});
});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals()});
describe('scheduled sitemap submissions report evidence, not a resolved-promise guess',()=>{
 it('records actual acceptance with one IndexNow request and the current non-news sitemaps',async()=>{
  const fetch=vi.fn(async()=>new Response(null,{status:202}));vi.stubGlobal('fetch',fetch);
  const response=await POST(request());
  expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toContain('no-store');
  expect(await response.json()).toEqual({ok:true,state:'ran',google:{state:'submitted',submitted:feeds},indexnow:'sent'});
  expect(state.google).toHaveBeenCalledOnce();expect(fetch).toHaveBeenCalledOnce();
  const req=fetch.mock.calls[0] as unknown as [string,RequestInit];
  expect(JSON.parse(String(req[1].body)).urlList).toEqual(feeds.map(path=>'https://urbangangtour.co.ke'+path));
  expect(req[1].redirect).toBe('manual');
 });
 it.each([400,429,503])('reports rejected IndexNow HTTP %i as failed without exposing the provider body',async status=>{
  const fetch=vi.fn(async()=>new Response('private_provider_identifier',{status}));vi.stubGlobal('fetch',fetch);
  const response=await POST(request());expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ok:false,state:'ran',google:{state:'submitted',submitted:feeds},indexnow:'failed',error:'indexnow_failed'});
  expect(fetch).toHaveBeenCalledOnce();expect(state.google).toHaveBeenCalledOnce();
  expect(JSON.stringify((console.warn as any).mock.calls)).not.toContain('private_provider_identifier');
 });
 it('reports a transport error as failed, but preserves the non-fatal publishing hook contract',async()=>{
  const fetch=vi.fn(async()=>{throw Error('private_provider_detail')});vi.stubGlobal('fetch',fetch);
  const response=await POST(request());
  expect(response.status).toBe(503);expect(await response.json()).toMatchObject({ok:false,indexnow:'failed',error:'indexnow_failed'});
  expect(fetch).toHaveBeenCalledOnce();
  expect(JSON.stringify((console.warn as any).mock.calls)).not.toContain('private_provider_detail');
  await expect(pingIndexNow(['/sitemap.xml'])).resolves.toBeUndefined();expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('preserves independent IndexNow acceptance even when Google ownership or submission failed',async()=>{
  const fetch=vi.fn(async()=>new Response(null,{status:202}));vi.stubGlobal('fetch',fetch);
  state.google.mockResolvedValueOnce({state:'not_owner',submitted:[]});
  const response=await POST(request());expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ok:false,google:{state:'not_owner'},indexnow:'sent',error:'search_console_failed'});
  expect(fetch).toHaveBeenCalledOnce();
 });
 it('leaves missing Google configuration explicit; does not fabricate a Google submission',async()=>{
  const fetch=vi.fn(async()=>new Response(null,{status:202}));vi.stubGlobal('fetch',fetch);
  state.google.mockResolvedValueOnce({state:'not_configured',submitted:[]});
  const response=await POST(request());expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ok:true,state:'ran',google:{state:'not_configured',submitted:[]},indexnow:'sent'});
  expect(fetch).toHaveBeenCalledOnce();
 });
 it('never contacts providers on an unauthorised, off-slot or empty-valid-URL operation',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  expect((await POST(request('wrong'))).status).toBe(401);
  vi.setSystemTime(Date.UTC(2027,0,1,7,0));
  expect(await (await POST(request())).json()).toEqual({ok:true,state:'not_due'});
  expect(await sendIndexNow(['/admin','https://other.invalid/'])).toBe('skipped');
  expect(state.google).not.toHaveBeenCalled();expect(fetch).not.toHaveBeenCalled();
 });
});
