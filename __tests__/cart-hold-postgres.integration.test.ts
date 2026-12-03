import {afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest';
// Real-SQL check of Release 4 cart holds (env-gated like the other ticket
// Postgres suites: UGT_TICKET_PG_FIXTURE=1 with a disposable local cluster).
import {DisposablePostgres} from './helpers/disposable-postgres';
const adapter=vi.hoisted(()=>({q:vi.fn(),qSchema:vi.fn(),pool:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:adapter.q,qSchema:adapter.qSchema,db:adapter.pool,hasDb:()=>true}));
import {CAPACITY_COUNTS_SQL,ensureTicketInventorySchema,expireCartHolds,placeCartHold,readCartHolds,ticketCapacity,cartHoldScope} from '@/lib/server/ticket-inventory';
const enabled=process.env.UGT_TICKET_PG_FIXTURE==='1',fixture=new DisposablePostgres();
const NET={network:'0'.repeat(32)};
const A='checkout:'+'a'.repeat(64),B='checkout:'+'b'.repeat(64);
beforeAll(async()=>{
 if(!enabled)return;fixture.start();await vi.waitFor(()=>expect(fixture.ready()).toBe(true),{timeout:10000});
 await fixture.schema(`CREATE TABLE orders(id TEXT PRIMARY KEY,items JSONB NOT NULL,total INT NOT NULL,status TEXT DEFAULT 'pending',mpesa_ref TEXT,name TEXT,email TEXT,phone TEXT,user_id INTEGER);
 CREATE TABLE tour_events(id TEXT PRIMARY KEY,slug TEXT DEFAULT 'event',name TEXT DEFAULT 'Fixture event',kind TEXT,status TEXT,event_date DATE,venue TEXT,tiers JSONB,sales_start_at TIMESTAMPTZ,sales_end_at TIMESTAMPTZ);
 CREATE TABLE tickets(code TEXT PRIMARY KEY,order_id TEXT,event_id TEXT,tier_name TEXT,voided_at TIMESTAMPTZ);`);
 adapter.q.mockImplementation((text:string,args:unknown[]=[])=>fixture.query(text,args));adapter.qSchema.mockImplementation((text:string)=>fixture.schema(text));adapter.pool.mockImplementation(()=>fixture.pool());
 await ensureTicketInventorySchema();
},20000);
beforeEach(async()=>{if(!enabled)return;await fixture.query('TRUNCATE paystack_checkout_attempts,mpesa_checkout_attempts,ticket_reservations,tickets,orders,tour_events;');await fixture.query("INSERT INTO tour_events(id,kind,status,event_date,venue,tiers) VALUES('event','ticketed','published','2099-12-01','Fixture venue',$1::jsonb)",[JSON.stringify([{name:'General',price:500,capacity:5}])])});
afterAll(()=>fixture.stop(),20000);
const test=it.skipIf(!enabled);
test('stock 5: second 3-ticket hold is refused; expiry returns stock; reload reads the same hold',async()=>{
 const first=await placeCartHold(A,{eventId:'event',lines:[{tier:0,qty:3}]},NET);
 await expect(placeCartHold(B,{eventId:'event',lines:[{tier:0,qty:3}]},NET)).rejects.toThrow('insufficient_stock');
 expect(await ticketCapacity('event',0,'General')).toEqual({sold:0,reserved:3});
 expect(await readCartHolds(A,'event')).toEqual([first]);
 await fixture.query("UPDATE ticket_reservations SET expires_at=now()-interval '1 second'");
 expect(await ticketCapacity('event',0,'General')).toEqual({sold:0,reserved:0});
 expect(await expireCartHolds()).toBe(1);
 expect(await placeCartHold(B,{eventId:'event',lines:[{tier:0,qty:5}]},NET)).toMatchObject({tickets:5});
});
test('concurrent holds never exceed stock',async()=>{
 const owners=Array.from({length:8},(_,i)=>'checkout:'+String(i).repeat(64));
 const results=await Promise.allSettled(owners.map(owner=>placeCartHold(owner,{eventId:'event',lines:[{tier:0,qty:2}]},NET)));
 expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(2);
 expect((await ticketCapacity('event',0,'General')).reserved).toBe(4);
});
test("the claiming order's own cart hold does not block it, and an order started after the hold supersedes it",async()=>{
 await placeCartHold(A,{eventId:'event',lines:[{tier:0,qty:5}]},NET);
 await fixture.query("INSERT INTO orders(id,items,total) VALUES('ORD-A','[{\"id\":\"ticket:event:0\",\"qty\":5}]'::jsonb,2500)");
 await fixture.query("INSERT INTO paystack_checkout_attempts(id,scope_hash,token_hash,request_hash,order_id,total) VALUES('PSA-1',$1,$2,$2,'ORD-A',2500)",[cartHoldScope(A),'c'.repeat(64)]);
 const own=(await fixture.query(CAPACITY_COUNTS_SQL,['event',0,'General','ORD-A','ticket:event:0']))[0];
 expect(Number(own.reserved)).toBe(0);
 expect((await ticketCapacity('event',0,'General')).reserved).toBe(5);
 await fixture.query("INSERT INTO ticket_reservations(id,event_id,tier_index,qty,order_id,status,expires_at,created_at) VALUES('RSV-A','event',0,5,'ORD-A','held',now()+interval '15 minutes',now()+interval '1 second')");
 expect((await ticketCapacity('event',0,'General')).reserved).toBe(5);
});
