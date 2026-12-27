'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {normalizeCustomerEmail,normalizeCustomerPhone} from '@/lib/shared/customer-identity';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {ticketAccessMessages} from '@/ui/i18n/catalogues/ticket-access';
import styles from './TicketAccess.module.css';

export default function ReceiptRecovery({orderId=''}:{orderId?:string}){
 const t=useMessages(ticketAccessMessages);
 const [ready,setReady]=useState(false);
 const [result,setResult]=useState<'waiting'|'requested'|'checkDetails'|'tryLater'|'limited'|null>(null);
 const pending=useRef(false);
 useEffect(()=>setReady(true),[]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(pending.current)return;
  const form=event.currentTarget;
  const data=new FormData(form);
  const id=String(data.get('orderId')||'').trim().toUpperCase();
  const contact=String(data.get('contact')||'').trim();
  if(!/^ORD-[A-Z0-9-]{4,40}$/.test(id)||!(normalizeCustomerEmail(contact)||normalizeCustomerPhone(contact))){
   setResult('checkDetails');return;
  }
  pending.current=true;
  setResult('waiting');
  try{
   const response=await fetchWithTimeout('/api/tickets/resend',{
    method:'POST',cache:'no-store',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({orderId:id,contact})
   });
   if(response.status===429){setResult('limited');return}
   if(!response.ok||(await response.json()).ok!==true)throw Error();
   form.reset();
   setResult('requested');
  }catch{setResult('tryLater')}
  finally{pending.current=false}
 }
 return <details className={styles.help}>
  <summary>{t('resend')}</summary>
  <p>{t('destination')}</p>
  {ready&&<form onSubmit={submit} method="post" action="/api/tickets/resend" className={styles.form} autoComplete="off" aria-busy={result==='waiting'} onChange={()=>setResult(null)}>
   <label>{t('orderRef')}<input name="orderId" defaultValue={orderId} required maxLength={44} disabled={result==='waiting'} spellCheck={false} autoCapitalize="characters"/></label>
   <label>{t('checkoutContact')}<input name="contact" required maxLength={254} disabled={result==='waiting'} spellCheck={false} autoCapitalize="off"/></label>
   <button className="button" disabled={result==='waiting'||result==='requested'} type="submit">{t(result==='waiting'?'waiting':'sendCopy')}</button>
   {result&&result!=='waiting'&&<p role={result==='requested'?'status':'alert'}>{t(result)}</p>}
  </form>}
  <a href="/support#gate">{t('contact')}</a>
 </details>;
}
