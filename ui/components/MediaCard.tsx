'use client';
import {useEffect,useRef,type CSSProperties,type ReactNode} from 'react';
import {FallbackImage} from '@/app/_components/FallbackImage';
import styles from './MediaCard.module.css';

export type MediaRatio='16/9'|'3/4'|'1/1';

export type MediaCardProps={
  src:string;
  alt:string;
  ratio?:MediaRatio;
  srcSet?:string;
  sizes?:string;
  /** Full-size source retried once when the resized copy fails. */
  original?:string;
  /** CSS object-position focal point, e.g. '50% 30%'. Defaults to centre. */
  objectPosition?:string;
  /** 'contain' shows the whole image over a blurred copy (for posters with text). */
  fit?:'cover'|'contain';
  /** Above-the-fold image: eager, high fetch priority. */
  priority?:boolean;
  kicker?:ReactNode;
  title?:ReactNode;
  titleAs?:'h2'|'h3'|'p';
  meta?:ReactNode;
  className?:string;
  style?:CSSProperties;
  /** Shown inside the frame when both the resized and the original image fail. */
  fallback?:ReactNode;
};

const INTRINSIC:Record<MediaRatio,[number,number]>={'16/9':[1600,900],'3/4':[900,1200],'1/1':[1200,1200]};

/**
 * One rounded media frame (radius 20px, #E5E5E5 placeholder, object-fit cover)
 * for news and event imagery. Server markup is fully visible: the fade-in is
 * only armed after hydration for an image that has not loaded yet, and never
 * under reduced motion. With a kicker, title or meta the frame gets top and
 * bottom scrims and white overlay type.
 */
export function MediaCard({src,alt,ratio='16/9',srcSet,sizes,original,objectPosition,fit='cover',priority=false,kicker,title,titleAs:Title='h3',meta,className,style,fallback}:MediaCardProps){
  const ref=useRef<HTMLDivElement>(null);
  const overlay=Boolean(kicker||title||meta);
  const [width,height]=INTRINSIC[ratio];

  useEffect(()=>{
    const root=ref.current,img=root?.querySelector<HTMLImageElement>('img[data-media-image]');
    if(!root||!img||img.complete)return;
    try{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return}catch{}
    root.setAttribute('data-fade','in');
    const done=()=>root.setAttribute('data-fade','done');
    img.addEventListener('load',done,{once:true});
    img.addEventListener('error',done,{once:true});
    return ()=>{img.removeEventListener('load',done);img.removeEventListener('error',done)};
  },[src]);

  return <div ref={ref} className={[styles.root,className].filter(Boolean).join(' ')} data-ratio={ratio} data-fit={fit} data-overlay={overlay||undefined} data-media-card="" style={style}>
    {fit==='contain'&&<img className={styles.backdrop} src={src} alt="" aria-hidden="true" loading={priority?'eager':'lazy'} decoding="async" onError={event=>{event.currentTarget.hidden=true}}/>}
    <FallbackImage key={src} className={styles.img} data-media-image="" src={src} srcSet={srcSet} sizes={sizes} original={original} fallback={fallback} alt={alt}
      width={width} height={height} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async"
      style={objectPosition?{objectPosition}:undefined}/>
    {overlay&&<>
      <span className={styles.scrimTop} aria-hidden="true"/>
      <span className={styles.scrimBottom} aria-hidden="true"/>
      <div className={styles.overlay}>
        {kicker&&<p className={styles.kicker}>{kicker}</p>}
        {title&&<Title className={styles.title}>{title}</Title>}
        {meta&&<p className={styles.meta}>{meta}</p>}
      </div>
    </>}
  </div>;
}
