import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// Release 4 server-side timed holds. A small in-memory store stands in for the
// exact SQL statements the hold code issues (matched by identity, like other
// suites match CAPACITY_COUNTS_SQL), with transactional rollback and a clock
// that follows the faked Date. The real SQL runs in the env-gated Postgres
// suite (cart-hold-postgres.integration.test.ts).
type Row={id:string;event_id:string;tier_index:number;qty:number;order_id:string;status:string;expires_at:number;created_at:number;holder_net?:string};
const store=vi.hoisted(()=>({rows:[] as Row[],tiers:[] as unknown[],event:{} as Record<string,unknown>,sold:0,ip:'198.51.100.7',lockBusy:false,limited:new Set<string>()}));
const adapter=vi.hoisted(()=>({q:vi.fn(),qSchema:vi.fn(async()=>{}),pool:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:adapter.q,qSchema:adapter.qSchema,db:adapter.pool,hasDb:()=>true}));
vi.mock('@/lib/server/mpesa-attempts',()=>({ensureMpesaAttemptSchema:async()=>{}}));
vi.mock('@/lib/server/paystack-attempts',async original=>({...await original<typeof import('@/lib/server/paystack-attempts')>(),ensurePaystackAttemptSchema:async()=>{}}));
vi.mock('@/lib/server/origin',()=>({sameOrigin:()=>true}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:(key:string)=>!store.limited.has(key.split(':')[0]),clientIp:()=>store.ip,PURCHASE_NETWORK_LIMIT:1000,PUBLIC_READ_NETWORK_LIMIT:1000}));
import * as inventory from '@/lib/server/ticket-inventory';
import {CAPACITY_COUNTS_SQL,CAPACITY_COUNTS_PAID_SQL,CART_HOLD_EVENT_SQL,CART_HOLD_ROWS_SQL,CART_HOLD_RELEASE_SQL,CART_HOLD_UPSERT_SQL,CART_HOLD_EXPIRE_OWNER_SQL,CART_HOLD_READ_SQL,
 CART_HOLD_LOCK_SQL,CART_HOLD_NETWORK_SQL,CART_HOLD_NETWORK_CAP,CART_HOLD_WINDOW_MS,
 CART_HOLD_TTL_MS,MAX_TICKETS_PER_ORDER,CartHoldRefusal,cartHoldScope,cartHoldAnchor,cartHoldNetwork,parseCartHoldRequest,parseTierInventory,planCartHold,ticketCapacity,expireCartHolds} from '@/lib/server/ticket-inventory';
import {paystackAttemptIdentity} from '@/lib/server/paystack-attempts';
import {createCheckoutSession,CHECKOUT_COOKIE} from '@/lib/server/checkout-session';
import {GET,POST} from '@/app/api/checkout/session/route';

