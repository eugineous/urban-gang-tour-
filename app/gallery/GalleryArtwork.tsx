'use client';

import {useState} from 'react';
import styles from './gallery.module.css';

/** An existing published asset, not generated imagery. If the exact recorded
 * artwork is missing or fails to decode, the card still identifies its actual
 * album or film through a clearly labelled, title-specific graphic. */
export default function GalleryArtwork({title,category,src,srcSet,originalSrc,width,height,alt='',position='50% 50%',eager=false}:{title:string;category:string;src?:string;srcSet?:string;originalSrc?:string;width?:number;height?:number;alt?:string;position?:string;eager?:boolean}){
 const [attempt,setAttempt]=useState(0);
 const choices=[...(src?[{src,srcSet}]:[]),...(originalSrc&&(originalSrc!==src||srcSet)?[{src:originalSrc,srcSet:undefined}]:[])];
 const choice=choices[attempt];
 const failure=()=>setAttempt(current=>current===attempt?current+1:current);
 return <span className={styles.artwork} data-artwork-state={choice?'recorded':'fallback'} data-artwork-origin={choice?(attempt?'original':'primary'):'graphic'} data-artwork-title={title}>
   <span className={styles.titleArtwork} aria-hidden="true"><small>Urban Gang Tour · {category}</small><strong>{title}</strong><span>Archive artwork</span></span>
   {choice&&<img key={attempt} src={choice.src} srcSet={choice.srcSet||undefined} sizes={choice.srcSet?'(max-width: 640px) 46vw, (max-width: 1000px) 30vw, 24vw':undefined} width={width} height={height} alt={alt} loading={eager?'eager':'lazy'} decoding="async" style={{objectPosition:position}} onError={failure} ref={node=>{if(node?.complete&&!node.naturalWidth)failure()}}/>}
 </span>;
}
