import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

const state=vi.hoisted(()=>({run:vi.fn()}));
vi.mock('@/lib/server/urban-news-automation',()=>({runUrbanNewsAutomation:state.run}));
import {POST} from '@/app/api/internal/cron/urban-news/route';
import {cronSecretMatches,parsePublisherRequest,publisherCounts} from '@/app/api/internal/cron/urban-news/counts';

const SECRET='fixture-cron-secret-not-real';
let ip=0;
const call=(headers:Record<string,string>={},body?:string)=>POST(new Request('https://site.example/api/internal/cron/urban-news',{method:'POST',headers:{'cf-connecting-ip':'198.51.100.'+(++ip%250),...headers},...(body===undefined?{}:{body})}));
const engine={ok:true,headlines:42,clusters:17,corroborated:6,attempted:5,published:1,aiDrafted:3,factBriefs:1,breaking:1,proposals:1,review:3,held:2,failed:0};

beforeEach(()=>{vi.stubEnv('UGT_CRON_SECRET',SECRET);state.run.mockReset().mockResolvedValue({ok:true,state:'complete',added:4,duplicates:2,released:1,automaticPublished:0,engine})});
afterEach(()=>vi.unstubAllEnvs());

describe('POST /api/internal/cron/urban-news (scheduled publisher)',()=>{
 it('returns 401 without the x-ugt-cron secret and never starts a run',async()=>{
  for(const headers of [{},{'x-ugt-cron':''},{'x-ugt-cron':'wrong'},{'x-ugt-cron':SECRET.slice(0,-1)+'X'},{'x-ugt-cron':SECRET+'x'},{'x-ugt-cron':SECRET.toUpperCase()}]){
   const response=await call(headers,'{"job":"publisher"}');
   expect(response.status).toBe(401);
   expect(await response.json()).toEqual({error:'unauthorized'});
  }
  expect(state.run).not.toHaveBeenCalled();
 });
 it('compares the secret in constant time over equal-length digests',()=>{
  expect(cronSecretMatches(SECRET,SECRET)).toBe(true);
  expect(cronSecretMatches(null,SECRET)).toBe(false);
  expect(cronSecretMatches('x',SECRET)).toBe(false);
  expect(cronSecretMatches(SECRET,'')).toBe(false);
 });
 it('runs one pass for {"job":"publisher"} and returns the counts the workflow prints',async()=>{
  const response=await call({'x-ugt-cron':SECRET,'content-type':'application/json'},'{"job":"publisher"}');
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  const body=await response.json();
  expect(state.run).toHaveBeenCalledTimes(1);
  expect(body.counts).toEqual({intake:42,deduped:17,corroborated:6,drafted:4,readyForReview:3,published:1,held:2,breaking:1,proposals:1,failed:0,released:1,discovered:4});
  // Existing fields stay for the health page and older readers.
  expect(body.engine).toEqual(engine);expect(body.state).toBe('complete');
 });
 it('keeps the legacy empty-body caller working',async()=>{
  const response=await call({'x-ugt-cron':SECRET});
  expect(response.status).toBe(200);expect(state.run).toHaveBeenCalledTimes(1);
 });
 it.each([
  '{"job":"publisher","force":true}',
  '{"job":"publish_all"}',
  '{"job":1}',
  '{}',
  '[]',
  'job=publisher',
  '{"job":"publisher","publishedBy":"scheduler"}',
  JSON.stringify({job:'publisher',pad:'x'.repeat(300)}),
 ])('rejects body %s with 400 and does not run',async body=>{
  const response=await call({'x-ugt-cron':SECRET},body);
  expect(response.status).toBe(400);expect(await response.json()).toEqual({error:'invalid_request'});
  expect(state.run).not.toHaveBeenCalled();
 });
 it('reports a switched-off newsroom as 200 blocked with zero counts',async()=>{
  state.run.mockResolvedValue({ok:false,state:'blocked',code:'news_mode_disabled'});
  const response=await call({'x-ugt-cron':SECRET},'{"job":"publisher"}');
  expect(response.status).toBe(200);
  const body=await response.json();
  expect(body.code).toBe('news_mode_disabled');
  expect(Object.values(body.counts).every(value=>value===0)).toBe(true);
 });
 it('returns 503 with codes only when the pass fails',async()=>{
  state.run.mockResolvedValue({ok:false,state:'failed',code:'news_storage_unavailable'});
  let response=await call({'x-ugt-cron':SECRET},'{"job":"publisher"}');
  expect(response.status).toBe(503);expect((await response.json()).code).toBe('news_storage_unavailable');
  state.run.mockRejectedValue(Error('postgres://user:private@db/news sk-ant-private'));
  response=await call({'x-ugt-cron':SECRET},'{"job":"publisher"}');
  expect(response.status).toBe(503);
  const text=await response.text();
  expect(text).not.toContain('private');expect(text).not.toContain('postgres');
 });
});

