"use client";
import ReaderLink from '@/ui/components/ReaderLink';
import InteractionCraft from './InteractionCraft';
import BackToTop from './BackToTop';
import {shellMessages,navigationMessageKey,navigationGroupKey} from '@/ui/i18n/catalogues/shell';
import {discoveryMessages} from '@/ui/i18n/catalogues/urban-discovery';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import NewsPreviewStrip from './NewsPreviewStrip';
import {useEffect,useRef,useState} from 'react';
import {HeaderScroll} from './HeaderScroll';
import Onboarding from './Onboarding';
import {ShoppingCart,Ticket,ArrowUpRight,MagnifyingGlass,Newspaper,CalendarBlank,Images,Storefront,Microphone,CaretDown,Package,type Icon} from '@phosphor-icons/react';
import {MobileMenuToggle} from './MobileMenuToggle';
import {MobileAppNavigation} from './MobileAppNavigation';
import {usePathname} from 'next/navigation';
import {ContactFooter,FloatingTalk} from '@/ui/components/ContactInterface';
import CampaignDisplays from './CampaignDisplays';
import {BookingInvitation} from '@/ui/components/BookingInvitation';
import {PROGRAMME_NAVIGATION,PRIMARY_NAVIGATION as links,SITE_UTILITY_NAVIGATION as utilityLinks,SITE_HELP_NAVIGATION as helpLinks,HEADER_CTA,HEADER_SEARCH_HREF,ONBOARDING_EXCLUDED,isNavigationCurrent,menuCurrent,menuGroupsFor} from '@/lib/site-navigation';
import {FOCUS_VIEW_KEY,setFocusView} from '@/lib/client/display-preferences';
import {installPageEntryScroll} from '@/lib/client/page-entry-scroll';
import {EventPlacements} from '@/ui/components/EventPlacements';
import type {OwnedEvent} from '@/ui/lib/owned-event-presentation';
import {readLiveCart,subscribeLiveCart} from '@/lib/client/live-cart';
import Notifications from './Notify/Notifications';
import AppNotices from './Notify/AppNotices';
import PushPrompt,{PushBell,PushMenuEntry} from './PushPrompt';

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
/** Drawer section icons, keyed by SITE_MENU_GROUPS title. */
const SECTION_ICONS:Record<string,Icon>={News:Newspaper,Events:CalendarBlank,'Gallery & videos':Images,Shop:Storefront,'Book Us':Microphone};
const ACCOUNT_ICONS:Record<string,Icon>={'/my-tickets':Ticket,'/orders/track':Package};
/** A route change closes transient navigation without a cascading state effect. */
function PathShell({children,path,events,initialNow,newsMode,breaking}:{children:React.ReactNode;path:string;events:OwnedEvent[];initialNow:number;newsMode:boolean;breaking:React.ReactNode}){
 const t=useMessages(shellMessages),discovery=useMessages(discoveryMessages);
 const navLabel=(label:string,href:string)=>{const discoveryKey=({'/watch':'watch','/for-you':'forYou','/news-preferences':'preferences','/search':'search'} as const)[href as '/watch'];if(discoveryKey)return discovery(discoveryKey);const key=navigationMessageKey(href);return key?t(key):label};
 const groupLabel=(group:string)=>{const key=navigationGroupKey(group);return key?t(key):group};
 const [focus,setFocus]=useState(false),[open,setOpen]=useState(false),[cartCount,setCartCount]=useState(0);
 const trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDialogElement>(null);
 const header=useRef<HTMLElement>(null);
 useEffect(()=>{
  const sync=()=>setCartCount(readLiveCart().reduce((count,item)=>count+item.qty,0));
  sync();return subscribeLiveCart(sync);
 },[]);
 // data-elevated is written by <HeaderScroll> straight onto the header, so
 // scrolling never re-renders the shell and nothing measures layout.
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
   if(trigger.current?.getClientRects().length)trigger.current.focus();
   else header.current?.querySelector<HTMLAnchorElement>('.brand')?.focus();
  };
 },[open]);
 function toggleFocus(){setFocusView(!focus)}
 function closeMenu(){setOpen(false)}
 function toggleMenu(){setOpen(value=>!value)}
 const operational=path.startsWith('/admin')||path.startsWith('/organizer/dashboard');
 // No Suspense around {children}: a client boundary here let the shell flush a
 // 200 before a page's notFound() ran, so missing pages answered 200. Pages own
 // any boundary they need (useSearchParams users already wrap themselves).
 if(operational||/^\/(t|tickets|receipt|verify)(\/|$)/.test(path))return <><InteractionCraft/><main id="main-content" tabIndex={-1}>{children}</main></>;
 const critical=/^\/(support|corrections|accessibility|faq|shop|checkout|pay|book|account|my-tickets|organizer|cart|orders|receipt|tickets|t|verify)(\/|$)/.test(path);
 const preview=newsMode&&/^\/(events|shop|author|about|experience|partners|clients|gallery|watch|portfolio|proof|faq|ticketing)(?:\/|$)/.test(path);
 const HomeLink=newsMode&&!critical?ReaderLink:'a';
 return <>
  <InteractionCraft/>
  <header ref={header} className="site-header" data-news-mode={newsMode||undefined} data-public-surface="navigation">
   <HeaderScroll target={header}/>
   {/* Phones read menu, logo (Home), search, cart; the DOM follows that order so
       focus moves the way the eye does. The menu button is hidden from 1024px. */}
   <div className="header-content">
   <MobileMenuToggle buttonRef={trigger} open={open} onClick={toggleMenu}/>
   <HomeLink className="brand" href="/" aria-label={t('brand.home')}><img src="/assets/ugt-logo.png" alt="Urban Gang Tour"/></HomeLink>
   <nav className="desktop-nav" aria-label={t('nav.main')}>{links.map(([label,href])=><a key={href} href={href} aria-current={isNavigationCurrent(path,href)?'page':undefined}>{navLabel(label,href)}</a>)}</nav>
   <details className="ugt-divisions" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}} onKeyDown={e=>{
     if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus()}
   }}>
    <summary>{t('nav.explore')} <CaretDown size={15} aria-hidden/></summary>
    <nav aria-label={t('nav.explore')}>
      <a href="/search">{discovery('search')}</a>
      <a href="/my-tickets">{t('nav.findTicket')}</a>
      <a href="/cart">{t('nav.cartCount',{count:cartCount})}</a>
      {PROGRAMME_NAVIGATION.map(([label,href])=><a key={href} href={href} aria-current={isNavigationCurrent(path,href)?'page':undefined}>{navLabel(label,href)}</a>)}</nav>
   </details>
   <div className="header-actions">
    {/* Breaking News alerts bell: client-only, renders nothing until push is configured. */}
    <PushBell path={path}/>
    <a className="mobile-search" href={HEADER_SEARCH_HREF} aria-label={discovery('search')} aria-current={path===HEADER_SEARCH_HREF?'page':undefined}><MagnifyingGlass size={22} aria-hidden="true"/></a>
    {/* The badge only shows with something in the basket (navigation.css hides data-empty). */}
    <a className="cart-link" href="/cart" aria-label={t('nav.cartCount',{count:cartCount})} aria-current={isNavigationCurrent(path,'/cart')?'page':undefined}><ShoppingCart size={21} aria-hidden="true"/><span className="cart-count" data-empty={cartCount===0||undefined} aria-hidden="true">{cartCount}</span></a>
    <a className="tickets-link" href="/my-tickets" aria-current={isNavigationCurrent(path,'/my-tickets')?'page':undefined}><Ticket size={18} aria-hidden="true"/><span>{t('nav.findTicket')}</span></a>
    {/* Nixtio 3D label flip: the duplicate label is decorative; navigation.css gates the flip on hover:hover and motion preference. */}
    <a className="start-link" href={HEADER_CTA.href} data-header-cta><span className="header-rolling-label"><span>{t('nav.getTickets')}</span><span aria-hidden="true">{t('nav.getTickets')}</span></span><ArrowUpRight size={18} aria-hidden="true"/></a>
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
   <div className="menu-dialog-heading"><strong>{t('nav.menu')}</strong><button type="button" autoFocus onClick={closeMenu} aria-label={t('nav.close')}>{t('nav.closeVisible')}</button></div>
   {path==='/'&&<nav className="studio-menu">{links.map(([label,href])=><a key={href} href={href} onClick={closeMenu}>{navLabel(label,href)}</a>)}</nav>}
   {path==='/'&&<details className="studio-more"><summary>{t('nav.explore')}</summary>
     <a href="/search">{discovery('search')}</a><a href="/cart">{t('nav.cartCount',{count:cartCount})}</a>
     <a href="/my-tickets">{t('nav.findTicket')}</a>
     {PROGRAMME_NAVIGATION.map(([label,href])=><a key={href} href={href}>{navLabel(label,href)}</a>)}
     <a href="/contact-us">{t('contact.label')}</a>
   </details>}
   {/* 1. The sections people come for: each is one big row, with its shortcuts
       (news editions and Trending, event types, videos) as chips under it. */}
   <div className="menu-groups">{menuGroupsFor(newsMode).map(group=>{
    const [[leadLabel,leadHref],...shortcuts]=group.items,SectionIcon=SECTION_ICONS[group.title];
    return <nav key={group.title} className="menu-section" aria-label={groupLabel(group.title)}>
     <a className="menu-lead" href={leadHref} onClick={closeMenu} aria-current={menuCurrent(path,leadHref)}>{SectionIcon&&<span className="menu-icon" aria-hidden="true"><SectionIcon size={22}/></span>}<span className="menu-link-copy"><strong>{navLabel(leadLabel,leadHref)}</strong></span><span className="menu-arrow" aria-hidden="true">→</span></a>
     {shortcuts.length>0&&<div className="menu-chips">{shortcuts.map(([label,href])=><a key={href} href={href} onClick={closeMenu} aria-current={menuCurrent(path,href)}>{navLabel(label,href)}</a>)}</div>}
    </nav>;
   })}</div>
   {/* 2. The reader's own things, then 3. everything else, collapsed. */}
   <nav className="menu-chips" aria-label={t('nav.explore')}>{PROGRAMME_NAVIGATION.map(([label,href])=><a key={href} href={href} onClick={closeMenu}>{navLabel(label,href)}</a>)}</nav>
   <div className="menu-bottom"><nav className="menu-account-links" aria-label={t('nav.accountHelp')}>
    <p className="menu-heading">{t('nav.help')}</p>
    {utilityLinks.map(([label,href])=>{const RowIcon=ACCOUNT_ICONS[href];return <a key={href} className="menu-row" href={href} onClick={closeMenu} aria-current={menuCurrent(path,href)}>{RowIcon&&<span className="menu-icon" aria-hidden="true"><RowIcon size={20}/></span>}<span className="menu-link-copy">{href==='/my-tickets'?t('nav.findTicket'):navLabel(label,href)}</span></a>})}
    {/* Phones' path to Breaking News alerts (the header bell is desktop/tablet only): client-only, renders nothing until push is configured. */}
    <PushMenuEntry path={path} onOpen={closeMenu}/>
    <details className="menu-more"><summary><span>{t('nav.aboutHelp')}</span><CaretDown className="menu-more-caret" size={18} aria-hidden="true"/></summary>
     <div className="menu-more-links">{helpLinks.map(([label,href])=><a key={href} href={href} onClick={closeMenu} aria-current={menuCurrent(path,href)}>{navLabel(label,href)}</a>)}</div>
    </details>
   </nav></div>
  </dialog>
  <main id="main-content" data-public-surface={path.startsWith('/organizer')?undefined:critical?'transaction':'editorial'} inert={open} className={`application-content ${/^\/(news|events)\/.+/.test(path)?'detail-offset':''}`} tabIndex={-1}>{preview&&<NewsPreviewStrip/>}{children}</main>
  {!critical&&path!=='/'&&path!=='/reels'&&path!=='/offline'&&path!=='/apply'&&<EventPlacements events={events} initialNow={initialNow} path={path}/>}
  {!['/','/my-tickets','/support','/accessibility','/corrections','/faq','/apply'].includes(path)&&<CampaignDisplays path={path} paused={open||focus}/>}
  {!critical&&path!=='/apply'&&<BookingInvitation paused={open||focus}/>}
  <MobileAppNavigation path={path} newsMode={newsMode}/>
  {!critical&&path!=='/reels'&&path!=='/apply'&&path!=='/contact-us'&&!path.startsWith('/events')&&!open&&!focus&&<FloatingTalk/>}
  {(!critical||/^\/shop(?:\/|$)/.test(path))&&!open&&<BackToTop/>}
  <Notifications/><AppNotices/><PushPrompt/>
  {/* Client-only, once per device, after 1.2s idle; renders nothing on the server. */}
  {path!=='/'&&!ONBOARDING_EXCLUDED.test(path)&&<Onboarding path={path}/>}
  {path!=='/reels'&&!path.startsWith('/checkout')&&<ContactFooter path={path} onCookies={()=>dispatchEvent(new Event('ugt-open-cookie-settings'))} focusView={focus} onFocus={toggleFocus} form={!critical&&path!=='/apply'&&path!=='/contact-us'&&path!=='/offline'}/>}
 </>;
}
