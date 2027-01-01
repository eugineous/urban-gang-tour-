import {paymentPresentation} from '@/lib/client/payment-presentation';
import {PAYMENT_POLL,paymentPollDelay,paymentRetryAt} from '@/lib/client/payment-poll-policy';

// Live payment-waiting screen (Release 4, screen 3). Framework-free so the
// timing contract is testable with fake timers; PaymentWaiting.tsx renders it.
// The server stays authoritative: this only reads /api/orders/status (public,
// contact-free) and asks /api/checkout/recovery to resend (owner-scoped,
// server-capped). Nothing here can mark an order paid.

export const WAITING={
 /** Poll cadence while the buyer is approving the prompt. */
 pollMs:3000,
 /** Fast polling lasts this long, then the page reads the webhook-confirmed state. */
 liveWindowMs:30_000,
 /** Slower reads of the webhook-settled ledger after the live window. */
 webhookPollMs:45_000,
 /** Stop automatic reads entirely; "Check again" stays available. */
 giveUpMs:PAYMENT_POLL.giveUpMs,
 maxAutomatic:PAYMENT_POLL.maxAutomatic,
 /** "No payment prompt?" appears after this long without confirmation. */
 fallbackAfterMs:25_000,
 /** Visible status line alternates this often while online. */
 cycleMs:4000,
 /** Mirrors PAYSTACK_MAX_PROMPT_RESENDS; the server enforces the real cap. */
 maxResends:2,
 /** Back-off after a 429 from the status endpoint. */
 rateLimitedMs:10_000,
} as const;

export type WaitingNotice='resent'|'limit'|'already_paid'|'processing'|'unavailable'|'error';
export type WaitingSnapshot={
 status:string;
 total?:number;
 offline:boolean;
 /** live = initial adaptive reads; webhook = slow reads of the webhook-confirmed ledger; stopped = manual only. */
 mode:'live'|'webhook'|'stopped';
 showFallback:boolean;
 resendsRemaining:number;
 resending:boolean;
 switching:boolean;
 notice:WaitingNotice|null;
 error:boolean;
 missing:boolean;
 paid:boolean;
 done:boolean;
};
type Fetch=(input:string,init?:RequestInit)=>Promise<Response>;
export type WaitingDeps={
 orderId:string;
 fetch:Fetch;
 navigate:(url:string)=>void;
 /** The Paystack attempt key this browser saved for THIS order, or null. */
 attemptKey:()=>string|null;
 online:()=>boolean;
 visible?:()=>boolean;
 random?:()=>number;
 now?:()=>number;
 storage?:{get(key:string):string|null;set(key:string,value:string):void};
};

const ORDER_RE=/^ORD-[A-Z0-9-]{4,40}$/;
const RESENDS_KEY='ugt-pay-resends-v1';
const PROMPT_KEY='ugt-pay-prompt-v1';
export const trustedPaystackUrl=(url:unknown):url is string=>typeof url==='string'&&/^https:\/\/checkout\.paystack\.com\/[A-Za-z0-9_-]{1,200}$/.test(url);
export const successHref=(orderId:string)=>'/pay/success?ref='+encodeURIComponent(orderId);

/** '0712•••678' style. Returns null for anything that is not a Kenyan mobile. */
export function maskKenyanPhone(phone:unknown):string|null{
 if(typeof phone!=='string'||phone.length>24)return null;
 let digits=phone.replace(/[\s()+.-]/g,'');
 if(!/^\d+$/.test(digits))return null;
 if(/^254[17]\d{8}$/.test(digits))digits='0'+digits.slice(3);
 else if(/^[17]\d{8}$/.test(digits))digits='0'+digits;
 if(!/^0[17]\d{8}$/.test(digits))return null;
 return digits.slice(0,4)+'•••'+digits.slice(7);
}
/**
 * Screen 2 calls this right before opening the waiting screen. Only the masked
 * number is stored (sessionStorage, this tab), never the full phone, and it is
 * never put in a URL.
 */
export function rememberPromptPhone(orderId:string,phone:string){
 const masked=maskKenyanPhone(phone);
 if(!masked||!ORDER_RE.test(orderId))return;
 try{sessionStorage.setItem(PROMPT_KEY,JSON.stringify({orderId,masked}))}catch{}
}
export function readPromptPhone(orderId:string,storage?:{get(key:string):string|null}):string|null{
 try{
  const raw=storage?storage.get(PROMPT_KEY):sessionStorage.getItem(PROMPT_KEY);
  const value=JSON.parse(raw||'null');
  return value?.orderId===orderId&&typeof value.masked==='string'&&/^0[17]\d{2}•••\d{3}$/.test(value.masked)?value.masked:null;
 }catch{return null}
}