const START=Date.parse('2026-12-03T09:00:00Z');
const activeCart=(r:Row,tier:number)=>r.event_id==='evt'&&r.tier_index===tier&&r.status==='held'&&r.order_id.startsWith('CART-')&&r.expires_at>Date.now();
function execute(sql:string,args:unknown[]=[]):Record<string,unknown>[]{
 const now=Date.now();
 if(['BEGIN','COMMIT','ROLLBACK'].includes(sql)||sql.startsWith('SET LOCAL'))return [];
 if(sql===CART_HOLD_LOCK_SQL){if(store.lockBusy)throw Object.assign(Error('canceling statement due to lock timeout'),{code:'55P03'});return [{}]}
 if(sql===CART_HOLD_NETWORK_SQL)return [{held:String(store.rows.filter(r=>r.event_id===args[0]&&r.holder_net===args[1]&&r.order_id!==args[2]&&r.status==='held'&&r.order_id.startsWith('CART-')&&r.expires_at>now).reduce((n,r)=>n+r.qty,0))}];
 if(sql===CART_HOLD_EVENT_SQL)return args[0]==='evt'?[{...store.event,tiers:store.tiers}]:[];
 if(sql===CART_HOLD_ROWS_SQL)return store.rows.filter(r=>r.order_id===args[0]&&r.event_id===args[1]).map(r=>({...r,expires_ms:String(r.expires_at)}));
 if(sql===CART_HOLD_RELEASE_SQL){for(const r of store.rows)if(r.order_id===args[0]&&r.event_id===args[1]&&r.status==='held')r.status=r.expires_at<=now?'expired':'released';return []}
 if(sql===CAPACITY_COUNTS_SQL)return [{sold:String(store.sold),reserved:String(store.rows.filter(r=>activeCart(r,Number(args[1]))).reduce((n,r)=>n+r.qty,0))}];
 if(sql===CART_HOLD_UPSERT_SQL){
  const [id,event_id,tier_index,qty,order_id,expires,holder_net]=args as [string,string,number,number,string,string,string];
  const found=store.rows.find(r=>r.id===id),next={id,event_id,tier_index,qty,order_id,status:'held',expires_at:Date.parse(expires),created_at:now,holder_net};
  if(!found)store.rows.push(next);else if(found.order_id===order_id)Object.assign(found,next);return [];
 }
 if(sql===CART_HOLD_EXPIRE_OWNER_SQL){for(const r of store.rows)if(r.order_id===args[0]&&r.status==='held'&&r.expires_at<=now)r.status='expired';return []}
 if(sql===CART_HOLD_READ_SQL)return store.rows.filter(r=>r.order_id===args[0]&&(args[1]==null||r.event_id===args[1])&&activeCart(r,r.tier_index)).map(r=>({event_id:r.event_id,tier_index:r.tier_index,qty:r.qty,expires_ms:String(r.expires_at),tiers:store.tiers}));
 if(sql.startsWith("UPDATE ticket_reservations SET status='expired' WHERE order_id LIKE 'CART-%'")){const hit=store.rows.filter(r=>r.order_id.startsWith('CART-')&&r.status==='held'&&r.expires_at<=now);hit.forEach(r=>r.status='expired');return hit.map(r=>({id:r.id}))}
 if(sql.startsWith('DELETE FROM ticket_reservations'))return [];
 throw Error('unexpected SQL in fixture: '+sql.slice(0,80));
}
let snapshot:Row[]|null=null;
function fakePool(){
 return {connect:async()=>({release:()=>{},query:async(sql:string,args?:unknown[])=>{
  if(sql==='BEGIN')snapshot=structuredClone(store.rows);
  if(sql==='ROLLBACK'&&snapshot){store.rows=snapshot;snapshot=null}
  if(sql==='COMMIT')snapshot=null;
  return {rows:execute(sql,args)};
 }}),end:async()=>{}};
}
const url='https://urbangangtour.co.ke/api/checkout/session';
const cookieFor=()=>CHECKOUT_COOKIE+'='+createCheckoutSession();
const hold=(cookie:string|null,body:unknown)=>POST(new Request(url,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:typeof body==='string'?body:JSON.stringify(body)}));
const read=(cookie:string,query='?eventId=evt')=>GET(new Request(url+query,{headers:{cookie}}));
const remaining=async()=>{const c=await ticketCapacity('evt',0,'Regular');return 5-c.sold-c.reserved};

beforeEach(()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(START);vi.stubEnv('SESSION_SECRET','fixture-only-signing-key');
 store.rows=[];store.sold=0;snapshot=null;store.ip='198.51.100.7';store.lockBusy=false;store.limited.clear();
 store.tiers=[{name:'Regular',price:1500,capacity:5,per_order_min:1,per_order_max:10},{name:'VIP',price:4000,capacity:20,per_order_min:2,per_order_max:4},{name:'Free entry',price:0,capacity:50},{name:'Door only',price:500}];
 store.event={id:'evt',kind:'ticketed',status:'published',event_date:'2099-12-01',venue:'Fixture venue',sales_start_at:null,sales_end_at:null};
 adapter.q.mockReset().mockImplementation(async(sql:string,args?:unknown[])=>execute(sql,args));adapter.pool.mockReset().mockImplementation(fakePool);
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs()});

