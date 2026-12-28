import {createHash} from 'node:crypto';

// A non-authorizing label for a signed guest session. The HttpOnly cookie
// remains the only proof of ownership. Do not return the principal itself.
export function checkoutScope(owner:string){
 return createHash('sha256').update('checkout-retry-v2\0'+owner).digest('hex').slice(0,32);
}

// Retain existing unprefixed keys. New keys must still belong to this
// principal at submission time, even if another tab replaced the cookie.
export function matchesCheckoutScope(owner:string,key:string){
 return !key.startsWith('v2_')||key.startsWith('v2_'+checkoutScope(owner)+'_')&&/^v2_[0-9a-f]{32}_[0-9a-f]{64}$/.test(key);
}