export function trackerSteps(phone:string|null,paid:boolean){
 return [
  {label:phone?`Request sent to ${phone}`:'Request sent to your phone',state:'done' as const},
  {label:'Enter your M-PESA PIN',state:paid?'done' as const:'current' as const},
  {label:'Ticket released instantly',state:paid?'done' as const:'upcoming' as const},
 ];
}
/** Visible status line. Offline always wins; otherwise it alternates. */
export function statusLine(snapshot:Pick<WaitingSnapshot,'offline'|'mode'|'paid'>,cycle:number){
 if(snapshot.paid)return 'Payment confirmed';
 if(snapshot.offline)return 'Waiting for your connection';
 if(snapshot.mode!=='live')return 'Confirming your payment';
 return cycle%2===0?'Waiting for your approval':'Confirming your payment';
}
export function resendLabel(snapshot:Pick<WaitingSnapshot,'resendsRemaining'|'resending'>){
 if(snapshot.resendsRemaining<=0)return 'Resend limit reached';
 return snapshot.resending?'Resending…':'Resend prompt';
}
export const NOTICE_TEXT:Record<WaitingNotice,string>={
 resent:'Prompt sent again. Check your phone.',
 limit:'Resend limit reached. Use a different payment method or contact support.',
 already_paid:'This order already shows as paid. Confirming now.',
 processing:'Your payment is being processed. Please wait before trying again.',
 unavailable:'This payment cannot be resent from this device. Check My Tickets or message support before paying again.',
 error:'We could not reach the payment service. Please try again.',
};
export function supportMessage(orderId:string){
 return `Hi Urban Gang Tour, I need help with my payment. Order reference: ${orderId}`;
}

