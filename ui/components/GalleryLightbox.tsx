'use client';
// A 16:9 grid of owned gallery images with an accessible lightbox. The grid is
// server-rendered (every thumbnail is a real lazy <img>); the dialog only adds
// enlargement, arrow/swipe navigation and focus return on top.
import {useCallback, useEffect, useRef, useState} from 'react';
import {mediaMessages} from '@/ui/i18n/catalogues/media';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import type {GalleryImage} from '@/data/gallery-collections';
import styles from './Gallery.module.css';
import GalleryEngagement from './GalleryEngagement';
import {useManagedSchoolAlbum} from '@/app/gallery/useManagedSchoolAlbum';

/** Next index in a looping collection; `step` is -1 or +1. */
export function wrapIndex(index:number, step:number, count:number) {
  return count < 1 ? 0 : ((index + step) % count + count) % count;
}

type SwipePointer = {pointerId:number;isPrimary:boolean;clientX:number};

/**
 * One-finger horizontal swipe detection. Only the primary pointer starts a
 * swipe; a second finger going down (a pinch) or a pointercancel (the browser
 * taking over for pinch-zoom or scrolling) abandons it, so zooming a photo
 * never changes it. `end` returns 1 (next), -1 (previous) or 0.
 */
export function createSwipeTracker(threshold = 48) {
  let origin: {id:number;x:number} | null = null;
  return {
    start(event:SwipePointer) { origin = event.isPrimary ? {id: event.pointerId, x: event.clientX} : null; },
    end(event:SwipePointer):-1 | 0 | 1 {
      if (!origin || origin.id !== event.pointerId) return 0;
      const distance = event.clientX - origin.x;
      origin = null;
      return Math.abs(distance) > threshold ? (distance < 0 ? 1 : -1) : 0;
    },
    cancel() { origin = null; },
  };
}

/** Locks page scrolling behind the viewer; the returned function restores the previous value. */
export function lockScroll(style:{overflow:string}) {
  const previous = style.overflow;
  style.overflow = 'hidden';
  return () => { style.overflow = previous; };
}

/** Returns focus to the thumbnail that opened the viewer, once the dialog has gone. */
export function returnFocus(openers:ReadonlyArray<{focus():void} | null>, index:number | null, schedule:(run:() => void) => unknown) {
  if (index !== null) schedule(() => openers[index]?.focus());
}

export const GRID_SIZES = '(min-width: 1100px) 33vw, (min-width: 640px) 50vw, 100vw';

export function GalleryThumb({image, sizes = GRID_SIZES, eager = false, fit = 'cover'}:{image:GalleryImage;sizes?:string;eager?:boolean;fit?:'cover'|'contain'}) {
  return <img
    lang="en-KE" src={image.display} srcSet={image.srcSet || undefined} sizes={image.srcSet ? sizes : undefined}
    alt={image.alt} width={image.width} height={image.height}
    loading={eager ? 'eager' : 'lazy'} decoding="async"
    className={fit === 'contain' ? styles.contain : undefined}
    style={fit === 'cover' ? {objectPosition: image.objectPosition} : undefined}
  />;
}

export function GalleryLightbox({images:archiveImages, title, variant = 'photo',schoolSlug}:{images:GalleryImage[];title:string;variant?:'photo'|'poster';schoolSlug?:string}) {
  const t = useMessages(mediaMessages);
  const managed=useManagedSchoolAlbum(schoolSlug||'',variant==='photo'&&!!schoolSlug);
  const images=(managed.rows.length?[...archiveImages,...managed.rows]:archiveImages) as Array<GalleryImage&{managedPhotoId?:string}>;
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const openers = useRef<Array<HTMLButtonElement | null>>([]);
  const swipe = useRef(createSwipeTracker());
  const count = images.length;
  const current = open === null ? undefined : images[open];

  const move = useCallback((step:number) => setOpen(index => index === null ? null : wrapIndex(index, step, count)), [count]);
  const close = useCallback(() => dialog.current?.close(), []);

  const isOpen = open !== null;
  useEffect(() => {
    if (!isOpen || !dialog.current) return;
    if (!dialog.current.open) dialog.current.showModal();
    return lockScroll(document.body.style);
  }, [isOpen]);

  // Warm the neighbours so arrowing through a collection does not flash.
  useEffect(() => {
    if (open === null || count < 2) return;
    for (const step of [-1, 1]) {
      const next = images[wrapIndex(open, step, count)];
      const preload = new Image();
      if (next.srcSet) { preload.sizes = '100vw'; preload.srcset = next.srcSet; }
      preload.src = next.display;
    }
  }, [open, images, count]);

  const onClose = () => {
    const index = open;
    setOpen(null);
    swipe.current.cancel();
    returnFocus(openers.current, index, run => requestAnimationFrame(run));
  };

  return <>
    <ul className={variant === 'poster' ? `${styles.grid} ${styles.posterGrid}` : styles.grid} role="list">
      {images.map((image, index) => <li key={image.id}>
        <button
          type="button" className={styles.card} ref={element => { openers.current[index] = element; }}
          onClick={() => setOpen(index)}
          aria-label={t(variant === 'poster' ? 'openPoster' : 'openPhoto', {title, index: index + 1})}
          aria-haspopup="dialog"
        >
          <GalleryThumb image={image} fit={variant === 'poster' ? 'contain' : 'cover'}/>
        </button>
      </li>)}
    </ul>
    {schoolSlug&&managed.retry&&<button className="button secondary" type="button" onClick={managed.retryLoad}>Retry photos</button>}
    {schoolSlug&&managed.next&&!managed.retry&&<button className="button secondary" type="button" disabled={managed.busy} onClick={()=>{if(managed.replaceNext)setOpen(null);managed.loadNext();}}>{managed.busy?'Loading photos…':managed.replaceNext?'Next photos':'More photos'}</button>}
    <dialog
      ref={dialog} className={styles.viewer} aria-label={t('photoViewer')} onClose={onClose}
      onClick={event => { if (event.target === event.currentTarget) close(); }}
      onKeyDown={event => {
        if((event.target as HTMLElement|undefined)?.closest?.('input,textarea,select,[contenteditable], [aria-label="Urban Gang Tour website feedback"]'))return;
        if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); move(1); }
      }}
      onPointerDown={event => swipe.current.start(event)}
      onPointerUp={event => { const step = swipe.current.end(event); if (step) move(step); }}
      onPointerCancel={() => swipe.current.cancel()}
    >
      {current && <>
        <div className={styles.viewerBar}>
          <span aria-live="polite">{t('index', {index: (open ?? 0) + 1, count})}</span>
          {!current.managedPhotoId&&<a href={current.src} target="_blank" rel="noopener">{t('fullImage')}</a>}
          <button type="button" autoFocus onClick={close}>{t('close')}</button>
        </div>
        <figure className={styles.viewerFigure}>
          <img
            key={current.id} lang="en-KE" src={current.display} srcSet={current.srcSet || undefined}
            sizes={current.srcSet ? '100vw' : undefined} alt={current.alt}
            width={current.width} height={current.height} decoding="async"
          />
          <figcaption lang="en-KE">{current.caption}{current.managedPhotoId&&<GalleryEngagement key={current.managedPhotoId} id={current.managedPhotoId}/>}</figcaption>
        </figure>
        {count > 1 && <div className={styles.viewerNav}>
          <button type="button" onClick={() => move(-1)} aria-label={t('previousImage')}>←</button>
          <button type="button" onClick={() => move(1)} aria-label={t('nextImage')}>→</button>
        </div>}
      </>}
    </dialog>
  </>;
}
