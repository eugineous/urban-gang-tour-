"use client";
import ReaderLink from '@/ui/components/ReaderLink';
import InteractionCraft from './InteractionCraft';
import BackToTop from './BackToTop';
import {shellMessages,navigationMessageKey,navigationGroupKey} from '@/ui/i18n/catalogues/shell';
import {discoveryMessages} from '@/ui/i18n/catalogues/urban-discovery';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import NewsPreviewStrip from './NewsPreviewStrip';
import RouteLoading from './RouteLoading';
import {Suspense,useEffect,useRef,useState,type CSSProperties} from 'react';
import {ShoppingCart,Ticket,ArrowUpRight,MagnifyingGlass} from '@phosphor-icons/react';
import {MobileMenuToggle} from './MobileMenuToggle';
import {MobileAppNavigation} from './MobileAppNavigation';
import {usePathname} from 'next/navigation';
import {ContactFooter,FloatingTalk} from '@/ui/components/ContactInterface';
import CampaignDisplays from './CampaignDisplays';
import {BookingInvitation} from '@/ui/components/BookingInvitation';
import {PRIMARY_NAVIGATION as links,SITE_MENU_GROUPS as menuGroups,SITE_UTILITY_NAVIGATION as utilityLinks,isNavigationCurrent} from '@/lib/site-navigation';
import {FOCUS_VIEW_KEY,setFocusView} from '@/lib/client/display-preferences';
import {installPageEntryScroll} from '@/lib/client/page-entry-scroll';
import {EventPlacements} from '@/ui/components/EventPlacements';
import type {OwnedEvent} from '@/ui/lib/owned-event-presentation';
import {readLiveCart,subscribeLiveCart} from '@/lib/client/live-cart';
import Notifications from './Notify/Notifications';
import AppNotices from './Notify/AppNotices';
import PushPrompt from './PushPrompt';

