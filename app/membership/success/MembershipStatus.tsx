'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import styles from '../membership.module.css';

type Membership={tierName:string;status:'pending'|'active';memberNumber:string|null;expiresAt:string|null};
type State={kind:'checking'}|{kind:'pending'}|{kind:'active';membership:Membership}|{kind:'not_found'}|{kind:'error'};
/** Payment confirmation can lag the Paystack redirect by a few seconds; this polls until the membership is active. */
export default function MembershipStatus({orderId}:{orderId:string}){
 const [state,setState]=useState<State>({kind:'checking'});
 const tries=useRef(0);
 const check=useCallback(async()=>{
  try{
   const response=await fetch('/api/membership/status?ref='+encodeURIComponent(orderId),{cache:'no-store'});
   if(response.status===404)return setState({kind:'not_found'});
   const data=await response.json().catch(()=>null) as Membership|null;
   if(!response.ok||!data)return setState({kind:'error'});
   setState(data.status==='active'?{kind:'active',membership:data}:{kind:'pending'});
  }catch{setState({kind:'error'})}
 },[orderId]);
 useEffect(()=>{void check()},[check]);
 useEffect(()=>{
  if(state.kind!=='pending'&&state.kind!=='error')return;
  if(tries.current>=30)return;
  const timer=setTimeout(()=>{tries.current++;void check()},Math.min(15000,2000+tries.current*1000));
  return ()=>clearTimeout(timer);
 },[state,check]);
 if(state.kind==='active'){
  const until=state.membership.expiresAt?new Intl.DateTimeFormat('en-KE',{dateStyle:'long',timeZone:'Africa/Nairobi'}).format(new Date(state.membership.expiresAt)):'';
  return <div className={styles.card} role="status"><p>You are a <strong>{state.membership.tierName}</strong> member.</p><p className={styles.number}>{state.membership.memberNumber}</p>{until&&<p>Member until {until}. Your welcome email is on its way.</p>}<a className={styles.button} href="/events">See upcoming events</a></div>;
 }
 if(state.kind==='not_found')return <div className={styles.card}><p>We could not find this membership. If you paid, check your email or contact us with your payment reference.</p><a className={styles.button} href="/contact-us">Contact us</a></div>;
 return <div className={styles.card} role="status"><p>{state.kind==='error'?'We are having trouble checking your payment. Retrying…':'Confirming your payment with Paystack. This page updates by itself; it usually takes a few seconds.'}</p><p className={styles.note}>Reference: {orderId}</p></div>;
}
