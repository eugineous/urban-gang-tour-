'use client';
import {Images,CalendarBlank,Ticket,Storefront,Newspaper,DotsThreeOutline} from '@phosphor-icons/react';
import type {MouseEventHandler} from 'react';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {DOCK_EXCLUDED} from '@/lib/site-navigation';
import styles from './MobileAppNavigation.module.css';
/**
 * Phone dock: the three jobs people come for (News, Events, Shop), their
 * tickets, and More, which opens the site drawer. Home is the header logo and
 * never takes a slot; with the newsroom off, Gallery replaces News. Labels use
 * the short dock keys (nav.dockNews, nav.dockEvents) so they fit 53px at 320px.
 */
export function MobileAppNavigation({path,newsMode=false,menuOpen=false,onMore}:{path:string;newsMode?:boolean;menuOpen?:boolean;onMore?:MouseEventHandler<HTMLButtonElement>}){
 const t=useMessages(shellMessages);
 if(DOCK_EXCLUDED.test(path))return null;
 const within=(route:string)=>path===route||path.startsWith(route+'/');
 const entries=[
  newsMode?{href:'/news',label:t('nav.dockNews'),Icon:Newspaper,active:within('/news')||within('/for-you')||within('/news-preferences')}:{href:'/gallery',label:t('nav.gallery'),Icon:Images,active:within('/gallery')||within('/watch')||within('/portfolio')},
  {href:'/events',label:t('nav.dockEvents'),Icon:CalendarBlank,active:within('/events')||within('/tour-stops')||within('/ticketing')},
  {href:'/my-tickets',label:t('nav.ticketsShort'),Icon:Ticket,active:within('/my-tickets')||within('/account')},
  {href:'/shop',label:t('nav.shop'),Icon:Storefront,active:within('/shop')||within('/cart')||within('/orders/track')},
 ];
 return <nav className={styles.dock} data-mobile-app-navigation aria-label={t('nav.main')}>
  {entries.map(({href,label,Icon,active})=><a key={href} href={href} aria-current={active?'page':undefined}><Icon size={24} weight={active?'fill':'regular'} aria-hidden="true"/><span>{label}</span></a>)}
  <button type="button" className={styles.more} aria-haspopup="dialog" aria-controls="site-menu" aria-expanded={menuOpen} onClick={onMore}><DotsThreeOutline size={24} weight={menuOpen?'fill':'regular'} aria-hidden="true"/><span>{t('nav.more')}</span></button>
 </nav>;
}