describe('timed holds: spec acceptance',()=>{
 it('stock 5: two sessions holding 3 each, the second is refused 409 insufficient_stock; 10m01s later stock returns to 5',async()=>{
  const a=cookieFor(),b=cookieFor();
  const first=await hold(a,{eventId:'evt',lines:[{tier:0,qty:3}]});
  expect(first.status).toBe(200);
  const body=await first.json();
  expect(body.hold).toMatchObject({eventId:'evt',tickets:3,total:4500,free:false,lines:[{tier:0,name:'Regular',qty:3,unit:1500,subtotal:4500}]});
  expect(body.hold.holdId).toMatch(/^HLD-[A-F0-9]{24}$/);
  expect(body.hold.expiresAt).toBe(new Date(START+CART_HOLD_TTL_MS).toISOString());
  expect(await remaining()).toBe(2);
  const second=await hold(b,{eventId:'evt',lines:[{tier:0,qty:3}]});
  expect(second.status).toBe(409);expect(await second.json()).toEqual({error:'insufficient_stock'});
  expect(await remaining()).toBe(2);
  vi.setSystemTime(START+10*60_000+1000);
  expect(await remaining()).toBe(5);
  expect((await hold(b,{eventId:'evt',lines:[{tier:0,qty:5}]})).status).toBe(200);
 });
 it('rejects qty 11 (and 11 across tiers) with 409 max_10_per_order',async()=>{
  const a=cookieFor();
  for(const lines of [[{tier:1,qty:11}],[{tier:0,qty:5},{tier:2,qty:6}]]){
   const r=await hold(a,{eventId:'evt',lines});expect(r.status).toBe(409);expect(await r.json()).toEqual({error:'max_10_per_order'});
  }
  expect(store.rows).toHaveLength(0);
 });
 it('holds survive a reload: same session id returns the same holdId and expiry',async()=>{
  const a=cookieFor(),placed=(await (await hold(a,{eventId:'evt',lines:[{tier:0,qty:2}]})).json()).hold;
  vi.setSystemTime(START+3*60_000);
  const r=await read(a);expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toBe('no-store');
  const body=await r.json();
  expect(body.holds).toEqual([placed]);
  expect(body.serverTime).toBe(new Date(START+3*60_000).toISOString());
  expect((await (await read(cookieFor())).json()).holds).toEqual([]);
  vi.setSystemTime(START+CART_HOLD_TTL_MS+1);
  expect((await (await read(a)).json()).holds).toEqual([]);
  expect(store.rows[0].status).toBe('expired');
 });
});

