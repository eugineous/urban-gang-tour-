'use client';

import {useEffect,useRef} from 'react';
import styles from './HomeFront.module.css';

/** Eight seconds of silent footage from the Campus Rave archive. */
export default function CampusMoment(){
  const ref=useRef<HTMLVideoElement>(null);
  useEffect(()=>{
    const clip=ref.current;
    if(!clip)return;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const connection=(navigator as Navigator & {connection?:{saveData?:boolean}}).connection;
    const pause=()=>{if(motion.matches||document.hidden)clip.pause()};
    if(!motion.matches&&!document.hidden&&!connection?.saveData&&document.documentElement.dataset.focusView!=='true'){
      clip.muted=true;
      void clip.play().catch(()=>{/* Native controls remain available in Low Power Mode. */});
    }
    motion.addEventListener('change',pause);
    document.addEventListener('visibilitychange',pause);
    return ()=>{motion.removeEventListener('change',pause);document.removeEventListener('visibilitychange',pause)};
  },[]);
  return <video ref={ref} className={styles.moment} width={854} height={480} controls muted playsInline preload="none"
    aria-label="Campus Rave highlights. Performers, the crowd and a runway walk. Silent video, eight seconds."
    poster="/media-library/archive/v25-hero-main-poster.webp" src="/media-library/hero-lite-v2.mp4">
    <a href="/gallery?type=videos">Watch tour highlights</a>
  </video>;
}
