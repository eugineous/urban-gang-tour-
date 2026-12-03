import {beforeEach,describe,expect,it,vi} from 'vitest';
type Reward={order_id:string;code:string;event_id:string;payer_phone:string;tickets:number;reward_kes:number;outcome:string;payer_key:string};
type Order={id:string;status:string;phone:string;items:unknown;total:number};
const m=vi.hoisted(()=>({
 q:vi.fn(),query:vi.fn(),release:vi.fn(),end:vi.fn(),admin:false,perms:[] as string[],
 orders:new Map<string,Order>(),rewards:[] as Reward[],attributions:new Map<string,string>(),
 promoter:{code:'ABC',owner_phone:'254711000111',reward_kes:100,cap:null as number|null},audit:[] as unknown[][],
}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:m.q,qSchema:async()=>{},db:()=>({connect:async()=>({query:m.query,release:m.release}),end:m.end})}));
vi.mock('@/lib/server/engagement',()=>({ensureEngagementSchema:async()=>{}}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>m.admin,hasPerm:(_r:unknown,key:string)=>m.perms.includes(key),adminActor:()=>'verified-admin'}));
vi.mock('@/lib/server/origin',()=>({requireOrigin:()=>true,sameOrigin:()=>true}));
import {creditAffiliateReward as credit,decideAffiliateReward,payerKeyFrom,resolveAffiliate,validatePromoterInput,normalizePayerPhone,ticketScope,promoterSalesCsv} from '@/lib/server/affiliate-program';
import type {PaystackPayer} from '@/lib/server/paystack';
import {applyDiscount} from '@/lib/server/promos';
import {GET as sales} from '@/app/api/admin/affiliates/sales/route';
import {POST as createCode} from '@/app/api/admin/affiliates/codes/route';

// A minimal in-memory stand-in for the reward transaction's SQL.
function fakeClientQuery(sql:string,args:unknown[]=[]){
 if(/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)||sql.includes('pg_advisory_xact_lock'))return{rows:[]};
 if(sql.startsWith('SELECT code,outcome,reward_kes FROM promoter_rewards'))return{rows:m.rewards.filter(r=>r.order_id===args[0])};
 if(sql.startsWith('SELECT id,status,phone,items,total FROM orders')){const o=m.orders.get(String(args[0]));return{rows:o?[o]:[]}}
 if(sql.startsWith('SELECT code,owner_phone,reward_kes,cap FROM promoter_codes'))return{rows:args[0]===m.promoter.code?[m.promoter]:[]};
 if(sql.includes('FILTER (WHERE code=$1')){const credited=m.rewards.filter(r=>r.outcome==='credited');return{rows:[{credited:credited.filter(r=>r.code===args[0]).length,payer:credited.filter(r=>r.event_id===args[1]&&r.payer_key===args[2]).length}]}}
 if(sql.startsWith('INSERT INTO promoter_rewards')){
  const [order_id,code,event_id,payer_phone,tickets,reward_kes,outcome,payer_key]=args as [string,string,string,string,number,number,string,string];
  if(m.rewards.some(r=>r.order_id===order_id)||outcome==='credited'&&m.rewards.some(r=>r.outcome==='credited'&&r.event_id===event_id&&r.payer_key===payer_key))return{rows:[]};
  m.rewards.push({order_id,code,event_id,payer_phone,tickets,reward_kes,outcome,payer_key});return{rows:[{outcome}]};
 }
 if(sql.startsWith('INSERT INTO audit_log')){m.audit.push(args);return{rows:[]}}
 throw Error('unexpected sql: '+sql.slice(0,60));
}
const ticketOrder=(id:string,phone:string,status='paid',qty=2,event='owned-show'):Order=>({id,status,phone,items:[{id:`ticket:${event}:0`,qty}],total:1000*qty});
const place=(order:Order,code='ABC')=>{m.orders.set(order.id,order);m.attributions.set(order.id,code)};
// Who Paystack charged, per order (what the verify API reports), independent of the typed phone.
const charged=new Map<string,PaystackPayer|{ok:false}>();
const mpesa=(msisdn:string):PaystackPayer=>({ok:true,paid:true,channel:'mobile_money',msisdn,cardSignature:null});
const card=(signature:string):PaystackPayer=>({ok:true,paid:true,channel:'card',msisdn:null,cardSignature:signature});
const creditAffiliateReward=(orderId:string)=>credit(orderId,{payer:async ref=>charged.get(ref)??{ok:false}});
const request=(url:string,body?:unknown)=>new Request(url,{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});

