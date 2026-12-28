import {fetchWithTimeout} from './fetch-with-timeout';
import {paymentPresentation} from './payment-presentation';

export const PAYSTACK_ATTEMPT_KEY='ugt-paystack-attempt-v1';
type PaystackAttempt={key:string;orderId?:string;state?:string};
type PaystackRecovery={id:string;total:number;attemptState:string;paymentStatus:string;authorizationUrl?:string};

export function readPaystackAttempt():PaystackAttempt|null{
 try{
  const value=JSON.parse(localStorage.getItem(PAYSTACK_ATTEMPT_KEY)||'null');
  return value&&typeof value.key==='string'&&/^[A-Za-z0-9_-]{32,128}$/.test(value.key)?{key:value.key,...(typeof value.orderId==='string'?{orderId:value.orderId}:{}),...(typeof value.state==='string'?{state:value.state}:{})}:null;
 }catch{return null}
}
function save(record:PaystackAttempt){
 try{localStorage.setItem(PAYSTACK_ATTEMPT_KEY,JSON.stringify(record));if(readPaystackAttempt()?.key!==record.key)throw Error()}
 catch{throw Error('checkout_storage_unavailable')}
}
function requireCurrentKey(key:string|undefined){
 const current=readPaystackAttempt();
 try{if(localStorage.getItem(PAYSTACK_ATTEMPT_KEY)&&!current||current?.key!==key)throw Error()}
 catch{throw Error('checkout_recovery_unavailable')}
}
export function rememberPaystackOrder(key:string,id:string,state:string){
 const current=readPaystackAttempt();
 if(current&&(current.key!==key||current.orderId&&current.orderId!==id))throw Error('checkout_recovery_unavailable');
 save({key,orderId:id,state});
}
export function clearPaystackAttempt(orderId:string){
 if(readPaystackAttempt()?.orderId===orderId)try{localStorage.removeItem(PAYSTACK_ATTEMPT_KEY)}catch{}
}

/** Keep only an opaque reference. A lost acknowledgement never permits a new
 * attempt key: the earlier request may still be preparing its durable order. */
