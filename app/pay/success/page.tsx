import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { stripe, stripeConfigured } from '@/lib/server/stripe';
import { accessibleReceiptOrder } from '@/lib/server/receipt-access';
import { ticketEventFacts } from '@/lib/server/tickets';
import PaymentStatus from './PaymentStatus';
import { buildTicketConfirmation, orderTicketLines, type TicketConfirmation } from './ticket-confirmation';
import styles from './PaymentResult.module.css';

export const metadata: Metadata = {
  title: 'Check your payment | Urban Gang Tour',
  description: 'Check payment confirmation and open your order documents.',
  robots: { index: false, follow: true },
  referrer:'no-referrer',
};

export const dynamic = 'force-dynamic';

// Ticket orders get the confirmation layout (event summary, calendar, share).
// The same bearer rule as /receipt and /api/orders/status applies: strong
// references are guest capabilities, legacy ones need the owner or an admin.
// Nothing here decides payment; PaymentStatus only shows the confirmation once
// the server status poll reports the order paid.
async function ticketConfirmation(ref: string): Promise<TicketConfirmation | undefined> {
  try {
    const jar = await cookies();
    const order = await accessibleReceiptOrder(new Request('https://urbangangtour.co.ke/pay/success', { headers: { cookie: jar.toString() } }), ref);
    if (!order) return undefined;
    const first = orderTicketLines(order.items)[0];
    if (!first) return undefined;
    const facts = await ticketEventFacts(first.eventId, order.marketplace_event_id || null);
    return (facts && buildTicketConfirmation(order, facts)) || undefined;
  } catch {
    return undefined;
  }
}

// Card checkout landing page. Stripe redirects here with ?session_id=cs_...;
// Paystack with ?ref=ORD-... (plus its own trxref/reference params). The
// webhooks are the source of truth for marking orders paid; this page only
// resolves the order reference, then polls recorded settlement before confirming.
export default async function PaySuccess({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; ref?: string; reference?: string; trxref?: string }>;
}) {
  const { session_id, ref: refParam, reference, trxref } = await searchParams;
  let ref = [refParam, reference, trxref].find(v => v && /^ORD-[A-Z0-9-]{4,40}$/.test(v)) || '';
  try {
    if (!ref && session_id && /^cs_[a-zA-Z0-9_]{8,200}$/.test(session_id) && stripeConfigured()) {
      const session = await stripe()!.checkout.sessions.retrieve(session_id);
      if (/^ORD-[A-Z0-9-]{4,40}$/.test(session.client_reference_id || '')) ref = session.client_reference_id || '';
    }
  } catch { /* do not imply success when a provider is unavailable */ }
  const ticket = ref ? await ticketConfirmation(ref) : undefined;

  return (
    <div className={styles.page}>
      {ref ? <PaymentStatus orderId={ref} ticket={ticket}/> : <section className={styles.fallback}><h1>Check your payment</h1><p>This link does not identify an order. Open the order link from checkout, your email or your account to confirm payment.</p><a href="/account">Find my order</a></section>}
    </div>
  );
}
