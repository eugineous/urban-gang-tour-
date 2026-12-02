import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
const state=vi.hoisted(()=>({q:vi.fn(),insert:vi.fn(async()=>{}),rateLimit:vi.fn(()=>true),notifyWa:vi.fn(),user:{id:1,email:'buyer@example.test'}}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,db:()=>({}),q:state.q,qSchema:async()=>{}}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:state.rateLimit,clientIp:()=> 'fixture-ip'}));
vi.mock('@/lib/server/client-errors',async original=>({...await original<object>(),insertClientError:state.insert}));
vi.mock('@/lib/server/notify',()=>({notifyWhatsAppMessage:state.notifyWa,notifyNewBooking:vi.fn(),notifyNewReview:vi.fn(),notifyNewSubmission:vi.fn()}));
vi.mock('@/lib/server/alert',()=>({alertCritical:vi.fn()}));
vi.mock('@/lib/server/customer-account',()=>({validatedCurrentBuyer:async()=>state.user}));
vi.mock('@/lib/server/bookings-schema',()=>({ensureBookingsSchema:async()=>{}}));
vi.mock('next/server',async original=>({...await original<typeof import('next/server')>(),after:(fn:()=>unknown)=>{void fn()}}));
import {POST as clientError} from '@/app/api/client-error/route';
import {POST as whatsapp} from '@/app/api/whatsapp/webhook/route';
import {POST as track} from '@/app/api/track/route';
import {POST as bookings} from '@/app/api/bookings/route';
import {POST as reviews} from '@/app/api/reviews/route';
import {POST as submissions} from '@/app/api/submissions/route';
const origin='https://urbangangtour.co.ke';
const post=(path:string,body:string,headers:Record<string,string>={})=>new Request(origin+path,{method:'POST',headers:{origin,'Content-Type':'application/json',...headers},body}) as any;
beforeEach(()=>{state.q.mockReset().mockResolvedValue([]);state.insert.mockClear();state.rateLimit.mockClear().mockReturnValue(true);state.notifyWa.mockClear()});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks()});

describe('client error beacon (#56)',()=>{
 it('redacts bearer ticket/order paths and references before logging or storing',async()=>{
  const log=vi.spyOn(console,'error').mockImplementation(()=>{});
  const response=await clientError(post('/api/client-error',JSON.stringify({msg:'Failed https://urbangangtour.co.ke/t/TKT-SECRET1?x=1 for ORD-ABC123DEF',src:'https://urbangangtour.co.ke/tickets/ORD-ABC123DEF?k=v',line:3,page:'/t/TKT-SECRET1',ua:'fixture'})));
  expect(response.status).toBe(204);
  const row=state.insert.mock.calls[0][0] as any;
  expect(row).toMatchObject({page:'/t/[redacted]',src:'https://urbangangtour.co.ke/tickets/[redacted]',line:3});
  expect(row.msg).toBe('Failed https://urbangangtour.co.ke/t/[redacted] for ORD-[redacted]');
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/SECRET1|ABC123DEF/);
 });
 it('keeps public pages readable',async()=>{
  vi.spyOn(console,'error').mockImplementation(()=>{});
  await clientError(post('/api/client-error',JSON.stringify({msg:'x',src:'https://urbangangtour.co.ke/_next/static/chunk.js?v=1',page:'/events/nairobi'})));
  expect(state.insert.mock.calls[0][0]).toMatchObject({page:'/events/nairobi',src:'https://urbangangtour.co.ke/_next/static/chunk.js'});
 });
 it('uses the per-device limiter with an IP backstop and bounds the body before parsing (#58)',async()=>{
  const req=post('/api/client-error','{}');await clientError(req);expect(state.rateLimit).toHaveBeenCalledWith('client-error:fixture-ip',20,60000,req);
  expect((await clientError(post('/api/client-error','x'.repeat(5000)))).status).toBe(413);
  state.rateLimit.mockReturnValueOnce(false);expect((await clientError(post('/api/client-error','{}'))).status).toBe(429);
  expect((await clientError(post('/api/client-error','{}',{origin:'https://evil.example'}))).status).toBe(403);
  expect(state.insert).toHaveBeenCalledTimes(1);
 });
 it('accepts and redacts beacons from no-referrer pages, which send Origin: null',async()=>{
  vi.spyOn(console,'error').mockImplementation(()=>{});
  const response=await clientError(post('/api/client-error',JSON.stringify({msg:'boom ORD-ABC123DEF',page:'/tickets/ORD-ABC123DEF'}),{origin:'null'}));
  expect(response.status).toBe(204);expect(state.insert.mock.calls[0][0]).toMatchObject({msg:'boom ORD-[redacted]',page:'/tickets/[redacted]'});
  expect((await clientError(new Request(origin+'/api/client-error',{method:'POST',body:'{}'}) as any)).status).toBe(204);
 });
 it('the inline layout beacon redacts private paths before sending',()=>{
  const source=fs.readFileSync('app/layout.tsx','utf8');const start=source.indexOf('__html: `(function(){var n=0,P=')+8;const end=source.indexOf('`,',start+1);
  const js=(0,eval)(source.slice(start,end+1)) as string;
  const sent:string[]=[];const listeners:Record<string,(e:unknown)=>void>={};
  new Function('window','location','navigator','fetch',js)({addEventListener:(t:string,f:(e:unknown)=>void)=>{listeners[t]=f}},{pathname:'/tickets/ORD-ABC123DEF',href:'https://urbangangtour.co.ke/tickets/ORD-ABC123DEF',origin:'https://urbangangtour.co.ke'},{userAgent:'fixture',sendBeacon:(_u:string,b:string)=>{sent.push(b);return true}},()=>{});
  listeners.error({message:'Bad TKT-SECRET1 at https://urbangangtour.co.ke/t/TKT-SECRET1',filename:'https://urbangangtour.co.ke/receipt/ORD-ABC123DEF?x=1',lineno:7});
  const payload=JSON.parse(sent[0]);
  expect(payload).toMatchObject({page:'/tickets/[redacted]',src:'https://urbangangtour.co.ke/receipt/[redacted]',line:7});
  expect(sent[0]).not.toMatch(/SECRET1|ABC123DEF/);
 });
});

