import type {Metadata} from 'next';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {hasPerm,verifyAdminSession} from '@/lib/server/session';
import styles from './ticketing.module.css';

export const metadata:Metadata = {title:'Ticketing desk | Urban Gang Tour',robots:{index:false,follow:false}};

export const dynamic = 'force-dynamic';

const operations = [
  {title:'Events & tiers',description:'Dates, ticket tiers and capacity',href:'/admin?tab=Events',permission:'events'},
  {title:'Orders & guests',description:'Verified payments, receipts and issued tickets',href:'/admin?tab=Orders',permission:'orders'},
  {title:'Gate scanner',description:'Validate tickets for venue admission',href:'/admin/gate',permission:'gate_scanner'},
  {title:'Event operations',description:'Event checklists and records',href:'/admin?tab=Event%20Operations',permission:'events'},
  {title:'Affiliates',description:'Review referral programme applications',href:'/admin/affiliates',permission:'people'},
  {title:'Payment records',description:'Review collections against your records',href:'/admin?tab=Payments',permission:'ops_payments'},
  {title:'Payout records',description:'Review recorded payouts',href:'/admin?tab=Payouts',permission:'ops_payouts'},
];

export default async function TicketingDesk() {
  const cookie=(await cookies()).toString();
  const request = new Request('https://urbangangtour.co.ke/admin/ticketing',{headers:{cookie}});
  if (!await verifyAdminSession(request)) redirect('/admin');
  const modules=operations.filter(operation=>hasPerm(request,operation.permission));
  return <section className={styles.desk}>
    <a className={styles.back} href="/admin">← Control Room</a>
    <h1>Ticketing desk</h1>
    {modules.length ? <nav className={styles.modules} aria-label="Ticketing operations">
      {modules.map(({title,description,href})=><a key={href} href={href}><strong>{title}</strong><span>{description}</span></a>)}
    </nav> : <p>Your current role has no ticketing modules.</p>}
  </section>;
}
