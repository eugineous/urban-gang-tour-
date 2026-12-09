// New quotes only. Pending/paid orders continue to use the amount on their attempt.
export const MEMBERSHIP_PRICES = Object.freeze({fan:50,insider:75,vip:100});
export const MEMBERSHIP_QUOTE = '20261209-50-75-100';

export function priceCompiledMembership(source) {
  const withPrices = source.replace(/(id:\s*"(fan|insider|vip)",\s*name:\s*"(?:Fan|Insider|VIP)",\s*priceKes:\s*)\d+/g,
    (_, prefix, tier) => prefix + MEMBERSHIP_PRICES[tier]);
  return withPrices.replace(/from KES 5\b/g,`from KES ${MEMBERSHIP_PRICES.fan}`);
}
