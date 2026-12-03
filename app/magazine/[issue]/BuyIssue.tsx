'use client';
import {useState} from 'react';
import styles from '../magazine.module.css';

const MESSAGES:Record<string,string>={
 invalid_email:'Enter the email address the download link should go to.',
 invalid_name:'Check your name (at least two letters) or leave it blank.',
 invalid_phone:'Check your phone number or leave it blank.',
 issue_not_available:'This issue is not on sale right now. Refresh the page.',
 card_not_configured:'Online payment is paused right now. Please try again shortly.',
 too_many_requests:'Too many attempts. Wait a minute, then try again.',
 attempt_request_conflict:'Your details changed during checkout. Refresh the page and try again.',
 checkout_session_required:'Your checkout session expired. Refresh the page and try again.',
};
// One idempotency key per issue per tab: a double tap or a retry reuses the
// same order instead of opening a second payment.
function attemptKey(issueId:string,email:string){
 const slot='ugt-magazine-attempt:'+issueId;
 try{const saved=JSON.parse(sessionStorage.getItem(slot)||'null');if(saved&&saved.email===email&&/^[A-Za-z0-9_-]{32,128}$/.test(saved.key))return saved.key as string}catch{}
 const key=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 try{sessionStorage.setItem(slot,JSON.stringify({key,email}))}catch{}
 return key;
}

export default function BuyIssue({issueId}:{issueId:string}){
 const [email,setEmail]=useState('');const [name,setName]=useState('');
 const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);const [pending,setPending]=useState<string|null>(null);
 async function buy(event:React.FormEvent){
  event.preventDefault();if(busy)return;setBusy(true);setError(null);
  try{
   const session=await fetch('/api/checkout/session',{method:'POST'});
   if(!session.ok)throw Error('checkout_session_required');
   const response=await fetch('/api/magazine/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({issueId,email:email.trim(),...(name.trim()?{name:name.trim()}:{}),idempotencyKey:attemptKey(issueId,email.trim())})});
   const data=await response.json().catch(()=>({}));
   if(response.ok&&typeof data.authorizationUrl==='string'&&data.authorizationUrl.startsWith('https://checkout.paystack.com/')){window.location.assign(data.authorizationUrl);return}
   if(response.status===202&&typeof data.orderId==='string'){setPending(data.orderId);return}
   throw Error(typeof data.error==='string'?data.error:'unavailable');
  }catch(e){setError(MESSAGES[e instanceof Error?e.message:'']??'Payment could not start. Check your connection and try again.')}
  finally{setBusy(false)}
 }
 if(pending)return <div className={styles.status}><p>Your payment is being confirmed. If you completed it, your download opens on your order page.</p><a className={styles.button} href={'/magazine/success?ref='+encodeURIComponent(pending)}>Open my order</a></div>;
 return <form onSubmit={buy} noValidate style={{display:'grid',gap:12}}>
  <label className={styles.field}>Email for your download link
   <input type="email" name="email" autoComplete="email" inputMode="email" required maxLength={200} value={email} onChange={e=>setEmail(e.target.value)}/>
  </label>
  <label className={styles.field}>Name (optional)
   <input type="text" name="name" autoComplete="name" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/>
  </label>
  {error&&<p className={styles.error} role="alert">{error}</p>}
  <button className={styles.button} type="submit" disabled={busy}>{busy?'Opening secure payment…':'Buy and download'}</button>
 </form>;
}
