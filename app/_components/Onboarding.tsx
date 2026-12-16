'use client';
import {useCallback,useEffect,useRef,useState,type KeyboardEvent} from 'react';
import {ArrowRight,BellRinging,CalendarStar,Newspaper,X} from '@phosphor-icons/react';
import {defineCatalogue} from '@/lib/i18n/messages';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {ONBOARDING_EXCLUDED} from '@/lib/site-navigation';
import styles from './Onboarding.module.css';

/** One flag per device. Bump the suffix only when the onboarding changes materially. */
export const ONBOARDING_KEY='ugt:onboarded:v1';
/** The visitor must have been idle this long before the sheet appears. */
export const ONBOARDING_IDLE_MS=1200;
/** Anything already asking for the visitor's attention: consent, a modal, the site menu. */
const BLOCKERS='[data-install-banner],[data-membership-prompt][data-after-reading],.fan-trivia-invite,[data-privacy-preferences],dialog[open],[aria-modal="true"]';

export const onboardingMessages=defineCatalogue({
 en:{
  label:'Welcome to Urban Gang Tour',skip:'Skip',next:'Next',progress:'{current} of {total}',dot:'Show card {number}',
  'events.kicker':'Urban Gang Tour','events.title':'Events, tickets and merch from Urban Gang Tour','events.body':'Find the next school or campus event, get your tickets and shop the official merch in one place.',
  'news.kicker':'Urban News','news.title':'Urban News: Kenya, East Africa and Global entertainment','news.body':'Pick an edition. You can switch any time from the news page.',
  'edition.ke':'Kenya','edition.ea':'East Africa','edition.global':'Global',
  'alerts.kicker':'On your phone','alerts.title':'Get breaking alerts and your tickets on your phone','alerts.body':'Turn on alerts for breaking stories. Your tickets are always under My tickets.',
  'alerts.on':'Turn on alerts',start:'Start exploring',
 },
 sw:{
  label:'Karibu Urban Gang Tour',skip:'Ruka',next:'Endelea',progress:'{current} kati ya {total}',dot:'Onyesha kadi ya {number}',
  'events.kicker':'Urban Gang Tour','events.title':'Matukio, tiketi na bidhaa kutoka Urban Gang Tour','events.body':'Pata tukio lijalo la shule au chuo, nunua tiketi zako na bidhaa rasmi mahali pamoja.',
  'news.kicker':'Urban News','news.title':'Urban News: Kenya, Afrika Mashariki na burudani ya Dunia','news.body':'Chagua toleo. Unaweza kubadilisha wakati wowote kwenye ukurasa wa habari.',
  'edition.ke':'Kenya','edition.ea':'Afrika Mashariki','edition.global':'Dunia',
  'alerts.kicker':'Kwenye simu yako','alerts.title':'Pata arifa za habari motomoto na tiketi zako kwenye simu','alerts.body':'Washa arifa za habari motomoto. Tiketi zako ziko daima chini ya Tiketi zangu.',
  'alerts.on':'Washa arifa',start:'Anza kuvinjari',
 },
 fr:{
  label:'Bienvenue sur Urban Gang Tour',skip:'Passer',next:'Suivant',progress:'{current} sur {total}',dot:'Afficher la carte {number}',
  'events.kicker':'Urban Gang Tour','events.title':'Événements, billets et merch d’Urban Gang Tour','events.body':'Trouvez le prochain événement scolaire ou universitaire, prenez vos billets et achetez le merch officiel au même endroit.',
  'news.kicker':'Urban News','news.title':'Urban News : Kenya, Afrique de l’Est et divertissement mondial','news.body':'Choisissez une édition. Vous pouvez en changer à tout moment depuis la page actualités.',
  'edition.ke':'Kenya','edition.ea':'Afrique de l’Est','edition.global':'Monde',
  'alerts.kicker':'Sur votre téléphone','alerts.title':'Recevez les alertes info et vos billets sur votre téléphone','alerts.body':'Activez les alertes pour les infos de dernière minute. Vos billets restent dans Mes billets.',
  'alerts.on':'Activer les alertes',start:'Commencer',
 },
 'zh-Hans':{
  label:'欢迎来到 Urban Gang Tour',skip:'跳过',next:'下一步',progress:'第 {current} 页，共 {total} 页',dot:'显示第 {number} 张卡片',
  'events.kicker':'Urban Gang Tour','events.title':'Urban Gang Tour 的活动、门票和周边','events.body':'在一个地方找到下一场校园活动、购买门票并选购官方周边。',
  'news.kicker':'Urban News','news.title':'Urban News：肯尼亚、东非与全球娱乐','news.body':'选择一个版本。你可以随时在新闻页面切换。',
  'edition.ke':'肯尼亚','edition.ea':'东非','edition.global':'全球',
  'alerts.kicker':'在你的手机上','alerts.title':'在手机上接收突发提醒和你的门票','alerts.body':'开启突发新闻提醒。你的门票始终在“我的门票”中。',
  'alerts.on':'开启提醒',start:'开始浏览',
 },
 ru:{
  label:'Добро пожаловать в Urban Gang Tour',skip:'Пропустить',next:'Далее',progress:'{current} из {total}',dot:'Показать карточку {number}',
  'events.kicker':'Urban Gang Tour','events.title':'События, билеты и мерч от Urban Gang Tour','events.body':'Находите ближайшие школьные и студенческие события, покупайте билеты и официальный мерч в одном месте.',
  'news.kicker':'Urban News','news.title':'Urban News: Кения, Восточная Африка и мировые развлечения','news.body':'Выберите выпуск. Сменить его можно в любой момент на странице новостей.',
  'edition.ke':'Кения','edition.ea':'Восточная Африка','edition.global':'Мир',
  'alerts.kicker':'На вашем телефоне','alerts.title':'Срочные уведомления и ваши билеты на телефоне','alerts.body':'Включите уведомления о срочных новостях. Ваши билеты всегда в разделе «Мои билеты».',
  'alerts.on':'Включить уведомления',start:'Начать',
 },
 es:{
  label:'Bienvenido a Urban Gang Tour',skip:'Omitir',next:'Siguiente',progress:'{current} de {total}',dot:'Mostrar tarjeta {number}',
  'events.kicker':'Urban Gang Tour','events.title':'Eventos, entradas y merch de Urban Gang Tour','events.body':'Encuentra el próximo evento escolar o universitario, consigue tus entradas y compra el merch oficial en un solo lugar.',
  'news.kicker':'Urban News','news.title':'Urban News: Kenia, África Oriental y entretenimiento global','news.body':'Elige una edición. Puedes cambiarla cuando quieras desde la página de noticias.',
  'edition.ke':'Kenia','edition.ea':'África Oriental','edition.global':'Global',
  'alerts.kicker':'En tu teléfono','alerts.title':'Recibe alertas de última hora y tus entradas en tu teléfono','alerts.body':'Activa las alertas de noticias de última hora. Tus entradas siempre están en Mis entradas.',
  'alerts.on':'Activar alertas',start:'Empezar a explorar',
 },
});

