'use client';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {marketingMessages} from '@/ui/i18n/catalogues/marketing';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {ticketAccessMessages} from '@/ui/i18n/catalogues/ticket-access';
import {OriginalContent} from '@/ui/i18n/OriginalContent';
import type {WebsiteContent} from '@/lib/website-content';
import styles from '@/app/editorial-policy/policy.module.css';

export function HelpTopics({content}:{content:WebsiteContent|null}){
 const t=useMessages(marketingMessages),shell=useMessages(shellMessages),help=useMessages(ticketAccessMessages);
 // The CMS supplies an ordered, uncategorized list. Preserve the publisher's
 // wording and order instead of guessing a category from the question.
 const booking=['school','hosts','publicEvents','afterRequest'] as const;
 return <div className={styles.page}>
  <div className={styles.grid}>
   <section className={styles.card} id="tickets">
    <h2>{shell('nav.ticketsShort')}</h2>
    {!content&&<><h3>{t('faq.tickets.question')}</h3><p>{t('faq.tickets.answer')}</p></>}
    <h3>{help('guest')}</h3>
    <p>{help('intro')} {help('hint')}</p>
    <div className={styles.actions}>
     <a className={styles.button} href="/my-tickets">{shell('nav.findTicket')}</a>
     <a className={styles.ghost} href="/support#gate">{help('gate')}</a>
     <a className={styles.ghost} href="/refund-policy">{shell('policy.refunds')}</a>
    </div>
   </section>
   <section className={styles.card} id="merch">
    <h2>{help('merch')}</h2>
    <h3>{help('trackingQuestion')}</h3>
    <p>{help('deliveryNote')}</p>
    <div className={styles.actions}>
     <a className={styles.button} href="/orders/track">{shell('nav.trackOrder')}</a>
     <a className={styles.ghost} href="/support#merch">{shell('nav.support')}</a>
     <a className={styles.ghost} href="/refund-policy">{help('refunds')}</a>
    </div>
   </section>
   <section className={styles.card} id="booking">
    <h2>{help('booking')}</h2>
    {!content&&booking.map(key=><details key={key}>
     <summary>{t(`faq.${key}.question` as const)}</summary>
     <p>{t(`faq.${key}.answer` as const)}</p>
    </details>)}
    <div className={styles.actions}><a className={styles.button} href="/apply">{shell('nav.bookTour')}</a></div>
   </section>
   {!!content?.faqs.length&&<section className={styles.card}>
    <h2>{t('faq.title')}</h2>
    {content.faqs.map(({question,answer},index)=><details key={index}>
     <summary><OriginalContent inline>{question}</OriginalContent></summary>
     <p><OriginalContent inline>{answer}</OriginalContent></p>
    </details>)}
   </section>}
  </div>
 </div>;
}
