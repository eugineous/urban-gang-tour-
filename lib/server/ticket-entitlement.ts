/** Historical unallocated partial refunds stay blocked until reviewed. */
export function ticketIsActive(ticket:{voided_at?:unknown;order_status:string;ticket_refund_policy?:unknown;ticket_fulfillment_status?:unknown}){
 return !ticket.voided_at&&ticket.ticket_fulfillment_status!=='refund_review'&&(['paid','fulfilled'].includes(ticket.order_status)||(ticket.order_status==='partially_refunded'&&ticket.ticket_refund_policy==='allocated'));
}

/** Gate time in Nairobi, e.g. '19:42 EAT, 16 Dec 2026'. Empty for a missing or invalid timestamp. */
export function scanTimeLabel(usedAt:unknown):string{
 const date=usedAt instanceof Date?usedAt:new Date(String(usedAt??''));
 if(usedAt==null||Number.isNaN(date.getTime()))return '';
 const time=date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Africa/Nairobi'});
 const day=date.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Nairobi'});
 return `${time} EAT, ${day}`;
}

/** Repeat-scan wording shared by /verify and the gate API. */
export function alreadyScannedMessage(usedAt:unknown):string{
 const at=scanTimeLabel(usedAt);
 return at?`Already scanned at ${at}`:'Already scanned';
}
