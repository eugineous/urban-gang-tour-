'use client';
import {useEffect,useRef,useState,type ImgHTMLAttributes,type ReactNode} from 'react';

type Props=ImgHTMLAttributes<HTMLImageElement>&{src:string;original?:string;fallback?:ReactNode;onFallback?:()=>void};

/**
 * A resized image that never leaves a blank or broken box. If the resized copy
 * fails it retries the `original` once, and if that fails too it gives way to
 * `fallback` (the branded tile), or disappears when there is none.
 * `onFallback` lets a parent react when no image could be shown at all.
 */
export function FallbackImage({src,srcSet,sizes,original,fallback,onFallback,...props}:Props){
  const ref=useRef<HTMLImageElement>(null),[stage,setStage]=useState(0);
  const retry=stage===0&&original&&original!==src;
  // An image that failed before hydration never reaches React's onError, so
  // ask the browser to resolve it again now that the handler is attached.
  useEffect(()=>{const img=ref.current;if(img&&img.complete&&img.naturalWidth===0)img.src=img.getAttribute('src')||''},[]);
  const giveUp=()=>{setStage(2);onFallback?.()};
  if(stage===2)return fallback??null;
  return stage===1
    ?<img ref={ref} {...props} key="original" src={original} onError={giveUp}/>
    :<img ref={ref} {...props} src={src} srcSet={srcSet||undefined} sizes={srcSet?sizes:undefined} onError={()=>retry?setStage(1):giveUp()}/>;
}
