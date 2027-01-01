'use client';
import {MessageText} from '@/ui/i18n/MessageText';
import {discoveryMessages} from '@/ui/i18n/catalogues/discovery';

import {useInterfaceLanguage,useMessages} from '@/ui/i18n/LanguageProvider';
import {formatCalendarDay,formatKes} from '@/lib/i18n/format';
import type {InterfaceLocale} from '@/lib/i18n/locale';
import {useState,type CSSProperties,type ReactNode} from 'react';
import Link from './DocumentLink';
import {normalizePosterUrl, partnerAdmission, posterUrl, publicPartnerDetails} from '../../lib/partner-events';
import {ownedEventPresentation, type OwnedEvent} from '../lib/owned-event-presentation';
import {FallbackImage} from '@/app/_components/FallbackImage';
import {cfImage,cfSrcSetWidths} from '@/lib/img';
import {MediaCard} from './MediaCard';
import styles from './EventPosterCard.module.css';

// Posters are requested resized; a failed resize retries the original once.
const POSTER_WIDTHS=[320,480,720] as const;
const POSTER_SIZES='(max-width:639px) 46vw, 280px';
const POSTER_SIZES_FEATURED='(max-width:639px) 92vw, 420px';
const BANNER_WIDTHS=[480,720,960,1440] as const;

const text=(value:unknown) => typeof value==='string' ? value.trim() : '';

export function eventDateBadge(event:OwnedEvent, now:number,locale:InterfaceLocale='en') {
  const view=ownedEventPresentation(event, now);
  if (!view.dateTime) return null;
  const date=new Date(view.dateTime+'T12:00:00+03:00');
  return {
    dateTime:view.dateTime,
    day:new Intl.DateTimeFormat(locale==='en'?'en-KE':locale,{day:'numeric',timeZone:'Africa/Nairobi'}).format(date),
    month:new Intl.DateTimeFormat(locale==='en'?'en-KE':locale,{month:'short',timeZone:'Africa/Nairobi'}).format(date),
    weekday:new Intl.DateTimeFormat(locale==='en'?'en-KE':locale,{weekday:'short',timeZone:'Africa/Nairobi'}).format(date),
  };
}

/** Never turn missing inventory, an unknown admission type, or an old date into a free ticket. */
export function eventCardPrice(event:OwnedEvent, now:number, availabilityCurrent=true) {
  const view=ownedEventPresentation(event, now);
  if (view.past || !['published','ongoing'].includes(text(event.status))) return view.label;
  if (event.kind==='partner') {
    const details=publicPartnerDetails(event.partnerDetails);
    return details ? partnerAdmission(details,!!view.dateTime) : 'Entry details to be confirmed';
  }
  if (event.kind==='school') return 'School tour stop';
  if (!availabilityCurrent) return 'Check latest availability';
  if (view.sellable && Array.isArray(event.tiers)) {
    const prices=event.tiers.filter((tier:unknown):tier is Record<string,unknown> => !!tier && typeof tier==='object' && !Array.isArray(tier))
      .filter(tier => tier.sellable===true && typeof tier.price==='number' && Number.isFinite(tier.price) && tier.price>=0)
      .map(tier => tier.price as number);
    if (prices.length) {
      const min=Math.min(...prices);
      return min===0 ? 'Free tickets' : 'from KES '+min.toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2});
    }
  }
  return view.sellable ? 'View ticket options' : view.label;
}

