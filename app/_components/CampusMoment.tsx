'use client';
import {useEffect,useRef,useState} from 'react';
import s from './Studio.module.css';

export default function CampusMoment(){
  const ref=useRef<HTMLVideoElement>(null);
  const [playing,setPlaying]=useState(false);
  const [failed,setFailed]=useState(false);
  const manual=useRef<boolean|null>(null);
  useEffect(()=>{
    const film=ref.current!;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const save=(navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData;
    film.muted=true;
    setPlaying(!film.paused);
    let visible=film.getBoundingClientRect().bottom>0;

    const sync=()=>{
      if(visible&&!document.hidden&&(manual.current??(!motion.matches&&!save&&document.documentElement.dataset.focusView!=='true'))){
        void film.play().catch(()=>{});
      }else film.pause();
    };
    sync();
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()});
    observer.observe(film);
    motion.addEventListener('change',sync);
    document.addEventListener('visibilitychange',sync);
    return ()=>{observer.disconnect();motion.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)};
  },[]);
  return <>
    <video ref={ref} className={s.film} autoPlay loop muted playsInline preload="auto" aria-hidden="true"
      poster="/media-library/archive/v25-hero-main-poster.webp" src="/media-library/hero-lite-v2.mp4"
      onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onError={()=>setFailed(true)}/>
    {!failed&&<button className={s.motion} type="button" aria-label={playing?'Pause highlights':'Play highlights'} onClick={()=>{
      const film=ref.current!;
      manual.current=film.paused;
      if(film.paused)void film.play().catch(()=>{});else film.pause();
    }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d={playing?'M6 4h4v16H6zm8 0h4v16h-4z':'M6 3l15 9-15 9z'}/></svg></button>}
  </>;
}
