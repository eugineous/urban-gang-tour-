import {expect,it,vi,afterEach} from 'vitest';
import {protectControlRoom} from '../control-room.mjs';
import {approvalStorage,totp,unseal} from '../control-approval.mjs';
import {OWNER_IDLE_MS,OWNER_MAX_MS,ownerSessionStorage} from '../control-owner-session.mjs';
import {verifyAdminSession,adminActor} from '@/lib/server/session';

const owner='owner@gmail.com',origin='https://urbangangtour.co.ke';
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.useRealTimers()});
function setup(){
 vi.useFakeTimers();
 const objectStores=new Map<string,ReturnType<typeof fixtureStorage>>();
 function fixtureStorage(){
  const db=new Map<string,any>();let alarm:number|null=null;
  const storage={get:(k:string)=>db.get(k),put:(k:string,v:any)=>{db.set(k,v)},delete:(k:string)=>db.delete(k),list:()=>db,transaction:(f:any)=>f(storage),getAlarm:()=>alarm,setAlarm:(at:number)=>{alarm=at}};
  return {db,storage};
 }
 const getStore=(id:string)=>{if(!objectStores.has(id))objectStores.set(id,fixtureStorage());return objectStores.get(id)!};
 const {db}=getStore('control-approval-v1');
 let ownerStorageAvailable=true;
 const key='test-only',access='test-code';
 vi.stubEnv('SESSION_SECRET',key);vi.stubEnv('ADMIN_ACCESS_CODE',access);
 const env={SESSION_SECRET:key,ADMIN_ACCESS_CODE:access,CONTROL_ROOM_APPROVER:owner,GOOGLE_OAUTH_CLIENT_ID:'client',RESEND_API_KEY:'fixture',
  UGT_RATE_LIMITER:{idFromName:(v:string)=>v,get:(id:string)=>({fetch:(url:string,init:any)=>{
   const hostname=new URL(url).hostname,request=new Request(url,init);
   if(hostname==='limiter.internal')return Response.json({allowed:true});
   if(hostname==='approval.internal'&&id==='control-approval-v1')return approvalStorage({storage:getStore(id).storage},request,key);
   if(hostname==='owner-session.internal'&&id.startsWith('control-owner-session:'))return ownerStorageAvailable?ownerSessionStorage(getStore(id).storage,request):Response.json({ok:false},{status:503});
   throw Error('unexpected Durable Object binding or route');
  }})}};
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
 const call=(path:string,body?:object,cookie='',from=origin,extraHeaders:Record<string,string>={})=>worker.fetch(new Request(origin+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',cookie,origin:from,...extraHeaders},body:JSON.stringify(body)}),env,{});
 const approve=(action:string,body:object,cookie='')=>call('/api/control-approval/'+action,body,cookie);
 const start=()=>approve('begin',{credential:'x'.repeat(32)});
 const code=()=>mail.at(-1).text.match(/code: (\d+)/)[1];
 return {call,approve,start,mail,code,db,key,staff:()=>{email='staff@gmail.com'},setOwnerStorageAvailable:(value:boolean)=>{ownerStorageAvailable=value}};
}
const cookies=async(r:Response)=>{expect(r.status,await r.clone().text()).toBe(200);const header=r.headers.get('set-cookie');expect(header).not.toBeNull();return header!.split(';')[0];};
it('blocks legacy credentials and requires a single browser-bound code for the owner',async()=>{
 const {call,approve,start,mail,code}=setup();
 for(const path of ['/api/admin/login','/api/admin/google/'])expect((await call(path,{})).status).toBe(403);
 expect((await call('/api/control-approval/begin',{},'','https://invalid.test')).status).toBe(403);
 expect((await (await call('/staff',undefined,'ugt_admin=old')).json()).cookie).toBeNull();
 const r=await start(),pending=await cookies(r);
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
 const session=await cookies(await approve('verify',verify,pending));
 expect((await approve('verify',verify,pending)).status).toBe(401);
 expect(await (await call('/api/admin/me',undefined,session)).json()).toEqual({actor:owner});
 vi.advanceTimersByTime(841000); // Per-request internal token renews, not the browser's idle window.
 expect((await call('/api/admin/me',undefined,session)).status).toBe(200);
 vi.advanceTimersByTime(OWNER_IDLE_MS-841000-1);
 expect((await call('/api/admin/me',undefined,session)).status).toBe(200); // API reads do not touch idle time.
 vi.advanceTimersByTime(1);
 expect((await call('/api/admin/me',undefined,session)).status).toBe(401);
});
it('pairs only after owner email verification and refuses reused authenticator codes',async()=>{
 const {start,approve,code,db,key,staff,mail,call}=setup();
 const pending=await cookies(await start());
 expect((await approve('pair',{},pending)).status).toBe(403);
 const session=await cookies(await approve('verify',{method:'mail',code:code()},pending));
 const setupKey=await (await approve('pair',{},session)).json();
 expect(setupKey.setup).toMatch(/^[A-Z2-7]{32}$/);
 const secret=unseal(key,[...db.values()].find(v=>v.secret).secret);
 const appCode=()=>totp(secret,Math.floor(Date.now()/30000));
 expect((await approve('confirm',{code:appCode()},session)).ok).toBe(true);
 expect((await approve('pair',{},session)).ok).toBe(false);
 staff();
 const second=await cookies(await start());
 expect(mail[1].to).toEqual([owner]);
 expect((await approve('verify',{method:'app',code:appCode()},second)).status).toBe(401);
 vi.advanceTimersByTime(30000);
 const crew=await cookies(await approve('verify',{method:'app',code:appCode()},second));
 expect(await (await call('/staff',undefined,crew)).json()).toEqual({cookie:'ugt_admin=staff.fixture'});
 expect((await approve('pair',{},crew)).status).toBe(403);
});
it('limits attempts, suppresses repeated mail and expires requests',async()=>{
 const {start,approve,code}=setup();
 const pending=await cookies(await start());
 expect((await start()).status).toBe(429);
 for(let i=0;i<5;i++)expect((await approve('verify',{method:'mail',code:'00000000'},pending)).status).toBe(401);
 expect((await approve('verify',{method:'mail',code:code()},pending)).status).toBe(401);
 vi.advanceTimersByTime(31000);
 const next=await cookies(await start());vi.advanceTimersByTime(301000);
 expect((await approve('verify',{method:'mail',code:code()},next)).ok).toBe(false);
});
it('fails closed when durable owner session creation is unavailable; an approval cannot be reused',async()=>{
 const {start,approve,code,setOwnerStorageAvailable}=setup();
 const pending=await cookies(await start());
 setOwnerStorageAvailable(false);
 const denied=await approve('verify',{method:'mail',code:code()},pending);
 expect(denied.status).toBe(503);expect(await denied.json()).toEqual({error:'session_unavailable'});
 expect(denied.headers.get('set-cookie')).toBeNull();
 setOwnerStorageAvailable(true);
 expect((await approve('verify',{method:'mail',code:code()},pending)).status).toBe(401);
});
it('rejects invalid activity without refreshing the idle clock',async()=>{
 const {start,approve,code,call}=setup();
 const pending=await cookies(await start());
 const session=await cookies(await approve('verify',{method:'mail',code:code()},pending));
 vi.advanceTimersByTime(OWNER_IDLE_MS/2);
 expect((await call('/api/control-approval/activity',{},session,'https://invalid.test',{'X-UGT-Activity':'1'})).status).toBe(403);
 expect((await call('/api/control-approval/activity',{},session)).status).toBe(403);
 vi.advanceTimersByTime(OWNER_IDLE_MS/2);
 expect((await call('/api/admin/me',undefined,session)).status).toBe(401);
});
it('only valid same-origin activity extends idle; it never extends the hard owner limit',async()=>{
 const {start,approve,code,call,setOwnerStorageAvailable}=setup();
 const pending=await cookies(await start());
 const session=await cookies(await approve('verify',{method:'mail',code:code()},pending));
 vi.advanceTimersByTime(OWNER_IDLE_MS/2);
 expect((await call('/api/control-approval/activity',{},session,'https://invalid.test',{'X-UGT-Activity':'1'})).status).toBe(403);
 expect((await call('/api/control-approval/activity',{},session)).status).toBe(403);
 for(let elapsed=OWNER_IDLE_MS/2;elapsed<OWNER_MAX_MS;elapsed+=OWNER_IDLE_MS/2){
  expect((await call('/api/control-approval/activity',{},session,origin,{'X-UGT-Activity':'1'})).status).toBe(200);
  vi.advanceTimersByTime(OWNER_IDLE_MS/2);
 }
 expect((await call('/api/admin/me',undefined,session)).status).toBe(401);
 const fresh=await cookies(await start());
 const freshSession=await cookies(await approve('verify',{method:'mail',code:code()},fresh));
 setOwnerStorageAvailable(false);
 expect((await call('/api/admin/me',undefined,freshSession)).status).toBe(401);
});
it('matches the standard 6-digit time-based code',()=>{
 expect(totp(Buffer.from('12345678901234567890').toString('hex'),1)).toBe('287082');
});