beforeEach(()=>{
 vi.clearAllMocks();charged.clear();m.admin=false;m.perms=[];m.orders.clear();m.rewards=[];m.attributions.clear();m.audit=[];m.promoter={code:'ABC',owner_phone:'254711000111',reward_kes:100,cap:null};
 m.end.mockResolvedValue(undefined);
 m.query.mockImplementation(async(sql:string,args?:unknown[])=>fakeClientQuery(sql,args));
 m.q.mockImplementation(async(sql:string,args:unknown[]=[])=>{
  if(sql.startsWith('SELECT code FROM promoter_order_codes')){const c=m.attributions.get(String(args[0]));return c?[{code:c}]:[]}
  if(sql.startsWith('SELECT code,outcome,reward_kes FROM promoter_rewards'))return m.rewards.filter(r=>r.order_id===args[0]);
  if(sql.includes('paystack_checkout_attempts'))return[];
  return[];
 });
});

describe('promoter reward rules',()=>{
 it('credits nothing until the order is confirmed paid, then credits once on replay',async()=>{
  place(ticketOrder('ORD-PEND1','0722000222','pending'));charged.set('ORD-PEND1',mpesa('254722000222'));
  expect(await creditAffiliateReward('ORD-PEND1')).toBeNull();
  expect(m.rewards).toHaveLength(0);
  m.orders.get('ORD-PEND1')!.status='paid'; // the Paystack webhook marks it paid
  expect(await creditAffiliateReward('ORD-PEND1')).toEqual({orderId:'ORD-PEND1',code:'ABC',outcome:'credited',rewardKes:200});
  expect(await creditAffiliateReward('ORD-PEND1')).toMatchObject({outcome:'credited',rewardKes:200});
  expect(m.rewards).toHaveLength(1);
 });
 it('gives no reward when the promoter pays (verified M-PESA number or typed phone) and flags it',async()=>{
  place(ticketOrder('ORD-SELF1','0733000444'));charged.set('ORD-SELF1',mpesa('254711000111'));
  expect(await creditAffiliateReward('ORD-SELF1')).toMatchObject({outcome:'self_referral',rewardKes:0});
  place(ticketOrder('ORD-SELF2','+254 711 000 111'));charged.set('ORD-SELF2',card('SIG_promoter1'));
  expect(await creditAffiliateReward('ORD-SELF2')).toMatchObject({outcome:'self_referral',rewardKes:0});
  expect(m.rewards[0]).toMatchObject({outcome:'self_referral',reward_kes:0});
  expect(m.audit.some(a=>a[1]==='affiliate.reward_flagged')).toBe(true);
 });
 it('rewards at most one order per VERIFIED payer per event, whatever phone was typed',async()=>{
  place(ticketOrder('ORD-FIRST1','0722000222'));charged.set('ORD-FIRST1',mpesa('254722000222'));
  // Same M-PESA wallet, a made-up contact phone: still a duplicate.
  place(ticketOrder('ORD-SECOND1','0799123456'));charged.set('ORD-SECOND1',mpesa('254722000222'));
  // Same card, different typed phones: duplicate too.
  place(ticketOrder('ORD-CARDA1','0700000001'));charged.set('ORD-CARDA1',card('SIG_cardone'));
  place(ticketOrder('ORD-CARDB1','0700000002'));charged.set('ORD-CARDB1',card('SIG_cardone'));
  place(ticketOrder('ORD-OTHER1','0722000222','paid',1,'other-show'));charged.set('ORD-OTHER1',mpesa('254722000222'));
  expect(await creditAffiliateReward('ORD-FIRST1')).toMatchObject({outcome:'credited'});
  expect(await creditAffiliateReward('ORD-SECOND1')).toMatchObject({outcome:'duplicate_payer',rewardKes:0});
  expect(await creditAffiliateReward('ORD-CARDA1')).toMatchObject({outcome:'credited'});
  expect(await creditAffiliateReward('ORD-CARDB1')).toMatchObject({outcome:'duplicate_payer',rewardKes:0});
  expect(await creditAffiliateReward('ORD-OTHER1')).toMatchObject({outcome:'credited',rewardKes:100});
  expect(m.rewards.find(r=>r.order_id==='ORD-CARDA1')).toMatchObject({payer_phone:'',payer_key:'card:SIG_cardone'});
 });
 it('never trusts the typed phone alone: no verified payer is flagged, not rewarded',async()=>{
  place(ticketOrder('ORD-NOVER1','0722000222'));
  expect(await creditAffiliateReward('ORD-NOVER1')).toMatchObject({outcome:'unverified_payer',rewardKes:0});
  expect(m.audit.some(a=>a[1]==='affiliate.reward_flagged'&&String(a[2]).includes('unverified_payer'))).toBe(true);
 });
 it('never pays a reward larger than what the buyer paid',async()=>{
  m.promoter.reward_kes=1500;
  place(ticketOrder('ORD-OVER1','0722000222'));charged.set('ORD-OVER1',mpesa('254722000222'));
  expect(await creditAffiliateReward('ORD-OVER1')).toMatchObject({outcome:'reward_exceeds_price',rewardKes:0});
 });
 it('stops rewarding at the cap and ignores orders without a promoter code',async()=>{
  m.promoter.cap=1;
  place(ticketOrder('ORD-CAPA1','0722000001'));place(ticketOrder('ORD-CAPB1','0722000002'));
  charged.set('ORD-CAPA1',mpesa('254722000001'));charged.set('ORD-CAPB1',mpesa('254722000002'));
  expect(await creditAffiliateReward('ORD-CAPA1')).toMatchObject({outcome:'credited'});
  expect(await creditAffiliateReward('ORD-CAPB1')).toMatchObject({outcome:'cap_reached',rewardKes:0});
  m.orders.set('ORD-NOCODE1',ticketOrder('ORD-NOCODE1','0722000003'));
  expect(await creditAffiliateReward('ORD-NOCODE1')).toBeNull();
 });
 it('decides the rules in a fixed order',()=>{
  const base={ownerPhone:'254711000111',payerPhone:'254722000222',typedPhone:null,payerKey:'msisdn:254722000222',eventId:'e',tickets:3,rewardKes:50,orderTotalKes:3000,cap:null,creditedCount:0,payerAlreadyRewardedForEvent:false};
  expect(decideAffiliateReward(base)).toEqual({outcome:'credited',rewardKes:150});
  expect(decideAffiliateReward({...base,payerPhone:'254711000111',payerAlreadyRewardedForEvent:true})).toEqual({outcome:'self_referral',rewardKes:0});
  expect(decideAffiliateReward({...base,payerPhone:null,typedPhone:'254711000111'})).toEqual({outcome:'self_referral',rewardKes:0});
  expect(decideAffiliateReward({...base,payerKey:null})).toEqual({outcome:'unverified_payer',rewardKes:0});
  expect(decideAffiliateReward({...base,rewardKes:1001})).toEqual({outcome:'reward_exceeds_price',rewardKes:0});
  expect(decideAffiliateReward({...base,eventId:null})).toEqual({outcome:'not_ticket_order',rewardKes:0});
  expect(payerKeyFrom(mpesa('254722000222'))).toBe('msisdn:254722000222');
  expect(payerKeyFrom(card('SIG_abc123'))).toBe('card:SIG_abc123');
  expect(payerKeyFrom({ok:true,paid:true,channel:'card',msisdn:null,cardSignature:null})).toBeNull();
  expect(payerKeyFrom({ok:false})).toBeNull();
  expect(ticketScope([{id:'ticket:a:0',qty:1},{id:'ticket:b:0',qty:1}])).toEqual({eventId:null,tickets:0});
  expect(normalizePayerPhone('0712 345 678')).toBe('254712345678');
  expect(normalizePayerPhone('12345')).toBeNull();
 });
});

