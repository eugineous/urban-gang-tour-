import {beforeEach,expect,it,vi} from 'vitest';
import {GET} from '@/app/api/admin/scheduled-jobs/route';
import {parseScheduledHealth} from '@/app/admin/ControlRoomHome';
import {scheduledJobHealth,summarizeScheduledJobs} from '@/lib/server/scheduled-job-health';
import {hasDb,q} from '@/lib/server/db';
import {isSuperAdmin,verifyAdminSession} from '@/lib/server/session';

vi.mock('@/lib/server/db', () => ({hasDb:vi.fn(),q:vi.fn()}));
vi.mock('@/lib/server/session', () => ({isSuperAdmin:vi.fn(),verifyAdminSession:vi.fn()}));
vi.mock('@/lib/server/ratelimit', () => ({clientIp:()=> '127.0.0.1',rateLimit:()=>true}));

const now=Date.parse('2026-12-08T19:36:00.000Z');
const run=(job:string,outcome:string,started:string,finished:string|null,code:string|null=null)=>({
  job,outcome,code,started_at:`2026-12-08T${started}Z`,finished_at:finished ? `2026-12-08T${finished}Z` : null,
});
const request=()=>new Request('https://example.test/api/admin/scheduled-jobs');

beforeEach(()=>{
  vi.resetAllMocks();
  vi.mocked(hasDb).mockReturnValue(true);
  vi.mocked(isSuperAdmin).mockReturnValue(true);
  vi.mocked(verifyAdminSession).mockResolvedValue(true);
});

it('distinguishes interrupted runs, in-progress work, recovered jobs and switched-off jobs',()=>{
  const jobs=summarizeScheduledJobs([
    run('news-scout','running','19:15:00',null),
    run('ticket-sweeper','running','19:30:00',null),
    run('payment-reconcile','succeeded','19:30:00','19:30:03'),
    run('content-announcements','skipped','19:30:00','19:30:03','automation_disabled'),
    run('email-delivery','succeeded','18:30:00','18:30:05'),
    run('search-console','failed','19:30:00','19:30:03','provider_timeout'),
  ],now);
  const indexed=new Map(jobs.map(job=>[job.key,job]));
  expect(indexed.get('news-scout')).toMatchObject({state:'attention',detail:expect.stringContaining('Completion was never recorded')});
  expect(indexed.get('ticket-sweeper')?.state).toBe('running');
  expect(indexed.get('payment-reconcile')?.state).toBe('ok');
  expect(indexed.get('content-announcements')?.state).toBe('off');
  expect(indexed.get('email-delivery')?.detail).toContain('overdue');
  expect(indexed.get('search-console')?.detail).toContain('provider timeout');
  expect(indexed.get('magazine')?.state).toBe('unavailable');
});

it('reads only the latest run per job and keeps ambiguous outcomes visible',async()=>{
  vi.mocked(q).mockResolvedValue([run('editorial','skipped','19:30:00','19:30:03','news_job_busy')]);
  const jobs=await scheduledJobHealth();
  expect(String(vi.mocked(q).mock.calls[0][0])).toMatch(/DISTINCT ON \(job\)[\s\S]*ORDER BY job, started_at DESC, id DESC/);
  expect(jobs.find(job=>job.key==='editorial')?.state).toBe('unavailable');
});

it('requires an owner session and avoids querying the run ledger for staff',async()=>{
  vi.mocked(isSuperAdmin).mockReturnValue(false);
  const response=await GET(request());
  expect(response.status).toBe(403);
  expect(q).not.toHaveBeenCalled();
  expect(response.headers.get('cache-control')).toBe('private, no-store');
});

it('returns a safe unavailable state when the ledger cannot be checked',async()=>{
  vi.mocked(q).mockRejectedValue(new Error('driver details are private'));
  const response=await GET(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({error:'scheduled_job_health_unavailable'});
});

it('rejects empty or malformed health payloads and accepts interrupted job rows',()=>{
  expect(parseScheduledHealth({ok:true,jobs:[]})).toBeNull();
  expect(parseScheduledHealth({ok:true,jobs:[{key:'email',state:'healthy'}]})).toBeNull();
  expect(parseScheduledHealth({ok:true,jobs:summarizeScheduledJobs([run('email-delivery','running','19:15:00',null)],now)})?.find(job=>job.key==='email-delivery')?.state).toBe('attention');
});
