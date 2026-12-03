'use client';
import {useEffect,useState} from 'react';
import styles from '../magazine.module.css';

type Owned={orderId:string;issueId:string;title:string;purchasedAt:string};
export default function Library(){
 const [owned,setOwned]=useState<Owned[]|null|'signed_out'>(null);
 const [ref,setRef]=useState('');const [error,setError]=useState<string|null>(null);
 useEffect(()=>{
  fetch('/api/magazine/library').then(async r=>{if(r.status===401)return setOwned('signed_out');const d=await r.json().catch(()=>({}));setOwned(Array.isArray(d.issues)?d.issues:[])}).catch(()=>setOwned([]));
 },[]);
 function open(event:React.FormEvent){
  event.preventDefault();const value=ref.trim().toUpperCase();
  if(!/^ORD-[A-Z0-9-]{4,60}$/.test(value)){setError('Enter the order reference from your payment email, for example ORD-…');return}
  window.location.assign('/magazine/success?ref='+encodeURIComponent(value));
 }
 return <div style={{display:'grid',gap:24}}>
  {owned===null?<p role="status">Loading your issues…</p>:owned==='signed_out'?<div className={styles.status}><p>Sign in to see every issue bought with your account.</p><a className={styles.button+' '+styles.secondary} href="/account">Sign in</a></div>
   :owned.length?<ul className={styles.libraryList}>{owned.map(item=><li key={item.orderId}><span><b>{item.title}</b></span><a className={styles.button} href={'/magazine/success?ref='+encodeURIComponent(item.orderId)}>Download</a></li>)}</ul>
   :<div className={styles.empty}><p>No issues on this account yet. <a href="/magazine">Browse the magazine</a>.</p></div>}
  <form onSubmit={open} className={styles.status} noValidate>
   <label className={styles.field}>Bought as a guest? Order reference
    <input value={ref} onChange={e=>setRef(e.target.value)} autoComplete="off" spellCheck={false} maxLength={64} placeholder="ORD-…"/>
   </label>
   {error&&<p className={styles.error} role="alert">{error}</p>}
   <button className={styles.button} type="submit">Get my download</button>
  </form>
 </div>;
}
