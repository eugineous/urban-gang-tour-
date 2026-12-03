import type {Metadata} from 'next';
import PaymentWaiting from '@/app/_components/PaymentWaiting';
import styles from '@/app/_components/PaymentWaiting.module.css';

export const metadata:Metadata={
 title:'Approve your payment | Urban Gang Tour',
 description:'Approve the M-PESA prompt on your phone. Your ticket is released as soon as the payment is confirmed.',
 robots:{index:false,follow:false},
 referrer:'no-referrer',
 alternates:{canonical:'https://urbangangtour.co.ke/pay'},
};

export const dynamic='force-dynamic';

// Screen 3 of the ticket flow: /pay?ref=ORD-... (opened by checkout after the
// payment request). The reference is the only input; it is a strong, public
// bearer reference and the status read never returns contact details.
export default async function PayWaitingPage({searchParams}:{searchParams:Promise<{ref?:string|string[]}>}){
 const {ref}=await searchParams;
 const orderId=typeof ref==='string'&&/^ORD-[A-Z0-9-]{4,40}$/.test(ref)?ref:'';
 return <div className={styles.page}>
  {orderId?<PaymentWaiting key={orderId} orderId={orderId}/>:<section className={styles.missingRef}>
   <h1>Check your payment</h1>
   <p>This link does not identify an order. If you already paid, your tickets are in My Tickets. Please check there before paying again.</p>
   <a href="/my-tickets">Open My Tickets</a>
  </section>}
 </div>;
}
