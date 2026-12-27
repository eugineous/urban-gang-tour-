'use client';
import {useState,type FormEvent} from 'react';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {ticketAccessMessages} from '@/ui/i18n/catalogues/ticket-access';
import CustomerFulfillment from '@/app/_components/CustomerFulfillment';
import ReceiptRecovery from '@/app/my-tickets/ReceiptRecovery';
import styles from '@/app/my-tickets/TicketAccess.module.css';

export default function OrderLookup({initialId=''}:{initialId?:string}){
 const t=useMessages(ticketAccessMessages);
 const [input,setInput]=useState(initialId);
 const [id,setId]=useState(initialId);
 const [invalid,setInvalid]=useState(false);
 function submit(e:FormEvent){
  e.preventDefault();
  const ref=input.trim().toUpperCase();
  if(!/^ORD-[A-Z0-9-]{4,40}$/.test(ref)){setInvalid(true);return}
  setId(ref);
 }
 return <section className={styles.page+' '+styles.accountPage}>
  <header className={styles.intro}><h1>{t('track')}</h1></header>
  <div className={styles.panel}>
   <form className={styles.form} onSubmit={submit}>
    <label htmlFor="tracking-reference">{t('orderRef')}</label>
    <input id="tracking-reference" required autoComplete="off" spellCheck={false} maxLength={44} value={input}
     aria-invalid={invalid||undefined} onChange={e=>{setInput(e.target.value);setId('');setInvalid(false)}}/>
    <button className="button" type="submit">{t('track')}</button>
    {invalid&&<p role="alert">{t('invalid')}</p>}
   </form>
   {id&&<CustomerFulfillment key={id} orderId={id}/>}
   <ReceiptRecovery key={'copy-'+id} orderId={id}/>
   <a href="/account">{t('accountHeading')}</a>
  </div>
 </section>;
}
