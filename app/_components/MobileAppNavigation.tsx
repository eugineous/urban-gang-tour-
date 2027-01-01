'use client';

import {CalendarBlank,House,Images,ChatCircle,Storefront} from '@phosphor-icons/react';
import {DOCK_EXCLUDED,isNavigationCurrent} from '@/lib/site-navigation';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {programmeRendererPaths} from '../../programme-renderer-paths.mjs';
import styles from './MobileAppNavigation.module.css';

export function MobileAppNavigation({path}:{path:string;newsMode?:boolean}){
 const t=useMessages(shellMessages);
 // These only exist in the private namespaced candidate, with all destinations native.
 const candidateProgramme=!!process.env.NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE&&programmeRendererPaths.includes(path);
 if(DOCK_EXCLUDED.test(path)||(!candidateProgramme&&!/^\/(?:events|gallery(?:\/[^/]+)?|shop|about|book|contact|contact-us|apply)?\/?$/.test(path)))return null;

 const inSection=(...routes:string[])=>routes.some(route=>isNavigationCurrent(path,route));
 const entries=[
  {href:'/events',label:t('nav.dockEvents'),Icon:CalendarBlank,active:inSection('/events','/tour-stops','/ticketing')},
  {href:'/gallery',label:t('nav.gallery'),Icon:Images,active:inSection('/gallery')},
  {href:'/',label:t('nav.home'),Icon:House,active:path==='/'},
  {href:'/shop',label:t('nav.shop'),Icon:Storefront,active:inSection('/shop','/cart','/orders/track')},
  {href:'/book',label:t('nav.contact'),Icon:ChatCircle,active:inSection('/book')},
 ];
 return <nav className={styles.dock} data-mobile-app-navigation aria-label={t('nav.main')}>
  {entries.map(({href,label,Icon,active})=><a key={href} href={href} data-home={href==='/'||undefined} aria-current={active?'page':undefined}>
   <span className={styles.icon}><Icon size={22} weight={active?'fill':'regular'} aria-hidden="true"/></span>
   <span>{label}</span>
  </a>)}
 </nav>;
}