export async function paystackCheckoutAttempt():Promise<{key:string;recovered:PaystackRecovery|null}>{
 let stored=readPaystackAttempt();
 try{if(localStorage.getItem(PAYSTACK_ATTEMPT_KEY)&&!stored)throw Error()}
 catch{throw Error('checkout_recovery_unavailable')}
 const session=await fetchWithTimeout('/api/checkout/session',{method:'POST',...(stored?{headers:{'X-Checkout-Recovery':'1'}}:{})},10000);
 const sessionData=await session.json();
 if(stored&&session.status===428)throw Error('checkout_recovery_session_lost');
 const scope=session.headers.get('X-Checkout-Scope');
 if(scope!==null&&!/^[a-f0-9]{32}$/.test(scope))throw Error('checkout_session_unavailable');
 if(stored?.key.startsWith('v2_')&&(!scope||!stored.key.startsWith('v2_'+scope+'_')))throw Error('checkout_recovery_session_lost');
 if(!session.ok||!sessionData.ok)throw Error('checkout_session_unavailable');
 requireCurrentKey(stored?.key);
 if(stored&&sessionData.created)throw Error('checkout_recovery_session_lost');
 if(stored){
  const response=await fetchWithTimeout('/api/checkout/recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:stored.key,provider:'paystack'})},10000);
  const data=await response.json();
  requireCurrentKey(stored.key);
  if(response.ok&&data.ok&&typeof data.id==='string'&&data.id&&Number.isSafeInteger(data.total)&&data.total>0&&typeof data.attemptState==='string'&&typeof data.paymentStatus==='string'){
   if(stored.orderId&&stored.orderId!==data.id)throw Error('checkout_recovery_unavailable');
   // A completed order may have missed its browser return. Keep its reference
   // so retrying checkout opens status instead of creating another purchase.
   rememberPaystackOrder(stored.key,data.id,data.attemptState);
   return {key:stored.key,recovered:{id:data.id,total:data.total,attemptState:data.attemptState,paymentStatus:data.paymentStatus,...(!paymentPresentation(data.paymentStatus).terminal&&data.attemptState==='ready'&&typeof data.authorizationUrl==='string'?{authorizationUrl:data.authorizationUrl}:{})}};
  }else if(response.status===404&&data.error==='attempt_not_found'){
   if(stored.orderId)return {key:stored.key,recovered:{id:stored.orderId,total:0,attemptState:'unknown',paymentStatus:'pending'}};
   // A pre-upgrade key has no proof of session continuity. Once the
   // server supports scope labels, a missing record cannot authorize replay.
   if(scope&&!stored.key.startsWith('v2_'))throw Error('checkout_recovery_session_lost');
  }else throw Error('checkout_recovery_unavailable');
 }
 if(!stored){stored={key:(scope?'v2_'+scope+'_':'')+crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')};save(stored)}
 return {key:stored.key,recovered:null};
}

/** Kenyan mobile numbers (Safaricom/Airtel 07XX and 01XX ranges) in the
 * 2547XXXXXXXX / 2541XXXXXXXX form the payment rail expects. Accepts 0712…,
 * 712…, 254712…, +254 712 … with spaces, dots or dashes; anything else is null. */
export function normalizeKenyanMobile(raw:string):string|null{
 if(typeof raw!=='string'||raw.length>30||!/^[+\d\s().-]*$/.test(raw))return null;
 const digits=raw.replace(/\D/g,'');
 const local=/^0[17]\d{8}$/.test(digits)?digits.slice(1):/^[17]\d{8}$/.test(digits)?digits:/^254[17]\d{8}$/.test(digits)?digits.slice(3):null;
 return local?'254'+local:null;
}

/** Hold expiry the checkout session exposes, as epoch ms, or null when absent,
 * malformed, already past or implausibly far away. Tolerates
 * {expiryTimestamp}, {expiresAt}, {hold:{…}} and {holds:[{eventId,…}]}. A
 * {serverTime} in the reply corrects for a wrong device clock. */
export function readHoldExpiry(data:unknown,eventId?:string,now=Date.now()):number|null{
 if(!data||typeof data!=='object')return null;
 const record=data as Record<string,unknown>;
 const holds=Array.isArray(record.holds)?record.holds.filter((hold):hold is Record<string,unknown>=>!!hold&&typeof hold==='object'&&(!eventId||(hold as Record<string,unknown>).eventId===undefined||(hold as Record<string,unknown>).eventId===eventId)):[];
 if(Array.isArray(record.holds)&&!holds.length)return null;
 const source=holds[0]??(record.hold&&typeof record.hold==='object'?record.hold as Record<string,unknown>:record);
 if(eventId&&typeof source.eventId==='string'&&source.eventId!==eventId)return null;
 const value=source.expiryTimestamp??source.expiresAt;
 const at=typeof value==='number'&&Number.isFinite(value)?(value<1e12?value*1000:value):typeof value==='string'&&value.length<=40?Date.parse(value):NaN;
 const server=typeof record.serverTime==='string'&&record.serverTime.length<=40?Date.parse(record.serverTime):NaN;
 const local=Number.isFinite(server)?now+(at-server):at;
 return Number.isFinite(local)&&local>now&&local-now<=60*60*1000?local:null;
}

export const CHECKOUT_DETAILS_KEY='ugt-checkout-details-v1';
/** Saved details are forgotten after this long (a shared or kiosk device at a
 * venue must not keep prefilling the next person indefinitely). */
export const CHECKOUT_DETAILS_TTL_MS=30*24*60*60*1000;
export type SavedCheckoutDetails={name:string;email:string;phone:string};
/** Opt-in convenience only ("Save my details on this device"). Never sent
 * anywhere. Records without a savedAt (written before the expiry existed) or
 * older than CHECKOUT_DETAILS_TTL_MS are removed and ignored. */
export function readSavedCheckoutDetails(now=Date.now()):SavedCheckoutDetails|null{
 try{
  const value=JSON.parse(localStorage.getItem(CHECKOUT_DETAILS_KEY)||'null');
  if(!value||typeof value!=='object')return null;
  const savedAt=typeof value.savedAt==='number'?value.savedAt:NaN;
  if(!Number.isFinite(savedAt)||savedAt>now+60_000||now-savedAt>CHECKOUT_DETAILS_TTL_MS){localStorage.removeItem(CHECKOUT_DETAILS_KEY);return null}
  const field=(name:string,max:number)=>typeof value[name]==='string'&&value[name].length<=max?value[name] as string:'';
  const details={name:field('name',100),email:field('email',200),phone:field('phone',30)};
  return details.name||details.email||details.phone?details:null;
 }catch{return null}
}
export function saveCheckoutDetails(details:SavedCheckoutDetails|null,now=Date.now()){
 try{if(details)localStorage.setItem(CHECKOUT_DETAILS_KEY,JSON.stringify({name:details.name.slice(0,100),email:details.email.slice(0,200),phone:details.phone.slice(0,30),savedAt:now}));else localStorage.removeItem(CHECKOUT_DETAILS_KEY)}catch{}
}
