import {readFileSync} from "node:fs";
import {generateKeyPairSync,randomUUID,sign} from "node:crypto";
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
  await pool.query(readFileSync('tools/venue/authority.sql','utf8'));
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
 it('drains earlier scans and never grants overlapping authority',async()=>{
  const {handoff}=await import('../tools/venue/handoff.mjs');
  const {ticketDigest}=await import('../tools/venue/manifest.mjs');
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const hub=generateKeyPairSync('ed25519');
  const opts={hubKey:hub.publicKey,event:'show',operation:randomUUID(),hub:'north',cloudKey:publicKey,signingKey:privateKey,maxStaleMs:60000};
  const codes=['AAAA','BBBB','CCCC','DDDD'].map(v=>'TKT-AAAAAAAAAA-'+v);

  await pool.query("INSERT INTO tour_events VALUES ('show','published'),('standby','cancelled')");
  await pool.query("INSERT INTO orders VALUES ('other','pending')");
  for(const [i,code] of codes.entries()){
   await pool.query("INSERT INTO tickets(code,event_id,order_id,voided_at,holder) VALUES ($1,'show',$2,$3,'Private name')",
    [code,i===3?'other':'ORD-A',i===2?new Date():null]);
  }
  await expect(handoff(pool,{...opts,event:'standby'})).rejects.toThrow('event_not_open');
  await expect(handoff(pool,{...opts,cloudKey:generateKeyPairSync('ed25519').publicKey})).rejects.toThrow('bad_signature');
  const gate=await pool.connect();
  const waitForBlocked=async()=>vi.waitFor(async()=>{
   const {rowCount}=await pool.query("SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
   expect(rowCount).toBeGreaterThan(0);
  },{timeout:2500,interval:20});
  try{
   await gate.query('BEGIN');
   await gate.query('UPDATE tickets SET used_at=now() WHERE code=$1',[codes[0]]);
   // Start a second gate scan while the uncommitted handoff owns the fence.
   let late:Promise<Response>|undefined;
   const switchingPool={connect:async()=>{
    const db=await pool.connect();
    return {release:()=>db.release(),query:async(sql:string,args?:unknown[])=>{
     if(sql==='COMMIT'){
      late=POST(new Request('http://localhost/api/tickets/verify',{method:'POST',
       headers:{'Content-Type':'application/json','x-fixture-gate':'scanner-late'},
       body:JSON.stringify({code:codes[1],eventId:'show',eventKind:'tour'})}));
      await waitForBlocked();
     }
     return db.query(sql,args);
    }};
   }};
   const pending=handoff(switchingPool,opts);
   await waitForBlocked();
   await gate.query('COMMIT');
   const result=await pending;
   expect(JSON.parse(result.payload).records).toEqual(codes.map((code,i)=>({
    ticket:ticketDigest(opts.event,code),state:['used','eligible','void','void'][i]
   })));
   expect(result.payload).not.toMatch(/Private name|TKT-|ORD-A/);
   expect(await handoff(pool,opts)).toEqual(result);
   await expect(handoff(pool,{...opts,operation:randomUUID(),hub:'south'})).rejects.toThrow('authority_conflict');
   const response=await late;
   expect(response?.status).toBe(503);
   expect(await response?.json()).toEqual({error:'venue_authority_active'});
   expect((await pool.query("SELECT count(*)::int AS n FROM tickets WHERE event_id='show' AND used_at IS NOT NULL")).rows[0].n).toBe(1);
  }finally{await gate.query('ROLLBACK');gate.release()}
 },15000);
 it('reconciles a sealed hub once, retaining refunds and surviving a failed final write',async()=>{
  const {handoff}=await import('../tools/venue/handoff.mjs');
  const {installJournal,resumeJournal,ticketDigest}=await import('../tools/venue/journal.mjs');
  const {receive,acknowledge}=await import('../tools/venue/reconcile.mjs');
  const hub=generateKeyPairSync('ed25519'),cloud=generateKeyPairSync('ed25519');
  const event='mkt-return';
  const codes=['EEEE','FFFF','GGGG'].map(v=>'TKT-BBBBBBBBBB-'+v);
  const config={event,hub:'south',cloudKey:cloud.publicKey,hubKey:hub.publicKey,maxStaleMs:60000,epoch:1};
  const opts={...config,operation:randomUUID(),signingKey:cloud.privateKey};
  await pool.query("INSERT INTO marketplace_events VALUES ($1,'published')",[event]);
  await pool.query("INSERT INTO orders VALUES ('refundable','paid')");
  for(const [i,code] of codes.entries()){
   await pool.query('INSERT INTO tickets(code,event_id,marketplace_event_id,order_id) VALUES ($1,$2,$2,$3)',
    [code,event,i===1?'refundable':'ORD-A']);
  }
  const envelope=await handoff(pool,opts);
  const file=join(dir,'drill.sqlite');
  installJournal(file,envelope,config);
  const journal=resumeJournal(file,envelope,config);
  const closure=(()=>{
   try{
    for(const [i,index] of [0,1,0].entries()){
     expect(journal.scan('south',{event,epoch:1,code:codes[index],request:String(i).padStart(32,'0')}).admit).toBe(i<2);
    }
    return journal.seal(hub.privateKey);
   }finally{journal.close()}
  })();
  await expect(receive(pool,{...config,hubKey:cloud.publicKey},closure)).rejects.toThrow('wrong_hub_key');
  await expect(receive(pool,config,{...closure,payload:closure.payload+' '})).rejects.toThrow('bad_closure_signature');
  const receipt=await receive(pool,config,closure);
  expect(await receive(pool,config,closure)).toBe(receipt);
  const payload=closure.payload+' ';
  await expect(receive(pool,config,{payload,signature:sign(null,Buffer.from(payload),hub.privateKey).toString('base64url')})).rejects.toThrow('conflicting_closure');
  await expect(acknowledge(pool,config,'unknown')).rejects.toThrow('unknown_receipt');
  await pool.query("UPDATE orders SET status='refunded' WHERE id='refundable'");
  await pool.query("ALTER TABLE venue_acknowledgements ADD CONSTRAINT simulate_failure CHECK (epoch<>1)");
  await expect(acknowledge(pool,config,receipt)).rejects.toMatchObject({code:'23514'});
  expect((await pool.query('SELECT used_at FROM tickets WHERE marketplace_event_id=$1',[event])).rows.every(r=>r.used_at===null)).toBe(true);
  await expect(pool.query('UPDATE tickets SET used_at=now() WHERE code=$1',[codes[2]])).rejects.toMatchObject({code:'PUG01'});
  await pool.query('ALTER TABLE venue_acknowledgements DROP CONSTRAINT simulate_failure');
  const [outcome,retry]=await Promise.all([acknowledge(pool,config,receipt),acknowledge(pool,config,receipt)]);
  expect(outcome).toEqual({epoch:1,receipt,scans:3,admitted:2,exceptions:[{ticket:ticketDigest(event,codes[1]),reason:'payment_changed'}]});
  expect(retry).toEqual(outcome);
  await expect(pool.query('UPDATE venue_reports SET receipt=receipt WHERE event_id=$1',[event])).rejects.toThrow('venue_history_immutable');
  await expect(pool.query('DELETE FROM venue_acknowledgements WHERE event_id=$1',[event])).rejects.toThrow('venue_history_immutable');
  expect((await pool.query("SELECT status FROM orders WHERE id='refundable'")).rows[0].status).toBe('refunded');
  expect((await scan(codes[0],1,event)).result).toBe('used');
  expect((await scan(codes[2],1,event)).result).toBe('valid');
  await expect(handoff(pool,opts)).rejects.toThrow('operation_closed');
  const next=await handoff(pool,{...opts,operation:randomUUID()});
  expect(JSON.parse(next.payload).epoch).toBe(2);
  await expect(receive(pool,config,closure)).rejects.toThrow('wrong_epoch');
  expect(await acknowledge(pool,config,receipt)).toEqual(outcome);
  expect((await pool.query('SELECT phase FROM venue_authority WHERE event_id=$1',[event])).rows[0].phase).toBe('local');
 },15000);
});