export function EventPosterCard({event, now, availabilityCurrent=true, featured=false,directory=false}:{event:OwnedEvent;now:number;availabilityCurrent?:boolean;featured?:boolean;directory?:boolean}) {
  const {locale}=useInterfaceLanguage(),t=useMessages(discoveryMessages);
  const view=ownedEventPresentation(event, now);
  const image=normalizePosterUrl(text(event.image));
  const [failedImage, setFailedImage]=useState('');
  const hasImage=Boolean(image && posterUrl(image) && failedImage!==image);
  const date=eventDateBadge(event, now,locale);
  const name=text(event.name);
  const statusMessage=eventStatusMessage(event,now);
  const partner=event.kind==='partner'?publicPartnerDetails(event.partnerDetails):null;
  const prices=Array.isArray(event.tiers)?event.tiers.filter((tier:unknown):tier is Record<string,unknown>=>!!tier&&typeof tier==='object'&&!Array.isArray(tier)).filter(tier=>tier.sellable===true&&typeof tier.price==='number'&&Number.isFinite(tier.price)&&tier.price>=0).map(tier=>tier.price as number):[];
  const price=view.past||!['published','ongoing'].includes(text(event.status))?t(statusMessage):event.kind==='partner'?t(event.status==='ongoing'&&partner?admissionMessage[partner.admission]:statusMessage):view.school?t('status.school'):!availabilityCurrent?t('card.check'):view.sellable&&prices.length?(Math.min(...prices)===0?t('card.free'):t('card.from',{amount:formatKes(Math.min(...prices),locale)!})):t(view.sellable?'card.ticketOptions':statusMessage);
  const action=!availabilityCurrent?'card.latest':!/^\/events\//.test(view.href)?view.school?'action.school':'action.ask':view.onlineCheckoutAvailable?'action.tickets':'action.details';
  const label=t(!availabilityCurrent&&view.onlineCheckoutAvailable?'card.check':statusMessage);
  const venue=[text(event.venue),text(event.city)].filter((value,index,values) => !!value && values.indexOf(value)===index).join(', ');
  // The poster sits whole (contain) in a fixed 4:5 rounded frame over a small
  // blurred copy of itself, so poster text is never cropped and no card shows
  // letterbox bars. Copy sits under the frame, never on top of the artwork.
  const card=<Link href={view.href} className={styles.card} data-featured={featured || undefined} data-directory={directory||undefined} data-has-artwork={hasImage} aria-label={name+' — '+t(action)}>
    <div className={styles.frame}>
      {hasImage && <img className={styles.backdrop} src={cfImage(image,64)} alt="" aria-hidden="true" loading="lazy" decoding="async" onError={event => {event.currentTarget.hidden=true}}/>}
      {hasImage && <FallbackImage key={image} className={styles.poster} src={cfImage(image,480)} srcSet={cfSrcSetWidths(image,POSTER_WIDTHS)} sizes={featured?POSTER_SIZES_FEATURED:POSTER_SIZES} original={image} alt={t('card.image',{name})} width={600} height={750} loading={featured?'eager':'lazy'} decoding="async" onFallback={() => setFailedImage(image)}/>}
      {!hasImage && <p className={styles.artworkState}>{directory&&<img className={styles.placeholderLogo} src="/assets/ugt-logo.png" alt="" width={64} height={48} loading="lazy"/>}{t(image?'card.artworkUnavailable':'card.artworkFollow')}</p>}
      {date ? <time className={styles.dateBadge} dateTime={date.dateTime} aria-label={formatCalendarDay(date.dateTime,locale)||undefined}><span>{date.day}</span><strong>{date.month}</strong><small>{date.weekday}</small></time> : <span className={styles.unconfirmedDate}>{t(view.past?'events.undated':'date.follow')}</span>}
    </div>
    <div className={styles.content}>
      <h3 title={name} lang="en-KE">{name}</h3>
      <p className={styles.venue}>{venue?<span lang="en-KE" title={venue}>{venue}</span>:t('card.venue')}</p>
      <p className={styles.price}>{price}</p>
      {price!==label && <small className={styles.status}>{label}</small>}
    </div>
  </Link>;
  return view.recapHref
    ? <article className={styles.archive}>{card}<Link className={styles.recap} href={view.recapHref} aria-label={t('action.recap')+' — '+name}>{t('action.recap')}</Link></article>
    : card;
}

export const admissionMessage={free:'admission.free',invitation:'admission.invitation',unconfirmed:'card.entry',external:'admission.external'} as const;
/** Finite semantic display binding. Authored records are never lookup keys. */
export function eventStatusMessage(event:OwnedEvent,now:number):keyof typeof discoveryMessages.en {
 const view=ownedEventPresentation(event,now),status=String(event.status);
 if(view.past)return status==='completed'?view.school?'status.completedSchool':'status.completed':'details.archiveLabel';
 if(event.kind==='partner'&&(status==='published'||status==='announced'&&view.dateTime)){
  const partner=publicPartnerDetails(event.partnerDetails);
  if(partner)return partner.admission==='unconfirmed'&&view.dateTime?'status.entryPending':admissionMessage[partner.admission];
 }
 if(status==='published'){
  return view.school?'status.school':view.sellable?view.onlineCheckoutAvailable?'status.onSale':'status.onlineUnavailable':'status.published';
 }
 const keys={announced:'status.announced',ongoing:'status.ongoing',sales_paused:'status.sales_paused',sold_out:'status.sold_out',postponed:'status.postponed',rescheduled:'status.rescheduled'} as const;
 return keys[status as keyof typeof keys]||'status.update';
}
export function EventStatus({event,now}:{event:OwnedEvent;now:number}){return <MessageText catalogue={discoveryMessages} message={eventStatusMessage(event,now)}/>}

/** The artwork the event detail banner may show, or '' for unsafe or missing values. */
export function eventBannerImage(value:unknown):string {
 const image=normalizePosterUrl(text(value));
 return image&&posterUrl(image)?image:'';
}
/**
 * Event detail banner: a 16:9 rounded MediaCard that shows the whole poster
 * (contain) over a blurred copy, so poster text is never cropped. `fallback`
 * (the branded placeholder) renders when there is no safe artwork.
 */
export function EventBannerImage({name,image,style,fallback=null}:{name:string;image:string;style?:CSSProperties;fallback?:ReactNode}){
 const t=useMessages(discoveryMessages),src=eventBannerImage(image);
 if(!src)return <>{fallback}</>;
 return <MediaCard ratio="16/9" fit="contain" priority src={cfImage(src,960)} srcSet={cfSrcSetWidths(src,BANNER_WIDTHS)||undefined} sizes="(max-width:1000px) 92vw, 600px" original={src} alt={t('card.image',{name})} style={style} fallback={fallback}/>;
}