describe('publisherCounts',()=>{
 it('adds no publication of its own: published comes only from the policy-gated engine and chart briefs',()=>{
  expect(publisherCounts({ok:true,state:'complete'}).published).toBe(0);
  expect(publisherCounts({ok:true,state:'complete',automaticPublished:1,engine:{published:2}} as never).published).toBe(3);
 });
 it('ignores malformed engine values and an engine error object',()=>{
  const counts=publisherCounts({ok:true,state:'complete',drafted:2,engine:{ok:false,code:'news_storage_unavailable',headlines:'9',clusters:-3,review:Number.NaN}} as never);
  expect(counts).toEqual({intake:0,deduped:0,corroborated:0,drafted:2,readyForReview:0,published:0,held:0,breaking:0,proposals:0,failed:0,released:0,discovered:0});
 });
 it('parses only the strict request schema',()=>{
  expect(parsePublisherRequest('')).toEqual({job:'publisher'});
  expect(parsePublisherRequest('  ')).toEqual({job:'publisher'});
  expect(parsePublisherRequest('{"job":"publisher"}')).toEqual({job:'publisher'});
  expect(parsePublisherRequest('{"job":"publisher","x":1}')).toBeNull();
  expect(parsePublisherRequest('null')).toBeNull();
 });
});

describe('scheduled workflows',()=>{
 const root=process.cwd();
 const read=(name:string)=>readFileSync(join(root,'.github','workflows',name),'utf8');
 const minutes=(expr:string)=>{
  const field=expr.trim().split(/\s+/)[0],out=new Set<number>();
  for(const part of field.split(',')){
   const [range,stepText]=part.split('/'),step=Number(stepText||1);
   const [lo,hi]=range==='*'?[0,59]:range.includes('-')?range.split('-').map(Number):[Number(range),stepText?59:Number(range)];
   for(let m=lo;m<=hi;m+=step)out.add(m);
  }
  return out;
 };
 const crons=(text:string)=>[...text.matchAll(/-\s*cron:\s*'([^']+)'/g)].map(match=>match[1]);
 it('keeps the publisher as a manual fallback with the required guard rails (the Worker is the clock)',()=>{
  const text=read('urban-news-publisher.yml');
  expect(crons(text)).toEqual([]);
  expect(text).not.toMatch(/^\s*schedule:/m);
  expect(text).toMatch(/workflow_dispatch:/);
  expect(text).toMatch(/concurrency:\s*\n\s*group:\s*urban-news-publisher\s*\n\s*cancel-in-progress:\s*false/);
  expect(text).toMatch(/timeout-minutes:\s*8\b/);
  expect(text).toMatch(/permissions:\s*\n\s*contents:\s*read/);
  expect(text).toContain('x-ugt-cron: $UGT_CRON_SECRET');
  expect(text).toContain(`--data '{"job":"publisher"}'`);
  expect(text).toContain('/api/internal/cron/urban-news');
  expect(text).toContain('secrets.UGT_CRON_SECRET');
  // The raw body is never echoed; only selected fields go through jq.
  expect(text).not.toMatch(/cat\s+"\$out"/);
 });
 it('leaves only the throttled source-refresh fallback on a GitHub schedule and never double-schedules urban-news',()=>{
  const site=read('site-cron.yml');
  expect(crons(site)).toEqual([]);
  expect(site).not.toMatch(/^\s*schedule:/m);
  expect(site).toMatch(/workflow_dispatch:/);
  const refresh=read('news-source-refresh.yml');
  expect(crons(refresh)).toEqual(['2-57/5 * * * *','13,43 * * * *']);
  expect(refresh).toMatch(/workflow_dispatch:/);
  expect(refresh).toMatch(/concurrency:\s*\n\s*group:\s*public-news-snapshot\s*\n\s*cancel-in-progress:\s*false/);
  expect(refresh).toContain('The Worker dispatches this when GH_DISPATCH_TOKEN is set');
  expect(minutes('13,43 * * * *')).toEqual(new Set([13,43]));
  const jobs=site.match(/for job in ([^;]+);/)![1].split(/\s+/);
  expect(jobs).not.toContain('urban-news');
  expect(jobs).toEqual(['payment-reconcile','ticket-sweeper','editorial','email-delivery','content-announcements']);
 });
 it('keeps the Instagram schedule from failing on the signed-out media wall without hiding manual failures',()=>{
  const text=read('instagram-import.yml');
  expect(text).toContain('no_owned_public_media_exposed_no_login_bypass');
  expect(text).toMatch(/"\$GITHUB_EVENT_NAME" = schedule/);
  expect(text).toMatch(/exit "\$code"/);
 });
});
