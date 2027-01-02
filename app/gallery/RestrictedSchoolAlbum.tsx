'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import styles from './RestrictedSchoolAlbum.module.css';
type Asset={id:string;thumbnail:string;view:string;download:string};
type Props={slug:string;restrictedAvailable:boolean;allowInvitationFragment?:boolean};
const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const idPattern=/^[a-f0-9]{32}$/;
function assetsFrom(value:unknown):Asset[]|null{
 if(!value||typeof value!=='object'||!('ok' in value)||value.ok!==true||!('assets' in value)||!Array.isArray(value.assets)||value.assets.length>500)return null;
 return value.assets.every((a:Asset)=>a&&idPattern.test(a.id)&&a.thumbnail==='/school-photos/asset/'+a.id+'/thumbnail'&&a.view==='/school-photos/asset/'+a.id+'/view'&&a.download==='/school-photos/asset/'+a.id+'/download')?value.assets:null;
}
// Do not mount with restrictedAvailable=true unless server-verified metadata
// confirms this existing canonical school album's private handoff permission.
// Public photos and downloads are not wrapped in this component.
export function useVerifiedRestrictedAvailability(slug:string,knownSchoolAlbum:boolean){
 const [result,setResult]=useState<{slug:string;available:boolean}|null>(null);
 useEffect(()=>{setResult(null);if(!knownSchoolAlbum||slug.length>120||!slugPattern.test(slug))return;
 const controller=new AbortController();fetch('/school-photos/availability/'+slug,{cache:'no-store',credentials:'omit',signal:controller.signal}).then(async r=>{if(!r.ok)return;const value=await r.json();if(!controller.signal.aborted)setResult({slug,available:value?.ok===true&&value.available===true});}).catch(()=>{});return()=>controller.abort();
 },[slug,knownSchoolAlbum]);return knownSchoolAlbum&&result?.slug===slug&&result.available===true;
}
export default function RestrictedSchoolAlbum({slug,restrictedAvailable,allowInvitationFragment=false}:Props){
 const [open,setOpen]=useState(false),[code,setCode]=useState(''),[items,setItems]=useState<Asset[]|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[selected,setSelected]=useState<number|null>(null),[visible,setVisible]=useState(12);
 const controller=useRef<AbortController|null>(null),valid=slug.length<=120&&slugPattern.test(slug);
 // No local/session storage, no URL token/query, no code telemetry. Fragment
 // convenience is separately disabled until exact renderer analytics proof.
 useEffect(()=>{
  setOpen(false);setCode('');setItems(null);setSelected(null);setVisible(12);setMessage('');setBusy(false);
  if(!valid||!restrictedAvailable||!allowInvitationFragment)return;
  const read=()=>{if(location.pathname!=='/gallery/'+slug)return;const hash=location.hash;const found=/^#school-code=([A-Za-z2-9-]{20,30})$/.exec(hash);if(!found)return;history.replaceState(history.state,'',location.pathname+location.search);setCode(found[1]);setOpen(true);};
  read();window.addEventListener('hashchange',read);return()=>window.removeEventListener('hashchange',read);
 },[slug,valid,restrictedAvailable,allowInvitationFragment]);
 useEffect(()=>()=>controller.current?.abort(),[slug,restrictedAvailable]);
 function startRequest(){controller.current?.abort();const next=new AbortController();controller.current=next;setBusy(true);setMessage('');return next;}
 async function list(signal:AbortSignal){
  const response=await fetch('/school-photos/album/'+slug,{cache:'no-store',credentials:'same-origin',signal});
  if(signal.aborted)return;if(response.status===401){setItems(null);setSelected(null);setVisible(12);return;}
  if(!response.ok)throw Error('unavailable');
  const data=assetsFrom(await response.json());if(!data)throw Error('unavailable');if(!signal.aborted){setItems(data);setSelected(null);setVisible(12);}
 }
 async function reveal(){
  if(!valid||!restrictedAvailable)return;setOpen(true);const request=startRequest();
  try{await list(request.signal);}catch{if(!request.signal.aborted)setMessage('School-issued photos are temporarily unavailable. Try again.');}finally{if(!request.signal.aborted)setBusy(false);}
 }
 async function unlock(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!valid||!restrictedAvailable||busy)return;
  const request=startRequest();setItems(null);setSelected(null);setVisible(12);
  try{
   const response=await fetch('/school-photos/session/'+slug,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code}),signal:request.signal});
   if(response.status===401){setMessage('This code is invalid, expired, or issued for another school album.');return;}
   if(response.status===429){setMessage('School photo access is busy. Try later or ask your school coordinator.');return;}
   if(!response.ok||(await response.json())?.ok!==true)throw Error('unavailable');if(request.signal.aborted)return;setCode('');await list(request.signal);
  }catch{if(!request.signal.aborted)setMessage('Access could not be verified. Try opening your school-issued photos again before requesting a new code.');}
  finally{if(!request.signal.aborted)setBusy(false);}
 }
 async function logout(){
  const request=startRequest();setCode('');setItems(null);setSelected(null);setVisible(12);
  try{const result=await fetch('/school-photos/logout',{method:'POST',credentials:'same-origin',cache:'no-store',signal:request.signal});if(!result.ok||(await result.json())?.ok!==true)throw Error('unavailable');setOpen(false);}
  catch{if(!request.signal.aborted)setMessage('Could not confirm that access closed. Try closing access again.');}
  finally{if(!request.signal.aborted)setBusy(false);}
 }
 if(!valid||!restrictedAvailable)return null;
 return <section className={styles.panel} aria-label="School-issued private photos">
  {!open?<button type="button" className={styles.secondary} onClick={reveal}>Have a school photo code?</button>:<>
   <h3>School-issued photos</h3><p>Use your individual school code to view only your approved photos. Public album photos stay available separately.</p>
   {message&&<p role="alert" className={styles.message}>{message}</p>}
   {items===null?<form onSubmit={unlock}><label>School access code<input value={code} onChange={e=>setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={30} required/></label><button type="submit" disabled={busy}>Open approved photos</button></form>:<><p>{items.length?items.length+' approved '+(items.length===1?'photo':'photos'):'No approved photos are available.'}</p>{selected!==null&&items[selected]?<figure className={styles.enlarged}><button type="button" className={styles.secondary} onClick={()=>setSelected(null)}>Back to approved photos</button><img key={items[selected].id} src={items[selected].view} alt={'Approved school photo '+(selected+1)} onError={()=>setMessage('This photo is unavailable or access has expired.')}/>{items.length>1&&<div className={styles.arrows}><button type="button" className={styles.secondary} disabled={selected===0} onClick={()=>setSelected(i=>Math.max(0,(i??0)-1))}>Previous</button><span>{selected+1} / {items.length}</span><button type="button" className={styles.secondary} disabled={selected===items.length-1} onClick={()=>setSelected(i=>Math.min(items.length-1,(i??0)+1))}>Next</button></div>}<a className={styles.download} href={items[selected].download}>Save photo {selected+1}</a></figure>:<div className={styles.photos}>{items.slice(0,visible).map((a,i)=><figure key={a.id}><button type="button" className={styles.thumb} aria-label={'View approved photo '+(i+1)} onClick={()=>setSelected(i)}><img alt={'Approved school photo '+(i+1)} src={a.thumbnail} loading="lazy"/></button><a className={styles.download} href={a.download}>Save photo {i+1}</a></figure>)}</div>}{selected===null&&visible<items.length&&<button type="button" className={styles.secondary} onClick={()=>setVisible(v=>Math.min(items.length,v+12))}>Show more approved photos</button>}</>}
   <button type="button" className={styles.secondary} onClick={logout} disabled={busy}>Close school photo access</button>
  </>}
 </section>;
}