describe('hold lifecycle',()=>{
 it('changing quantities keeps the original expiry; a refused change keeps the previous hold',async()=>{
  const a=cookieFor(),b=cookieFor();
  const placed=(await (await hold(a,{eventId:'evt',lines:[{tier:0,qty:3}]})).json()).hold;
  vi.setSystemTime(START+4*60_000);
  const changed=(await (await hold(a,{eventId:'evt',lines:[{tier:0,qty:2},{tier:1,qty:2}]})).json()).hold;
  expect(changed.expiresAt).toBe(placed.expiresAt);expect(changed.holdId).toBe(placed.holdId);expect(changed).toMatchObject({tickets:4,total:3000+8000});
  expect((await hold(b,{eventId:'evt',lines:[{tier:0,qty:3}]})).status).toBe(200);
  const refused=await hold(a,{eventId:'evt',lines:[{tier:0,qty:3}]});
  expect(refused.status).toBe(409);
  expect((await (await read(a)).json()).holds[0]).toMatchObject({tickets:4,expiresAt:placed.expiresAt});
 });
 it('an own hold never blocks its own change, and lines:[] releases it at once',async()=>{
  const a=cookieFor();
  expect((await hold(a,{eventId:'evt',lines:[{tier:0,qty:5}]})).status).toBe(200);
  expect((await hold(a,{eventId:'evt',lines:[{tier:0,qty:4}]})).status).toBe(200);
  expect(await remaining()).toBe(1);
  const released=await hold(a,{eventId:'evt',lines:[]});
  expect(await released.json()).toMatchObject({ok:true,hold:null});expect(await remaining()).toBe(5);
 });
 it('release and re-add keeps the first expiry; a lapsed hold is refused until the 30-minute window passes',async()=>{
  const a=cookieFor();
  const placed=(await (await hold(a,{eventId:'evt',lines:[{tier:0,qty:1}]})).json()).hold;
  vi.setSystemTime(START+4*60_000);
  expect((await (await hold(a,{eventId:'evt',lines:[]})).json()).hold).toBeNull();
  const again=(await (await hold(a,{eventId:'evt',lines:[{tier:0,qty:2}]})).json()).hold;
  expect(again.expiresAt).toBe(placed.expiresAt);
  vi.setSystemTime(START+11*60_000);
  const lapsed=await hold(a,{eventId:'evt',lines:[{tier:0,qty:1}]});
  expect(lapsed.status).toBe(409);expect(await lapsed.json()).toEqual({error:'hold_expired'});
  vi.setSystemTime(START+CART_HOLD_WINDOW_MS+1000);
  const fresh=(await (await hold(a,{eventId:'evt',lines:[{tier:0,qty:1}]})).json()).hold;
  expect(fresh.expiresAt).toBe(new Date(START+CART_HOLD_WINDOW_MS+1000+CART_HOLD_TTL_MS).toISOString());
 });
 it('caps the tickets one network can hold for an event across sessions',async()=>{
  store.tiers=[{name:'Regular',price:1500,capacity:500,per_order_min:1,per_order_max:10}];
  for(let i=0;i<CART_HOLD_NETWORK_CAP/10;i++)expect((await hold(cookieFor(),{eventId:'evt',lines:[{tier:0,qty:10}]})).status).toBe(200);
  const refused=await hold(cookieFor(),{eventId:'evt',lines:[{tier:0,qty:1}]});
  expect(refused.status).toBe(409);expect(await refused.json()).toEqual({error:'hold_limit_reached'});
  store.ip='203.0.113.9';
  expect((await hold(cookieFor(),{eventId:'evt',lines:[{tier:0,qty:1}]})).status).toBe(200);
  expect(store.rows.every(r=>/^[a-f0-9]{32}$/.test(String(r.holder_net))&&!String(r.holder_net).includes('198.51'))).toBe(true);
 });
 it('answers 503 holds_busy fast when the event hold lock is taken',async()=>{
  store.lockBusy=true;
  const r=await hold(cookieFor(),{eventId:'evt',lines:[{tier:0,qty:1}]});
  expect(r.status).toBe(503);expect(r.headers.get('retry-after')).toBe('2');expect(await r.json()).toEqual({error:'holds_busy'});
  expect(store.rows).toHaveLength(0);
 });
 it('rate-limits hold writes per guest session',async()=>{
  store.limited.add('checkout-hold-owner');
  const r=await hold(cookieFor(),{eventId:'evt',lines:[{tier:0,qty:1}]});
  expect(r.status).toBe(429);expect(adapter.pool).not.toHaveBeenCalled();
 });
 it('enforces tier per_order_min/max, untracked tiers and free tiers',async()=>{
  const a=cookieFor();
  expect(await (await hold(a,{eventId:'evt',lines:[{tier:1,qty:1}]})).json()).toEqual({error:'below_min'});
  expect(await (await hold(a,{eventId:'evt',lines:[{tier:1,qty:5}]})).json()).toEqual({error:'above_max'});
  expect(await (await hold(a,{eventId:'evt',lines:[{tier:3,qty:1}]})).json()).toEqual({error:'tier_not_sellable'});
  expect(await (await hold(a,{eventId:'evt',lines:[{tier:9,qty:1}]})).json()).toEqual({error:'tier_not_sellable'});
  // Free tiers cannot become an order yet (no RSVP path), so they are not held.
  expect(await (await hold(a,{eventId:'evt',lines:[{tier:2,qty:2}]})).json()).toEqual({error:'tier_not_sellable'});
  expect(store.rows).toHaveLength(0);
 });
 it('refuses an unsellable event with 409 and leaves no hold',async()=>{
  store.event.status='sales_paused';const a=cookieFor();
  const r=await hold(a,{eventId:'evt',lines:[{tier:0,qty:1}]});expect(r.status).toBe(409);expect(await r.json()).toEqual({error:'event_not_sellable'});
  store.event.status='published';store.event.sales_end_at='2026-12-03T08:00:00Z';
  expect((await hold(a,{eventId:'evt',lines:[{tier:0,qty:1}]})).status).toBe(409);
  expect(store.rows).toHaveLength(0);
 });
 it('refuses a hold without the guest cookie and never mints a session for one',async()=>{
  const r=await hold(null,{eventId:'evt',lines:[{tier:0,qty:1}]});
  expect(r.status).toBe(428);expect(await r.json()).toEqual({error:'checkout_session_required'});
  expect(r.headers.get('set-cookie')).toBeNull();expect(adapter.pool).not.toHaveBeenCalled();
  // The cookie comes only from the empty-body call; with it the hold succeeds.
  const session=await POST(new Request(url,{method:'POST'}));
  const cookie=(session.headers.get('set-cookie')||'').split(';')[0];expect(cookie).toContain(CHECKOUT_COOKIE+'=');
  expect((await hold(cookie,{eventId:'evt',lines:[{tier:0,qty:1}]})).status).toBe(200);
  expect((await (await read(cookie)).json()).holds).toHaveLength(1);
 });
 it('the sweeper marks lapsed cart holds expired',async()=>{
  await hold(cookieFor(),{eventId:'evt',lines:[{tier:0,qty:1}]});await hold(cookieFor(),{eventId:'evt',lines:[{tier:0,qty:2}]});
  expect(await expireCartHolds()).toBe(0);
  vi.setSystemTime(START+CART_HOLD_TTL_MS+1000);
  expect(await expireCartHolds()).toBe(2);expect(store.rows.every(r=>r.status==='expired')).toBe(true);
 });
});

