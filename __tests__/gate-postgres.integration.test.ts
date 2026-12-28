// Run as a non-root user with PostgreSQL server tools on PATH. A private
// socket and a new data directory keep this independent of hosted databases.
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {Pool} from 'pg';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {POST} from '@/app/api/tickets/verify/route';

const state=vi.hoisted(()=>({query:vi.fn(),notify:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:state.query}));
vi.mock('@/lib/server/session',()=>({
 verifyAdminSession:async()=>true,hasPerm:()=>true,adminActor:()=> 'test',
 signedAdminSessionId:(req:Request)=>req.headers.get('x-fixture-gate')
}));
vi.mock('@/lib/server/origin',()=>({requireOrigin:()=>true}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> '127.0.0.1'}));
vi.mock('@/lib/server/tickets',()=>({
 codeAuthentic:()=>true,ensureTicketSchema:async()=>{},
 getTicket:async(code:string)=>(await state.query('SELECT * FROM tickets WHERE code=$1',[code]))[0],
 getEventName:async()=> 'Local show',getEventMeta:async()=>null
}));
vi.mock('@/lib/server/notify',()=>({notifyTicketScan:state.notify}));
vi.mock('next/server',async original=>({...await original<object>(),after:(fn:()=>void)=>fn()}));

describe.skipIf(process.env.TOUR_GATE_LOCAL_PG!=='1')('gate SQL on a disposable PostgreSQL cluster',()=>{
 let dir:string,pool:Pool;
 const disconnected:Promise<void>[]=[];
 const run=(command:string,args:string[])=>execFileSync(command,args,{env:{PATH:process.env.PATH,HOME:dir,LC_ALL:'C'},timeout:15000});
 beforeAll(async()=>{
  dir=mkdtempSync('/tmp/tour-gate-');
  run('initdb',['-D',join(dir,'db'),'-E','UTF8','-U','postgres','-A','trust','--no-locale']);
  run('pg_ctl',['-D',join(dir,'db'),'-l',join(dir,'server.log'),'-o',"-F -c listen_addresses='' -k "+dir,'-w','start']);
  pool=new Pool({host:dir,port:5432,database:'postgres',user:'postgres',max:12,ssl:false});
  pool.on('connect',client=>{disconnected.push(new Promise<void>(resolve=>client.once('end',resolve)))});
  state.query.mockImplementation(async(sql:string,args:unknown[])=>(await pool.query(sql,args)).rows);
  await pool.query(`
   CREATE TABLE tour_events(id text PRIMARY KEY,status text);
   CREATE TABLE marketplace_events(id text PRIMARY KEY,status text);
   CREATE TABLE orders(id text PRIMARY KEY,status text);
   CREATE TABLE tickets(code text PRIMARY KEY,event_id text,marketplace_event_id text,order_id text,
    used_at timestamptz,used_by text,voided_at timestamptz,holder text,tier_name text,position int,of_count int);
   CREATE TABLE audit_log(actor text,action text,detail jsonb);
   INSERT INTO orders VALUES ('ORD-A','paid');
   INSERT INTO tour_events VALUES ('tour-a','published');
   INSERT INTO marketplace_events VALUES ('mkt-a','published');
   INSERT INTO tickets(code,event_id,marketplace_event_id,order_id,holder,tier_name,position,of_count)
   VALUES ('TKT-ONE','tour-a',NULL,'ORD-A','Fixture','Standard',1,2),
          ('TKT-TWO','mkt-a','mkt-a','ORD-A','Fixture','Standard',2,2);
  `);
 },30000);
 afterAll(async()=>{
  await pool?.end();
  await Promise.all(disconnected);
  if(!dir)return;
  if(existsSync(join(dir,'db/postmaster.pid')))run('pg_ctl',['-D',join(dir,'db'),'-m','fast','-w','stop']);
  rmSync(dir,{recursive:true,force:true});
 });
 const scan=async(code:string,gate:number,eventId?:string)=>{
  const r=await POST(new Request('http://localhost/api/tickets/verify',{method:'POST',
   headers:{'Content-Type':'application/json','x-fixture-gate':'scanner-'+gate},
   body:JSON.stringify({code,...(eventId?{eventId,eventKind:eventId.startsWith('mkt-')?'marketplace':'tour'}:{})})}));
  expect(r.status).toBe(200);
  return r.json();
 };
 it.each([['tour_events','tour-a','TKT-ONE'],['marketplace_events','mkt-a','TKT-TWO']])('serializes competing admissions for %s',async(table,id,code)=>{
  for(const status of ['draft','postponed','pending_review','cancelled','unknown']){
   await pool.query('UPDATE '+table+' SET status=$1',[status]);
   for(const event of [id,undefined])expect(await scan(code,0,event)).toEqual({result:'invalid',reason:'event_not_open'});
  }
  await pool.query('UPDATE '+table+' SET status=$1',[table==='tour_events'?'sold_out':'published']);
  const before=state.notify.mock.calls.length;
  const results=await Promise.all(Array.from({length:12},(_,i)=>scan(code,i,id)));
  expect(results.filter(v=>v.result==='valid')).toHaveLength(1);
  expect(results.filter(v=>v.result==='used')).toHaveLength(11);
  expect(new Set(results.map(v=>v.usedAt)).size).toBe(1);
  expect(state.notify.mock.calls.length-before).toBe(1);
  expect((await scan(code,0,id)).result).toBe('used');
  const log=await pool.query('SELECT detail FROM audit_log');
  expect(JSON.stringify(log.rows)).not.toContain(code);
  expect(new Set(log.rows.map(r=>r.detail.scannerKey)).size).toBe(12);
 });
});
