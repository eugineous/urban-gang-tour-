import {beforeEach,describe,expect,it,vi} from 'vitest';

// #24: public marketplace/ticket reads never run DDL.
// #42: the listing and the detail page share checkout's sellability rule.
const state=vi.hoisted(()=>({q:vi.fn(async(..._args:any[])=>[] as any[]),qSchema:vi.fn(async()=>{}),pool:{query:vi.fn(async(..._args:any[])=>({rows:[]})),end:vi.fn(async()=>{})},ops:vi.fn(async()=>{})}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,db:()=>state.pool,q:state.q,qSchema:state.qSchema}));
vi.mock('@/lib/server/ops',()=>({ensureOpsSchema:state.ops}));
vi.mock('next/navigation',()=>({notFound:()=>{throw Error('NEXT_NOT_FOUND')},useRouter:()=>({push:()=>{}})}));
import {getPublishedMarketplaceEvents,getMarketplaceEventById} from '@/lib/server/marketplace';
import {getTicket,ticketsForOrder} from '@/lib/server/tickets';
import {isMarketplaceEventSellable} from '@/lib/server/paystack-marketplace-tickets';
import Page,{generateMetadata} from '@/app/marketplace/[eventId]/page';

const ddl=()=>[...state.q.mock.calls,...state.pool.query.mock.calls].filter(([sql])=>/\b(ALTER|CREATE|DROP)\s/i.test(String(sql)));
const day=(offset:number)=>new Date(Date.now()+offset*86_400_000+3*3_600_000).toISOString().slice(0,10);
const event=(over:Record<string,unknown>={})=>({id:'mkt-show',organizer_id:'org',name:'Show',event_date:day(3),venue:'Hall',city:'Nairobi',description:'',image:'',tiers:'[{"name":"GA","price":500,"capacity":100}]',status:'published',rejection_reason:'',created_at:'',updated_at:'',organizer_business_name:'Org',organizer_subaccount_code:'ACCT_x',organizer_status:'approved',...over});
const params=Promise.resolve({eventId:'mkt-show'});
beforeEach(()=>{state.q.mockReset();state.q.mockResolvedValue([]);state.pool.query.mockClear();state.ops.mockClear()});

describe('public reads run no migrations',()=>{
 it('marketplace listing and detail reads issue no DDL',async()=>{
  await getPublishedMarketplaceEvents();await getMarketplaceEventById('mkt-show');
  expect(ddl()).toEqual([]);expect(state.ops).not.toHaveBeenCalled();
 });
 it('ticket reads issue no DDL and read pay_method defensively',async()=>{
  await getTicket('TKT-X');await ticketsForOrder('ORD-X');
  expect(ddl()).toEqual([]);
  expect(String(state.pool.query.mock.calls[0][0])).toContain("to_jsonb(o)->>'pay_method'");
 });
});

describe('marketplace sellability',()=>{
 it('the listing excludes ended events, suspended organizers and missing payout accounts',async()=>{
  await getPublishedMarketplaceEvents();const sql=String(state.q.mock.calls[0][0]);
  expect(sql).toMatch(/o\.status='approved'/);expect(sql).toMatch(/paystack_subaccount_code/);
  expect(sql).toMatch(/e\.event_date IS NOT NULL AND e\.event_date >= \(now\(\) AT TIME ZONE 'Africa\/Nairobi'\)::date/);
 });
 it('one helper decides sellability',()=>{
  expect(isMarketplaceEventSellable(event())).toBe(true);
  expect(isMarketplaceEventSellable(event({event_date:day(-2)}))).toBe(false);
  expect(isMarketplaceEventSellable(event({organizer_status:'suspended'}))).toBe(false);
  expect(isMarketplaceEventSellable(event({organizer_subaccount_code:''}))).toBe(false);
  expect(isMarketplaceEventSellable(event({status:'cancelled'}))).toBe(false);
  expect(isMarketplaceEventSellable(event({event_date:null}))).toBe(false);
 });
 it('a suspended organizer event is not found, with no metadata',async()=>{
  state.q.mockResolvedValue([event({organizer_status:'suspended'})]);
  await expect(Page({params})).rejects.toThrow('NEXT_NOT_FOUND');
  expect(await generateMetadata({params})).toEqual({});
 });
 it('an ended event stays readable but is not indexed and cannot be bought',async()=>{
  state.q.mockResolvedValue([event({event_date:day(-2)})]);
  expect((await generateMetadata({params})).robots).toEqual({index:false,follow:true});
  const page:any=await Page({params});
  const buy=JSON.stringify(page,(_k,v)=>typeof v==='function'?v.name:v);
  expect(buy).toContain('"sellable":false');
 });
 it('a sellable event is indexed and offered for sale',async()=>{
  state.q.mockResolvedValue([event()]);
  expect((await generateMetadata({params})).robots).toEqual({index:true,follow:true});
  expect(JSON.stringify(await Page({params}),(_k,v)=>typeof v==='function'?v.name:v)).toContain('"sellable":true');
 });
});
