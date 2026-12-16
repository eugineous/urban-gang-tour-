'use client';

import {SITE} from '@/lib/site';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {ticketAccessMessages} from '@/ui/i18n/catalogues/ticket-access';
import styles from '../editorial-policy/policy.module.css';

// Only a fixed topic goes into the draft. Never forward bearer links or order IDs.
function SupportLinks({topic}:{topic:string}){
 const shell=useMessages(shellMessages);
 return <div className={styles.actions}>
  <a className={styles.button} href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(topic)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
  <a className={styles.ghost} href={`mailto:${SITE.email}?subject=${encodeURIComponent(topic)}`}>{shell('contact.email')}</a>
 </div>;
}

export default function Support(){
 const t=useMessages(ticketAccessMessages),shell=useMessages(shellMessages);
 return <article className={styles.page}>
  <header className={styles.hero}>
   <h1 className={styles.title}>{shell('nav.support')}</h1>
   <p className={styles.lead}>{t('safeContact')}</p>
  </header>
  <div className={styles.grid}>
   <section className={styles.card} id="gate">
    <h2>{t('gate')}</h2>
    <p>{t('gateNote')}</p>
    <a className={styles.ghost} href="/my-tickets">{shell('nav.findTicket')}</a>
    <SupportLinks topic={t('gate')}/>
   </section>
   <section className={styles.card} id="merch">
    <h2>{shell('nav.trackOrder')}</h2>
    <p>{t('deliveryNote')}</p>
    <a className={styles.ghost} href="/orders/track">{shell('nav.trackOrder')}</a>
    <SupportLinks topic={t('merch')}/>
   </section>
   <section className={styles.card}>
    <h2>{shell('policy.refunds')}</h2>
    <p>{t('refundNote')}</p>
    <div className={styles.actions}>
     <a className={styles.ghost} href="/ticket-terms">{t('terms')}</a>
     <a className={styles.ghost} href="/refund-policy">{t('refunds')}</a>
    </div>
   </section>
  </div>
 </article>;
}