export function createPaymentWaiting(deps:WaitingDeps,onChange:(snapshot:WaitingSnapshot)=>void){
 const now=deps.now??(()=>Date.now());
 const enc=encodeURIComponent(deps.orderId);
 const visible=deps.visible??(()=>true),random=deps.random??Math.random;
 let started=0,pollTimer:ReturnType<typeof setTimeout>|undefined,fallbackTimer:ReturnType<typeof setTimeout>|undefined;
 let inFlight=false,disposed=false,running=false,automatic=0,retryAt=0,lastPoll=-Infinity,resumePending=false;
 let active:AbortController|undefined;
 const savedResends=(()=>{try{const value=JSON.parse(deps.storage?.get(RESENDS_KEY)||'null');return value?.orderId===deps.orderId&&Number.isInteger(value.remaining)?Math.max(0,Math.min(WAITING.maxResends,value.remaining)):WAITING.maxResends}catch{return WAITING.maxResends}})();
 let state:WaitingSnapshot={status:'pending',offline:false,mode:'live',showFallback:false,resendsRemaining:savedResends,resending:false,switching:false,notice:null,error:false,missing:false,paid:false,done:false};
 const set=(patch:Partial<WaitingSnapshot>)=>{if(disposed)return;state={...state,...patch};onChange(state)};
 const setRemaining=(remaining:number)=>{
  const value=Math.max(0,Math.min(state.resendsRemaining,remaining));
  try{deps.storage?.set(RESENDS_KEY,JSON.stringify({orderId:deps.orderId,remaining:value}))}catch{}
  return value;
 };
 function stopAutomatic(){clearTimeout(pollTimer);set({mode:'stopped'})}
 function schedule(delay:number){
  clearTimeout(pollTimer);
  if(disposed||state.done||state.mode==='stopped'||!visible()||!deps.online())return;
  const wait=Math.max(delay,retryAt-now(),0);
  if(automatic>=WAITING.maxAutomatic||now()-started+wait>=WAITING.giveUpMs){stopAutomatic();return}
  pollTimer=setTimeout(()=>void poll(),wait);
 }
 function pause(){clearTimeout(pollTimer);resumePending=false;active?.abort()}
 function resume(){
  if(disposed||state.done||state.mode==='stopped'||!visible()||!deps.online())return;
  if(inFlight){if(active?.signal.aborted)resumePending=true;return}
  if(now()<retryAt){schedule(retryAt-now());return}
  void poll();
 }
 function armFallback(){
  clearTimeout(fallbackTimer);
  fallbackTimer=setTimeout(()=>{if(!state.done&&!state.paid)set({showFallback:true})},WAITING.fallbackAfterMs);
 }
 function finish(status:string){
  const paid=paymentPresentation(status).paid;
  clearTimeout(pollTimer);clearTimeout(fallbackTimer);
  set({status,paid,done:true,showFallback:false});
  deps.navigate(successHref(deps.orderId));
 }
 async function poll(manual=false,confirmedRecovery=false){
  if(disposed||state.done||inFlight||!visible())return;
  if(!deps.online()){clearTimeout(pollTimer);set({offline:true});return}
  if(!manual&&(automatic>=WAITING.maxAutomatic||now()-started>=WAITING.giveUpMs)){stopAutomatic();return}
  if(now()<retryAt){if(!manual)schedule(retryAt-now());return}
  if(manual&&!confirmedRecovery&&now()-lastPoll<PAYMENT_POLL.minManualMs)return;
  inFlight=true;lastPoll=now();if(!manual)automatic++;
  const request=new AbortController();active=request;
  let minimum=0;
  try{
   const response=await deps.fetch('/api/orders/status?id='+enc,{cache:'no-store',signal:request.signal});
   if(disposed||request.signal.aborted||!visible()||!deps.online())return;
   if(response.status===429||response.status===503){
    retryAt=Math.max(retryAt,paymentRetryAt(response,now()));minimum=PAYMENT_POLL.errorMinMs;
    set({error:true,offline:false});
   }else if(response.status===404){minimum=WAITING.webhookPollMs;set({missing:true,error:false,offline:false})}
   else{
    const data=await response.json().catch(()=>null);
    if(disposed||request.signal.aborted||!visible()||!deps.online())return;
    if(!response.ok||!data||typeof data.status!=='string')throw Error('status_unavailable');
    const total=typeof data.total==='number'&&Number.isFinite(data.total)&&data.total>0?data.total:state.total;
    set({status:data.status,total,error:false,missing:false,offline:false});
    if(paymentPresentation(data.status).terminal){finish(data.status);return}
   }
  }catch{
   if(disposed||request.signal.aborted)return;
   if(!deps.online()){set({offline:true});return}
   minimum=PAYMENT_POLL.errorMinMs;set({error:true});
  }finally{
   inFlight=false;if(active===request)active=undefined;
   if(resumePending){resumePending=false;resume()}
  }
  if(disposed||state.done||manual&&state.mode==='stopped'||!visible()||!deps.online())return;
  const elapsed=now()-started;
  const mode=elapsed>=WAITING.liveWindowMs?'webhook':'live';
  if(mode!==state.mode)set({mode});
  schedule(paymentPollDelay(automatic,random,minimum));
 }
 async function recovery(action?:'resend'){
  const key=deps.attemptKey();
  if(!key)return {response:null as Response|null,data:null as any};
  const response=await deps.fetch('/api/checkout/recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,provider:'paystack',...(action?{action}:{})})});
  return {response,data:await response.json().catch(()=>null)};
 }
 return {
  snapshot:()=>state,
  start(){
   if(running||disposed)return;running=true;started=now();
   armFallback();
   set({offline:!deps.online()});
   if(deps.online()&&visible())schedule(0);
  },
  stop(){disposed=true;pause();clearTimeout(fallbackTimer)},
  setOnline(online:boolean){
   if(disposed||state.done)return;
   if(!online){pause();set({offline:true});return}
   set({offline:false});clearTimeout(pollTimer);resume()
  },
  setVisible(shown:boolean){if(!shown){pause();return}clearTimeout(pollTimer);resume()},
  /** One deliberate read after the automatic budget. Never restarts it. */
  checkNow(){
   if(disposed||state.done)return;
   if(state.mode==='stopped'){void poll(true);return}
   // Do not disrupt a scheduled retry or an active automatic read.
   resume();
  },
  async resend(){
   if(disposed||state.done||state.resending||state.switching||state.resendsRemaining<=0)return;
   if(!deps.attemptKey()){set({notice:'unavailable'});return}
   set({resending:true,notice:null});
   try{
    const {response,data}=await recovery('resend');
    if(disposed)return;
    if(response?.ok&&data?.ok===true&&Number.isInteger(data.resendsRemaining)){
     const remaining=setRemaining(data.resendsRemaining);
     if(trustedPaystackUrl(data.authorizationUrl)){set({resendsRemaining:remaining,resending:false});deps.navigate(data.authorizationUrl);return}
     set({resendsRemaining:remaining,notice:'resent',showFallback:false});armFallback();
    }else if(data?.error==='resend_limit_reached'){set({resendsRemaining:setRemaining(0),notice:'limit'})}
    else if(data?.error==='already_paid'){set({notice:'already_paid'});clearTimeout(pollTimer);void poll(true,true)}
    else if(data?.error==='payment_processing'){set({notice:'processing'})}
    else if(response&&[404,409,428].includes(response.status)){set({notice:'unavailable'})}
    else set({notice:'error'});
   }catch{set({notice:'error'})}
   finally{set({resending:false})}
  },
  /** "Use a different payment method": reopen the same Paystack session (card or M-PESA). */
  async otherMethod(){
   if(disposed||state.done||state.switching||state.resending)return;
   if(!deps.attemptKey()){set({notice:'unavailable'});return}
   set({switching:true,notice:null});
   try{
    const {response,data}=await recovery();
    if(disposed)return;
    if(response?.ok&&data?.ok===true&&data.id===deps.orderId){
     if(paymentPresentation(String(data.paymentStatus)).terminal){finish(String(data.paymentStatus));return}
     if(trustedPaystackUrl(data.authorizationUrl)){deps.navigate(data.authorizationUrl);return}
    }
    set({notice:response&&response.status>=500?'error':'unavailable'});
   }catch{set({notice:'error'})}
   finally{set({switching:false})}
  },
 };
}