describe('request contract',()=>{
 it('keeps the empty-body session contract',async()=>{
  const fresh=await POST(new Request(url,{method:'POST'}));
  expect(fresh.status).toBe(200);expect(await fresh.json()).toEqual({ok:true,created:true});
  const existing=await POST(new Request(url,{method:'POST',headers:{cookie:cookieFor()}}));
  expect(await existing.json()).toEqual({ok:true,created:false});
  expect(adapter.q).not.toHaveBeenCalled();expect(adapter.pool).not.toHaveBeenCalled();
 });
 it.each([
  ['unknown top-level field',{eventId:'evt',lines:[{tier:0,qty:1}],total:1}],
  ['browser price on a line',{eventId:'evt',lines:[{tier:0,qty:1,unit:1}]}],
  ['duplicate tier',{eventId:'evt',lines:[{tier:0,qty:1},{tier:0,qty:1}]}],
  ['negative qty',{eventId:'evt',lines:[{tier:0,qty:-1}]}],
  ['fractional qty',{eventId:'evt',lines:[{tier:0,qty:1.5}]}],
  ['bad event id',{eventId:'../evt',lines:[]}],
  ['not JSON','{nope'],
 ])('rejects %s with 400 invalid_hold and writes nothing',async(_label,body)=>{
  const r=await hold(cookieFor(),body);expect(r.status).toBe(400);expect(await r.json()).toEqual({error:'invalid_hold'});expect(adapter.pool).not.toHaveBeenCalled();
 });
 it('GET rejects unexpected parameters and never returns contact data',async()=>{
  expect((await read(cookieFor(),'?eventId=evt&email=x')).status).toBe(400);
  const a=cookieFor();await hold(a,{eventId:'evt',lines:[{tier:0,qty:1}]});
  const text=JSON.stringify(await (await read(a,'')).json());
  expect(text).not.toMatch(/phone|email|name":"[^R]/);
 });
 it('fails closed with 503 when the database errors',async()=>{
  adapter.pool.mockImplementation(()=>({connect:async()=>{throw Error('private detail')},end:async()=>{}}));
  const r=await hold(cookieFor(),{eventId:'evt',lines:[{tier:0,qty:1}]});expect(r.status).toBe(503);expect(await r.json()).toEqual({error:'holds_unavailable'});
 });
});

