'use client';

import {CalendarBlank,House,Images,Newspaper,Storefront,Ticket} from '@phosphor-icons/react';
import {DOCK_EXCLUDED,isNavigationCurrent} from '@/lib/site-navigation';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import styles from './MobileAppNavigation.module.css';

export function MobileAppNavigation({path,newsMode=false}:{path:string;newsMode?:boolean}){
 const t=useMessages(shellMessages);
 if(DOCK_EXCLUDED.test(path))return null;

 const inSection=(...routes:string[])=>routes.some(route=>isNavigationCurrent(path,route));
 const entries=[
  newsMode
   ? {href:'/news',label:t('nav.dockNews'),Icon:Newspaper,active:inSection('/news','/for-you','/news-preferences')}
   : {href:'/gallery',label:t('nav.gallery'),Icon:Images,active:inSection('/gallery','/watch','/portfolio')},
  {href:'/events',label:t('nav.dockEvents'),Icon:CalendarBlank,active:inSection('/events','/tour-stops','/ticketing')},
  {href:'/',label:t('nav.home'),Icon:House,active:path==='/'},
  {href:'/shop',label:t('nav.shop'),Icon:Storefront,active:inSection('/shop','/cart','/orders/track')},
  {href:'/my-tickets',label:t('nav.ticketsShort'),Icon:Ticket,active:inSection('/my-tickets','/account')},
 ];
 return <nav className={styles.dock} data-mobile-app-navigation aria-label={t('nav.main')}>
  {entries.map(({href,label,Icon,active})=><a key={href} href={href} data-home={href==='/'||undefined} aria-current={active?'page':undefined}>
   <span className={styles.icon}><Icon size={22} weight={active?'fill':'regular'} aria-hidden="true"/></span>
   <span>{label}</span>
  </a>)}
 </nav>;
}