describe('promoter code lookup and admin',()=>{
 it('resolves a code to its discount only, never owner name or phone',async()=>{
  m.q.mockImplementation(async(sql:string,args:unknown[]=[])=>sql.startsWith('SELECT p.code')&&args[0]==='ABC'?[{code:'ABC',discount_pct:10,flat_kes:null,owner_name:'Secret',owner_phone:'254711000111'}]:[]);
  expect(await resolveAffiliate(' abc ')).toEqual({code:'ABC',kind:'promoter',discount:{percent:10,fixed:null}});
  expect(await resolveAffiliate('NOPE')).toBeNull();
  expect(await resolveAffiliate('a')).toBeNull();
  expect(applyDiscount(3000,{percent:10,fixed:null})).toBe(2700);
  expect(applyDiscount(3000,{percent:null,fixed:200})).toBe(2800);
 });
 it('validates admin input strictly',()=>{
  expect(validatePromoterInput({code:'abc',ownerName:'Promoter',ownerPhone:'0711000111',rewardKes:100,discountPct:10},'create')).toEqual({ok:true,value:{code:'ABC',ownerName:'Promoter',ownerPhone:'254711000111',rewardKes:100,discountPct:10}});
  expect(validatePromoterInput({code:'ABC',ownerName:'P',ownerPhone:'0711000111',rewardKes:1,extra:1},'create')).toEqual({ok:false,error:'unknown_field'});
  expect(validatePromoterInput({code:'ABC',ownerName:'P',ownerPhone:'0711000111',rewardKes:1,discountPct:10,flatKes:100},'create')).toEqual({ok:false,error:'one_discount_only'});
  expect(validatePromoterInput({code:'ABC',ownerName:'P',ownerPhone:'0711000111',rewardKes:1.5},'create')).toEqual({ok:false,error:'invalid_reward'});
  expect(validatePromoterInput({code:'ABC'},'update')).toEqual({ok:false,error:'nothing_to_update'});
 });
 it('needs ops_payouts (or super_admin) to set a reward or cap',async()=>{
  m.admin=true;m.perms=['ops_promos'];
  const r=await createCode(request('https://urbangangtour.co.ke/api/admin/affiliates/codes',{code:'ABC',ownerName:'P',ownerPhone:'0711000111',rewardKes:1}));
  expect(r.status).toBe(403);expect(await r.json()).toEqual({error:'payout_permission_required'});
  expect(m.q).not.toHaveBeenCalled();
 });
 it('refuses admin routes without the people or ops_promos permission',async()=>{
  m.admin=true;m.perms=['orders'];
  expect((await sales(request('https://urbangangtour.co.ke/api/admin/affiliates/sales'))).status).toBe(403);
  expect((await createCode(request('https://urbangangtour.co.ke/api/admin/affiliates/codes',{code:'ABC',ownerName:'P',ownerPhone:'0711000111',rewardKes:1}))).status).toBe(403);
  expect(m.q).not.toHaveBeenCalled();
 });
 it('exports per-code sales as CSV with masked phones and an audit row',async()=>{
  m.admin=true;m.perms=['people'];
  m.q.mockImplementation(async(sql:string)=>sql.startsWith('SELECT r.order_id')?[{order_id:'ORD-AAAA1',code:'ABC',event_id:'owned-show',tickets:2,reward_kes:200,outcome:'credited',payer_phone:'254722000222',created_at:new Date('2026-12-03T10:00:00Z'),total:2000,status:'paid'}]:[]);
  const res=await sales(request('https://urbangangtour.co.ke/api/admin/affiliates/sales?code=abc&format=csv'));
  expect(res.status).toBe(200);expect(res.headers.get('content-type')).toContain('text/csv');
  const text=await res.text();
  expect(text.split('\r\n')[0]).toBe('paidAt,code,orderId,eventId,tickets,totalKes,orderStatus,outcome,rewardKes,payerPhone');
  expect(text).toContain('254722***222');expect(text).not.toContain('254722000222');
  expect(m.q.mock.calls.find(([sql])=>String(sql).startsWith('INSERT INTO audit_log'))?.[1]).toEqual(['verified-admin','affiliate.sales_export',JSON.stringify({code:'ABC',rows:1})]);
  expect((await sales(request('https://urbangangtour.co.ke/api/admin/affiliates/sales?code=abc&x=1'))).status).toBe(400);
 });
 it('neutralises spreadsheet formulas in CSV cells',()=>{
  expect(promoterSalesCsv([{paidAt:'t',code:'ABC',orderId:'=cmd',eventId:'e,1',tickets:1,totalKes:1,orderStatus:'paid',outcome:'credited',rewardKes:1,payerPhone:''}])).toContain("'=cmd,\"e,1\"");
 });
});
