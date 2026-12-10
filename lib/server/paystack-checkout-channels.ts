export function paystackCheckoutChannels(preferred?:'card'|'mobile_money'):('card'|'mobile_money')[] {
  if (process.env.NEXT_PUBLIC_PAYSTACK_INLINE==='true' && preferred) return [preferred];
  return preferred==='mobile_money'?['mobile_money','card']:['card','mobile_money'];
}
