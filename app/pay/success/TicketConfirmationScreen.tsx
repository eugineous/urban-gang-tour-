'use client';
import {useState} from 'react';
import {ArrowLeft,ArrowRight,CalendarPlus,CaretDown,CheckCircle,Copy,DownloadSimple,GoogleLogo,Receipt,Ticket,WhatsappLogo} from '@phosphor-icons/react';
import type {PaymentDelivery} from '@/lib/client/payment-feedback';
import type {TicketConfirmation} from './ticket-confirmation';
import styles from './TicketConfirmation.module.css';

type Props={orderId:string;ticket:TicketConfirmation;delivery:PaymentDelivery;total?:number;amount:string|null;method:string|null;offline:boolean;error:boolean;stopped:boolean;checking:boolean;onCheck:()=>void};

/** Email line only when the order has an email and delivery has started; never promises inbox arrival. */
export function emailStatusLine(hint:string|null,email:PaymentDelivery['email']):string|null{
 if(!hint)return null;
 if(email==='accepted')return `Tickets sent to ${hint}`;
 if(email==='preparing'||email==='queued'||email==='processing')return `Sending your tickets to ${hint}`;
 return null;
}

// Shown only after the server status poll reports the order paid (see
// PaymentResultScreen). Copy is English for now (lang="en-KE"); the shared
// payment catalogues do not have these keys yet.
export default function TicketConfirmationScreen({orderId,ticket,delivery,total,amount,method,offline,error,stopped,checking,onCheck}:Props){
 const [copy,setCopy]=useState<'none'|'copied'|'failed'>('none');
 const free=total===0;
 const title=free?'RSVP Confirmed!':'Order Successful!';
 const ticketsHref='/tickets/'+encodeURIComponent(orderId),receipt='/receipt/'+encodeURIComponent(orderId);
 const ticketsReady=delivery.tickets!=='preparing';
 const emailLine=emailStatusLine(ticket.emailHint,delivery.email);
 const ticketWord=ticket.ticketCount===1?'ticket':'tickets';
 async function copyReference(){try{await navigator.clipboard.writeText(orderId);setCopy('copied');}catch{setCopy('failed');}}
 return <section className={styles.screen} data-payment-state="success" data-ticket-confirmation="" aria-labelledby="ticket-confirmation-title" lang="en-KE">
  <header className={styles.top}><a href="/events"><ArrowLeft size={18} aria-hidden="true"/>All events</a><span>URBAN GANG TOUR</span></header>
  <div className={styles.hero}>
   <div className={styles.badge}><CheckCircle size={44} weight="fill" aria-hidden="true"/></div>
   <h1 id="ticket-confirmation-title" className={styles.title}>{title}</h1>
   <p className={styles.lead}>{free?'Your place is saved for ':'You’re going to '}<strong>{ticket.eventName}</strong>.</p>
   <p className={styles.email} role="status" aria-live="polite">{emailLine}</p>
  </div>

  <section className={styles.summary} aria-labelledby="ticket-summary-title">
   <h2 id="ticket-summary-title">Order summary</h2>
   <dl>
    <div><dt>Event</dt><dd>{ticket.eventName}</dd></div>
    <div><dt>Date</dt><dd>{ticket.dateLabel}{ticket.timeLabel?<> · {ticket.timeLabel}</>:null}</dd></div>
    {ticket.location&&<div><dt>Venue</dt><dd>{ticket.location}</dd></div>}
    <div><dt>Tickets</dt><dd>{ticket.lines.map(line=><span key={line.name} className={styles.line}>{line.qty} × {line.name}</span>)}</dd></div>
    {(amount||free)&&<div className={styles.total}><dt>Total</dt><dd>{free?'Free':amount}</dd></div>}
    {method&&!free&&<div><dt>Paid with</dt><dd>{method}</dd></div>}
    <div className={styles.reference}><dt>Order reference</dt><dd><code>{orderId}</code><button type="button" onClick={()=>void copyReference()} aria-label="Copy order reference" title="Copy order reference"><Copy size={20} aria-hidden="true"/></button></dd></div>
   </dl>
   <p className={styles.copyFeedback} role="status" aria-live="polite">{copy==='copied'?'Order reference copied.':copy==='failed'?'Copy did not work. Select the reference and copy it.':''}</p>
  </section>

  <nav className={styles.actions} aria-label="Next steps for this order">
   {ticketsReady
    ?<a className={styles.primary} href={ticketsHref} referrerPolicy="no-referrer"><Ticket size={20} aria-hidden="true"/>View My Tickets</a>
    :<span className={styles.primary} data-disabled="" role="status" aria-live="polite"><Ticket size={20} aria-hidden="true"/>Preparing your {ticketWord}…</span>}
   {ticket.googleCalendarUrl&&ticket.icsUrl?<details className={styles.calendar}>
    <summary className={styles.secondary}><CalendarPlus size={20} aria-hidden="true"/>Add to Calendar<CaretDown size={16} aria-hidden="true" className={styles.caret}/></summary>
    <div className={styles.calendarMenu}>
     <a href={ticket.googleCalendarUrl} target="_blank" rel="noopener noreferrer"><GoogleLogo size={18} aria-hidden="true"/>Google Calendar</a>
     <a href={ticket.icsUrl} download><DownloadSimple size={18} aria-hidden="true"/>Apple, Outlook (.ics)</a>
    </div>
   </details>:null}
   <a className={styles.secondary} href={ticket.whatsappUrl} target="_blank" rel="noopener noreferrer"><WhatsappLogo size={20} aria-hidden="true"/>Share to WhatsApp</a>
   <a className={styles.secondary} href="/events">View More Events<ArrowRight size={18} aria-hidden="true"/></a>
  </nav>

  <section className={styles.next} aria-labelledby="ticket-next-title">
   <h2 id="ticket-next-title">What happens next</h2>
   <ol>
    <li><strong>Open your {ticketWord}</strong><span>{ticket.ticketCount>1?`Each of your ${ticket.ticketCount} tickets has its own QR code in My Tickets. Forward one to each person coming with you.`:'Your ticket has its own QR code in My Tickets. Screenshot it or download the PDF.'}</span></li>
    <li><strong>Save the date</strong><span>{ticket.dateLabel}{ticket.timeLabel?`, ${ticket.timeLabel}`:''}{ticket.location?` at ${ticket.location}`:''}.</span></li>
    <li><strong>Show your QR at the gate</strong><span>Each code admits one person and is scanned once.</span></li>
   </ol>
  </section>

  <div className={styles.connection}>
   {offline?<p role="status">You are offline. Your order is safe; we will refresh when you reconnect.</p>:error&&<p role="alert">We could not refresh the latest status. Your confirmed payment stays recorded.</p>}
   {stopped&&!offline&&!ticketsReady&&<p>Automatic checks are paused. Check again in a moment.</p>}
  </div>
  <div className={styles.footer}>
   <a href={receipt}><Receipt size={18} aria-hidden="true"/>Receipt</a>
   {!ticketsReady&&<button type="button" onClick={onCheck} disabled={checking||offline}>{checking?'Checking…':'Check again'}</button>}
   <a href="/my-tickets">Find tickets later</a>
   <a href="/contact-us">Need help?</a>
  </div>
 </section>;
}
