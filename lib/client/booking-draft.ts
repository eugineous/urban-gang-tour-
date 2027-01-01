/** Session-only draft and retry identity for a public booking request.
 * The draft never stores consent. The retry record has no raw contact details.
 * A lost response is not evidence that the request wasn't received.
 */
export const BOOKING_DRAFT_TTL=30*60*1000;
export const BOOKING_DRAFT_KEY='ugt-booking-draft-v2';
export const BOOKING_ATTEMPT_KEY='ugt-booking-attempt-v2';
export const LEGACY_DRAFT_KEY='ugt-booking-draft';
export const LEGACY_REQUEST_KEY='ugt-booking-request-id';
type StorageAccess=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export type BookingAttempt={requestId:string;fingerprint:string|null};
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
const validHash=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export const bookingDraftFields={
 scope:500,season:4,position:64,county:64,audience:64,contribution:64,period:64,budget:64,document:280,role:150,
 name:100,org:100,email:254,phone:20,type:40,eventBrief:1000,message:3000,preferredDate:10,expectedAttendance:6,
} as const;
type DraftField=keyof typeof bookingDraftFields;
export type BookingDraft=Record<DraftField,string>&{schoolContactConfirmed:boolean};
function read(storage:StorageAccess|null,key:string){try{return storage?.getItem(key)??null}catch{return null}}
function remove(storage:StorageAccess|null,key:string){try{storage?.removeItem(key)}catch{}}
function write(storage:StorageAccess|null,key:string,value:unknown){try{storage?.setItem(key,JSON.stringify(value))}catch{}}
function parsed(value:string|null):unknown{try{return value?JSON.parse(value):null}catch{return null}}
function object(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)}
export function validDraftExpiry(expires:unknown,now:number):expires is number{
 return typeof expires==='number'&&Number.isSafeInteger(expires)&&expires>now&&expires-now<=BOOKING_DRAFT_TTL;
}
export function readBookingDraft(storage:StorageAccess|null,now:number){
 const saved=parsed(read(storage,BOOKING_DRAFT_KEY));
 if(!object(saved)||!validDraftExpiry(saved.expires,now)||!object(saved.draft)){remove(storage,BOOKING_DRAFT_KEY);return null}
 const draft={} as Partial<BookingDraft>;
 for(const key of Object.keys(bookingDraftFields) as DraftField[]){
  const value=saved.draft[key];if(typeof value==='string'&&value.length<=bookingDraftFields[key])draft[key]=value;
 }
 return {draft,expires:saved.expires};
}
export function saveBookingDraft(storage:StorageAccess|null,draft:BookingDraft,expires:number){
 const safe={} as Partial<BookingDraft>;
 for(const key of Object.keys(bookingDraftFields) as DraftField[])safe[key]=draft[key].slice(0,bookingDraftFields[key]);
 write(storage,BOOKING_DRAFT_KEY,{draft:safe,expires});
}
export function clearBookingDraft(storage:StorageAccess|null){remove(storage,BOOKING_DRAFT_KEY);remove(storage,LEGACY_DRAFT_KEY)}
export function readBookingAttempt(storage:StorageAccess|null):BookingAttempt|null{
 const saved=parsed(read(storage,BOOKING_ATTEMPT_KEY));
 const old=read(storage,LEGACY_REQUEST_KEY);
 // Old drafts lacked a TTL and did not bind the ID to exact submitted data.
 // Never resurrect the raw draft or implicitly start a second booking.
 remove(storage,LEGACY_DRAFT_KEY);
 if(object(saved)&&validId(saved.requestId)&&(validHash(saved.fingerprint)||saved.fingerprint===null)){remove(storage,LEGACY_REQUEST_KEY);return {requestId:saved.requestId,fingerprint:saved.fingerprint};}
 if(validId(old)){const attempt={requestId:old,fingerprint:null};if(saveBookingAttempt(storage,attempt))remove(storage,LEGACY_REQUEST_KEY);return attempt}
 if(saved!==null)remove(storage,BOOKING_ATTEMPT_KEY);
 return null;
}
export function saveBookingAttempt(storage:StorageAccess|null,attempt:BookingAttempt){
 if(!storage)return false;try{const encoded=JSON.stringify(attempt);storage.setItem(BOOKING_ATTEMPT_KEY,encoded);return storage.getItem(BOOKING_ATTEMPT_KEY)===encoded}catch{return false}
}
export function clearBookingAttempt(storage:StorageAccess|null){remove(storage,BOOKING_ATTEMPT_KEY);remove(storage,LEGACY_REQUEST_KEY)}
/** Hash exact wire body plus its random id. No raw second data copy in storage. */
export async function fingerprintBooking(requestId:string,payload:string,cryptoApi:Crypto=crypto){
 const hash=await cryptoApi.subtle.digest('SHA-256',new TextEncoder().encode(requestId+'\\n'+payload));
 return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function prepareBookingAttempt(existing:BookingAttempt|null,payload:string,cryptoApi:Crypto=crypto):Promise<BookingAttempt|null>{
 const requestId=existing?.requestId??cryptoApi.randomUUID();
 const fingerprint=await fingerprintBooking(requestId,payload,cryptoApi);
 if(existing&&existing.fingerprint!==fingerprint)return null;
 return {requestId,fingerprint};
}
/** Only a definite first-response rejection, known to occur before any write,
 * may release the ID. A retry cannot use a 400/429 as evidence its first request failed.
 */
export function firstAttemptRejected(status:number,error:unknown){
 return (status===400&&typeof error==='string'&&/^(invalid_|unexpected_field:|school_org_required$|school_request_details_required$|school_contact_confirmation_required$|privacy_confirmation_required$)/.test(error))||
  status===403&&error==='bad_origin'||status===429&&error==='too_many_requests';
}
