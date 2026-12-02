import {beforeEach,describe,expect,it,vi} from 'vitest';
// #40: an oversold paid order is made visible once instead of silently
// retrying. #23: the paid-order effect is where a promo redemption counts.
type Call={sql:string;params:any[]};
const s=vi.hoisted(()=>({calls:[] as Call[],marked:false,alert:vi.fn(async()=>{}),promo:vi.fn(async()=>{}),pool:undefined as any}));
function pool(onHand:number){
 const client={query:vi.fn(async(sql:string,params:any[]=[])=>{
  s.calls.push({sql,params});
  if(sql.includes('FROM orders WHERE id=$1 FOR UPDATE'))return {rows:[{status:'paid'}]};
  if(sql.includes('COUNT(*)')&&sql.includes('online_sale'))return {rows:[{n:'0'}]};
  if(sql.includes('FROM products WHERE id=$1 FOR UPDATE'))return {rows:[{inventory_tracked:true,made_to_order:false}]};
  if(sql.includes('SUM(quantity)'))return {rows:[{on_hand:onHand}]};
  if(sql.includes('INSERT INTO merch_oversold_reviews')){if(s.marked)return {rows:[]};s.marked=true;return {rows:[{id:'1'}]};}
  return {rows:[]};
 }),release:vi.fn()};
 return {connect:vi.fn(async()=>client),end:vi.fn(async()=>{})};
}
vi.mock('@/lib/server/db',()=>({db:()=>s.pool,hasDb:()=>true,q:vi.fn(async()=>[])}));
vi.mock('@/lib/server/ops',()=>({ensureOpsSchema:async()=>{}}));
vi.mock('@/lib/server/alert',()=>({alertCritical:s.alert}));
vi.mock('@/lib/server/promos',()=>({recordPaidOrderPromoUse:s.promo}));
import {recordPaidMerchOrder} from '@/lib/server/inventory';
beforeEach(()=>{vi.clearAllMocks();s.calls.length=0;s.marked=false;});
const order={id:'ORD-LASTUNIT',status:'paid',items:[{id:'tee',qty:1}]};

describe('oversold paid merch order',()=>{
 it('records one durable review marker, alerts once, and still fails the effect',async()=>{
  s.pool=pool(0);
  await expect(recordPaidMerchOrder(order)).rejects.toThrow('insufficient_inventory');
  await expect(recordPaidMerchOrder(order)).rejects.toThrow('insufficient_inventory');
  const marks=s.calls.filter(c=>c.sql.includes('INSERT INTO merch_oversold_reviews'));
  expect(marks).toHaveLength(2);expect(marks[0].sql).toContain('ON CONFLICT (order_id) DO NOTHING');
  expect(marks[0].params).toEqual(['ORD-LASTUNIT','insufficient_inventory']);
  // The buyer-visible fulfilment timeline (read by /api/orders/tracking) is never written.
  expect(s.calls.some(c=>c.sql.includes('merch_fulfillment_events'))).toBe(false);
  expect(s.alert).toHaveBeenCalledTimes(1);expect(s.alert.mock.calls[0]).toEqual(['Merch oversold',expect.stringContaining('ORD-LASTUNIT')]);
  expect(s.alert.mock.calls[0][1]).not.toContain('Control Room');
  // The marker is written after the stock transaction rolled back.
  const rollback=s.calls.findIndex(c=>c.sql==='ROLLBACK');
  expect(rollback).toBeGreaterThan(-1);expect(s.calls.indexOf(marks[0])).toBeGreaterThan(rollback);
  expect(s.calls.some(c=>c.sql.includes('INSERT INTO merch_inventory_moves'))).toBe(false);
 });
 it('does not mark or alert a normal in-stock order',async()=>{
  s.pool=pool(5);
  await recordPaidMerchOrder(order);
  expect(s.calls.some(c=>c.sql.includes('merch_oversold_reviews')||c.sql.includes('merch_fulfillment_events'))).toBe(false);expect(s.alert).not.toHaveBeenCalled();
 });
 it('counts the paid order promo even when stock cannot cover the order',async()=>{
  s.pool=pool(0);
  await expect(recordPaidMerchOrder(order)).rejects.toThrow('insufficient_inventory');
  expect(s.promo).toHaveBeenCalledWith('ORD-LASTUNIT');
 });
 it('does not count a promo for an unpaid order',async()=>{
  s.pool=pool(5);
  await recordPaidMerchOrder({...order,status:'pending'});
  expect(s.promo).not.toHaveBeenCalled();
 });
});