describe('pure rules',()=>{
 it('clamps every tier limit inside the 10-ticket order cap',()=>{
  expect(MAX_TICKETS_PER_ORDER).toBe(10);
  expect(parseTierInventory([{name:'A',price:1,capacity:9},{name:'B',price:1,per_order_max:20},{name:'C',price:1,per_order_min:12,per_order_max:15},{name:'D',price:1,per_order_min:2,per_order_max:4}]).map(t=>[t.per_order_min,t.per_order_max]))
   .toEqual([[1,10],[1,10],[10,10],[2,4]]);
 });
 it('parses only the strict hold schema and drops zero lines',()=>{
  expect(parseCartHoldRequest({eventId:'evt',lines:[{tier:2,qty:1},{tier:0,qty:0},{tier:1,qty:3}]})).toEqual({eventId:'evt',lines:[{tier:1,qty:3},{tier:2,qty:1}]});
  expect(()=>parseCartHoldRequest({eventId:'evt',lines:[{tier:0,qty:11}]})).toThrow(CartHoldRefusal);
 });
 it('plans against stock net of other holds and caps a continuing expiry',()=>{
  const tiers=parseTierInventory([{name:'Regular',price:1500,capacity:5},{name:'Free',price:0,capacity:5}]),base={tiers,lines:[{tier:0,qty:3}],nowMs:START,anchorExpiresAtMs:null};
  expect(()=>planCartHold({...base,counts:{0:{sold:0,reserved:3}}})).toThrow('insufficient_stock');
  expect(()=>planCartHold({...base,counts:{0:{sold:5,reserved:0}}})).toThrow('insufficient_stock');
  expect(planCartHold({...base,counts:{0:{sold:1,reserved:1}}})).toMatchObject({total:4500,tickets:3,expiresAtMs:START+CART_HOLD_TTL_MS});
  expect(planCartHold({...base,counts:{},anchorExpiresAtMs:START+60_000}).expiresAtMs).toBe(START+60_000);
  expect(planCartHold({...base,counts:{},anchorExpiresAtMs:START+99*60_000}).expiresAtMs).toBe(START+CART_HOLD_TTL_MS);
  expect(()=>planCartHold({...base,counts:{},anchorExpiresAtMs:START})).toThrow('hold_expired');
  expect(()=>planCartHold({...base,lines:[{tier:1,qty:1}],counts:{}})).toThrow('tier_not_sellable');
 });
 it('anchors the clock to the first hold in the window, including released rows',()=>{
  expect(cartHoldAnchor([],START)).toBeNull();
  expect(cartHoldAnchor([START+5*60_000,START+8*60_000],START)).toBe(START+5*60_000);
  // Lapsed 5 minutes ago: still inside the 30-minute window that began 15 minutes ago.
  expect(cartHoldAnchor([START-5*60_000],START)).toBe(START-5*60_000);
  // The window that began 30+ minutes ago is over: a fresh clock may start.
  expect(cartHoldAnchor([START-CART_HOLD_WINDOW_MS+CART_HOLD_TTL_MS],START)).toBeNull();
  expect(cartHoldNetwork('198.51.100.7')).toMatch(/^[a-f0-9]{32}$/);expect(cartHoldNetwork('198.51.100.7')).not.toBe(cartHoldNetwork('198.51.100.8'));
 });
 it('cart hold owner scope equals the Paystack attempt owner scope (claim exclusion depends on it)',()=>{
  const owner='checkout:'+'ab'.repeat(32);
  expect(cartHoldScope(owner)).toBe(paystackAttemptIdentity(owner,'k'.repeat(40),{}).scopeHash);
 });
 it('capacity counts include active cart holds, excluding the claiming order owner and superseded holds',()=>{
  expect(CAPACITY_COUNTS_SQL).toContain("h.order_id LIKE 'CART-%' AND h.expires_at>now()");
  expect(CAPACITY_COUNTS_SQL).toContain('p.order_id=$4 OR EXISTS');
  expect(CAPACITY_COUNTS_SQL).toContain('x.created_at>=h.created_at');
  expect(CAPACITY_COUNTS_SQL).not.toMatch(/\$6/);
  // Paid settlement never counts other buyers' cart holds.
  expect(CAPACITY_COUNTS_PAID_SQL).not.toContain('CART-');expect(CAPACITY_COUNTS_PAID_SQL).toContain("r.order_id<>$4 AND r.status='held'");
  expect(Object.keys(inventory)).toEqual(expect.arrayContaining(['placeCartHold','readCartHolds','expireCartHolds']));
 });
});

it('never issues a replacement cookie during payment recovery',async()=>{
 const result=await POST(new Request(url,{method:'POST',headers:{'X-Checkout-Recovery':'1'}}));
 expect(result.status).toBe(428);
 expect(result.headers.has('set-cookie')).toBe(false);
});
it('labels a signed scope consistently without disclosing the guest cookie',async()=>{
 const first=await POST(new Request(url,{method:'POST'}));
 const cookie=first.headers.get('set-cookie')!.split(';')[0];
 const second=await POST(new Request(url,{method:'POST',headers:{cookie,'X-Checkout-Recovery':'1'}}));
 const other=await POST(new Request(url,{method:'POST',headers:{cookie:cookieFor()}}));
 const label=first.headers.get('X-Checkout-Scope');
 expect(label).toMatch(/^[a-f0-9]{32}$/);
 expect(second.headers.get('X-Checkout-Scope')).toBe(label);
 expect(other.headers.get('X-Checkout-Scope')).not.toBe(label);
});