const EDITIONS=[['edition.ke','/news'],['edition.ea','/news/east-africa'],['edition.global','/news/global']] as const;
const SLIDES=[
 {id:'events',Icon:CalendarStar,tone:styles.toneEvents},
 {id:'news',Icon:Newspaper,tone:styles.toneNews},
 {id:'alerts',Icon:BellRinging,tone:styles.toneAlerts},
] as const;

function readFlag():boolean|null{try{return window.localStorage.getItem(ONBOARDING_KEY)!==null}catch{return null}}
function writeFlag(){try{window.localStorage.setItem(ONBOARDING_KEY,new Date().toISOString())}catch{}}
function isVisible(element:Element){return element.getClientRects().length>0&&getComputedStyle(element).visibility!=='hidden'}
/** True while a consent banner, a modal dialog or the site menu is on screen. */
export function onboardingBlocked(doc:Document=document){
 return Array.from(doc.querySelectorAll(BLOCKERS)).some(element=>!element.hasAttribute('data-onboarding')&&isVisible(element));
}
/** Whether this device should be offered the onboarding at all. */
export function onboardingEligible(path:string,win:Window=window){
 if(ONBOARDING_EXCLUDED.test(path))return false;
 try{if(win.navigator.webdriver)return false}catch{}
 const seen=readFlag();
 // Storage that cannot be read cannot remember a dismissal either: stay quiet.
 return seen===false;
}

