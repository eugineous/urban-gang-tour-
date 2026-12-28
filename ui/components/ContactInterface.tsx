'use client';
import {SITE} from '@/lib/site';
import {shellMessages,navigationMessageKey,navigationGroupKey,type ShellMessageKey} from '@/ui/i18n/catalogues/shell';
import {privacyMessages} from '@/ui/i18n/catalogues/privacy';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import chrome from './ContactChrome.module.css';
import {FOOTER_NAVIGATION,FOOTER_POLICIES} from '@/lib/site-navigation';
import {discoveryMessages} from '@/ui/i18n/catalogues/urban-discovery';
import {CaretDown} from '@phosphor-icons/react';
import {InlineArrow} from './InlineArrow';import Link from './DocumentLink';import {useEffect,useId,useRef,useState,type FormEvent} from 'react';import {MediaImage} from './MediaLibrary';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import LanguageChooser from '@/app/_components/LanguageChooser';
const phone=SITE.whatsapp,email=SITE.email;
type ContactDraft={name:string;email:string;subject:string;message:string};
const draftLifetime=30*60*1000;
const emptyContact:ContactDraft={name:'',email:'',subject:'',message:''};
export function ContactForm({id='contact'}:{id?:string}){
 const t=useMessages(shellMessages),p=useMessages(privacyMessages);
 const correction=id==='correction',subject=correction?'Correction request':'';
 // Never prefill a shared device from the old persistent contact keys.
 const draftKey='tour-enquiry-v2:'+id;
 const [draft,setDraft]=useState<ContactDraft>({...emptyContact,subject}),[busy,setBusy]=useState(false),[error,setError]=useState<ShellMessageKey|''>(''),[reference,setReference]=useState('');
 const [ready,setReady]=useState(false),[expires,setExpires]=useState(0);
 const sending=useRef(false),attempt=useRef<{snapshot:string;requestId:string}|null>(null);
 const consent=useRef<HTMLInputElement|null>(null);
 useEffect(()=>{
  try{
   const saved=JSON.parse(sessionStorage.getItem(draftKey)||'null');
   const value=saved?.draft,remaining=saved?.expires-Date.now();
   if(remaining>0&&remaining<=draftLifetime&&Number.isSafeInteger(saved.expires)&&value&&
      typeof value.name==='string'&&typeof value.email==='string'&&typeof value.subject==='string'&&typeof value.message==='string'){
    const restored={name:value.name,email:value.email,subject:subject||value.subject,message:value.message};
    setDraft(restored);setExpires(saved.expires);
    if(typeof saved.requestId==='string'&&/^[a-zA-Z0-9_-]{20,100}$/.test(saved.requestId)){
     attempt.current={snapshot:JSON.stringify(restored),requestId:saved.requestId};
    }
   }else sessionStorage.removeItem(draftKey);
  }catch{}
  setReady(true);
 },[draftKey,subject]);
 useEffect(()=>{
  if(!expires||busy)return;
  const check=()=>{
   if(Date.now()<expires&&expires-Date.now()<=draftLifetime)return;
   setDraft({...emptyContact,subject});setError('');setExpires(0);attempt.current=null;
   if(consent.current)consent.current.checked=false;
   try{sessionStorage.removeItem(draftKey)}catch{}
  };
  const timer=window.setTimeout(check,Math.max(0,expires-Date.now()));
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',check);
  return()=>{window.clearTimeout(timer);window.removeEventListener('pageshow',check);document.removeEventListener('visibilitychange',check)};
 },[expires,busy,draftKey,subject]);
 function save(next:ContactDraft){
  const until=Date.now()+draftLifetime;
  setExpires(until);
  const requestId=attempt.current?.snapshot===JSON.stringify(next)?attempt.current.requestId:undefined;
  try{sessionStorage.setItem(draftKey,JSON.stringify({draft:next,expires:until,requestId}))}catch{}
 }
 function update(key:keyof ContactDraft,value:string){
  const next={...draft,[key]:value};setDraft(next);setError('');save(next);
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(sending.current||reference)return;
  const form=event.currentTarget,snapshot=JSON.stringify(draft);
  try{
   if(attempt.current?.snapshot!==snapshot)attempt.current={snapshot,requestId:crypto.randomUUID()};
   save(draft);
   const fields=new FormData(form);
   sending.current=true;setBusy(true);setError('');
   const response=await fetchWithTimeout('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...draft,requestId:attempt.current!.requestId,privacyAccepted:fields.has('privacyAccepted'),website:String(fields.get('website')||'')})},15000);
   const data=await response.json().catch(()=>({}));
   if(!response.ok||data.ok!==true||typeof data.id!=='string'||!/^C-[a-f0-9]{40}$/.test(data.id)){
    const messages:Record<string,ShellMessageKey>={too_many_requests:'contact.error.tooManyRequests',request_details_changed:'contact.error.detailsChanged',invalid_email:'contact.error.email',invalid_name:'contact.error.name',invalid_subject:'contact.error.subject',invalid_message:'contact.error.message',privacy_confirmation_required:'contact.error.privacy'};
    const key=typeof data.error==='string'&&Object.prototype.hasOwnProperty.call(messages,data.error)?messages[data.error]:'contact.error.unconfirmed';
    setError(key);return;
   }
   setReference(data.id);setDraft({...emptyContact,subject});attempt.current=null;setExpires(0);
   try{sessionStorage.removeItem(draftKey)}catch{}
  }catch{setError('contact.error.network')}
  finally{sending.current=false;setBusy(false)}
 }
 function startNew(){
  setDraft({...emptyContact,subject});setReference('');setError('');setExpires(0);attempt.current=null;
  if(consent.current)consent.current.checked=false;
  try{sessionStorage.removeItem(draftKey)}catch{}
 }
 return <form method="post" inert={!ready} className="contact-compose" onSubmit={submit} aria-busy={busy}>
  {!subject&&<h3>{t('contact.formTitle')}</h3>}
  {!reference&&<>
  <label htmlFor={id+'-name'}>{t('contact.name')}<input id={id+'-name'} name="name" required minLength={2} autoComplete="name" maxLength={100} value={draft.name} disabled={busy||!!reference} onChange={event=>update('name',event.target.value)}/></label>
  <label htmlFor={id+'-email'}>{t('contact.emailLabel')}<input id={id+'-email'} name="email" required type="email" autoComplete="email" maxLength={254} value={draft.email} disabled={busy||!!reference} onChange={event=>update('email',event.target.value)} placeholder="you@example.com"/></label>
  <label htmlFor={id+'-subject'}>{t('contact.subject')}<input id={id+'-subject'} name="subject" readOnly={!!subject} required minLength={2} maxLength={150} value={draft.subject} disabled={busy||!!reference} onChange={event=>update('subject',event.target.value)} placeholder={t('contact.subjectPlaceholder')}/></label>
  <label htmlFor={id+'-message'}>{t('contact.message')}<textarea id={id+'-message'} name="message" required minLength={10} rows={4} maxLength={3000} value={draft.message} disabled={busy||!!reference} onChange={event=>update('message',event.target.value)}/></label>
  <div aria-hidden="true" style={{position:'absolute',left:-10000,width:1,height:1,overflow:'hidden'}}><label>{t('contact.honeypot')}<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
  <label className="checkbox"><input ref={consent} type="checkbox" name="privacyAccepted" required disabled={busy}/><span>{p('contact.noticePrefix')}<Link href="/privacy-policy">{p('contact.privacyPolicy')}</Link>{p('contact.noticeSuffix')}</span></label>
  </>}
  {error&&<p role="alert">{t(error)}</p>}
  {reference?<div className="contact-handoff" role="status" style={{overflowWrap:'anywhere'}}><p>{t('contact.saved')}</p><p>{t('contact.referencePrefix')}<strong>{reference}</strong></p><button className={`button secondary ${chrome.newMessage}`} type="button" onClick={startNew}>{t('contact.newMessage')}</button></div>:<button className="button" type="submit" disabled={!ready||busy}>{t(busy?'contact.sending':'contact.send')} <InlineArrow/></button>}
  {!reference&&!!expires&&!busy&&<button className="text-link" type="button" onClick={startNew}>{t('contact.clearDraft')}</button>}
  {!reference&&id!=='tour-footer'&&<p className="form-note">{t('contact.draftNote')}<a href={'https://wa.me/'+phone} target="_blank" rel="noopener noreferrer">{t('contact.whatsappUs')}</a>.</p>}
 </form>;
}
export function FloatingTalk(){const t=useMessages(shellMessages);const [footerVisible,setFooterVisible]=useState(false);useEffect(()=>{const footer=document.querySelector('[data-site-footer]');if(!footer||typeof IntersectionObserver==='undefined')return;const observer=new IntersectionObserver(([entry])=>setFooterVisible(entry.isIntersecting));observer.observe(footer);return()=>observer.disconnect()},[]);return <Link className={chrome.floatingTalk} hidden={footerVisible} data-contact-launcher href="/book"><MediaImage id="M231" alt=""/><span>{t('contact.talk')}</span><InlineArrow/></Link>}
export function ContactPage(){const t=useMessages(shellMessages);return <><section className="page-intro wrap"><div><p className="eyebrow">{t('contact.pageLabel')}</p><h1>{t('contact.pageTitle')}</h1></div><p>{t('contact.pageDescription')}</p></section><section className="contact-page-grid wrap"><article className="contact-person"><MediaImage id="M231" alt={t('contact.personAlt')} priority/><div><p className="eyebrow">{t('contact.services')}</p><h2>Eugine Micah</h2><p>{t('contact.personRole')}</p><div className={chrome.personLinks}><a href={'tel:+'+phone}>+254 799 886247</a><a href={'mailto:'+email}>{email}</a><a className="button" href={'https://wa.me/'+phone} target="_blank" rel="noopener noreferrer">{t('contact.whatsappChat')} <InlineArrow/></a></div></div></article><div className="contact-page-form"><ContactForm id="page-contact"/></div></section><section className="wrap contact-next"><div><h2>{t('contact.beforeConfirm')}</h2><p>{t('contact.agreement')}</p><Link href="/international">{t('contact.international')} <InlineArrow/></Link></div></section></>}
/**
 * Footer groups become open columns once the footer's own content box reaches
 * this width. ContactChrome.module.css uses the same number in its
 * `@container site-footer (min-width:700px)` query, and both measure the same
 * box, so the layout and the accordion state switch at exactly one point.
 */
export const FOOTER_COLUMNS_MIN_WIDTH=700;
export function ContactFooter({onCookies,focusView,onFocus,form=true,path='/'}:{onCookies:()=>void;focusView:boolean;onFocus:()=>void;form?:boolean;path?:string}){
 const t=useMessages(shellMessages),p=useMessages(privacyMessages),discovery=useMessages(discoveryMessages);
 const navLabel=(label:string,href:string)=>{if(href==='/watch')return discovery('watch');const key=navigationMessageKey(href);return key?t(key):label};
 const groupLabel=(group:string)=>{const key=navigationGroupKey(group);return key?t(key):group};
 const footer=useRef<HTMLElement>(null),groupId=useId();
 // Server HTML (and the first client render) is the phone accordion; the
 // container query already shows every group as a column on wide screens
 // before scripts load, so nothing jumps. Once measured, wide footers render
 // plain headings instead of disclosure buttons.
 const [columns,setColumns]=useState(false),[openGroups,setOpenGroups]=useState<ReadonlySet<string>>(()=>new Set());
 useEffect(()=>{
  const node=footer.current;if(!node)return;
  const measure=(width:number)=>setColumns(width>=FOOTER_COLUMNS_MIN_WIDTH);
  if(typeof ResizeObserver==='undefined'){const sync=()=>measure(node.clientWidth);sync();addEventListener('resize',sync);return()=>removeEventListener('resize',sync)}
  const observer=new ResizeObserver(([entry])=>measure(entry.contentRect.width));
  observer.observe(node);return()=>observer.disconnect();
 },[]);
 const toggleGroup=(title:string)=>setOpenGroups(current=>{const next=new Set(current);if(!next.delete(title))next.add(title);return next});
 return <footer ref={footer} className={chrome.footer} data-site-footer aria-label={t('footer.label')}><div className={chrome.inner}>
  {form&&path==='/'&&<section className={chrome.talk} id="contact">
    <div><h2>{t('contact.talk')}</h2>
      <p>Planning a show? <span>Tell us where, when and who’s coming.</span></p>
      <Link className={chrome.contactButton} href="/book">{t('nav.bookTour')} <InlineArrow/></Link>
    </div>
    <ContactForm id="tour-footer"/>
  </section>}
  {form&&path!=='/'&&<section className={chrome.invitation} aria-label={t('contact.label')}><div><p>{t('contact.services')}</p><h2>{t('footer.work')}</h2></div><Link className={chrome.contactButton} href="/book">{t('nav.bookTour')} <InlineArrow/></Link></section>}
  <div className={chrome.columns}>
   <div className={chrome.brand}><Link href="/" aria-label={t('brand.home')}><img src="/assets/ugt-logo.png" alt="Urban Gang Tour" width="72" height="54"/></Link><p>{t('footer.summary')}</p><nav className={chrome.contactLinks} aria-label={t('contact.label')}><a href={'mailto:'+email}>{t('contact.email')}</a><a href={'https://wa.me/'+phone} target="_blank" rel="noopener noreferrer">WhatsApp</a></nav><p className={chrome.socialTitle}>{t('footer.follow')}</p><div className={chrome.socials} role="group" aria-label={t('footer.follow')}>{[['Instagram','https://www.instagram.com/urban_newsgang'],['YouTube','https://www.youtube.com/@urban_newsgang'],['TikTok','https://www.tiktok.com/@urban_newsgang'],['Facebook','https://www.facebook.com/profile.php?id=61572771956199'],['X','https://x.com/urban_newsgang']].map(([label,url])=><a key={label} href={url} target="_blank" rel="noopener noreferrer" aria-label={label}><img src={`/design-assets/social/${label.toLowerCase()}.svg`} width="22" height="22" alt=""/><span>{label}</span></a>)}</div></div>
   <div className={chrome.groups} data-columns={columns||undefined}>{FOOTER_NAVIGATION.map((group,index)=>{
    const label=groupLabel(group.title),panel=`${groupId}-footer-group-${index}`,expanded=columns||openGroups.has(group.title);
    // Every link stays in the server HTML whether collapsed or not; the <h2> is
    // always a real heading, with the disclosure button inside it on phones.
    return <div className={chrome.linkGroup} key={group.title} data-footer-group data-open={expanded||undefined}>
     <h2>{columns?label:<button type="button" aria-expanded={expanded} aria-controls={panel} onClick={()=>toggleGroup(group.title)}><span>{label}</span><CaretDown className={chrome.caret} size={18} aria-hidden="true"/></button>}</h2>
     <nav id={panel} aria-label={label} hidden={!expanded}>{group.items.map(([itemLabel,href])=><Link key={href} href={href}>{navLabel(itemLabel,href)}</Link>)}</nav>
    </div>;
   })}</div>
  </div>
  <div className={chrome.language}><LanguageChooser path={path}/></div>
  <div className={chrome.bottom}><p>© {new Date().getFullYear()} Urban Gang Tour</p><nav className={chrome.legal} aria-label={t('footer.policies')}>{FOOTER_POLICIES.map(([label,href])=><Link key={href} href={href}>{navLabel(label,href)}</Link>)}</nav><div className={chrome.preferences} role="group" aria-label={t('footer.display')}><strong>{t('footer.display')}</strong><button type="button" onClick={onCookies}>{p('consent.settings')}</button><button type="button" aria-pressed={focusView} onClick={onFocus}>{p('focus.prefix')}{p(focusView?'focus.on':'focus.off')}</button></div></div>
 </div></footer>
}
