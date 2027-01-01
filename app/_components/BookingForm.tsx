'use client';
import {ContactForm} from '@/ui/components/ContactInterface';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {marketingMessages} from '@/ui/i18n/catalogues/marketing';
import {bookingDraftMessages} from '@/ui/i18n/catalogues/booking-draft';
import styles from './BookingForm.module.css';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {formsMessages,type CustomerIssue,factoryIssue} from '@/ui/i18n/catalogues/forms';
import {useEffect,useRef,useState} from 'react';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {bookingTypeForIntent} from '@/lib/booking-intent';
import {supportsPrivateBookingReceipt,confirmedPrivateBookingReceipt} from '@/lib/shared/booking-contract';
import {BOOKING_DRAFT_TTL,type BookingDraft,type BookingAttempt,readBookingDraft,saveBookingDraft,clearBookingDraft,readBookingAttempt,saveBookingAttempt,clearBookingAttempt,prepareBookingAttempt,firstAttemptRejected,validDraftExpiry} from '@/lib/client/booking-draft';
import {programmes} from '@/lib/programmes';

import {roles,services} from '@/lib/shared/opportunity';
const enquiryEmail='mailto:admin@urbangangtour.co.ke?subject=Urban%20Gang%20Tour%20enquiry';
const fields=[['position','Your role'],['county','County'],['audience','Target audience'],['contribution','Expected contribution'],['period','Preferred period'],['budget','Budget, if known'],['document','Restricted document link, if available']] as const;
const types=[['School Booking','School event'],['Campus Rave','Campus Rave · Campus event'],['Mega Event','Live or public event'],['Media','Hosts or brand campaign'],['Sponsorship','Sponsorship'],['Partnership','Partnership'],['Join the Crew','Join the crew']];
const emptyBooking=():BookingDraft=>({scope:'',season:'',position:'',county:'',audience:'',contribution:'',period:'',budget:'',document:'',role:'',name:'',org:'',email:'',phone:'',type:'School Booking',eventBrief:'',message:'',preferredDate:'',expectedAttendance:'',schoolContactConfirmed:false});
function bookingStorage(){try{return sessionStorage}catch{return null}}
function applyBookingIntent(f:BookingDraft){
 const q=new URLSearchParams(location.search),type=bookingTypeForIntent(q.get('type')||'');
 if(!type)return f;
 const chosen=programmes.find(p=>p[0]===q.get('programme')&&p[2]===q.get('type'));
 const role=roles.find(([key])=>key===q.get('role'))?.[1];
 return {...f,type,scope:type===f.type?f.scope:'',season:type==='School Booking'&&q.get('season')==='2027'?'2027':'',role:role||(!chosen&&type===f.type?f.role:''),eventBrief:chosen?.[5]||(q.get('type')==='commercial'?'Brand activations':q.get('type')==='hosts'?'Event hosts':!role&&type===f.type?f.eventBrief:'')};
}
export function BookingForm(){
 const t=useMessages(formsMessages);
 const m=useMessages(marketingMessages);
 const shell=useMessages(shellMessages),draftCopy=useMessages(bookingDraftMessages);
  const [form,setForm]=useState<BookingDraft>(emptyBooking);
  const [general,setGeneral]=useState(false);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState<CustomerIssue|null>(null),[id,setId]=useState(''),[statusToken,setStatusToken]=useState('');const request=useRef<BookingAttempt|null>(null),pending=useRef(false),consent=useRef<HTMLInputElement|null>(null);
  const [expires,setExpires]=useState(0),[unconfirmed,setUnconfirmed]=useState(false),[expired,setExpired]=useState(false),[storageBlocked,setStorageBlocked]=useState(false);
  const confirmation=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{if(id)confirmation.current?.focus()},[id]);
  useEffect(()=>{
   try{
    if(new URLSearchParams(location.search).get('type')==='general'){setGeneral(true);return}
    const saved=history.state?.tourBooking;
    if(saved&&typeof saved.id==='string'&&/^B-[A-Z0-9]{16,48}$/.test(saved.id)&&
       saved.path===location.pathname+location.search&&Date.now()>=saved.at&&Date.now()-saved.at<1800000){
     setId(saved.id);setStatusToken(saved.privateStatus?'private':'');setReady(true);return;
    }
   }catch{}
   const storage=bookingStorage();
   request.current=readBookingAttempt(storage);setUnconfirmed(!!request.current);
   const saved=readBookingDraft(storage,Date.now());
   setForm(applyBookingIntent({...emptyBooking(),...saved?.draft,schoolContactConfirmed:false}));
   if(saved)setExpires(saved.expires);
   setReady(true);
  },[]);
  useEffect(()=>{
   if(!expires||busy)return;
   const check=()=>{
    if(validDraftExpiry(expires,Date.now()))return;
    clearBookingDraft(bookingStorage());setExpires(0);setForm(applyBookingIntent(emptyBooking()));setError(null);setExpired(true);
    if(consent.current)consent.current.checked=false;
   };
   check();const timer=window.setTimeout(check,Math.max(0,expires-Date.now()));
   window.addEventListener('pageshow',check);document.addEventListener('visibilitychange',check);
   return()=>{window.clearTimeout(timer);window.removeEventListener('pageshow',check);document.removeEventListener('visibilitychange',check)};
  },[expires,busy]);
  function storeDraft(value:BookingDraft){
   const until=Date.now()+BOOKING_DRAFT_TTL;
   saveBookingDraft(bookingStorage(),value,until);setExpires(until);setExpired(false);
  }
  function update(field:string,value:string|boolean,brief=''){
   const next={...form,[field]:value,...(field==='type'?{eventBrief:brief,scope:'',role:'',season:'',schoolContactConfirmed:false}:{})};
   setForm(next);storeDraft(next);
  }
  function clearDraft(){
   if(pending.current)return;
   clearBookingDraft(bookingStorage());setForm(applyBookingIntent(emptyBooking()));setExpires(0);setExpired(false);setError(null);
   if(consent.current)consent.current.checked=false;
   // An unconfirmed submission can still exist on the server. Clearing PII is not permission for another request.
  }
  const partner=form.type==='Partnership';
  const options=programmes.filter(p=>bookingTypeForIntent(p[2])===form.type);
  const {scope,season,position,county,audience,contribution,period,budget,document:link,role,...booking}=form;
  const referral=partner&&role===roles.find(([key])=>key==='referral')?.[1];
  const production=!referral&&['Mega Event','Campus Rave','Media','Partnership'].includes(form.type);
  const selected=services.filter(value=>scope.split('|').includes(value));
  const hint=roles.find(([,label])=>label===role)?.[2];
  const brief=[partner?role:'',referral?'':form.eventBrief,season,production&&selected.length?'Services — '+selected.join(', '):'',
    ...(partner&&!referral?fields.map(([key,label])=>form[key]?.trim()?label+' — '+form[key].trim():''):[])].filter(Boolean).join(' | ');
  function startAnother(){
   try{history.replaceState({...history.state,tourBooking:null},'')}catch{}
   clearBookingDraft(bookingStorage());clearBookingAttempt(bookingStorage());location.reload();
  }
  async function submit(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault();
   if(pending.current||id||brief.length>1000)return;
   if(expires&&!validDraftExpiry(expires,Date.now())){clearDraft();setExpired(true);return}
   const privacyAccepted=new FormData(e.currentTarget).has('privacyAccepted');
   if(!privacyAccepted||(school&&!form.schoolContactConfirmed))return;
   const payload={...booking,privacyAccepted,phone:referral?'':form.phone,eventBrief:brief,preferredDate:!referral&&form.preferredDate||undefined,expectedAttendance:!referral&&form.expectedAttendance?Number(form.expectedAttendance):undefined};
   pending.current=true;setBusy(true);setError(null);
   try{
    // Fail closed before sending personal details to a retained older backend.
     const capability=await fetchWithTimeout('/api/bookings/capabilities',{cache:'no-store'});
     if(!supportsPrivateBookingReceipt(capability.status,await capability.json().catch(()=>null))){
      setError({key:'copy.we_could_not_save_your_request_your_details_are_kept_please'});return;
     }
     const hadAttempt=!!request.current;
    const attempt=await prepareBookingAttempt(request.current,JSON.stringify(payload));
    if(!attempt){setError({key:'copy.a_request_with_this_saved_reference_has_different_details_contact_us'});return}
    if(!saveBookingAttempt(bookingStorage(),attempt)){setStorageBlocked(true);return;}
    setStorageBlocked(false);request.current=attempt;setUnconfirmed(true);storeDraft(form);
    const r=await fetchWithTimeout('/api/bookings',{
     method:'POST',headers:{'Content-Type':'application/json','X-Booking-Receipt':'private'},
     body:JSON.stringify({...payload,requestId:attempt.requestId})
    });
    const d=await r.json();
    if(r.status===200&&d.ok===true&&d.id==='B-'+attempt.requestId.replaceAll('-','').toUpperCase()){
     setId(d.id);setStatusToken(confirmedPrivateBookingReceipt(d)?'private':'');
     // History belongs to this entry. Never persist a token or the submitted brief here.
     try{history.replaceState({...history.state,tourBooking:{id:d.id,privateStatus:d.privateStatus===true,at:Date.now(),path:location.pathname+location.search}},'')}catch{}
     clearBookingDraft(bookingStorage());clearBookingAttempt(bookingStorage());request.current=null;setUnconfirmed(false);setExpires(0);setForm(emptyBooking());
    }else{
     if(!hadAttempt&&firstAttemptRejected(r.status,d.error)){request.current=null;clearBookingAttempt(bookingStorage());setUnconfirmed(false)}
     setError(d.error==='request_details_changed'?{key:'copy.a_request_with_this_saved_reference_has_different_details_contact_us'}:{key:'copy.we_could_not_save_your_request_your_details_are_kept_please'});
    }
   }catch{setError({key:'copy.connection_interrupted_your_details_are_kept_retry_to_send_the_same'})}
   finally{setBusy(false);pending.current=false}
  }
  const campus = form.type==='Campus Rave';
  const brand = form.type==='Media' && form.eventBrief==='Brand activations';
  const school = form.type==='School Booking';
  const example = brand
    ? {programme:'Introduce the product, bring performers on stage and capture the launch on film.',title:'Tecno Spark 10 at the University of Nairobi',slug:'tecno-uon'}
    : school
    ? {programme:'The hosts welcome the school, introduce the student talent showcase and close with a group finale. Agree permissions and safeguarding with the school first.',title:'Loreto Kiambu Girls',slug:'school-loreto'}
    : {programme:'The hosts open the show, introduce the artists and hand over to the DJ between sets.',title:'Campus Rave 2 at TIBS',slug:'tibs-campus'};
  if(general)return <section className={`booking2 wrap ${styles.booking}`}>
   <div className="booking2-pitch"><h1>{shell('nav.contact')}</h1>
    <address className={'tour-direct-contact '+styles.channels}>
     <a href="tel:+254799886247">+254 799 886 247</a>
     <a href="mailto:admin@urbangangtour.co.ke">{shell('contact.email')}</a>
    </address>
   </div><ContactForm id="direct-enquiry"/>
  </section>;
  return <section data-booking-release={process.env.NEXT_PUBLIC_UGT_BOOKING_RENDERER_RELEASE} className={`booking2 wrap ${styles.booking}`}><div className="booking2-pitch"><h1>{shell('nav.contact')}</h1>
  <address className={'tour-direct-contact '+styles.channels} aria-label={shell('contact.label')}>
    <a href="tel:+254799886247">+254 799 886 247</a>
    <a href="https://wa.me/254799886247">WhatsApp</a>
    <a href="mailto:admin@urbangangtour.co.ke">{shell('contact.email')}</a>
  </address>
  {!id&&!partner&&<details open className={styles.process}><summary>{t('copy.booking_enquiry')}</summary><nav className={styles.offers} aria-label={t('copy.booking_enquiry')}>
    <a href="#booking-enquiry" onClick={()=>update('type',campus?'Campus Rave':'School Booking')}><strong>{m('tour.book')}</strong><span>{m('experience.school.text')}</span></a>
    <a href="#booking-enquiry" onClick={()=>update('type','Media','Event hosts')}><strong>{m('tour.hosts')}</strong><span>Eugine Micah &amp; Lucy Ogunde</span></a>
    <a href="#booking-enquiry" onClick={()=>update('type','Mega Event','Event production')}><strong>Event production</strong><span>Full coordination, talent or coverage</span></a>
    <a href="/partnerships"><strong>Sponsors and agencies</strong><span>Plan a campaign or introduce a school</span></a>
    <a href="#booking-enquiry" onClick={()=>update('type','Media','Brand activations')}><strong>{m('tour.brands')}</strong><span>{m('experience.campaigns.text')}</span></a>
  </nav></details>}
  {partner?<p>We’ll review your proposal and contact you to discuss scope, responsibilities and next steps. Please leave out student names, health information and private meeting details.</p>:<details className={styles.process}>
    <summary>{m('tour.sample')}</summary>
    <p lang="en-KE">{example.programme}</p>
    <a href={'/gallery/'+example.slug}>{m('tour.recap')} · {example.title} →</a>
  </details>}
  <details className={styles.process}>
    <summary>{shell('contact.formTitle')}</summary>
    <ContactForm id="direct-enquiry"/>
  </details>
  <details className={styles.process}><summary>{t('copy.get_a_quote')}</summary><ol className="booking-steps"><li><strong>{t("copy.send_your_details")}</strong><span>{t("copy.audience_venue_and_preferred_date")}</span></li><li><strong>{t("copy.get_a_quote")}</strong><span>{t("copy.we_confirm_availability_services_and_costs")}</span></li><li><strong>{t("copy.confirm_the_booking")}</strong><span>{t("copy.agree_the_scope_and_payment_before_the_date_is_reserved")}</span></li></ol><a className="text-link" href="/our-work">{t("copy.view_past_work")}</a></details></div>
  <div id="booking-enquiry" tabIndex={-1}>{id?<div ref={confirmation} tabIndex={-1} className="modern-card booking-confirmation" role="status"><p className="eyebrow">{t("copy.request_received")}</p><h2>{t("copy.let_s_plan_the_next_step")}</h2><p>{t("copy.your_reference")} <strong>{id}</strong></p><p>{t("copy.the_team_will_contact_you_using_the_details_you_provided_your")}</p>{statusToken&&<a className="button" href={"/book/status?ref="+encodeURIComponent(id)}>{t("copy.check_your_enquiry_progress")}</a>}<button type="button" className="text-link" onClick={startAnother}>{t("copy.new_enquiry")}</button><a className="text-link" href="/">{t("copy.back_to_the_tour")}</a></div>:<form method="post" inert={!ready||busy} className="modern-form booking2-form" onSubmit={submit} aria-busy={busy}><h2>{partner&&role?role:season?'2027 school enquiry':t("copy.what_are_you_planning")}</h2><p className="modern-muted">{t("copy.no_payment_is_needed_to_send_an_enquiry")} For urgent requests, <a href={enquiryEmail} style={{textDecoration:'underline'}}>email the team directly</a>. A reference number confirms we’ve received your form.</p><label>{t("copy.event_type")}<select value={form.type} onChange={e=>update('type',e.target.value)}>{types.map(([value,label])=><option key={value} value={value}>{t(factoryIssue(label).key)}</option>)}</select></label>
    {!referral&&form.type!=='Media'&&options.length>0&&<label>Programme<select name="programme" value={form.eventBrief} onChange={e=>update('eventBrief',e.target.value)}>
      <option value="">Help me choose</option>{options.map(p=><option key={p[0]}>{p[5]}</option>)}
    </select></label>}
    {partner&&<>
      <label>Partnership type<select name="role" value={form.role} onChange={e=>update('role',e.target.value)}>
        <option value="">To discuss</option>{roles.map(([key,label])=><option key={key}>{label}</option>)}
      </select></label>
      {!referral&&<details className="booking-extras" open={fields.some(([key])=>Boolean(form[key]))||undefined}><summary>Programme details and supporting documents</summary>
        {fields.map(([key,label])=><label key={key}>{label}<input name={key} value={form[key]} type={key==='document'?'url':'text'} maxLength={key==='document'?280:64} pattern={key==='document'?'https://.+':undefined} onChange={e=>update(key,e.target.value)}/></label>)}
        <p>Use a restricted HTTPS link. Leave sensitive documents out until the team confirms access.</p>
      </details>}
    </>}
    {form.type==='Media'&&<label>{m('tour.service')}<select value={form.eventBrief} onChange={e=>update('eventBrief',e.target.value)}>
      <option value="">{t(factoryIssue('Hosts or brand campaign').key)}</option>
      <option value="Event hosts">{m('tour.hosts')}</option>
      <option value="Brand activations">{m('tour.brands')}</option>
    </select></label>}
    {referral&&<p>Use your own contact details. Leave out student names and other people’s phone numbers. An introduction does not commit the school to a booking.</p>}
    {production&&<details className="booking-extras"><summary>Services needed {selected.length?'('+selected.length+')':'(optional)'}</summary>
      {services.map(service=><label key={service} className="checkbox">
        <input type="checkbox" checked={selected.includes(service)} onChange={e=>update('scope',(e.target.checked?[...selected,service]:selected.filter(value=>value!==service)).join('|'))}/>
        <span>{service}</span>
      </label>)}
    </details>}
    {brief.length>1000&&<p role="alert">Shorten the optional details by {brief.length-1000} characters before sending.</p>}
    <label>{t("copy.your_name")}<input name="name" required minLength={2} maxLength={100} autoComplete="name" value={form.name} onChange={e=>update('name',e.target.value)}/></label><label>{referral?'School you want to introduce':partner?'Organisation':form.type==='School Booking'?t("copy.school_or_institution"):t("copy.organization_optional")}<input name="org" required={partner||form.type==='School Booking'} maxLength={100} autoComplete="organization" value={form.org} onChange={e=>update('org',e.target.value)}/></label><label>{t("copy.email")}<input name="email" required type="email" maxLength={254} autoComplete="email" value={form.email} onChange={e=>update('email',e.target.value)}/></label><label>{referral?"How can you introduce us?":partner?"What would you like to achieve?":t("copy.tell_us_about_your_event")}<textarea name="message" required minLength={10} maxLength={3000} rows={3} placeholder={partner?hint||"Describe the community need and your idea":t("copy.event_type_audience_venue_and_preferred_date")} value={form.message} onChange={e=>update('message',e.target.value)}/></label>
    {!referral&&<details className="booking-extras"><summary>{t("copy.add_a_phone_number_date_or_audience_size")} <small>{t("copy.optional")}</small></summary><div><label>{t("copy.phone_optional")}<input name="phone" type="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={e=>update('phone',e.target.value)}/></label><label>{t("copy.preferred_date_optional")}<input name="preferredDate" type="date" value={form.preferredDate} onChange={e=>update('preferredDate',e.target.value)}/></label><label>{t("copy.expected_audience_optional")}<input name="expectedAttendance" type="number" min={1} max={500000} value={form.expectedAttendance} onChange={e=>update('expectedAttendance',e.target.value)}/></label></div></details>}
    {form.type==='School Booking'&&<p>Include your county, preferred term, approximate attendance and learning goal. Leave out student names, contact details, photos and health information.</p>}{form.type==='School Booking'&&<label className="checkbox"><input required type="checkbox" checked={form.schoolContactConfirmed} onChange={e=>update('schoolContactConfirmed',e.target.checked)}/><span>{t("copy.i_am_an_adult_authorized_to_arrange_this_school_event")}</span></label>}<label className="checkbox"><input ref={consent} required type="checkbox" name="privacyAccepted"/><span>{t("copy.i_agree_to_the")} <a href="/privacy-policy">{t("copy.privacy_policy")}</a> {t("copy.for_handling_this_enquiry")}</span></label><p className="modern-muted">{draftCopy('retention')}</p>{expired&&<p role="status">{draftCopy('expired')}</p>}{unconfirmed&&<p role="status">{draftCopy('uncertain')}</p>}{storageBlocked&&<p role="alert">{draftCopy('storageBlocked')} <a href={enquiryEmail}>Email admin@urbangangtour.co.ke</a></p>}{!!expires&&!busy&&<button type="button" className="text-link" onClick={clearDraft}>{shell("contact.clearDraft")}</button>}{error&&<div className="modern-alert" role="alert">{error?t(error.key,error.values):null} <a href={enquiryEmail}>Email admin@urbangangtour.co.ke</a></div>}<button type="submit" className="button" disabled={!ready||busy||brief.length>1000}>{busy?t("copy.sending_your_brief"):partner?(referral?'Offer an introduction':'Send brief'):t("copy.request_my_event_quote")}</button><p className="modern-muted">{t("copy.we_ll_discuss_availability_and_costs_with_you_sending_this_form")}</p></form>}</div></section>;
}
