// Public version signal, not an authorization or a customer record.
// The current renderer must not submit to an older backend that cannot
// acknowledge private receipt cookies.
export const PRIVATE_BOOKING_CONTRACT='booking-privacy-v2';
export function supportsPrivateBookingReceipt(status:number,value:unknown):boolean{
 if(status!==200||!value||typeof value!=='object'||Array.isArray(value))return false;
 const data=value as Record<string,unknown>;
 return data.ok===true&&data.contract===PRIVATE_BOOKING_CONTRACT&&data.privateReceipt===true;
}
export function confirmedPrivateBookingReceipt(value:unknown):boolean{
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&(value as Record<string,unknown>).privateStatus===true;
}
export function isBookingRequestUuid(value:unknown):value is string{
 return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