/**
 * First-visit onboarding: three swipeable cards in a modal bottom sheet (phone)
 * or a centred 440px card (desktop). It is never rendered on the server, opens
 * only after 1.2s of idle time with nothing else on screen, and shows once per
 * device.
 */
export default function Onboarding({path}:{path:string}){
 const t=useMessages(onboardingMessages);
 const [open,setOpen]=useState(false),[index,setIndex]=useState(0);
 const dialog=useRef<HTMLDialogElement>(null),track=useRef<HTMLDivElement>(null);
 const pushAfterClose=useRef(false);

 useEffect(()=>{
  // A shared story, guest support request or first visit should open directly.
  // Offer the introduction only on a later visit to About.
  if(path!=='/about'||!onboardingEligible(path))return;
  try{if(!sessionStorage.getItem('ugt-browsed-public'))return}catch{return}
  let timer=0,idle=0,done=false;
  const idleApi=window as Window&{requestIdleCallback?:(cb:()=>void,o?:{timeout:number})=>number;cancelIdleCallback?:(id:number)=>void};
  // Watches only while something blocks; disconnects as soon as the way is clear.
  const observer=new MutationObserver(()=>{if(!onboardingBlocked()){observer.disconnect();restart()}});
  const attempt=()=>{
   if(done)return;
   if(document.visibilityState!=='visible'||onboardingBlocked()){
    observer.disconnect();
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open','aria-modal','hidden']});
    return;
   }
   done=true;observer.disconnect();stop();
   writeFlag();setOpen(true);
  };
  const clear=()=>{window.clearTimeout(timer);if(idle&&idleApi.cancelIdleCallback)idleApi.cancelIdleCallback(idle);idle=0};
  function restart(){
   if(done)return;
   clear();
   timer=window.setTimeout(()=>{
    if(idleApi.requestIdleCallback)idle=idleApi.requestIdleCallback(attempt,{timeout:800});
    else attempt();
   },ONBOARDING_IDLE_MS);
  }
  const activity=['pointerdown','keydown','scroll','touchstart'] as const;
  const visibility=()=>{if(document.visibilityState==='visible')restart()};
  function stop(){clear();for(const name of activity)window.removeEventListener(name,restart);document.removeEventListener('visibilitychange',visibility)}
  for(const name of activity)window.addEventListener(name,restart,{passive:true});
  document.addEventListener('visibilitychange',visibility);
  restart();
  return()=>{done=true;observer.disconnect();stop()};
 },[path]);

 useEffect(()=>{
  const element=dialog.current;
  if(!open||!element)return;
  const returnFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const previous=document.body.style.overflow;
  document.body.style.overflow='hidden';
  if(!element.open){try{element.showModal()}catch{element.setAttribute('open','')}}
  element.querySelector<HTMLElement>('[data-onboarding-primary]')?.focus({preventScroll:true});
  window.dispatchEvent(new CustomEvent('ugt-overlay-change',{detail:true}));
  return()=>{
   if(element.open)element.close();
   document.body.style.overflow=previous;
   window.dispatchEvent(new CustomEvent('ugt-overlay-change',{detail:false}));
   if(returnFocus&&returnFocus.isConnected)returnFocus.focus({preventScroll:true});
   if(pushAfterClose.current){pushAfterClose.current=false;window.dispatchEvent(new CustomEvent('ugt:push-prompt'))}
  };
 },[open]);

 const close=useCallback(()=>{writeFlag();setOpen(false)},[]);

 useEffect(()=>{
  const scroller=track.current;
  if(!open||!scroller)return;
  let frame=0;
  const sync=()=>{frame=0;const width=scroller.clientWidth||1;setIndex(Math.max(0,Math.min(SLIDES.length-1,Math.round(scroller.scrollLeft/width))))};
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync)};
  scroller.addEventListener('scroll',schedule,{passive:true});
  return()=>{cancelAnimationFrame(frame);scroller.removeEventListener('scroll',schedule)};
 },[open]);

 function go(next:number){
  const scroller=track.current;if(!scroller)return;
  const target=Math.max(0,Math.min(SLIDES.length-1,next));
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  scroller.scrollTo({left:target*scroller.clientWidth,behavior:reduced?'auto':'smooth'});
  setIndex(target);
 }

 function trapFocus(event:KeyboardEvent<HTMLDialogElement>){
  if(event.key==='ArrowRight'&&event.target===track.current){event.preventDefault();go(index+1);return}
  if(event.key==='ArrowLeft'&&event.target===track.current){event.preventDefault();go(index-1);return}
  if(event.key!=='Tab')return;
  const focusable=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(isVisible);
  if(!focusable.length)return;
  const first=focusable[0],last=focusable[focusable.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
 }

 if(!open)return null;
 const lastSlide=index===SLIDES.length-1;
 return <dialog ref={dialog} className={styles.dialog} data-onboarding aria-modal="true" aria-labelledby="ugt-onboarding-title" aria-describedby="ugt-onboarding-progress"
  onCancel={event=>{event.preventDefault();close()}}
  onKeyDown={trapFocus}
  onClick={event=>{if(event.target===event.currentTarget){const r=event.currentTarget.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close()}}}>
  <div className={styles.grabber} aria-hidden="true"/>
  <div className={styles.top}>
   <h2 id="ugt-onboarding-title" className={styles.srOnly}>{t('label')}</h2>
   <p id="ugt-onboarding-progress" className={styles.progress} aria-live="polite">{t('progress',{current:index+1,total:SLIDES.length})}</p>
   <button type="button" className={styles.skip} onClick={close}>{t('skip')}<X size={16} weight="bold" aria-hidden="true"/></button>
  </div>
  <div ref={track} className={styles.track} role="region" tabIndex={0} aria-label={t('label')}>
   {SLIDES.map(({id,Icon,tone},slide)=><section key={id} className={styles.slide} role="group" aria-roledescription="slide" aria-label={t('progress',{current:slide+1,total:SLIDES.length})} inert={slide!==index}>
    <div className={`${styles.art} ${tone}`} aria-hidden="true"><span className={styles.blobA}/><span className={styles.blobB}/><span className={styles.badge}><Icon size={40} weight="duotone"/></span></div>
    <p className={styles.kicker}>{t(`${id}.kicker`)}</p>
    <h3 className={styles.title}>{t(`${id}.title`)}</h3>
    <p className={styles.body}>{t(`${id}.body`)}</p>
    {id==='news'&&<nav className={styles.chips} aria-label={t('news.kicker')}>{EDITIONS.map(([key,href])=><a key={href} href={href} onClick={writeFlag}>{t(key)}</a>)}</nav>}
   </section>)}
  </div>
  <div className={styles.footer}>
   <div className={styles.dots}>{SLIDES.map(({id},slide)=><button key={id} type="button" className={styles.dot} aria-label={t('dot',{number:slide+1})} aria-current={slide===index?'step':undefined} onClick={()=>go(slide)}><span/></button>)}</div>
   <div className={styles.actions}>
    {lastSlide&&<button key="alerts" type="button" className={styles.secondary} onClick={()=>{pushAfterClose.current=true;close()}}><BellRinging size={18} aria-hidden="true"/>{t('alerts.on')}</button>}
    {/* One keyed primary button, so keyboard focus survives the Next to Start exploring swap. */}
    <button key="primary" type="button" className={styles.primary} data-onboarding-primary onClick={lastSlide?close:()=>go(index+1)}>{lastSlide?t('start'):<>{t('next')}<ArrowRight size={18} weight="bold" aria-hidden="true"/></>}</button>
   </div>
  </div>
 </dialog>;
}
