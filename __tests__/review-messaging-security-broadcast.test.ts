import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({q:vi.fn(),recipients:vi.fn(),fetch:vi.fn(),after:[] as (()=>unknown)[],queue:[] as {batch_index:number;emails:string[];attempts:number}[],existing:[] as unknown[],marks:[] as unknown[][],created:[] as unknown[][]}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:state.q,qSchema:async()=>{}}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>true,isSuperAdmin:()=>true,adminActor:()=> 'owner@example.test'}));
vi.mock('@/lib/server/marketing-preferences',async original=>({...await original<object>(),marketingRecipients:state.recipients}));
vi.mock('next/server',async original=>({...await original<typeof import('next/server')>(),after:(fn:()=>unknown)=>{state.after.push(fn)}}));
import {POST} from '@/app/api/admin/broadcast/route';
import {verifyUnsubscribe} from '@/lib/server/marketing-preferences';
const send=(extra={})=>POST(new Request('https://urbangangtour.co.ke/api/admin/broadcast',{method:'POST',headers:{origin:'https://urbangangtour.co.ke','Content-Type':'application/json'},body:JSON.stringify({subject:'Tour dates',body:'New dates are out.',confirmation:'send_newsletter',...extra})}));
beforeEach(()=>{
 state.after.length=0;state.queue=[];state.existing=[];state.marks=[];state.created=[];
 state.recipients.mockReset().mockResolvedValue(Array.from({length:150},(_,i)=>({email:`Reader${String(i).padStart(3,'0')}@example.test`})));
 state.fetch.mockReset().mockImplementation(async()=>new Response('{"data":[]}'));vi.stubGlobal('fetch',state.fetch);
 vi.stubEnv('RESEND_API_KEY','fixture-key');vi.stubEnv('SESSION_SECRET','fixture-only-signing-key');
 state.q.mockReset().mockImplementation(async(sql:string,args:unknown[]=[])=>{
  if(sql.includes('WHERE content_hash=$1'))return state.existing;
  if(sql.startsWith('WITH nb AS')){state.created.push(args);const batches=JSON.parse(String(args[7]));state.queue=batches.map((b:{i:number;e:string[]})=>({batch_index:b.i,emails:b.e,attempts:1}));return [{id:args[0]}];}
  if(sql.includes('FROM newsletter_broadcasts WHERE id=$1'))return [{id:args[0],subject:'Tour dates',body:'New dates are out.',total:150}];
  if(sql.includes("SET status='sending'"))return state.queue.length?[state.queue.shift()]:[];
  if(sql.includes('SET status=$3')){state.marks.push(args);return [];}
  if(sql.includes('GROUP BY status')){const sent=state.marks.filter(m=>m[2]==='sent').length;return sent?[{status:'sent',n:Math.min(150,sent*100)}]:[];}
  return [];
 });
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()});
it('sends one message per recipient with its own signed unsubscribe link and one-click headers (#8)',async()=>{
 const response=await send();expect(response.status).toBe(200);
 expect(await response.json()).toMatchObject({ok:true,sent:150,total:150,pending:0,resumed:false});
 expect(state.fetch).toHaveBeenCalledTimes(2);
 const [url,init]=state.fetch.mock.calls[0];expect(url).toBe('https://api.resend.com/emails/batch');
 const items=JSON.parse(init.body);expect(items).toHaveLength(100);
 for(const item of items){expect(item.to).toHaveLength(1);expect(item.bcc).toBeUndefined();expect(item.text).not.toContain('reply STOP');expect(item.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  const link=new URL(item.headers['List-Unsubscribe'].slice(1,-1));expect(link.pathname).toBe('/api/unsubscribe');expect(verifyUnsubscribe(link.searchParams.get('u'),link.searchParams.get('t'))).toBe(item.to[0]);expect(item.text).toContain(link.href);}
});
it('uses a stable idempotency key per snapshotted batch and records the broadcast before sending (#29)',async()=>{
 await send();
 expect(state.created).toHaveLength(1);expect(state.created[0][0]).toMatch(/^nl-[a-f0-9]{32}-\d+$/);
 const keys=state.fetch.mock.calls.map(([,init])=>init.headers['Idempotency-Key']);
 expect(keys).toEqual([`newsletter-${state.created[0][0]}-0`,`newsletter-${state.created[0][0]}-1`]);
 expect(state.q.mock.calls.findIndex(([sql])=>String(sql).startsWith('WITH nb AS'))).toBeLessThan(state.q.mock.calls.findIndex(([sql])=>String(sql).includes("SET status='sending'")));
});
it('resumes an identical request instead of snapshotting and mailing the list again (#29)',async()=>{
 state.existing=[{id:'nl-existing',subject:'Tour dates',body:'New dates are out.',total:150}];
 state.queue=[{batch_index:1,emails:['late@example.test'],attempts:2}];
 const response=await send();const data=await response.json();
 expect(data).toMatchObject({id:'nl-existing',resumed:true});expect(state.recipients).not.toHaveBeenCalled();expect(state.created).toHaveLength(0);
 expect(state.fetch).toHaveBeenCalledTimes(1);expect(state.fetch.mock.calls[0][1].headers['Idempotency-Key']).toBe('newsletter-nl-existing-1');
});
it('returns a retryable provider failure to the queue instead of dropping the batch (#29)',async()=>{
 state.fetch.mockResolvedValueOnce(new Response('busy',{status:429}));
 await send();
 expect(state.marks[0]).toEqual(expect.arrayContaining([0,'pending','provider_http_429']));
});
it('buckets the broadcast id by the 20h resume window, so an identical re-send after it expires starts afresh',async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-12-03T22:00:00Z'));
 try{await send();expect(state.created[0][0]).toBe(`nl-${String(state.created[0][0]).split('-')[1]}-${Math.floor(Date.now()/72_000_000)}`);}finally{vi.useRealTimers();}
});
it('refuses to report an out-of-window row as a successful send (409 instead of a silent no-op)',async()=>{
 const base=state.q.getMockImplementation()!;
 state.q.mockImplementation(async(sql:string,args:unknown[]=[])=>{if(sql.startsWith('WITH nb AS')){state.created.push(args);return [];}if(sql.includes('FROM newsletter_broadcasts WHERE id=$1')){expect(sql).toContain("created_at>now()-interval '20 hours'");return [];}return base(sql,args);});
 const response=await send();expect(response.status).toBe(409);expect(await response.json()).toMatchObject({error:'broadcast_expired'});
 expect(state.fetch).not.toHaveBeenCalled();expect(state.after).toHaveLength(0);
});
it('marks batches that can no longer send as failed before reporting progress, so nothing stays pending forever',async()=>{
 state.existing=[{id:'nl-existing',subject:'Tour dates',body:'New dates are out.',total:150}];
 await send();
 const calls=state.q.mock.calls.map(([sql,args])=>[String(sql),args] as const);
 const expire=calls.findIndex(([sql])=>sql.includes("SET status='failed'"));const count=calls.findIndex(([sql])=>sql.includes('GROUP BY status'));
 expect(expire).toBeGreaterThan(-1);expect(expire).toBeLessThan(count);
 const [sql,args]=calls[expire];expect(args).toEqual(['nl-existing']);
 expect(sql).toContain("n.created_at<=now()-interval '20 hours' OR b.attempts>=8");expect(sql).toContain("b.status='sending' AND b.lease_until<now()");
});
