'use client';
import {useEffect,useState} from 'react';
import {economics,emptyBrief,inputs,keys,notes,parseBrief,type Brief} from '@/lib/shared/flagship';
import s from './FlagshipPlanner.module.css';

export default function FlagshipPlanner(){
 const [plan,setPlan]=useState(emptyBrief);
 const [dirty,setDirty]=useState(false);
 const [message,setMessage]=useState('');
 const result=economics(plan);
 const missing=Object.keys(notes).filter(key=>!plan[key as keyof Brief].trim());
 useEffect(()=>{
  if(!dirty)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
  window.addEventListener('beforeunload',warn);
  return ()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 function change(key:keyof Brief,value:string){
  setPlan(prev=>({...prev,[key]:value}));setDirty(true);setMessage('');
 }
 function download(){
  const blob=new Blob([JSON.stringify({version:'tour-plan-2027-v1',plan},null,2)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='urban-gang-tour-2027-draft.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  setMessage('Download requested. Check your private folder before closing this tab.');setDirty(false);
 }
 async function restore(file:File){
  try{
   if(file.size>64000)throw Error();
   const next=parseBrief(await file.text());
   if(!window.confirm('Replace the current worksheet with this draft?'))return;
   setPlan(next);setDirty(false);setMessage('Draft loaded. Confirm all references with the responsible leads.');
  }catch{setMessage('Unable to open this draft. Choose an exported 2027 JSON file.')}
 }
 return <details className={s.planner}>
  <summary>2027 flagship · planning worksheet</summary>
  <p>Private working copy. Download before leaving this tab. Files are unencrypted. Use restricted storage and keep student details, credentials and contracts out of this worksheet.</p>
  <h3>Can ticket sales cover the costs?</h3>
  <div className={s.grid}>{keys.filter(key=>Object.hasOwn(inputs,key)).map(key=>
    <label key={key}>{inputs[key as keyof typeof inputs]}
     <input autoComplete="off" inputMode={key==='capacity'||key==='reserved'?'numeric':'decimal'} maxLength={14} value={plan[key]} onChange={e=>change(key,e.target.value)}/>
    </label>)}</div>
  <output aria-live="polite">{'error' in result?result.error:
   <>Break-even requires <strong>{result.required.toLocaleString('en-KE')}</strong> of {result.available.toLocaleString('en-KE')} sellable spaces. {result.feasible?'Within capacity.':'Over capacity. Revise this scenario.'}</>}</output>
  <h3>Production and approvals</h3>
  <div className={s.grid}>{keys.filter(key=>Object.hasOwn(notes,key)).map(key=>
    <label key={key}>{notes[key as keyof typeof notes]}
     <textarea rows={2} maxLength={500} autoComplete="off" value={plan[key]} onChange={e=>change(key,e.target.value)}/>
    </label>)}</div>
  <p>{missing.length?missing.length+' planning fields still open.':'All fields filled. Review evidence with operations and finance.'} This worksheet cannot approve spending or publish an event. Require a signed venue agreement, approved funding and a safety review before announcing anything.</p>
  <div className={s.tools}>
   <button type="button" onClick={download}>Download draft</button>
   <label>Open draft<input type="file" accept=".json,application/json" onChange={e=>{
    const file=e.target.files?.[0];e.target.value='';if(file)void restore(file)
   }}/></label>
  </div>
  <p role="status">{message|| (dirty?'Unsaved changes on this device.':'')}</p>
 </details>
}
