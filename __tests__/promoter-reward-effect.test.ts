import {beforeEach,describe,expect,it,vi} from 'vitest';
// Release 4: the paid-order 'tickets' effect credits the promoter reward after
// minting tickets. The reward itself is idempotent per order (see
// affiliate-promoter-codes.test.ts); here: it runs after ensureTickets, on every
// replay, and a reward failure never fails or delays the tickets effect.
const s=vi.hoisted(()=>({q:vi.fn(),calls:[] as string[],credit:vi.fn(),tickets:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:s.q,qSchema:async()=>{},hasDb:()=>true}));
vi.mock('@/lib/server/tickets',()=>({ensureTickets:s.tickets}));
vi.mock('@/lib/server/affiliate-program',()=>({creditAffiliateReward:s.credit}));
import {processPaymentEffects} from '@/lib/server/payment-effects';

const order={id:'ORD-REWARD1',status:'paid',email:'',total:2000,items:[{id:'ticket:show:0',qty:2}]};
function queue(jobs:number){
 let left=jobs;
 s.q.mockImplementation(async(sql:string)=>{
  if(sql.includes('retry_budget_exhausted'))return [];
  if(sql.includes("SET status='processing'")){if(left<1)return [];left--;return [{order_id:order.id,effect:'tickets',attempts:1,lease_token:'lease'}]}
  if(sql.startsWith('SELECT * FROM orders'))return [order];
  if(sql.includes('UPDATE payment_effect_outbox SET status=$4'))return [{order_id:order.id}];
  return [];
 });
}
beforeEach(()=>{
 vi.clearAllMocks();s.calls=[];
 s.tickets.mockImplementation(async()=>{s.calls.push('tickets')});
 s.credit.mockImplementation(async(id:string)=>{s.calls.push('credit:'+id);return {orderId:id,code:'ABC',outcome:'credited',rewardKes:200}});
});

describe('promoter reward in the tickets effect',()=>{
 it('credits after tickets are minted, and again (idempotently) on a webhook replay',async()=>{
  queue(1);
  expect(await processPaymentEffects(5,order.id)).toEqual([{orderId:order.id,effect:'tickets',status:'complete'}]);
  queue(1);
  await processPaymentEffects(5,order.id);
  expect(s.calls).toEqual(['tickets','credit:'+order.id,'tickets','credit:'+order.id]);
 });
 it('a reward failure never fails the tickets effect',async()=>{
  queue(1);s.credit.mockRejectedValueOnce(Error('verify unavailable'));
  const error=vi.spyOn(console,'error').mockImplementation(()=>{});
  expect(await processPaymentEffects(5,order.id)).toEqual([{orderId:order.id,effect:'tickets',status:'complete'}]);
  expect(error).toHaveBeenCalledWith('[payment-effects] promoter_reward_deferred');
  error.mockRestore();
 });
 it('no reward is attempted when minting tickets fails (the effect retries both)',async()=>{
  queue(1);s.tickets.mockRejectedValueOnce(Error('mint failed'));
  expect((await processPaymentEffects(5,order.id))[0]).toMatchObject({status:'queued'});
  expect(s.credit).not.toHaveBeenCalled();
 });
});
