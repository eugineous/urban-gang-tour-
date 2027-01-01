'use client';

import {useState} from 'react';
import styles from './gallery.module.css';

/** An existing published asset, not generated imagery. If the exact recorded
 * artwork is missing or fails to decode, the card still identifies its actual
 * album or film through a clearly labelled, title-specific graphic. */
export default function GalleryArtwork({title,category,src,srcSet,width,height,alt='',position='50% 50%',eager=false}:{title:string;category:string;src?:string;srcSet?:string;width?:number;height?:number;alt?:string;position?:string;eager?:boolean}){
 const [failed,setFailed]=useState(false);
 return <span className={styles.artwork} data-artwork-state={failed||!src?'fallback':'recorded'} data-artwork-title={title}>
   <span className={styles.titleArtwork} aria-hidden="true"><small>Urban Gang Tour · {category}</small><strong>{title}</strong><span>Archive artwork</span></span>
   {src&&!failed&&<img src={src} srcSet={srcSet||undefined} sizes={srcSet?'(max-width: 640px) 46vw, (max-width: 1000px) 30vw, 24vw':undefined} width={width} height={height} alt={alt} loading={eager?'eager':'lazy'} decoding="async" style={{objectPosition:position}} onError={()=>setFailed(true)} ref={node=>{if(node?.complete&&!node.naturalWidth)setFailed(true)}}/>}
 </span>;
}
