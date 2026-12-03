import {signToken,verifyToken,sessionSecretConfigured} from './session';
import {randomBytes} from 'node:crypto';
export const CHECKOUT_COOKIE='ugt_checkout';
export const CHECKOUT_SESSION_DAYS=30;
export function checkoutPrincipal(req:Request):string|null{
 const cookie=(req.headers.get('cookie')||'').match(/(?:^|;\s*)ugt_checkout=([^;]+)/)?.[1];
 const value=verifyToken<{role?:string;id?:string}>(cookie);
 return value?.role==='checkout_guest'&&typeof value.id==='string'&&/^[a-f0-9]{64}$/.test(value.id)?'checkout:'+value.id:null;
}
/** A new signed guest scope plus the principal it names, so a caller can act
 * for the new session (e.g. place a ticket hold) in the same response. */
export function issueCheckoutSession():{token:string;principal:string}{
 if(!sessionSecretConfigured())throw Error('checkout_session_unavailable');
 const id=randomBytes(32).toString('hex');
 return {token:signToken({role:'checkout_guest',id},CHECKOUT_SESSION_DAYS),principal:'checkout:'+id};
}
export function createCheckoutSession(){
 return issueCheckoutSession().token;
}
/** HttpOnly cookie options shared by every route that issues the guest scope. */
export function checkoutCookieOptions(req:Request){
 return {httpOnly:true,secure:new URL(req.url).protocol==='https:',sameSite:'lax' as const,path:'/',maxAge:CHECKOUT_SESSION_DAYS*86400};
}
