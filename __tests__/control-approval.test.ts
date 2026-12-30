import {expect,it,vi,afterEach} from 'vitest';
import {protectControlRoom} from '../control-room.mjs';
import {approvalStorage,totp,unseal} from '../control-approval.mjs';
import {verifyAdminSession,adminActor} from '@/lib/server/session';

const owner='owner@gmail.com',origin='https://urbangangtour.co.ke';
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.useRealTimers()});
function setup(){
 vi.useFakeTimers();
 const db=new Map(),storage={get:(k:string)=>db.get(k),put:(k:string,v:any)=>db.set(k,v),delete:(k:string)=>db.delete(k),list:()=>db,transaction:(f:any)=>f(storage)};
 const key='test-only',access='test-code';
 vi.stubEnv('SESSION_SECRET',key);vi.stubEnv('ADMIN_ACCESS_CODE',access);
 const env={SESSION_SECRET:key,ADMIN_ACCESS_CODE:access,CONTROL_ROOM_APPROVER:owner,GOOGLE_OAUTH_CLIENT_ID:'client',RESEND_API_KEY:'fixture',
  UGT_RATE_LIMITER:{idFromName:(v:string)=>v,get:()=>({fetch:(url:string,init:any)=>url.includes('limiter.internal')?Response.json({allowed:true}):approvalStorage({storage},new Request(url,init),key)})}};
 const mail:any[]=[];
 let email=owner;
 vi.stubGlobal('fetch',async(url:string,opts:any)=>{
  if(url.startsWith('https://oauth2.googleapis.com/'))return Response.json({email,iss:'https://accounts.google.com',exp:Math.floor(Date.now()/1000)+900,aud:'client',email_verified:true,sub:'fixture'});
  if(url!=='https://api.resend.com/emails')throw Error('unexpected request');
  mail.push(JSON.parse(opts.body));return Response.json({id:'fixture'});
 });
 const live={fetch:async(r:Request)=>{
  if(r.url.endsWith('/api/admin/google'))return Response.json({ok:true},{headers:{'Set-Cookie':'ugt_admin=staff.fixture; Secure'}});
  if(r.url.endsWith('/staff'))return Response.json({cookie:r.headers.get('cookie')});
  return await verifyAdminSession(r)?Response.json({actor:adminActor(r)}):new Response('',{status:401});
 }};
 const worker=protectControlRoom(live);
 const call=(path:string,body?:object,cookie='',from=origin)=>worker.fetch(new Request(origin+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',cookie,origin:from},body:JSON.stringify(body)}),env,{});
 const approve=(action:string,body:object,cookie='')=>call('/api/control-approval/'+action,body,cookie);
 const start=()=>approve('begin',{credential:'x'.repeat(32)});
 const code=()=>mail.at(-1).text.match(/code: (\d+)/)[1];
 return {call,approve,start,mail,code,db,key,staff:()=>{email='staff@gmail.com'}};
}
const cookies=(r:Response)=>r.headers.get('set-cookie')!.split(';')[0];
it('blocks legacy credentials and requires a single browser-bound code for the owner',async()=>{
 const {call,approve,start,mail,code}=setup();
 for(const path of ['/api/admin/login','/api/admin/google/'])expect((await call(path,{})).status).toBe(403);
 expect((await call('/api/control-approval/begin',{},'','https://invalid.test')).status).toBe(403);
 expect((await (await call('/staff',undefined,'ugt_admin=old')).json()).cookie).toBeNull();
 const r=await start(),pending=cookies(r);
 expect(mail[0].to).toEqual([owner]);
 const challenge=await r.json();
 expect(challenge.expires-challenge.now).toBe(300000);
 expect(challenge.canPair).toBe(true);
 expect(challenge.code).toBeUndefined();
 expect(mail[0].html).toContain(code());
 const verify={method:'mail',code:code()};
 const missing=await approve('verify',verify);
 expect(missing.status).toBe(401);
 expect(await missing.json()).toEqual({error:'expired'});
 const session=cookies(await approve('verify',verify,pending));
 expect((await approve('verify',verify,pending)).status).toBe(401);
 expect(await (await call('/api/admin/me',undefined,session)).json()).toEqual({actor:owner});
 vi.advanceTimersByTime(841000);
 expect((await call('/api/admin/me',undefined,session)).status).toBe(401);
});
it('pairs only after owner email verification and refuses reused authenticator codes',async()=>{
 const {start,approve,code,db,key,staff,mail,call}=setup();
 const pending=cookies(await start());
 expect((await approve('pair',{},pending)).status).toBe(403);
 const session=cookies(await approve('verify',{method:'mail',code:code()},pending));
 const setupKey=await (await approve('pair',{},session)).json();
 expect(setupKey.setup).toMatch(/^[A-Z2-7]{32}$/);
 const secret=unseal(key,[...db.values()].find(v=>v.secret).secret);
 const appCode=()=>totp(secret,Math.floor(Date.now()/30000));
 expect((await approve('confirm',{code:appCode()},session)).ok).toBe(true);
 expect((await approve('pair',{},session)).ok).toBe(false);
 staff();
 const second=cookies(await start());
 expect(mail[1].to).toEqual([owner]);
 expect((await approve('verify',{method:'app',code:appCode()},second)).status).toBe(401);
 vi.advanceTimersByTime(30000);
 const crew=cookies(await approve('verify',{method:'app',code:appCode()},second));
 expect(await (await call('/staff',undefined,crew)).json()).toEqual({cookie:'ugt_admin=staff.fixture'});
 expect((await approve('pair',{},crew)).status).toBe(403);
});
it('limits attempts, suppresses repeated mail and expires requests',async()=>{
 const {start,approve,code}=setup();
 const pending=cookies(await start());
 expect((await start()).status).toBe(429);
 for(let i=0;i<5;i++)expect((await approve('verify',{method:'mail',code:'00000000'},pending)).status).toBe(401);
 expect((await approve('verify',{method:'mail',code:code()},pending)).status).toBe(401);
 vi.advanceTimersByTime(31000);
 const next=cookies(await start());vi.advanceTimersByTime(301000);
 expect((await approve('verify',{method:'mail',code:code()},next)).ok).toBe(false);
});
it('matches the standard 6-digit time-based code',()=>{
 expect(totp(Buffer.from('12345678901234567890').toString('hex'),1)).toBe('287082');
});
