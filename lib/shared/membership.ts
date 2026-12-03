// Urban Gang membership (owner decision, 3 Dec 2026): join from KES 5.
// Prices live here on the server side of every checkout; the browser only
// ever sends a tier id.
export const MEMBERSHIP_TIERS = [
  {id: 'fan', name: 'Fan', priceKes: 5, tagline: 'Join the Gang', perks: ['Urban Gang member number', 'Members-only updates by email', 'First word on new events']},
  {id: 'insider', name: 'Insider', priceKes: 50, tagline: 'Closer to the action', perks: ['Everything in Fan', 'Early access to ticket drops', 'Members-only giveaways']},
  {id: 'vip', name: 'VIP', priceKes: 100, tagline: 'The full Urban Gang', perks: ['Everything in Insider', 'VIP shout-outs on Urban News', 'Priority entry to meet-and-greets when offered']},
] as const;
export type MembershipTierId = (typeof MEMBERSHIP_TIERS)[number]['id'];
export const MEMBERSHIP_DAYS = 30;
export const isMembershipTier = (value: unknown): value is MembershipTierId => MEMBERSHIP_TIERS.some(tier => tier.id === value);
export const membershipTier = (id: MembershipTierId) => MEMBERSHIP_TIERS.find(tier => tier.id === id)!;
/** Order line id for a membership: a digital line, so it holds no stock and is never shipped. */
export const membershipLineId = (tier: MembershipTierId) => 'digital:membership:' + tier;
export function tierFromLineId(value: unknown): MembershipTierId | null {
  const m = typeof value === 'string' ? /^digital:membership:([a-z]+)$/.exec(value) : null;
  return m && isMembershipTier(m[1]) ? m[1] as MembershipTierId : null;
}
export const formatMemberNumber = (n: number) => 'UGT-' + String(n).padStart(6, '0');
