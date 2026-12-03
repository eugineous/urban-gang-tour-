import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import MembershipStatus from './MembershipStatus';
import styles from '../membership.module.css';

export const metadata:Metadata={title:'Your Urban Gang membership',robots:{index:false,follow:false},alternates:{canonical:`${SITE.domain}/membership/success`}};
type Props={searchParams:Promise<{ref?:string;reference?:string;trxref?:string}>};
export default async function MembershipSuccess({searchParams}:Props){
 const params=await searchParams,ref=params.ref||params.reference||params.trxref||'';
 return <section className={`wrap ${styles.page}`}>
  <div className={styles.intro}><p className={styles.eyebrow}>Urban Gang membership</p><h1>Welcome to the Gang.</h1></div>
  {/^ORD-[A-Z0-9-]{4,60}$/.test(ref)?<MembershipStatus orderId={ref}/>:<div className={styles.card}><p>We could not find this payment link. Open the link from your payment page or email.</p><a className={styles.button} href="/membership">Back to membership</a></div>}
 </section>;
}