export function AppShell({children,events=[],initialNow=0,newsMode=false,breaking=null}:{children:React.ReactNode;events?:OwnedEvent[];initialNow?:number;newsMode?:boolean;breaking?:React.ReactNode}){
 const path=usePathname();
 const previousPath=useRef(path);
 useEffect(()=>{
  const reset=installPageEntryScroll(window);
  // Hydration restores streamed anchors without overriding native text fragments.
  reset(previousPath.current!==path);previousPath.current=path;
 },[path]);
 return <PathShell key={path} path={path} events={events} initialNow={initialNow} newsMode={newsMode} breaking={breaking}>{children}</PathShell>;
}
/** A route change closes transient navigation without a cascading state effect. */
function PathShell({children,path,events,initialNow,newsMode,breaking}:{children:React.ReactNode;path:string;events:OwnedEvent[];initialNow:number;newsMode:boolean;breaking:React.ReactNode}){
 const t=useMessages(shellMessages),discovery=useMessages(discoveryMessages);
 const navLabel=(label:string,href:string)=>{const discoveryKey=({'/watch':'watch','/for-you':'forYou','/news-preferences':'preferences','/search':'search'} as const)[href as '/watch'];if(discoveryKey)return discovery(discoveryKey);const key=navigationMessageKey(href);return key?t(key):label};
 const groupLabel=(group:string)=>{const key=navigationGroupKey(group);return key?t(key):group};
 const [focus,setFocus]=useState(false),[open,setOpen]=useState(false),[elevated,setElevated]=useState(false),[cartCount,setCartCount]=useState(0);
 const [navWidth,setNavWidth]=useState<number>();
 const trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDialogElement>(null),menuOpener=useRef<HTMLButtonElement|null>(null);
 const header=useRef<HTMLElement>(null),navigation=useRef<HTMLElement>(null);
 useEffect(()=>{
  const sync=()=>setCartCount(readLiveCart().reduce((count,item)=>count+item.qty,0));
  sync();return subscribeLiveCart(sync);
 },[]);
 useEffect(()=>{
  let frame=0,active=true;
  const update=()=>{
   frame=0;if(!active)return;
   setElevated(window.scrollY>100);
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)};
  const measure=()=>{
   const nav=navigation.current;if(!nav)return;
   const style=getComputedStyle(nav),items=Array.from(nav.children);
   const width=items.reduce((sum,item)=>sum+item.getBoundingClientRect().width,0)+(parseFloat(style.columnGap)||0)*Math.max(0,items.length-1)+(parseFloat(style.paddingLeft)||0)+(parseFloat(style.paddingRight)||0);
   if(width>0&&active)setNavWidth(Math.ceil(width));
   schedule();
  };
  const observer=new ResizeObserver(measure);
  if(navigation.current){observer.observe(navigation.current);Array.from(navigation.current.children).forEach(item=>observer.observe(item))}
  if(header.current)observer.observe(header.current);
  void document.fonts?.ready.then(()=>{if(active)measure()});
  measure();update();addEventListener('scroll',schedule,{passive:true});addEventListener('resize',measure);
  return()=>{active=false;cancelAnimationFrame(frame);observer.disconnect();removeEventListener('scroll',schedule);removeEventListener('resize',measure)};
 },[]);
 useEffect(()=>{
  const sync=()=>setFocus(document.documentElement.dataset.focusView==='true');
  const storage=(event:StorageEvent)=>{if(event.key===FOCUS_VIEW_KEY||event.key===null){let value=false;try{value=JSON.parse(localStorage.getItem(FOCUS_VIEW_KEY)||'false')===true}catch{}setFocusView(value)}};
  sync();addEventListener('ugt-focus-view',sync);addEventListener('storage',storage);
  return()=>{removeEventListener('ugt-focus-view',sync);removeEventListener('storage',storage)};
 },[]);
 useEffect(()=>{
  const dialog=menu.current;
  if(!open||!dialog)return;
  const previous=document.body.style.overflow;
  const returnFocus=menuOpener.current||trigger.current;
  document.body.style.overflow='hidden';
  dialog.showModal();
  const closeOnDesktop=()=>{if(trigger.current&&!trigger.current.getClientRects().length)setOpen(false)};
  window.addEventListener('resize',closeOnDesktop);
  window.dispatchEvent(new CustomEvent('ugt-overlay-change',{detail:true}));
  return()=>{
   if(dialog.open)dialog.close();
   document.body.style.overflow=previous;
   window.removeEventListener('resize',closeOnDesktop);
   window.dispatchEvent(new CustomEvent('ugt-overlay-change',{detail:false}));
   if(returnFocus&&returnFocus.getClientRects().length)returnFocus.focus();
   else header.current?.querySelector<HTMLAnchorElement>('.brand')?.focus();
  };
 },[open]);
 function toggleFocus(){setFocusView(!focus)}
 const operational=path.startsWith('/admin')||path.startsWith('/organizer/dashboard');
 if(operational||/^\/(t|tickets|receipt|verify)(\/|$)/.test(path))return <><InteractionCraft/><main id="main-content" tabIndex={-1}><Suspense fallback={<RouteLoading/>}>{children}</Suspense></main></>;
 const critical=/^\/(shop|checkout|pay|book|account|my-tickets|organizer|cart|orders|receipt|tickets|t|verify)(\/|$)/.test(path);
 const preview=newsMode&&/^\/(events|shop|author|about|experience|partners|clients|gallery|watch|portfolio|proof|faq|ticketing)(?:\/|$)/.test(path);
 const HomeLink=newsMode&&!critical?ReaderLink:'a';
 return <>
  <InteractionCraft/>
  <header ref={header} className="site-header" data-news-mode={newsMode||undefined} data-public-surface="navigation" data-elevated={elevated} style={{'--nav-compact-width':navWidth?navWidth+'px':undefined} as CSSProperties}>
   <div className="header-content">
   <HomeLink className="brand" href="/" aria-label={t('brand.home')}><img src="/assets/ugt-logo.png" alt="Urban Gang Tour"/></HomeLink>
   <nav ref={navigation} className="desktop-nav" aria-label={t('nav.main')}>{links.map(([label,href])=><a key={href} href={href} aria-current={isNavigationCurrent(path,href)?'page':undefined}>{navLabel(label,href)}</a>)}</nav>
   <div className="header-actions">
    <a className="tickets-link" href="/my-tickets"><Ticket size={18} aria-hidden="true"/><span>{t('nav.tickets')}</span></a>
    <a className="cart-link" href="/cart" aria-label={t('nav.cartCount',{count:cartCount})} aria-current={isNavigationCurrent(path,'/cart')?'page':undefined}><ShoppingCart size={21} aria-hidden="true"/><span className="cart-count" aria-hidden="true">{cartCount}</span></a>
    <a className="mobile-search" href={newsMode?"/search":"/events#event-search"} aria-label={discovery('search')}>{<MagnifyingGlass size={23} aria-hidden="true"/>}</a>
    <a className="start-link" href="/apply"><span className="header-rolling-label"><span>{t('contact.talk')}</span><span aria-hidden="true">{t('contact.talk')}</span></span><ArrowUpRight size={18} aria-hidden="true"/></a>
    <MobileMenuToggle buttonRef={trigger} open={open} onClick={event=>{menuOpener.current=event.currentTarget;setOpen(value=>!value)}}/>
   </div>
   </div>
   {/* Inside the header so the bar is fixed/sticky with it at every width;
       navigation.css sets --breaking-h while it shows. The bar keeps its
       dismissal and latest flag in module state, so this path-keyed remount
       repaints it as it was. */}
   {breaking}
  </header>
  <dialog ref={menu} id="site-menu" data-public-surface="navigation" className={`menu-panel ${open?'is-open':''}`} aria-label={t('nav.site')} onCancel={event=>{event.preventDefault();setOpen(false)}} onClose={event=>{if(!event.currentTarget.open)setOpen(false)}} onClick={event=>{
   if(event.target!==event.currentTarget)return;
   const rect=event.currentTarget.getBoundingClientRect();
   if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)setOpen(false);
  }}>
   <div className="menu-dialog-heading"><strong>{t('nav.menu')}</strong><button type="button" autoFocus onClick={()=>setOpen(false)} aria-label={t('nav.close')}>{t('nav.closeVisible')}</button></div>
   <div className="menu-groups">{menuGroups.map(group=><nav key={group.title} aria-label={groupLabel(group.title)}>{group.items.map(([label,href])=><a key={href} href={href} onClick={()=>setOpen(false)} aria-current={isNavigationCurrent(path,href)?'page':undefined}><span className="menu-link-copy"><strong>{navLabel(label,href)}</strong></span><span aria-hidden="true">→</span></a>)}</nav>)}</div>
   <div className="menu-bottom"><nav className="menu-account-links" aria-label={t('nav.accountHelp')}>{utilityLinks.map(([label,href])=><a key={href} href={href} onClick={()=>setOpen(false)} aria-current={isNavigationCurrent(path,href)?'page':undefined}>{navLabel(label,href)}</a>)}</nav></div>
  </dialog>
  <main id="main-content" data-public-surface={path.startsWith('/organizer')?undefined:critical?'transaction':'editorial'} inert={open} className={`application-content ${/^\/(news|events)\/.+/.test(path)?'detail-offset':''}`} tabIndex={-1}>{preview&&<NewsPreviewStrip/>}<Suspense fallback={<RouteLoading/>}>{children}</Suspense></main>
  {!critical&&path!=='/'&&path!=='/reels'&&path!=='/offline'&&path!=='/apply'&&<EventPlacements events={events} initialNow={initialNow} path={path}/>}
  {path!=='/apply'&&<CampaignDisplays path={path} paused={open||focus}/>}
  {!critical&&path!=='/apply'&&<BookingInvitation paused={open||focus}/>}
  {!open&&<MobileAppNavigation path={path} newsMode={newsMode}/>}
  {!critical&&path!=='/reels'&&path!=='/apply'&&path!=='/contact-us'&&!path.startsWith('/events')&&!open&&!focus&&<FloatingTalk/>}
  {(!critical||/^\/shop(?:\/|$)/.test(path))&&!open&&<BackToTop/>}
  <Notifications/><AppNotices/><PushPrompt/>
  {path!=='/reels'&&!path.startsWith('/checkout')&&<ContactFooter path={path} onCookies={()=>dispatchEvent(new Event('ugt-open-cookie-settings'))} focusView={focus} onFocus={toggleFocus} form={!critical&&path!=='/apply'&&path!=='/contact-us'&&path!=='/offline'}/>}
 </>;
}
