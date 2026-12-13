import {beforeEach,describe,expect,it,vi} from 'vitest';

// #4: the gate must not burn a ticket for a closed event or, when the scanner
// names its event, a ticket for any other event.
const state=vi.hoisted(()=>({q:vi.fn(),closed:new Set<string>(),ticket:null as any}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:vi.fn(async()=>true),hasPerm:vi.fn(()=>true),signedAdminSessionId:vi.fn(()=>'fixture-session'),adminActor:vi.fn(()=>'fixture-admin')}));
vi.mock('@/lib/server/origin',()=>({requireOrigin:vi.fn(()=>true)}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:vi.fn(()=>true),clientIp:vi.fn(()=>'127.0.0.1')}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:state.q}));
vi.mock('@/lib/server/tickets',()=>({codeAuthentic:vi.fn(()=>true),getTicket:vi.fn(async()=>state.ticket),getEventName:vi.fn(async()=>'Fixture show'),getEventMeta:vi.fn(async()=>undefined),ensureTicketSchema:vi.fn(async()=>{})}));
vi.mock('@/lib/server/notify',()=>({notifyTicketScan:vi.fn(async()=>{})}));
vi.mock('next/server',async original=>({...(await original<typeof import('next/server')>()),after:vi.fn()}));
import {POST} from '@/app/api/tickets/verify/route';

const ticket=(over:Record<string,unknown>={})=>({code:'TKT-FIXTURE',order_id:'ORD-FIXTURE',event_id:'tour-a',tier_name:'General',holder:'Fixture',position:1,of_count:1,used_at:null,used_by:'',created_at:'2027-01-01T00:00:00Z',voided_at:null,marketplace_event_id:null,order_status:'paid',...over});
const scan=(body:Record<string,unknown>)=>POST(new Request('http://localhost/api/tickets/verify',{method:'POST',headers:{'content-type':'application/json',origin:'http://localhost'},body:JSON.stringify(body)}));
const burns=()=>state.q.mock.calls.filter(([sql])=>String(sql).includes('UPDATE tickets SET used_at'));

beforeEach(()=>{
 state.closed.clear();state.ticket=ticket();state.q.mockReset();
 // Minimal SQL fake: event lookups consult `closed`; the burn honours the
 // event clauses the route sends; audit inserts succeed.
 state.q.mockImplementation(async(sql:string,params:unknown[]=[])=>{
  const s=String(sql);
  if(s.startsWith('INSERT INTO audit_log'))return [];
  if(s.includes('UPDATE tickets SET used_at')){
   const t=state.ticket,[,id,kind]=params as [string,string|null,string|null];
   const evKey=t.marketplace_event_id||t.event_id;
   const market=s.includes('FROM marketplace_events');
   if(market===s.includes('FROM tour_events')||!s.includes(market?'tickets.marketplace_event_id IS NOT NULL':'tickets.marketplace_event_id IS NULL'))throw Error('event clause missing');
   if(market!==Boolean(t.marketplace_event_id))return [];
   if(t.used_at||t.voided_at||state.closed.has(evKey))return [];
   if(id&&!(kind==='marketplace'?t.marketplace_event_id===id:!t.marketplace_event_id&&t.event_id===id))return [];
   return [{...t,used_at:'2027-01-02T00:00:00Z'}];
  }
  if(s.includes('FROM tour_events')||s.includes('FROM marketplace_events')){
   const id=String(params[0]),wantsClosed=/status IN \(/.test(s);
   if(s.includes('FROM marketplace_events'))return state.closed.has(id)?[]:[{1:1}];
   return wantsClosed?(state.closed.has(id)?[{1:1}]:[]):(state.closed.has(id)?[]:[{1:1}]);
  }
  throw Error('unexpected sql '+s);
 });
});

describe('gate scan event scoping',()=>{
 it('admits a ticket for the selected open event',async()=>{
  const r=await scan({code:'TKT-FIXTURE',eventKind:'tour',eventId:'tour-a'});
  expect(await r.json()).toMatchObject({result:'valid'});
  expect(burns()[0][1]).toEqual(['TKT-FIXTURE','tour-a','tour']);
 });
 it('reports wrong_event for another tour event and does not burn it',async()=>{
  const r=await scan({code:'TKT-FIXTURE',eventKind:'tour',eventId:'tour-b'});
  expect(await r.json()).toMatchObject({result:'invalid',reason:'wrong_event'});
  expect(state.ticket.used_at).toBeNull();
 });
 it('reports wrong_event for a tour ticket scanned at a marketplace event',async()=>{
  const r=await scan({code:'TKT-FIXTURE',eventKind:'marketplace',eventId:'mkt-other'});
  expect(await r.json()).toMatchObject({result:'invalid',reason:'wrong_event'});
 });
 it('reports wrong_event for a marketplace ticket scanned at a tour event',async()=>{
  state.ticket=ticket({event_id:'mkt-show',marketplace_event_id:'mkt-show'});
  const r=await scan({code:'TKT-FIXTURE',eventKind:'tour',eventId:'mkt-show'});
  expect(r.status).toBe(400);
  const ok=await scan({code:'TKT-FIXTURE',eventKind:'tour',eventId:'tour-a'});
  expect(await ok.json()).toMatchObject({result:'invalid',reason:'wrong_event'});
 });
 it('refuses a selected event that is cancelled without touching tickets',async()=>{
  state.closed.add('tour-a');
  const r=await scan({code:'TKT-FIXTURE',eventKind:'tour',eventId:'tour-a'});
  expect(await r.json()).toEqual({result:'invalid',reason:'event_not_open'});
  expect(burns()).toHaveLength(0);
 });
 it('refuses a ticket for a cancelled event even when the scanner names no event',async()=>{
  state.closed.add('tour-a');
  const r=await scan({code:'TKT-FIXTURE'});
  expect(await r.json()).toMatchObject({result:'invalid',reason:'event_not_open'});
  expect(state.ticket.used_at).toBeNull();
 });
 it('refuses a ticket for a cancelled marketplace event',async()=>{
  state.ticket=ticket({event_id:'mkt-show',marketplace_event_id:'mkt-show'});state.closed.add('mkt-show');
  const r=await scan({code:'TKT-FIXTURE'});
  expect(await r.json()).toMatchObject({result:'invalid',reason:'event_not_open'});
 });
 it('keeps the legacy {code} contract for an open event',async()=>{
  const r=await scan({code:'TKT-FIXTURE'});
  expect(await r.json()).toMatchObject({result:'valid'});
  expect(burns()[0][1]).toEqual(['TKT-FIXTURE',null,null]);
 });
 it.each([[{eventId:'tour-a'}],[{eventKind:'tour'}],[{eventKind:'venue',eventId:'tour-a'}],[{eventKind:'tour',eventId:'bad id!'}],[{eventKind:'marketplace',eventId:'tour-a'}]])('rejects malformed event selection %j',async extra=>{
  const r=await scan({code:'TKT-FIXTURE',...extra});
  expect(r.status).toBe(400);expect(burns()).toHaveLength(0);
 });
 it('still rejects any other field',async()=>{
  expect((await scan({code:'TKT-FIXTURE',eventKind:'tour',eventId:'tour-a',venue:'x'})).status).toBe(400);
 });
});
