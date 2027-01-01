'use client';
import {useEffect,useRef,useState} from 'react';
import {formatKes} from '@/lib/i18n/format';
import {useInterfaceLanguage} from '@/ui/i18n/LanguageProvider';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {readPaystackAttempt} from '@/lib/client/paystack-checkout-attempt';
import {whatsappUrl} from '@/lib/contact-actions';
import {createPaymentWaiting,NOTICE_TEXT,readPromptPhone,resendLabel,statusLine,supportMessage,trackerSteps,WAITING,type WaitingSnapshot} from '@/app/pay/payment-waiting-model';
import styles from './PaymentWaiting.module.css';

// Screen 3 of the ticket flow: the buyer approves the M-PESA prompt while this
// page reads the order's public, contact-free status. Paid -> /pay/success.
const INITIAL:WaitingSnapshot={status:'pending',offline:false,mode:'live',showFallback:false,resendsRemaining:WAITING.maxResends,resending:false,switching:false,notice:null,error:false,missing:false,paid:false,done:false};
const session={
 get:(key:string)=>{try{return sessionStorage.getItem(key)}catch{return null}},
 set:(key:string,value:string)=>{try{sessionStorage.setItem(key,value)}catch{}},
};

export default function PaymentWaiting({orderId}:{orderId:string}){
 const {locale}=useInterfaceLanguage();
 const [snap,setSnap]=useState<WaitingSnapshot>(INITIAL);
 const [cycle,setCycle]=useState(0);
 const [phone,setPhone]=useState<string|null>(null);
 const [support,setSupport]=useState<string|null>(null);
 const controller=useRef<ReturnType<typeof createPaymentWaiting>|null>(null);

 useEffect(()=>{
  setPhone(readPromptPhone(orderId,session));
  const waiting=createPaymentWaiting({
   orderId,
   fetch:(input,init)=>fetchWithTimeout(input,init,10000),
   navigate:url=>window.location.assign(url),
   attemptKey:()=>{const saved=readPaystackAttempt();return saved?.orderId===orderId?saved.key:null},
   online:()=>navigator.onLine!==false,
   visible:()=>document.visibilityState!=='hidden',
   storage:session,
  },setSnap);
  controller.current=waiting;
  const online=()=>waiting.setOnline(true),offline=()=>waiting.setOnline(false),visibility=()=>waiting.setVisible(document.visibilityState!=='hidden');
  window.addEventListener('online',online);window.addEventListener('offline',offline);
  document.addEventListener('visibilitychange',visibility);
  waiting.start();
  return()=>{waiting.stop();controller.current=null;window.removeEventListener('online',online);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',visibility)};
 },[orderId]);

 useEffect(()=>{
  const timer=setInterval(()=>setCycle(value=>value+1),WAITING.cycleMs);
  return()=>clearInterval(timer);
 },[]);

 useEffect(()=>{
  // Support number is the admin-configured public setting (Control Room -> Comms).
  const abort=new AbortController();
  fetchWithTimeout('/api/site-info',{signal:abort.signal}).then(r=>r.ok?r.json():null).then(data=>{
   if(!abort.signal.aborted&&typeof data?.whatsapp==='string')setSupport(whatsappUrl(data.whatsapp,supportMessage(orderId)));
  }).catch(()=>{});
  return()=>abort.abort();
 },[orderId]);

 const steps=trackerSteps(phone,snap.paid);
 const amount=typeof snap.total==='number'?formatKes(snap.total,locale):null;
 const announcement=snap.paid?'Payment confirmed. Opening your tickets.'
  :snap.notice?NOTICE_TEXT[snap.notice]
  :snap.offline?'Waiting for your connection'
  :snap.showFallback?'No payment prompt? More options are below.'
  :snap.mode==='stopped'?'We are still waiting for confirmation.'
  :'Waiting for your approval';
 const busy=snap.resending||snap.switching||snap.done;

 return <section className={styles.screen} aria-labelledby="pay-waiting-title" aria-busy={!snap.done&&!snap.paid}>
  <div className={styles.hero}>
   <p className={styles.eyebrow}>Step 3 of 3 · M-PESA</p>
   <h1 id="pay-waiting-title">{snap.paid?'Payment confirmed':snap.missing?'We cannot find this order':'Approve the payment on your phone'}</h1>
   <p className={styles.lede}>{snap.paid?'Opening your tickets…':snap.missing?'No payment request was sent for this link. Check the link from checkout or your email.':'Keep this page open. Your ticket is released the moment your payment is confirmed.'}</p>
  </div>

  {snap.missing&&!snap.paid?<div className={styles.note} role="alert"><p>We cannot find order <code>{orderId}</code>.</p><a href="/my-tickets">Open My Tickets</a></div>:<>
  <ol className={styles.tracker} aria-label="Payment progress">
   {steps.map((step,index)=><li key={step.label} data-state={step.state} aria-current={step.state==='current'?'step':undefined}>
    <span className={styles.stepMark} aria-hidden="true">{step.state==='done'?<svg viewBox="0 0 16 16" width="14" height="14"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>:index+1}</span>
    <span className={styles.stepLabel}>{step.label}<span className={styles.srOnly}>{step.state==='done'?' (done)':step.state==='current'?' (now)':''}</span></span>
   </li>)}
  </ol>

  <p className={styles.status} data-offline={snap.offline||undefined} data-paid={snap.paid||undefined} aria-hidden="true">
   <span className={styles.dot}/>
   <span>{statusLine(snap,cycle)}</span>
  </p>
  <p className={styles.srOnly} role="status" aria-live="polite">{announcement}</p>

  <div className={styles.amount}>
   <div><span>Amount</span><strong className="tabular-nums">{amount??'Checking…'}</strong></div>
   <div><span>Order reference</span><code>{orderId}</code></div>
  </div>

  {snap.mode==='webhook'&&!snap.done&&<p className={styles.note}>Taking longer than usual. We will keep checking while this page is open. Please do not pay again.</p>}
  {snap.mode==='stopped'&&!snap.done&&<div className={styles.note}><p>We have not received a confirmation yet. If you approved the prompt, it will show in My Tickets once Paystack confirms it.</p><button type="button" className={styles.secondary} onClick={()=>controller.current?.checkNow()}>Check again</button></div>}
  {snap.error&&!snap.offline&&!snap.done&&<p className={styles.note} role="alert">We are having trouble checking your payment. {snap.mode==='stopped'?'Check again in a moment.':'We will retry after a short wait.'}</p>}
  {snap.notice&&<p className={styles.notice} data-tone={snap.notice==='resent'||snap.notice==='already_paid'?'ok':'warn'}>{NOTICE_TEXT[snap.notice]}</p>}

  {snap.showFallback&&!snap.done&&<section className={styles.fallback} aria-labelledby="pay-fallback-title">
   <h2 id="pay-fallback-title">No payment prompt?</h2>
   <div className={styles.actions}>
    <button type="button" className={styles.primary} disabled={busy||snap.resendsRemaining<=0} onClick={()=>controller.current?.resend()}>{resendLabel(snap)}</button>
    <button type="button" className={styles.secondary} disabled={busy} onClick={()=>controller.current?.otherMethod()}>{snap.switching?'Opening…':'Use a different payment method'}</button>
   </div>
   {snap.resendsRemaining>0&&<p className={styles.hint}>{snap.resendsRemaining===1?'1 resend left.':`${snap.resendsRemaining} resends left.`}</p>}
   <ul className={styles.links}>
    <li><a href="/my-tickets">Already paid? Check My Tickets before paying again</a></li>
    <li>{support?<a href={support} target="_blank" rel="noopener noreferrer">Need help? WhatsApp support</a>:<a href="/contact-us">Need help? Contact support</a>}</li>
   </ul>
  </section>}
  </>}
 </section>;
}
