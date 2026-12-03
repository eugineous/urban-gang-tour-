'use client';
// Films an admin published from the Control Room (an owned MP4 upload or a link
// to our own YouTube upload). Same cocoon cards as the gallery: a fixed 16:9
// frame, a YouTube poster that loads nothing from YouTube until tapped, and
// MP4s with preload="none" that never start by themselves.
import {useState} from 'react';
import type {PublicGalleryPhoto} from '@/lib/server/published-gallery';
import {youtubeVideoId} from '@/lib/managed-video';
import {youtubeEmbed, youtubeThumbnail} from '@/lib/shared/video-library';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {managedMediaMessages} from '@/ui/i18n/catalogues/managed-media';
import styles from './ManagedFilms.module.css';
export default function ManagedFilms({films,initialFilm=''}:{films:PublicGalleryPhoto[];initialFilm?:string}){
 const t=useMessages(managedMediaMessages),[active,setActive]=useState<string|null>(null),[limit,setLimit]=useState(12);
 const ordered=[...films].sort((a,b)=>Number(String(b.id)===initialFilm)-Number(String(a.id)===initialFilm));
 return <section className="wrap section" aria-labelledby="published-films-title"><h2 id="published-films-title">{t('title')}</h2><ul className={styles.grid}>{ordered.slice(0,limit).map(film=>{
  const id=film.mediaType==='youtube'?youtubeVideoId(film.url):null,title=film.caption||film.category||t('play');
  return <li key={film.id}><figure id={'uploaded-film-'+film.id} className={styles.film}>
   <div className={styles.frame}>{id?active===id
    ?<iframe src={youtubeEmbed(id)} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>
    :<button type="button" className={styles.load} onClick={()=>setActive(id)} aria-label={`${t('play')}: ${title}`}><img src={youtubeThumbnail(id)} alt="" width={320} height={180} loading="lazy" decoding="async"/><span className={styles.play} aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path fill="currentColor" d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg></span><small>{t('youtube')}</small></button>
    :<video src={film.url} controls preload="none" playsInline aria-label={film.altText||title}/>}</div>
   <figcaption lang="en-KE">{title}</figcaption>
   <a href={film.url} target="_blank" rel="noopener noreferrer">{t('open')}</a>
  </figure></li>;
 })}</ul>{limit<films.length&&<button className="button secondary" type="button" onClick={()=>setLimit(value=>value+12)}>{t('more')}</button>}</section>;
}
