import {DocumentLabel,DocumentStatus} from '@/app/_components/PrintDocumentButton';
import LanguageChooser from '@/app/_components/LanguageChooser';
import {MessageText} from '@/ui/i18n/MessageText';
import {documentsMessages} from '@/ui/i18n/catalogues/documents';
import {notFound} from 'next/navigation';
import {ticketIsActive,alreadyScannedMessage,scanTimeLabel} from '@/lib/server/ticket-entitlement';
import {codeAuthentic,getTicket,getEventName,getEventMeta} from '@/lib/server/tickets';
export const dynamic='force-dynamic';
export const metadata={title:'Ticket verification | Urban Gang Tour',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{code:string}>}){
 const {code}=await params;if(!codeAuthentic(code))notFound();const ticket=await getTicket(code);if(!ticket)notFound();
 const [event,meta]=await Promise.all([getEventName(ticket.event_id,ticket.marketplace_event_id),getEventMeta(ticket.event_id,ticket.marketplace_event_id)]),paid=ticketIsActive(ticket);
 const status=!paid?'Not valid for admission':ticket.used_at?alreadyScannedMessage(ticket.used_at):'Issued · Not yet checked in';
 return <section className="document-stage"><div className="no-print"><LanguageChooser path="/documents"/></div><article className="document-card"><a className="document-brand" href="/"><img src="/assets/ugt-logo.png" alt="Urban Gang Tour" width={72}/><span><MessageText catalogue={documentsMessages} message="copy.ticket_verification"/></span></a><p className={`document-status ${paid&&!ticket.used_at?'valid':'void'}`} role="status">{<DocumentLabel label={status}/>}</p><h1>{event}</h1><dl className="document-details">{[['Ticket tier',ticket.tier_name],['Date and venue',`${meta?.date||'To be confirmed'} · ${meta?.venue||'To be confirmed'}`],['Ticket identifier',ticket.code],['Gate status',ticket.used_at?'Scanned '+scanTimeLabel(ticket.used_at):<MessageText catalogue={documentsMessages} message="copy.not_checked_in"/>]].map(([k,v])=><div key={String(k)}><dt><DocumentLabel label={k}/></dt><dd lang="en-KE">{v}</dd></div>)}</dl><p><MessageText catalogue={documentsMessages} message="copy.viewing_this_page_does_not_admit_anyone_authorized_gate_staff_must"/></p><p className="document-note"><span lang="en-KE">Contact details are private. This check does not show email addresses, phone numbers or the customer’s account.</span></p><a className="button" href="/privacy-policy"><MessageText catalogue={documentsMessages} message="copy.privacy_policy_2"/></a></article></section>
}
