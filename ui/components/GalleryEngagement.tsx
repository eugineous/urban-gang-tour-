'use client';
import {useEffect,useState,useRef} from 'react';
import styles from './GalleryEngagement.module.css';
type Result={ok:true;eligible:boolean;downloadable:boolean;downloadUrl?:string;likes?:number;liked?:boolean;comments?:{id:string;body:string;createdAt:string}[]};
const API='/api/site-data/gallery-engagement';
const possible=(id:string)=>/^[1-9]\d{0,9}$/.test(id)&&Number(id)<=2147483647;
export default function GalleryEngagement({id}:{id:string}) {
 const [result,setResult]=useState<Result|null>(null),[loadedId,setLoadedId]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[body,setBody]=useState(''),[safe,setSafe]=useState(false),[show,setShow]=useState(false);
 const seq=useRef(0),pending=useRef(false);
 useEffect(()=>{
  const n=++seq.current,abort=new AbortController();setResult(null);setLoadedId('');setNotice('');setBusy(false);pending.current=false;setBody('');setSafe(false);setShow(false);
  if(possible(id))void fetch(API+'?id='+encodeURIComponent(id),{cache:'no-store',signal:abort.signal}).then(async r=>{const j=await r.json();if(n!==seq.current)return;if(!r.ok||j?.ok!==true)throw Error('unavailable');setResult(j);setLoadedId(id)}).catch(()=>{if(n===seq.current&&!abort.signal.aborted){setLoadedId(id);setNotice('Feedback is temporarily unavailable.')}});
  return()=>{abort.abort();if(n===seq.current)seq.current++};
 },[id]);
 async function act(payload:Record<string,unknown>){
  if(pending.current||!result?.eligible||loadedId!==id)return;
  const n=seq.current;pending.current=true;setBusy(true);setNotice('');
  try{
   const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,...payload})});
   const j=await r.json().catch(()=>null);if(n!==seq.current)return;
   if(!r.ok||j?.ok!==true){
    if([403,404,503].includes(r.status)){setResult(null);setNotice('Feedback unavailable. Open this media again to recheck.')}
    else setNotice(j?.error==='unsafe_comment'?'Please remove contact details, links, numbers and identifying information.':j?.error==='daily_comment_limit'?'One comment per asset per day.':'Could not verify the action. Please try again later.');
    return;
   }
   if(payload.action==='comment'){if(r.status!==202||j.status!=='pending')throw Error('unexpected');setBody('');setSafe(false);setNotice('Comment submitted for moderation. It is not public yet.')}
   else if(j.eligible===true&&typeof j.likes==='number'&&typeof j.liked==='boolean')setResult(j);
   else {setResult(null);setNotice('Feedback availability changed.')}
  }catch{if(n===seq.current){setResult(null);setNotice('Could not verify the result. Reopen the media to check.')}}finally{if(n===seq.current){pending.current=false;setBusy(false)}}
 }
 if(!possible(id)||loadedId!==id)return null;
 if(!result?.eligible&&!result?.downloadable)return notice?<p className={styles.notice} role="status">{notice}</p>:null;
 const verifiedLikes=result.eligible&&typeof result.likes==='number'&&Number.isSafeInteger(result.likes)&&result.likes>=0&&typeof result.liked==='boolean';
 return <section className={styles.engagement} aria-label="Urban Gang Tour website feedback">
  <div className={styles.actions}>
   {verifiedLikes&&<button type="button" aria-pressed={result.liked} disabled={busy} onClick={()=>act({action:'like',liked:!result.liked})}>{result.liked?'♥':'♡'} Like · {result.likes}</button>}
   {result.eligible&&<button type="button" aria-expanded={show} onClick={()=>setShow(v=>!v)}>Comments{Array.isArray(result.comments)&&result.comments.length>0?` (${result.comments.length===50?'50+':result.comments.length})`:''}</button>}
   {result.downloadable&&result.downloadUrl===API+'?id='+id+'&download=1'&&<a href={result.downloadUrl}>↓ Download</a>}
  </div>
  {result.eligible&&show&&<div className={styles.comments}><p>UGT website comments, not social platform replies.</p>
   {result.comments?.map(c=><p key={c.id} className={styles.comment}>{c.body}</p>)}
   {result.comments?.length===0&&<p>No approved comments yet.</p>}
   <form onSubmit={e=>{e.preventDefault();void act({action:'comment',body,confirmNoPersonalInfo:safe})}}>
    <label>Leave feedback (no names, student details, personal information, or links)<textarea required minLength={2} maxLength={160} value={body} onChange={e=>setBody(e.target.value)}/></label>
    <label className={styles.check}><input type="checkbox" checked={safe} onChange={e=>setSafe(e.target.checked)}/> Contains no identifying or private information.</label>
    <button type="submit" disabled={busy||!safe||body.trim().length<2}>Submit for moderation</button>
   </form>
  </div>}{notice&&<p className={styles.notice} role="status">{notice}</p>}
 </section>
}
