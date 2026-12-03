/**
 * Advertising enquiries reuse the existing public contact endpoint
 * (POST /api/contact: same-origin, rate-limited 5 per 10 minutes per device,
 * schema-validated, unknown fields rejected, idempotent by requestId). This
 * module turns the /advertise form into exactly that endpoint's body.
 */

export const PROMOTION_KINDS=['An event','A music release','A brand or product','Something else'] as const;
export const PLACEMENT_CHOICES=['Sponsored tile','In-story placement','Site announcement','Not sure yet'] as const;

export type AdvertisingDraft={
  name:string;
  email:string;
  organisation:string;
  promoting:string;
  placements:string[];
  timing:string;
  message:string;
};
export const EMPTY_ADVERTISING_DRAFT:AdvertisingDraft={name:'',email:'',organisation:'',promoting:PROMOTION_KINDS[0],placements:[],timing:'',message:''};

export const ADVERTISING_LIMITS={name:100,email:254,organisation:100,timing:100,message:2400} as const;

/** The /api/contact body: only the fields that endpoint accepts. */
export type ContactBody={name:string;email:string;subject:string;message:string;requestId:string;privacyAccepted:true;website:string};

const clean=(value:unknown,max:number)=>typeof value==='string'?value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').trim().slice(0,max):'';
const oneLine=(value:unknown,max:number)=>clean(value,max).replace(/\s+/g,' ');

export function advertisingEnquiryBody(draft:AdvertisingDraft,requestId:string,website=''):ContactBody{
  const organisation=oneLine(draft.organisation,ADVERTISING_LIMITS.organisation);
  const promoting=(PROMOTION_KINDS as readonly string[]).includes(draft.promoting)?draft.promoting:PROMOTION_KINDS[3];
  const placements=(Array.isArray(draft.placements)?draft.placements:[]).filter(choice=>(PLACEMENT_CHOICES as readonly string[]).includes(choice));
  const timing=oneLine(draft.timing,ADVERTISING_LIMITS.timing);
  const lines=[
    'Advertising enquiry from urbangangtour.co.ke/advertise',
    'Organisation or brand: '+organisation,
    'Promoting: '+promoting,
    'Placements of interest: '+(placements.length?placements.join(', '):'Not stated'),
    'Timing: '+(timing||'Not stated'),
    '',
    clean(draft.message,ADVERTISING_LIMITS.message),
  ];
  return {
    name:oneLine(draft.name,ADVERTISING_LIMITS.name),
    email:clean(draft.email,ADVERTISING_LIMITS.email),
    subject:('Advertising enquiry: '+organisation).slice(0,150),
    message:lines.join('\n').slice(0,3000),
    requestId,
    privacyAccepted:true,
    website,
  };
}

/** Reader copy for each /api/contact error code; anything else is a generic retry. */
export function advertisingError(code:unknown):string{
  switch(code){
    case 'too_many_requests':return 'Too many messages from this device. Please wait ten minutes and try again.';
    case 'invalid_email':return 'Check the email address.';
    case 'invalid_name':return 'Enter your name (at least 2 characters).';
    case 'invalid_subject':return 'Enter your organisation or brand (at least 2 characters).';
    case 'invalid_message':return 'Tell us a little more about the campaign (at least 10 characters).';
    case 'privacy_confirmation_required':return 'Confirm that you have read the privacy policy.';
    case 'request_details_changed':return 'This enquiry changed after it was sent. Send it again as a new enquiry.';
    case 'network':return 'We could not reach the server. Check your connection and try again.';
    default:return 'We could not confirm your enquiry was received. Please try again.';
  }
}
