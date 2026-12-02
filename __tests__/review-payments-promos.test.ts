import {beforeEach,describe,expect,it,vi} from 'vitest';
// #23: a hosted-checkout promo counts once, at payment, and never past max_uses.
const s=vi.hoisted(()=>({q:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:s.q}));
vi.mock('@/lib/server/ops',()=>({ensureOpsSchema:async()=>{}}));
import {recordPaidOrderPromoUse,recordPromoCodeUse,recordPromoCodeUseOnce} from '@/lib/server/promos';
beforeEach(()=>{vi.clearAllMocks();s.q.mockResolvedValue([])});

describe('paid-time promo accounting',()=>{
 it('counts the promo saved with the paid order attempt once per order and caps the counter',async()=>{
  s.q.mockImplementation(async(sql:string)=>sql.includes('FROM paystack_checkout_attempts')?[{promo_id:'9'}]:[]);
  await recordPaidOrderPromoUse('ORD-PAID1');
  const [sql,params]=s.q.mock.calls.find(([sql])=>sql.includes('INSERT INTO promo_order_redemptions'))!;
  expect(params).toEqual(['ORD-PAID1',9]);
  expect(sql).toContain('ON CONFLICT(order_id) DO NOTHING');
  expect(sql).toContain('max_uses IS NULL OR uses<max_uses');
 });
 it.each([[[]],[[{promo_id:null}]],[[{promo_id:'abc'}]],[[{promo_id:'0'}]]])('writes nothing without a valid saved promo %j',async rows=>{
  s.q.mockImplementation(async(sql:string)=>sql.includes('FROM paystack_checkout_attempts')?rows:[]);
  await recordPaidOrderPromoUse('ORD-PAID2');
  expect(s.q.mock.calls.some(([sql])=>/ops_promos|promo_order_redemptions/.test(sql))).toBe(false);
 });
 it('treats a database without hosted attempts as nothing to count, but surfaces other failures for retry',async()=>{
  s.q.mockRejectedValueOnce(Object.assign(new Error('missing'),{code:'42P01'}));
  await expect(recordPaidOrderPromoUse('ORD-LEGACY')).resolves.toBeUndefined();
  s.q.mockRejectedValueOnce(new Error('database_unavailable'));
  await expect(recordPaidOrderPromoUse('ORD-RETRY')).rejects.toThrow('database_unavailable');
 });
 it('never increments the stored counter past max_uses',async()=>{
  await recordPromoCodeUse(3);await recordPromoCodeUseOnce(3,'ORD-CAP1');
  const updates=s.q.mock.calls.filter(([sql])=>/UPDATE ops_promos/.test(sql)).map(([sql])=>sql.replace(/\s+/g,' '));
  expect(updates).toHaveLength(2);
  for(const sql of updates)expect(sql).toMatch(/max_uses IS NULL OR uses ?< ?max_uses/);
 });
});
