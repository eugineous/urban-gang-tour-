import LanguageChooser from '@/app/_components/LanguageChooser';
import {MessageText} from '@/ui/i18n/MessageText';
import {documentsMessages} from '@/ui/i18n/catalogues/documents';
import {accountMessages,factoryIssue} from '@/ui/i18n/catalogues/account';
import {paymentMessages} from '@/ui/i18n/catalogues/payment';
import {paymentPresentation} from '@/lib/client/payment-presentation';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {cookies} from 'next/headers';
import QRCode from 'qrcode';
import {accessibleReceiptOrder} from '@/lib/server/receipt-access';
import {ticketIsActive,scanTimeLabel} from '@/lib/server/ticket-entitlement';
import { ensureTickets,ticketsForOrder, getEventMeta, getEventName, type TicketRow } from '@/lib/server/tickets';

// Ticket wallet for one order. Strong random references are guest capabilities;
// legacy references require the buyer owner or orders admin. This is also the lazy-mint
// safety net: a paid ticket order that somehow missed webhook minting gets its
// tickets minted right here on first view.
// Each active ticket shows its own gate QR (the same /verify/ticket/<code>
// payload as /t/<code> and the PDF), a status (Valid / Scanned at <time>) and
// a PDF download. Transfer is not offered: the tickets table has no transfer
// columns yet.

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your Tickets | Urban Gang Tour',
  description: 'Your Urban Gang Tour e-tickets.',
  robots: { index: false, follow: false },
  referrer:'no-referrer',
};

const ID_RE = /^ORD-[A-Z0-9-]{4,40}$/;
const SITE = 'https://urbangangtour.co.ke';

const CSS = `
.tks-stage{min-height:100svh;padding:32px 16px 64px;background:var(--bg,#f5f5f5);color:var(--ink,#0a0a0a);font-family:var(--font-body,Inter,system-ui,sans-serif)}
.tks-wrap{max-width:620px;margin:auto}
.tks-head{margin-bottom:24px}.tks-head img{width:72px;height:48px;object-fit:contain}
.tks-title{font-family:var(--font-display);font-size:clamp(36px,7vw,48px);font-weight:700;letter-spacing:var(--tracking-display,-.04em);line-height:1.02;margin:16px 0 10px}
.tks-sub{font-size:14px;line-height:1.6;color:var(--ink-2,#686268);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.tks-sub b{color:var(--ink,#0a0a0a);font-weight:600}
.tks-grid{display:grid;gap:16px}
.tks-card{background:var(--surface,#fff);border-radius:25px;padding:20px;display:grid;gap:16px}
.tks-card.used .tks-qr{opacity:.45}
.tks-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.tks-info{min-width:0}
.tks-ev{display:block;font-family:var(--font-display);font-size:22px;font-weight:700;line-height:1.15;overflow-wrap:anywhere}
.tks-meta{display:block;font-size:13px;line-height:1.5;color:var(--ink-2,#686268);margin-top:4px;font-variant-numeric:tabular-nums}
.tks-tier{display:inline-flex;align-items:center;min-height:28px;font-size:13px;font-weight:600;border-radius:999px;background:rgba(198,0,115,.08);color:var(--primary,#c60073);padding:4px 12px;margin-top:10px}
.tks-tier.gold{background:#FAED89;color:#4a3d00}
.tks-status{flex-shrink:0;display:inline-flex;align-items:center;gap:6px;min-height:28px;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.02em;white-space:nowrap}
.tks-status::before{content:'';width:8px;height:8px;border-radius:50%;background:currentColor}
.tks-status.valid{background:rgba(64,165,60,.12);color:#2b7a28}
.tks-status.scanned{background:#FCEBEB;color:#A32D2D}
.tks-body{display:grid;grid-template-columns:168px minmax(0,1fr);gap:16px;align-items:center}
.tks-qr{background:var(--inset,#F4F3F0);border-radius:20px;padding:12px;aspect-ratio:1}
.tks-qr svg{display:block;width:100%;height:auto;border-radius:8px}
.tks-side{display:grid;gap:8px;min-width:0}
.tks-num{font-size:13px;color:var(--ink-2,#686268);font-variant-numeric:tabular-nums}
.tks-codeline{font:12px/1.5 ui-monospace,SFMono-Regular,monospace;overflow-wrap:anywhere;color:var(--ink-2,#686268);user-select:all}
.tks-scan{font-size:13px;line-height:1.5;color:#A32D2D;font-variant-numeric:tabular-nums}
.tks-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
.tks-actions a{flex:1 1 140px;display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:10px 16px;border-radius:999px;font-size:14px;font-weight:600;text-decoration:none}
.tks-actions .tks-open{background:var(--ink,#0a0a0a);color:var(--surface,#fff)}
.tks-actions .tks-pdf{background:var(--surface,#fff);border:1.5px solid var(--line,rgba(10,10,10,.1));color:var(--ink,#0a0a0a)}
.tks-actions a:active{transform:scale(.98)}
.tks-note{background:var(--surface,#fff);border-radius:20px;padding:20px;font-size:15px;line-height:1.7;margin-block:20px}
.tks-note b{color:var(--ink,#0a0a0a)}
.tks-note a{display:inline-flex;align-items:center;min-height:44px;color:var(--primary,#c60073);text-underline-offset:4px}
.tks-links{display:flex;flex-wrap:wrap;gap:12px;margin-top:24px}
.tks-links a{display:flex;align-items:center;justify-content:center;min-height:48px;background:var(--surface,#fff);border:1.5px solid var(--line,rgba(10,10,10,.1));border-radius:999px;padding:12px 20px;color:var(--ink,#0a0a0a);font-weight:600;text-decoration:none}
.tks-slogan{font-size:14px;color:var(--ink-2,#686268);margin-top:32px}
.tks-stage a:focus-visible{outline:3px solid var(--primary,#c60073);outline-offset:3px}
@media(max-width:480px){.tks-body{grid-template-columns:minmax(0,1fr)}.tks-qr{max-width:240px;width:100%;justify-self:center}.tks-card{padding:16px;border-radius:22px}}
@media(prefers-reduced-motion:reduce){.tks-actions a:active{transform:none}}
@media print{.tks-stage{background:#fff}.tks-actions,.tks-links{display:none}}
`;

