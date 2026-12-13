'use client';
import {useEffect,type RefObject} from 'react';

/**
 * Sets data-elevated on the header once the page has scrolled past `threshold`.
 * It writes the attribute directly (no React state, so the shell never
 * re-renders on scroll), reads only window.scrollY inside one rAF per frame,
 * and touches the DOM only when the value actually flips. The server markup has
 * no data-elevated attribute, which the stylesheet treats as "at the top".
 * The 8px default (was 100px) gives the fixed desktop header its white surface
 * before any page text can slide under the transparent nav pill and actions.
 */
export function HeaderScroll({target,threshold=8}:{target:RefObject<HTMLElement|null>;threshold?:number}){
 useEffect(()=>{
  const header=target.current;if(!header)return;
  let frame=0,last:boolean|undefined;
  const update=()=>{
   frame=0;
   const elevated=window.scrollY>threshold;
   if(elevated===last)return;
   last=elevated;header.setAttribute('data-elevated',String(elevated));
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)};
  update();
  window.addEventListener('scroll',schedule,{passive:true});
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',schedule)};
 },[target,threshold]);
 return null;
}
export default HeaderScroll;
