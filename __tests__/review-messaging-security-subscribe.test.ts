import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({q:vi.fn(),qSchema:vi.fn(async()=>{}),after:[] as (()=>unknown)[],notify:vi.fn(),fetch:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:state.q,qSchema:state.qSchema}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'fixture-ip'}));
vi.mock('@/lib/server/notify',()=>({notifyNewSubscriber:state.notify}));
vi.mock('@/lib/server/engagement',()=>({ensureEngagementSchema:async()=>{},EVENT_INTERESTS:['concerts']}));
vi.mock('next/server',async original=>({...await original<typeof import('next/server')>(),after:(fn:()=>unknown)=>{state.after.push(fn)}}));
import {GET,POST} from '@/app/api/subscribe/route';
import {GET as unsubGET,POST as unsubPOST} from '@/app/api/unsubscribe/route';
import {MARKETING_RECIPIENTS_SQL,unsubscribeQuery,verifyUnsubscribe} from '@/lib/server/marketing-preferences';
const origin='https://urbangangtour.co.ke';
const join=(body:unknown,headers:Record<string,string>={})=>new Request(origin+'/api/subscribe',{method:'POST',headers:{origin,'Content-Type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)});
const form=(path:string,body:string,headers:Record<string,string>={})=>new Request(origin+path,{method:'POST',headers:{origin,'Content-Type':'application/x-www-form-urlencoded',...headers},body});
const runAfter=async()=>{const jobs=state.after.splice(0);for(const job of jobs)await job();};
const sqlCalls=()=>state.q.mock.calls.map(([sql])=>String(sql));
beforeEach(()=>{state.q.mockReset().mockResolvedValue([]);state.after.length=0;state.notify.mockClear();state.fetch.mockReset().mockResolvedValue(new Response('{"id":"fixture"}'));vi.stubGlobal('fetch',state.fetch);vi.stubEnv('RESEND_API_KEY','fixture-key');vi.stubEnv('SESSION_SECRET','fixture-only-signing-key')});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()});

describe('newsletter double opt-in (#30)',()=>{
 it('stores a new address unconfirmed and emails a confirmation link instead of enrolling it',async()=>{
  state.q.mockImplementation(async(sql:string)=>sql.includes('INSERT INTO subscribers')?[{email:'reader@example.test'}]:sql.includes('email_send_budget')?[{count:1}]:[]);
  const response=await POST(join({email:'Reader@Example.test'}));
  expect(response.status).toBe(200);expect(await response.json()).toEqual({ok:true,pending:true});
  const insert=state.q.mock.calls.find(([sql])=>String(sql).includes('INSERT INTO subscribers'))!;
  expect(insert[0]).toContain('VALUES($1,NULL,$2,now())');expect(insert[0]).toContain('WHERE subscribers.confirmed_at IS NULL');expect(insert[1][0]).toBe('reader@example.test');expect(insert[1][1]).toMatch(/^[a-f0-9]{64}$/);
  await runAfter();
  expect(state.notify).not.toHaveBeenCalled();
  const [url,init]=state.fetch.mock.calls[0];expect(url).toBe('https://api.resend.com/emails');
  const sent=JSON.parse(init.body);expect(sent.to).toBe('reader@example.test');expect(sent.text).toMatch(/\/api\/subscribe\?token=[A-Za-z0-9_-]{43}/);
  expect(init.headers['Idempotency-Key']).toMatch(/^subscribe-confirm-[a-f0-9]{40}$/);
  // The emailed token is never stored raw.
  const token=sent.text.match(/token=([A-Za-z0-9_-]{43})/)[1];expect(JSON.stringify(state.q.mock.calls)).not.toContain(token);
 });
 it('answers identically and sends nothing for a pending or confirmed address',async()=>{
  const response=await POST(join({email:'listed@example.test'}));
  expect(await response.json()).toEqual({ok:true,pending:true});await runAfter();expect(state.fetch).not.toHaveBeenCalled();
 });
 it('holds confirmation mail when the durable daily budget is spent and lets the address retry later (#31)',async()=>{
  state.q.mockImplementation(async(sql:string)=>sql.includes('INSERT INTO subscribers')?[{email:'reader@example.test'}]:sql.includes('email_send_budget')?[{count:100000}]:[]);
  await POST(join({email:'reader@example.test'}));await runAfter();
  expect(state.fetch).not.toHaveBeenCalled();expect(sqlCalls().some(sql=>sql.includes('SET confirm_sent_at=NULL'))).toBe(true);
 });
 it('never mutates on GET, so a link-scanning mail filter cannot confirm',async()=>{
  const response=await GET(new Request(origin+'/api/subscribe?token='+'a'.repeat(43)));
  expect(response.status).toBe(200);expect(await response.text()).toContain('method="post"');expect(state.q).not.toHaveBeenCalled();
  expect(response.headers.get('Cache-Control')).toContain('no-store');expect(response.headers.get('Referrer-Policy')).toBe('strict-origin');
 });
 it('confirms exactly once through the posted token and only then notifies the owner',async()=>{
  state.q.mockResolvedValueOnce([{email:'reader@example.test'}]);
  const ok=await POST(form('/api/subscribe','token='+'b'.repeat(43)));
  expect(ok.status).toBe(200);const [sql,args]=state.q.mock.calls[0];expect(sql).toContain('SET confirmed_at=now(),confirm_token_hash=NULL');expect(sql).toContain('DELETE FROM marketing_suppressions');expect(args[0]).toMatch(/^[a-f0-9]{64}$/);
  await runAfter();expect(state.notify).toHaveBeenCalledWith('reader@example.test');
  state.q.mockResolvedValueOnce([]);expect((await POST(form('/api/subscribe','token='+'b'.repeat(43)))).status).toBe(400);
  expect((await POST(form('/api/subscribe','token=short'))).status).toBe(400);
 });
 it('serves the confirm page with a policy that keeps the form POST Origin, and confirms with or without an Origin header',async()=>{
  // no-referrer would make browsers send Origin: null on the button POST, which the route rejects.
  const page=await GET(new Request(origin+'/api/subscribe?token='+'c'.repeat(43)));expect(page.headers.get('Referrer-Policy')).not.toBe('no-referrer');expect(page.headers.get('Referrer-Policy')).toBe('strict-origin');
  state.q.mockResolvedValueOnce([{email:'reader@example.test'}]);
  expect((await POST(new Request(origin+'/api/subscribe',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'token='+'c'.repeat(43)}))).status).toBe(200);
  state.q.mockResolvedValueOnce([{email:'reader@example.test'}]);
  expect((await POST(form('/api/subscribe','token='+'c'.repeat(43)))).status).toBe(200);
  expect((await POST(form('/api/subscribe','token='+'c'.repeat(43),{origin:'https://evil.example'}))).status).toBe(403);
 });
 it('rejects an oversized sign-up body before parsing it (#58)',async()=>{
  expect((await POST(join(JSON.stringify({email:'x'.repeat(2000)+'@example.test'})))).status).toBe(413);expect(state.q).not.toHaveBeenCalled();
 });
 it('only mails confirmed, unsuppressed subscribers',()=>{
  expect(MARKETING_RECIPIENTS_SQL).toContain('s.confirmed_at IS NOT NULL');
  expect(MARKETING_RECIPIENTS_SQL.match(/NOT EXISTS \(SELECT 1 FROM marketing_suppressions/g)).toHaveLength(2);
 });
});

describe('signed unsubscribe (#8)',()=>{
 it('round-trips a signed per-address link and rejects tampering',()=>{
  const params=new URLSearchParams(unsubscribeQuery('Reader@Example.test'));
  expect(verifyUnsubscribe(params.get('u'),params.get('t'))).toBe('reader@example.test');
  const other=new URLSearchParams(unsubscribeQuery('other@example.test'));
  expect(verifyUnsubscribe(other.get('u'),params.get('t'))).toBeNull();
  expect(verifyUnsubscribe(params.get('u'),'A'.repeat(43))).toBeNull();
  expect(unsubscribeQuery('reader@example.test')).not.toContain('reader');
 });
 it('shows a confirmation page on GET without changing anything',async()=>{
  const response=await unsubGET(new Request(origin+'/api/unsubscribe?'+unsubscribeQuery('reader@example.test')));
  expect(response.status).toBe(200);expect(await response.text()).toContain('action="/api/unsubscribe"');expect(state.q).not.toHaveBeenCalled();
  expect((await unsubGET(new Request(origin+'/api/unsubscribe?u=abc&t='+'A'.repeat(43)))).status).toBe(400);
 });
 it('honours an RFC 8058 one-click POST from a mail provider with no Origin',async()=>{
  const response=await unsubPOST(new Request(origin+'/api/unsubscribe?'+unsubscribeQuery('reader@example.test'),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'List-Unsubscribe=One-Click'}));
  expect(response.status).toBe(200);expect(await response.json()).toEqual({ok:true});
  const [sql,args]=state.q.mock.calls[0];expect(sql).toContain('UPDATE notification_preferences SET marketing_email=false');expect(sql).toContain('DELETE FROM subscribers');expect(sql).toContain('INSERT INTO marketing_suppressions');expect(args).toEqual(['reader@example.test','one_click']);
 });
 it('unsubscribes through the page form and refuses a forged signature',async()=>{
  const ok=await unsubPOST(form('/api/unsubscribe',unsubscribeQuery('reader@example.test')));expect(ok.status).toBe(200);expect(await ok.text()).toContain('You are unsubscribed');expect(state.q.mock.calls[0][1]).toEqual(['reader@example.test','link']);
  state.q.mockClear();
  const forged=new URLSearchParams(unsubscribeQuery('reader@example.test'));forged.set('u',Buffer.from('victim@example.test').toString('base64url'));
  expect((await unsubPOST(form('/api/unsubscribe',forged.toString()))).status).toBe(400);expect(state.q).not.toHaveBeenCalled();
 });
});