async function getOrder(id: string) {
  try {
    const c=await cookies();
    return await accessibleReceiptOrder(new Request('https://urbangangtour.co.ke/tickets/'+encodeURIComponent(id),{headers:{cookie:c.toString()}}),id);
  } catch {
    return null;
  }
}

async function qrFor(code:string):Promise<string>{
  try{
    return await QRCode.toString(`${SITE}/verify/ticket/${code}`,{type:'svg',errorCorrectionLevel:'M',margin:2,color:{dark:'#0a0a0a',light:'#ffffff'}});
  }catch{return ''}
}

export default async function OrderTicketsPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId: rawId } = await params;
  const id = decodeURIComponent(rawId || '');
  if (!ID_RE.test(id)) notFound();
  const o = await getOrder(id);
  if (!o) notFound();

  const paid = ticketIsActive({order_status:o.status,ticket_refund_policy:o.ticket_refund_policy});
  const paymentView=paymentPresentation(String(o.status));
  let ticketOrder=false;
  try{const items=typeof o.items==='string'?JSON.parse(o.items):o.items;ticketOrder=Array.isArray(items)&&items.some(item=>typeof item?.id==='string'&&item.id.startsWith('ticket:'));}catch{/* Unknown source data cannot prove there are no tickets. */ticketOrder=true;}
  let preparationUnavailable=false;
  let tickets: TicketRow[] = [];
  if(paid)try {
    tickets = o.status==='partially_refunded'?await ticketsForOrder(o.id):await ensureTickets(o);
    tickets=tickets.filter(ticket=>ticketIsActive({...ticket,order_status:o.status,ticket_refund_policy:o.ticket_refund_policy}));
  } catch (e) {
    preparationUnavailable=true;
    console.error('[tickets-page]', e);
  }

  const meta = tickets.length ? await getEventMeta(tickets[0].event_id, tickets[0].marketplace_event_id) : undefined;
  // Resolve names and QR codes up front — the grid below renders
  // synchronously, so nothing in the .map() can itself await.
  const eventIds = Array.from(new Set(tickets.map((t) => t.event_id)));
  const eventNames = Object.fromEntries(
    await Promise.all(
      eventIds.map(async (id) => {
        const mkt = tickets.find((t) => t.event_id === id)?.marketplace_event_id || null;
        return [id, await getEventName(id, mkt)] as const;
      })
    )
  );
  const qrs = Object.fromEntries(await Promise.all(tickets.map(async t => [t.code, await qrFor(t.code)] as const)));
  const metaLine = meta ? [meta.date, meta.time, meta.venue].filter(Boolean).join(' · ') : '';

  return (
    <div className="tks-stage"><div className="no-print"><LanguageChooser path="/documents"/></div>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="tks-wrap">
        <div className="tks-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/ugt-logo.png" alt="Urban Gang Tour" />
          <h1 className="tks-title"><MessageText catalogue={documentsMessages} message="copy.your_tickets"/></h1>
          <div className="tks-sub"><MessageText catalogue={documentsMessages} message="copy.order_2"/> <b>{id}</b>{meta ? <> &middot; {meta.date}</> : null}</div>
        </div>

        {!paid ? (
          <div className="tks-note">
            <b><MessageText catalogue={accountMessages} message={factoryIssue(paymentView.title).key}/></b>{' '}
            <MessageText catalogue={accountMessages} message={factoryIssue(paymentView.message).key}/>
            <p><a href={'/pay/success?ref='+encodeURIComponent(id)}><MessageText catalogue={accountMessages} message="copy.check_payment_again"/></a></p>
          </div>
        ) : tickets.length === 0 ? (
          <div className="tks-note">
            {ticketOrder?<MessageText catalogue={paymentMessages} message={preparationUnavailable?'tickets.unknown':'tickets.preparing'}/>:<span lang="en-KE">This order has no event tickets.</span>}
            <p><a href={`/receipt/${encodeURIComponent(id)}`}><MessageText catalogue={documentsMessages} message="copy.receipt"/></a></p>
            <p><a href={'/pay/success?ref='+encodeURIComponent(id)}><MessageText catalogue={accountMessages} message="copy.check_payment_again"/></a></p>
          </div>
        ) : (
          <ul className="tks-grid" role="list" aria-label="Tickets in this order" style={{listStyle:'none',margin:0,padding:0}}>
            {tickets.map((t) => {
              const vip = /vip/i.test(t.tier_name);
              const used = !!t.used_at;
              const scannedAt = used ? scanTimeLabel(t.used_at) : '';
              return (
                <li className={'tks-card' + (used ? ' used' : '')} key={t.code} data-ticket-status={used ? 'scanned' : 'valid'}>
                  <div className="tks-top">
                    <span className="tks-info">
                      <span className="tks-ev">{eventNames[t.event_id]}</span>
                      {metaLine ? <span className="tks-meta">{metaLine}</span> : null}
                      <span className={'tks-tier' + (vip ? ' gold' : '')}>{t.tier_name}</span>
                    </span>
                    <span className={'tks-status ' + (used ? 'scanned' : 'valid')} lang="en-KE">{used ? 'Scanned' : 'Valid'}</span>
                  </div>
                  <div className="tks-body">
                    {qrs[t.code] ? <div className="tks-qr" role="img" aria-label={`Gate QR code for ticket ${t.position} of ${t.of_count}`} dangerouslySetInnerHTML={{ __html: qrs[t.code] }} /> : null}
                    <div className="tks-side">
                      <span className="tks-num"><MessageText catalogue={documentsMessages} message="copy.ticket_2"/> {t.position} <MessageText catalogue={documentsMessages} message="copy.of"/> {t.of_count}</span>
                      <div className="tks-codeline">{t.code}</div>
                      {used ? <span className="tks-scan" lang="en-KE">{scannedAt ? `Scanned at ${scannedAt}` : 'Scanned at the gate'}</span> : null}
                      <div className="tks-actions">
                        <a className="tks-open" href={`/t/${encodeURIComponent(t.code)}`}><MessageText catalogue={documentsMessages} message="copy.open"/></a>
                        <a className="tks-pdf" href={`/api/tickets/${encodeURIComponent(t.code)}/pdf`}><MessageText catalogue={documentsMessages} message="copy.download_pdf"/></a>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {paid && tickets.length > 0 ? (
          <div className="tks-note">
            <span lang="en-KE">Each ticket admits </span><b><span lang="en-KE">one person</span></b> <span lang="en-KE">and has its own QR code - open it, screenshot it,
            or forward the link to whoever is coming with you. It gets scanned once at the gate.
          </span></div>
        ) : null}

        <div className="tks-links">
          <a href={`/receipt/${encodeURIComponent(id)}`}><MessageText catalogue={documentsMessages} message="copy.view_receipt"/></a>
          <a href="/events"><MessageText catalogue={documentsMessages} message="copy.events"/></a>
        </div>
        <div className="tks-slogan"><span lang="en-KE">From Potential to Purpose</span></div>
      </div>
    </div>
  );
}
