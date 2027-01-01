'use client';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {useEffect,useRef,useState} from 'react';
import {PAYMENT_POLL,paymentPollDelay,paymentRetryAt} from '@/lib/client/payment-poll-policy';
import {clearMatchingPaidCart} from '@/lib/client/live-cart';
import {clearCheckoutAttempt} from '@/lib/client/checkout-attempt';
import {clearPaystackAttempt} from '@/lib/client/paystack-checkout-attempt';
import {paymentPresentation} from '@/lib/client/payment-presentation';
import {paymentFeedback,type PaymentDelivery} from '@/lib/client/payment-feedback';
import PaymentResultScreen from './PaymentResultScreen';
import type {TicketConfirmation} from './ticket-confirmation';

export default function PaymentStatus({orderId,ticket}:{orderId:string;ticket?:TicketConfirmation}){
 const [result,setResult]=useState<{orderId:string;status:string;total?:number;method?:string;refundReview?:boolean}>({orderId,status:'pending'}),[error,setError]=useState(false),[stopped,setStopped]=useState(false);
 const [remainingTickets,setRemainingTickets]=useState(false),[delivery,setDelivery]=useState<PaymentDelivery>({tickets:'unknown',email:'unknown'});
 const [offline,setOffline]=useState(false),[checking,setChecking]=useState(false);
 const checkRef=useRef<()=>void>(()=>{});
 useEffect(()=>{
  let disposed=false,active:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined,polls=0,inFlight=false,finished=false,resumePending=false,terminalHandled=false,cartHandled=false,retryAt=0,lastPoll=-Infinity;
  const started=Date.now();
  // Result delivery has its own smaller automatic budget. An intentional
  // manual check is one fresh read, not another automatic polling session.
  const maxAutomatic=6;
  const visible=()=>document.visibilityState!=='hidden';
  const isOffline=()=>navigator.onLine===false;
  const stop=()=>{clearTimeout(timer);setStopped(true)};
  const pause=()=>{clearTimeout(timer);resumePending=false;active?.abort()};
  function schedule(delay:number){
   clearTimeout(timer);
   if(disposed||finished||!visible()||isOffline())return;
   const wait=Math.max(delay,retryAt-Date.now(),0);
   if(polls>=maxAutomatic||Date.now()-started+wait>=PAYMENT_POLL.giveUpMs){stop();return}
   timer=setTimeout(()=>void check(),wait);
  }
  function resume(){
   if(disposed||finished||!visible()||isOffline())return;
   if(inFlight){if(active?.signal.aborted)resumePending=true;return}
   if(Date.now()<retryAt){schedule(retryAt-Date.now());return}
   void check();
  }
  async function check(manual=false){
   if(disposed||inFlight||!visible()||finished&&!manual)return;
   if(isOffline()){setOffline(true);return}
   if(!manual&&(polls>=maxAutomatic||Date.now()-started>=PAYMENT_POLL.giveUpMs)){stop();return}
   if(Date.now()<retryAt){if(!manual)schedule(retryAt-Date.now());return}
   if(manual&&Date.now()-lastPoll<PAYMENT_POLL.minManualMs)return;
   clearTimeout(timer);inFlight=true;if(!manual)polls++;lastPoll=Date.now();
   setOffline(false);setChecking(true);
   const request=new AbortController();active=request;
   let minimum=0;
   try{
    const r=await fetchWithTimeout('/api/orders/status?id='+encodeURIComponent(orderId),{signal:request.signal,cache:'no-store'});
    if(disposed||request.signal.aborted||!visible()||isOffline())return;
    if(r.status===429||r.status===503){retryAt=Math.max(retryAt,paymentRetryAt(r,Date.now()));throw Error('status_unavailable')}
    const d=await r.json();if(!r.ok||typeof d.status!=='string')throw Error('status_unavailable');
    if(disposed||request.signal.aborted||!visible()||isOffline())return;
    const feedback=paymentFeedback(d.status,d.delivery);
    setRemainingTickets(d.remainingTicketsAvailable===true);setDelivery(feedback.delivery);
    setResult({orderId,status:d.status==='pending'&&d.attemptState==='unknown'?'unknown':d.status,total:typeof d.total==='number'&&Number.isFinite(d.total)&&d.total>=0?d.total:undefined,method:['mpesa','card','paystack','comp'].includes(d.method)?d.method:undefined,refundReview:d.ticketFulfillment==='refund_review'});setError(false);
    if(paymentPresentation(d.status).terminal&&!terminalHandled){terminalHandled=true;clearCheckoutAttempt(orderId);clearPaystackAttempt(orderId)}
    if(feedback.paid&&!cartHandled){
     cartHandled=true;
     try{
      const order=JSON.parse(sessionStorage.getItem('ugt-checkout-order')||'null');
      if(order?.id===orderId){
       if(!order.eventId)clearMatchingPaidCart(order.items);
       sessionStorage.removeItem('ugt-checkout-order');
      }
     }catch{}
    }
    finished=!feedback.keepChecking;
    if(finished)setStopped(false);
   }catch{
    if(disposed||request.signal.aborted)return;
    minimum=PAYMENT_POLL.errorMinMs;
    if(isOffline())setOffline(true);else setError(true);
   }finally{
    inFlight=false;if(active===request)active=undefined;
    if(!disposed)setChecking(false);
    if(resumePending){resumePending=false;resume()}
   }
   if(disposed||finished||!visible()||isOffline())return;
   if(polls>=maxAutomatic||Date.now()-started>=PAYMENT_POLL.giveUpMs){stop();return}
   schedule(paymentPollDelay(polls,Math.random,minimum));
  }
  const reconnect=()=>{setOffline(false);clearTimeout(timer);resume()};
  const disconnect=()=>{setOffline(true);pause()};
  const visibility=()=>{if(!visible()){pause();return}clearTimeout(timer);resume()};
  checkRef.current=()=>void check(true);
  window.addEventListener('online',reconnect);window.addEventListener('offline',disconnect);
  document.addEventListener('visibilitychange',visibility);
  setStopped(false);setError(false);setOffline(isOffline());
  if(visible()&&!isOffline())timer=setTimeout(()=>void check(),0);
  return()=>{disposed=true;pause();checkRef.current=()=>{};window.removeEventListener('online',reconnect);window.removeEventListener('offline',disconnect);document.removeEventListener('visibilitychange',visibility)};
 },[orderId]);
 const currentOrder=result.orderId===orderId;
 return <PaymentResultScreen key={orderId} orderId={orderId} status={currentOrder?result.status:'pending'} refundReview={currentOrder&&result.refundReview} delivery={currentOrder?delivery:{tickets:'unknown',email:'unknown'}} total={currentOrder?result.total:undefined} method={currentOrder?result.method:undefined} remainingTickets={currentOrder&&remainingTickets} offline={offline} error={error} stopped={stopped} checking={checking} ticket={ticket} onCheck={()=>checkRef.current()}/>;
}
