'use client';
import {useState} from 'react';
import {MEMBERSHIP_TIERS,type MembershipTierId} from '@/lib/shared/membership';
import styles from './membership.module.css';

const MESSAGES:Record<string,string>={
 invalid_email:'Enter the email address for your welcome note and member number.',
 invalid_name:'Check your name (at least two letters).',
 invalid_phone:'Enter the phone number you pay with, for example 0712 345 678.',
 name_and_phone_required:'Enter your name and phone number.',
 card_not_configured:'Online payment is paused right now. Please try again shortly.',
 too_many_requests:'Too many attempts. Wait a minute, then try again.',
 attempt_request_conflict:'Your details changed during checkout. Refresh the page and try again.',
 checkout_session_required:'Your session expired. Refresh the page and try again.',
};
// One idempotency key per tier and email per tab: a double tap reuses the same order.
function attemptKey(tier:string,email:string){
 const slot='ugt-membership-attempt:'+tier;
 try{const saved=JSON.parse(sessionStorage.getItem(slot)||'null');if(saved&&saved.email===email&&/^[A-Za-z0-9_-]{32,128}$/.test(saved.key))return saved.key as string}catch{}
 const key=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 try{sessionStorage.setItem(slot,JSON.stringify({key,email}))}catch{}
 return key;
}

export default function JoinForm({initialTier}:{initialTier:MembershipTierId}){
 const [tier,setTier]=useState<MembershipTierId>(initialTier);
 const [name,setName]=useState(''),[phone,setPhone]=useState(''),[email,setEmail]=useState('');
 const [method,setMethod]=useState<'mobile_money'|'card'>('mobile_money');
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[pending,setPending]=useState<string|null>(null);
 const chosen=MEMBERSHIP_TIERS.find(item=>item.id===tier)!;
 async function join(event:React.FormEvent){
  event.preventDefault();if(busy)return;setBusy(true);setError(null);
  try{
   const session=await fetch('/api/checkout/session',{method:'POST'});
   if(!session.ok)throw Error('checkout_session_required');
   const response=await fetch('/api/membership/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tier,email:email.trim(),name:name.trim(),phone:phone.trim(),paymentMethod:method,idempotencyKey:attemptKey(tier,email.trim())})});
   const data=await response.json().catch(()=>({}));
   if(response.ok&&typeof data.authorizationUrl==='string'&&data.authorizationUrl.startsWith('https://checkout.paystack.com/')){window.location.assign(data.authorizationUrl);return}
   if(response.status===202&&typeof data.orderId==='string'){setPending(data.orderId);return}
   throw Error(typeof data.error==='string'?data.error:'unavailable');
  }catch(e){setError(MESSAGES[e instanceof Error?e.message:'']??'Payment could not start. Check your connection and try again.')}
  finally{setBusy(false)}
 }
 if(pending)return <div className={styles.card} role="status"><p>Your payment is being confirmed.</p><a className={styles.button} href={'/membership/success?ref='+encodeURIComponent(pending)}>Check my membership</a></div>;
 return <form onSubmit={join} noValidate>
  <fieldset className={styles.tiers} aria-label="Choose your membership">
   {MEMBERSHIP_TIERS.map(item=><label key={item.id} className={styles.tier}>
    <input type="radio" name="tier" value={item.id} checked={tier===item.id} onChange={()=>setTier(item.id)}/>
    {item.id==='insider'&&<span className={styles.badge}>Popular</span>}
    <span className={styles.tierName}>{item.name}</span>
    <span className={styles.tierTag}>{item.tagline}</span>
    <span className={styles.price}>KES {item.priceKes} <small>/ 30 days</small></span>
    <ul className={styles.perks}>{item.perks.map(perk=><li key={perk}>{perk}</li>)}</ul>
   </label>)}
  </fieldset>
  <div className={styles.form}>
   <label className={styles.field}>Full name<input type="text" autoComplete="name" required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label className={styles.field}>Phone (M-PESA)<input type="tel" autoComplete="tel" inputMode="tel" required maxLength={20} placeholder="0712 345 678" value={phone} onChange={e=>setPhone(e.target.value)}/></label>
   <label className={styles.field}>Email<input type="email" autoComplete="email" inputMode="email" required maxLength={200} value={email} onChange={e=>setEmail(e.target.value)}/></label>
   <div className={styles.methods} role="radiogroup" aria-label="Pay with">
    <label className={styles.method}><input type="radio" name="method" checked={method==='mobile_money'} onChange={()=>setMethod('mobile_money')}/>M-PESA</label>
    <label className={styles.method}><input type="radio" name="method" checked={method==='card'} onChange={()=>setMethod('card')}/>Card</label>
   </div>
   {error&&<p className={styles.error} role="alert">{error}</p>}
   <button className={styles.button} type="submit" disabled={busy}>{busy?'Opening secure payment…':`Join as ${chosen.name} · KES ${chosen.priceKes}`}</button>
   <p className={styles.note}>Paid securely through Paystack. Your membership lasts 30 days; join again any time to add 30 more.</p>
  </div>
 </form>;
}
