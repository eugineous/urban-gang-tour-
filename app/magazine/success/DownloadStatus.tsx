'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import styles from '../magazine.module.css';

type State={kind:'checking'}|{kind:'pending'}|{kind:'ready';url:string;title:string;expiresAt:string}|{kind:'unavailable'}|{kind:'not_found'}|{kind:'error'};
/** Polls for a short-lived signed link; payment confirmation can lag the Paystack redirect by a few seconds. */
export default function DownloadStatus({orderId}:{orderId:string}){
 const [state,setState]=useState<State>({kind:'checking'});
 const tries=useRef(0);
 const check=useCallback(async()=>{
  try{
   const response=await fetch('/api/magazine/download-link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({orderId})});
   const data=await response.json().catch(()=>({}));
   if(response.ok&&data.state==='ready'&&typeof data.url==='string'&&data.url.startsWith('/api/magazine/download?'))return setState({kind:'ready',url:data.url,title:String(data.title||'Urban News Magazine'),expiresAt:String(data.expiresAt||'')});
   if(response.status===202)return setState({kind:'pending'});
   if(response.status===409)return setState({kind:'unavailable'});
   if(response.status===404)return setState({kind:'not_found'});
   setState({kind:'error'});
  }catch{setState({kind:'error'})}
 },[orderId]);
 useEffect(()=>{void check()},[check]);
 useEffect(()=>{
  if(state.kind!=='pending'&&state.kind!=='error')return;
  if(tries.current>=24)return;
  const delay=Math.min(15000,2000+tries.current*1000);tries.current++;
  const timer=setTimeout(()=>{void check()},delay);
  return ()=>clearTimeout(timer);
 },[state,check]);
 if(state.kind==='checking')return <div className={styles.status} role="status"><p>Checking your payment…</p></div>;
 if(state.kind==='pending')return <div className={styles.status} role="status"><p>We are confirming your payment with Paystack. This page updates by itself; it usually takes a few seconds.</p><p className={styles.buyNote}>Order reference: {orderId}</p></div>;
 if(state.kind==='ready')return <div className={styles.status}>
  <p><b>{state.title}</b> is ready.</p>
  <a className={styles.button} href={state.url} download>Download the PDF</a>
  <p className={styles.buyNote}>This link works for 15 minutes; we have also emailed you a link. Come back to this page any time for a fresh one. Order reference: {orderId}</p>
 </div>;
 if(state.kind==='unavailable')return <div className={styles.status}><p>This order is not paid, or it was refunded, so the issue cannot be downloaded. If you were charged, contact us with order reference {orderId}.</p><a className={styles.button+' '+styles.secondary} href="/contact-us">Contact us</a></div>;
 if(state.kind==='not_found')return <div className={styles.status}><p>We could not find a magazine order with that reference. Check the link in your email or open your <a href="/magazine/library">magazine library</a>.</p></div>;
 return <div className={styles.status}><p>We could not reach the payment service. Check your connection; this page will keep trying.</p><button className={styles.button+' '+styles.secondary} type="button" onClick={()=>{tries.current=0;void check()}}>Try again</button></div>;
}
