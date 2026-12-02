import {beforeEach,describe,expect,it,vi} from 'vitest';

// #5: a Paystack ticket hold is released only on Paystack's own final
// non-success verdict for the exact reference, atomically with the attempt
// and order, and never on transport errors or in-progress states.
const state=vi.hoisted(()=>({q:vi.fn(),qSchema:vi.fn(async()=>{}),verify:vi.fn(),configured:true}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,db:vi.fn(),q:state.q,qSchema:state.qSchema}));
vi.mock('@/lib/server/mpesa-attempts',()=>({ensureMpesaAttemptSchema:vi.fn(async()=>{})}));
vi.mock('@/lib/server/paystack-attempts',()=>({ensurePaystackAttemptSchema:vi.fn(async()=>{})}));
vi.mock('@/lib/server/paystack',()=>({paystackConfigured:()=>state.configured,paystackVerify:state.verify}));
import {POST} from '@/app/api/internal/cron/ticket-sweeper/route';
import {closeFailedPaystackHold} from '@/lib/server/ticket-inventory';

const sweep=()=>POST(new Request('https://urbangangtour.co.ke/api/internal/cron/ticket-sweeper',{method:'POST',headers:{'x-ugt-cron':'fixture-cron-key'}}));
const holds=[{id:'ORD-AAAA1',paystack_ref:'ORD-AAAA1'},{id:'ORD-BBBB2',paystack_ref:'ORD-BBBB2'},{id:'ORD-CCCC3',paystack_ref:'ORD-CCCC3'},{id:'ORD-DDDD4',paystack_ref:'ORD-DDDD4'}];
const closes=()=>state.q.mock.calls.filter(([sql])=>String(sql).includes("SET state='closed'"));

beforeEach(()=>{
 vi.stubEnv('UGT_CRON_SECRET','fixture-cron-key');state.configured=true;state.verify.mockReset();state.q.mockReset();
 state.q.mockImplementation(async(sql:string)=>{
  const s=String(sql);
  if(s.includes("SET status='expired'"))return [];
  if(s.includes('JOIN paystack_checkout_attempts p'))return holds;
  if(s.includes("SET state='closed'"))return [{closed:1,released:1}];
  return [];
 });
});

describe('paystack hold resolution',()=>{
 it('closes only holds Paystack reports as failed, reversed or abandoned',async()=>{
  state.verify.mockImplementation(async(ref:string)=>({
   'ORD-AAAA1':{ok:true,paid:false,reference:ref,currency:'KES',status:'abandoned'},
   'ORD-BBBB2':{ok:true,paid:false,reference:ref,currency:'KES',status:'ongoing'},
   'ORD-CCCC3':{ok:false},
   'ORD-DDDD4':{ok:true,paid:false,reference:ref,currency:'KES',status:'failed'},
  } as Record<string,unknown>)[ref]);
  const r=await sweep();
  expect(await r.json()).toEqual({ok:true,expired:0,paystackHoldsClosed:2});
  expect(closes().map(([,params])=>params)).toEqual([['ORD-AAAA1','ORD-AAAA1','timed_out'],['ORD-DDDD4','ORD-DDDD4','failed']]);
  expect(state.q.mock.calls.filter(([sql])=>String(sql).includes('paystack_hold_closed'))).toHaveLength(2);
 });
 it('keeps holds when verify throws or names another reference',async()=>{
  state.verify.mockImplementation(async(ref:string)=>{if(ref==='ORD-AAAA1')throw Error('timeout');return {ok:true,paid:false,reference:'ORD-OTHER',status:'failed'}});
  expect(await (await sweep()).json()).toMatchObject({paystackHoldsClosed:0});expect(closes()).toHaveLength(0);
 });
 it('never contacts Paystack when it is not configured',async()=>{
  state.configured=false;expect(await (await sweep()).json()).toMatchObject({paystackHoldsClosed:0});expect(state.verify).not.toHaveBeenCalled();
 });
 it('candidate selection is limited to idle ready/unknown attempts that still hold seats',async()=>{
  state.verify.mockResolvedValue({ok:false});await sweep();
  const [sql]=state.q.mock.calls.find(([s])=>String(s).includes('JOIN paystack_checkout_attempts p'))!;
  expect(sql).toMatch(/p\.state IN \('ready','unknown'\)/);expect(sql).toMatch(/interval '24 hours'/);expect(sql).toMatch(/r\.status='held'/);
 });
 it('closes attempt, order and reservation in one guarded statement',async()=>{
  expect(await closeFailedPaystackHold('ORD-AAAA1','ORD-AAAA1','success')).toBe(false);
  expect(await closeFailedPaystackHold('ORD-AAAA1','ORD-AAAA1','pending')).toBe(false);
  expect(state.q).not.toHaveBeenCalled();
  expect(await closeFailedPaystackHold('ORD-AAAA1','ORD-AAAA1','reversed')).toBe(true);
  const [sql,params]=closes()[0];
  expect(params).toEqual(['ORD-AAAA1','ORD-AAAA1','failed']);
  // The order update is restricted to unpaid statuses and the release/close
  // only run when the earlier steps changed rows, so a concurrently settled
  // payment leaves everything untouched.
  expect(sql).toMatch(/status IN \('pending','unknown','reconciling','failed','declined','timed_out'\)/);
  expect(sql).toMatch(/EXISTS \(SELECT 1 FROM ord\)/);expect(sql).toMatch(/EXISTS \(SELECT 1 FROM closed\)/);
  expect(sql).toMatch(/SET status='released'/);
 });
 it('reports nothing closed when the guarded statement changed no rows',async()=>{
  state.q.mockResolvedValue([{closed:0,released:0}]);
  expect(await closeFailedPaystackHold('ORD-AAAA1','ORD-AAAA1','failed')).toBe(false);
  expect(state.q.mock.calls.some(([sql])=>String(sql).includes('audit_log'))).toBe(false);
 });
});
