'use client';
import {marketingMessages} from '@/ui/i18n/catalogues/marketing';
import styles from './BookingForm.module.css';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {formsMessages,type CustomerIssue,factoryIssue} from '@/ui/i18n/catalogues/forms';
import {useEffect,useRef,useState} from 'react';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {bookingTypeForIntent} from '@/lib/booking-intent';
import {programmes} from '@/lib/programmes';

const roles=[['institution','Institutional partner'],['sponsor','Sponsor'],['technical','Technical partner'],['brand','Brand activation'],['media','Media partner']];
const fields=[['position','Your role'],['county','County'],['audience','Target audience'],['contribution','Expected contribution'],['period','Preferred period'],['budget','Budget, if known'],['document','Restricted document link, if available']] as const;
const types=[['School Booking','School event'],['Campus Rave','Campus Rave · Campus event'],['Mega Event','Live or public event'],['Media','Hosts or brand campaign'],['Sponsorship','Sponsorship'],['Partnership','Partnership'],['Join the Crew','Join the crew']];
export function BookingForm(){
 const t=useMessages(formsMessages);
 const m=useMessages(marketingMessages);
  const [form,setForm]=useState({position:'',county:'',audience:'',contribution:'',period:'',budget:'',document:'',role:'',name:'',org:'',email:'',phone:'',type:'School Booking',eventBrief:'',message:'',preferredDate:'',expectedAttendance:'',schoolContactConfirmed:false});
  const [busy,setBusy]=useState(false),[error,setError]=useState<CustomerIssue|null>(null),[id,setId]=useState(''),[statusToken,setStatusToken]=useState('');const request=useRef(''),pending=useRef(false);
  useEffect(()=>{try{request.current=sessionStorage.getItem('ugt-booking-request-id')||'';const draft=JSON.parse(sessionStorage.getItem('ugt-booking-draft')||'null');if(draft&&typeof draft==='object')setForm(f=>({...f,...Object.fromEntries(Object.entries(draft).filter(([k,v])=>Object.hasOwn(f,k)&&typeof v===typeof f[k as keyof typeof f]))}));}catch{}const q=new URLSearchParams(location.search),type=bookingTypeForIntent(q.get('type')||'');if(type)setForm(f=>{
    const chosen=programmes.find(p=>p[0]===q.get('programme')&&p[2]===q.get('type'));
    const role=roles.find(([key])=>key===q.get('role'))?.[1];
    return {...f,type,role:role||(!chosen&&type===f.type?f.role:''),eventBrief:chosen?.[5]||(q.get('type')==='commercial'?'Brand activations':q.get('type')==='hosts'?'Event hosts':!role&&type===f.type?f.eventBrief:'')};
  });},[]);
  function update(field:string,value:string|boolean,brief=''){setForm(f=>{const next={...f,[field]:value,...(field==='type'?{eventBrief:brief}:{})};try{sessionStorage.setItem('ugt-booking-draft',JSON.stringify(next))}catch{}return next})}
  const partner=form.type==='Partnership';
  const options=programmes.filter(p=>bookingTypeForIntent(p[2])===form.type);
  const {position,county,audience,contribution,period,budget,document:link,role,...booking}=form;
  const brief=partner?[form.eventBrief,role,...fields.map(([key,label])=>form[key]?.trim()?label+' — '+form[key].trim():'')].filter(Boolean).join(' | '):form.eventBrief;
  async function submit(e:React.FormEvent){e.preventDefault();if(pending.current)return;pending.current=true;setBusy(true);setError(null);if(!request.current)request.current=crypto.randomUUID();try{sessionStorage.setItem('ugt-booking-request-id',request.current);}catch{}try{const r=await fetchWithTimeout('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...booking,eventBrief:brief,preferredDate:form.preferredDate||undefined,expectedAttendance:form.expectedAttendance?Number(form.expectedAttendance):undefined,requestId:request.current})});const d=await r.json();if(r.ok&&d.ok&&d.id){setId(d.id);setStatusToken(d.statusToken||'');try{sessionStorage.removeItem('ugt-booking-draft');sessionStorage.removeItem('ugt-booking-request-id')}catch{}}else setError(d.error==='request_details_changed'?{"key":"copy.a_request_with_this_saved_reference_has_different_details_contact_us"}:{"key":"copy.we_could_not_save_your_request_your_details_are_kept_please"})}catch{setError({"key":"copy.connection_interrupted_your_details_are_kept_retry_to_send_the_same"})}finally{setBusy(false);pending.current=false}}
  const campus = form.type==='Campus Rave';
  const brand = form.type==='Media' && form.eventBrief==='Brand activations';
  const school = form.type==='School Booking';
  const example = brand
    ? {programme:'Introduce the product, bring performers on stage and capture the launch on film.',title:'Tecno Spark 10 at the University of Nairobi',slug:'tecno-uon'}
    : school
    ? {programme:'The hosts welcome the school, introduce the student talent showcase and close with a group finale. Agree permissions and safeguarding with the school first.',title:'Loreto Kiambu Girls',slug:'school-loreto'}
    : {programme:'The hosts open the show, introduce the artists and hand over to the DJ between sets.',title:'Campus Rave 2 at TIBS',slug:'tibs-campus'};
  return <section className={`booking2 wrap ${styles.booking}`}><div className="booking2-pitch"><p className="eyebrow">{t("copy.booking_enquiry")}</p><h1>{t("copy.book_urban")}<br/>{t("copy.gang_tour")}</h1>{!id&&!partner&&<nav className={styles.offers} aria-label={t('copy.booking_enquiry')}>
    <a href="#booking-enquiry" onClick={()=>update('type',campus?'Campus Rave':'School Booking')}><strong>{m('tour.book')}</strong><span>{m('experience.school.text')}</span></a>
    <a href="#booking-enquiry" onClick={()=>update('type','Media','Event hosts')}><strong>{m('tour.hosts')}</strong><span>Eugine Micah &amp; Lucy Ogunde</span></a>
    <a href="#booking-enquiry" onClick={()=>update('type','Media','Brand activations')}><strong>{m('tour.brands')}</strong><span>{m('experience.campaigns.text')}</span></a>
  </nav>}
  {partner?<p>We’ll review your proposal and contact you to discuss scope, responsibilities and next steps. Please leave out student names, health information and private meeting details.</p>:<div className={styles.example}>
    <h2>{m('tour.sample')}</h2>
    <p lang="en-KE">{example.programme}</p>
    <a href={'/gallery/'+example.slug}>{m('tour.recap')} · {example.title} →</a>
  </div>}
  <details className={styles.process}><summary>{t('copy.get_a_quote')}</summary><ol className="booking-steps"><li><strong>{t("copy.send_your_details")}</strong><span>{t("copy.audience_venue_and_preferred_date")}</span></li><li><strong>{t("copy.get_a_quote")}</strong><span>{t("copy.we_confirm_availability_services_and_costs")}</span></li><li><strong>{t("copy.confirm_the_booking")}</strong><span>{t("copy.agree_the_scope_and_payment_before_the_date_is_reserved")}</span></li></ol><a className="text-link" href="/portfolio">{t("copy.view_past_work")}</a></details><div className="booking-direct"><p>{t("copy.prefer_a_quick_conversation")}</p><a href="https://wa.me/254799886247?text=Hello%20Urban%20Gang%20Tour%2C%20I%20would%20like%20to%20plan%20an%20event." target="_blank" rel="noopener noreferrer"><img src="/design-assets/social/whatsapp.svg" width="20" height="20" alt=""/>{t("copy.chat_on_whatsapp")}</a></div></div>
  <div id="booking-enquiry" tabIndex={-1}>{id?<div className="modern-card booking-confirmation" role="status"><p className="eyebrow">{t("copy.request_received")}</p><h2>{t("copy.let_s_plan_the_next_step")}</h2><p>{t("copy.your_reference")} <strong>{id}</strong></p><p>{t("copy.the_team_will_contact_you_using_the_details_you_provided_your")}</p>{statusToken&&<a className="button" href={"/book/status?token="+encodeURIComponent(statusToken)}>{t("copy.check_your_enquiry_progress")}</a>}<a className="button" href="/portfolio">{t("copy.explore_our_work")}</a><a className="text-link" href="/">{t("copy.back_to_the_tour")}</a></div>:<form className="modern-form booking2-form" onSubmit={submit} aria-busy={busy}><h2>{t("copy.what_are_you_planning")}</h2><p className="modern-muted">{t("copy.no_payment_is_needed_to_send_an_enquiry")}</p><label>{t("copy.event_type")}<select value={form.type} onChange={e=>update('type',e.target.value)}>{types.map(([value,label])=><option key={value} value={value}>{t(factoryIssue(label).key)}</option>)}</select></label>
    {form.type!=='Media'&&options.length>0&&<label>Programme<select name="programme" value={form.eventBrief} onChange={e=>update('eventBrief',e.target.value)}>
      <option value="">Help me choose</option>{options.map(p=><option key={p[0]}>{p[5]}</option>)}
    </select></label>}
    {partner&&<>
      <label>Partnership type<select name="role" value={form.role} onChange={e=>update('role',e.target.value)}>
        <option value="">To discuss</option>{roles.map(([key,label])=><option key={key}>{label}</option>)}
      </select></label>
      <details className="booking-extras" open={fields.some(([key])=>Boolean(form[key]))||undefined}><summary>Programme details and supporting documents</summary>
        {fields.map(([key,label])=><label key={key}>{label}<input name={key} value={form[key]} type={key==='document'?'url':'text'} maxLength={key==='document'?280:64} pattern={key==='document'?'https://.+':undefined} onChange={e=>update(key,e.target.value)}/></label>)}
        <p>Use a restricted HTTPS link. Leave sensitive documents out until the team confirms access.</p>
      </details>
    </>}
    {form.type==='Media'&&<label>{m('tour.service')}<select value={form.eventBrief} onChange={e=>update('eventBrief',e.target.value)}>
      <option value="">{t(factoryIssue('Hosts or brand campaign').key)}</option>
      <option value="Event hosts">{m('tour.hosts')}</option>
      <option value="Brand activations">{m('tour.brands')}</option>
    </select></label>}
    <label>{t("copy.your_name")}<input name="name" required minLength={2} maxLength={100} autoComplete="name" value={form.name} onChange={e=>update('name',e.target.value)}/></label><label>{partner?'Organisation':form.type==='School Booking'?t("copy.school_or_institution"):t("copy.organization_optional")}<input name="org" required={partner||form.type==='School Booking'} maxLength={100} autoComplete="organization" value={form.org} onChange={e=>update('org',e.target.value)}/></label><label>{t("copy.email")}<input name="email" required type="email" maxLength={254} autoComplete="email" value={form.email} onChange={e=>update('email',e.target.value)}/></label><label>{partner?"What would you like to achieve?":t("copy.tell_us_about_your_event")}<textarea name="message" required minLength={10} maxLength={3000} rows={3} placeholder={partner?"Describe the community need and your idea":t("copy.event_type_audience_venue_and_preferred_date")} value={form.message} onChange={e=>update('message',e.target.value)}/></label>
    <details className="booking-extras"><summary>{t("copy.add_a_phone_number_date_or_audience_size")} <small>{t("copy.optional")}</small></summary><div><label>{t("copy.phone_optional")}<input name="phone" type="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={e=>update('phone',e.target.value)}/></label><label>{t("copy.preferred_date_optional")}<input name="preferredDate" type="date" value={form.preferredDate} onChange={e=>update('preferredDate',e.target.value)}/></label><label>{t("copy.expected_audience_optional")}<input name="expectedAttendance" type="number" min={1} max={500000} value={form.expectedAttendance} onChange={e=>update('expectedAttendance',e.target.value)}/></label></div></details>
    {form.type==='School Booking'&&<label className="checkbox"><input required type="checkbox" checked={form.schoolContactConfirmed} onChange={e=>update('schoolContactConfirmed',e.target.checked)}/><span>{t("copy.i_am_an_adult_authorized_to_arrange_this_school_event")}</span></label>}<label className="checkbox"><input required type="checkbox"/><span>{t("copy.i_agree_to_the")} <a href="/privacy-policy">{t("copy.privacy_policy")}</a> {t("copy.for_handling_this_enquiry")}</span></label>{error&&<div className="modern-alert" role="alert">{error?t(error.key,error.values):null} <a href="/contact-us">{t("copy.contact_the_team")}</a></div>}<button type="submit" className="button" disabled={busy}>{busy?t("copy.sending_your_brief"):partner?"Send proposal":t("copy.request_my_event_quote")}</button><p className="modern-muted">{t("copy.we_ll_discuss_availability_and_costs_with_you_sending_this_form")}</p></form>}</div></section>;
}
