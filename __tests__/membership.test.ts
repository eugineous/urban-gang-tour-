import {describe,expect,it} from 'vitest';
import {MEMBERSHIP_TIERS,formatMemberNumber,isMembershipTier,membershipLineId,tierFromLineId} from '@/lib/shared/membership';
import {parseMembershipCheckout} from '@/lib/server/membership-checkout';
import {memberKey} from '@/lib/server/membership';

const body=(extra:Record<string,unknown>={})=>({tier:'fan',email:'fan@example.com',name:'Wanjiru Kamau',phone:'0712345678',idempotencyKey:'k'.repeat(40),...extra});
describe('Urban Gang membership (owner decision, 3 Dec 2026)',()=>{
 it('offers exactly Fan KES 5, Insider KES 50 and VIP KES 100',()=>{
  expect(MEMBERSHIP_TIERS.map(tier=>[tier.id,tier.priceKes])).toEqual([['fan',5],['insider',50],['vip',100]]);
  expect(isMembershipTier('vip')).toBe(true);expect(isMembershipTier('gold')).toBe(false);
 });
 it('uses a digital order line that round-trips to its tier',()=>{
  expect(membershipLineId('insider')).toBe('digital:membership:insider');
  expect(tierFromLineId('digital:membership:insider')).toBe('insider');
  expect(tierFromLineId('digital:membership:gold')).toBeNull();
  expect(tierFromLineId('ticket:x')).toBeNull();
  expect(formatMemberNumber(42)).toBe('UGT-000042');
 });
 it('accepts a valid join and never a price, an unknown field or a missing phone',()=>{
  expect(parseMembershipCheckout(body())).toMatchObject({tier:'fan',email:'fan@example.com',name:'Wanjiru Kamau'});
  expect(()=>parseMembershipCheckout(body({price:1}))).toThrow('unexpected_field:price');
  expect(()=>parseMembershipCheckout(body({tier:'gold'}))).toThrow('invalid_tier');
  expect(()=>parseMembershipCheckout(body({email:'nope'}))).toThrow('invalid_email');
  expect(()=>parseMembershipCheckout(body({phone:''}))).toThrow();
  expect(()=>parseMembershipCheckout(body({idempotencyKey:'short'}))).toThrow('invalid_idempotency_key');
  expect(()=>parseMembershipCheckout(body({paymentMethod:'bank'}))).toThrow('invalid_payment_method');
 });
 it('identifies one person across renewals by email, else phone',()=>{
  expect(memberKey(' Fan@Example.com ','0712')).toBe('fan@example.com');
  expect(memberKey('','0712345678')).toBe('0712345678');
 });
});