describe('WhatsApp webhook (#54, #58)',()=>{
 const sign=(raw:string)=>'sha256='+crypto.createHmac('sha256','fixture-app-secret').update(raw).digest('hex');
 beforeEach(()=>vi.stubEnv('WHATSAPP_APP_SECRET','fixture-app-secret'));
 it('logs no phone number or message text',async()=>{
  const log=vi.spyOn(console,'log').mockImplementation(()=>{});
  const raw=JSON.stringify({entry:[{changes:[{value:{messages:[{id:'wamid.ABCDEFGH12345678',from:'254700000001',type:'text',text:{body:'My school is Fixture High'}}]}}]}]});
  expect((await whatsapp(post('/api/whatsapp/webhook',raw,{'x-hub-signature-256':sign(raw)}))).status).toBe(200);
  const logged=JSON.stringify(log.mock.calls);expect(logged).not.toContain('254700000001');expect(logged).not.toContain('Fixture High');expect(logged).toContain('hasText');
  expect(state.notifyWa).toHaveBeenCalledWith({from:'254700000001',text:'My school is Fixture High'});
 });
 it('refuses an oversized body before computing the signature',async()=>{
  const hmac=vi.spyOn(crypto,'createHmac');
  expect((await whatsapp(post('/api/whatsapp/webhook','x'.repeat(1024*1024+1)))).status).toBe(413);expect(hmac).not.toHaveBeenCalled();
 });
});

describe('bounded public bodies (#58)',()=>{
 it.each([['/api/track',track,600],['/api/bookings',bookings,17000],['/api/reviews',reviews,17000],['/api/submissions',submissions,9000]] as const)('%s rejects an oversized body with 413',async(path,handler,size)=>{
  const response=await handler(post(path,JSON.stringify({path:'/'+'x'.repeat(size)})));expect(response.status).toBe(413);expect(state.q).not.toHaveBeenCalled();
 });
 it('keeps the existing invalid_json contract on malformed booking JSON',async()=>{
  const response=await bookings(post('/api/bookings','{'));expect(response.status).toBe(400);expect(await response.json()).toEqual({error:'invalid_json'});
 });
});
