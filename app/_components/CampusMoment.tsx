'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import s from './Studio.module.css';

export default function CampusMoment(){
  const ref=useRef<HTMLVideoElement>(null);
  const [playing,setPlaying]=useState(false);
  const [failed,setFailed]=useState(false);
  const manual=useRef<boolean|null>(null);
  const play=useCallback(()=>{const film=ref.current;if(!film)return;if(!film.getAttribute('src'))film.src='/media-library/hero-lite-v2.mp4';void film.play().catch(()=>{})},[]);
  useEffect(()=>{
    const film=ref.current!;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const touch=matchMedia('(pointer: coarse)');
    const device=navigator as Navigator & {connection?:{saveData?:boolean};deviceMemory?:number};
    const conserve=()=>motion.matches||touch.matches||device.connection?.saveData||(typeof device.deviceMemory==='number'&&device.deviceMemory<=4);
    film.muted=true;
    setPlaying(!film.paused);
    let visible=film.getBoundingClientRect().bottom>0;

    const sync=()=>{
      if(visible&&!document.hidden&&(manual.current??(!conserve()&&document.documentElement.dataset.focusView!=='true'))){
        play();
      }else film.pause();
    };
    sync();
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}):null;
    observer?.observe(film);
    motion.addEventListener?.('change',sync);
    touch.addEventListener?.('change',sync);
    document.addEventListener('visibilitychange',sync);
    return ()=>{observer?.disconnect();motion.removeEventListener?.('change',sync);touch.removeEventListener?.('change',sync);document.removeEventListener('visibilitychange',sync);film.pause();film.removeAttribute('src');film.load()};
  },[play]);
  return <>
    <video ref={ref} className={s.film} loop muted playsInline preload="none" aria-hidden="true"
      poster="/media-library/archive/v25-hero-main-poster.webp"
      onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onError={()=>setFailed(true)}/>
    {!failed&&<button className={s.motion} type="button" aria-label={playing?'Pause highlights':'Play highlights'} onClick={()=>{
      const film=ref.current!;
      manual.current=film.paused;
      if(film.paused)play();else film.pause();
    }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d={playing?'M6 4h4v16H6zm8 0h4v16h-4z':'M6 3l15 9-15 9z'}/></svg></button>}
  </>;
}
