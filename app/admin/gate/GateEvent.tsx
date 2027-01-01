'use client';
import {tourGateStatuses} from '@/lib/shared/gate-events';
import {useEffect,useState} from 'react';

export type GateSelection={eventId:string;eventKind:'tour'|'marketplace';label:string};
const validId=(id:string)=>!/^(?:TKT-|ORD-)/i.test(id)&&/^[A-Za-z0-9_-]{1,80}$/.test(id);
const control={width:'100%',padding:12,minHeight:48,fontSize:16,borderRadius:12,border:'1px solid #bbb',background:'white',color:'#241325',boxSizing:'border-box' as const};
export default function GateEvent({start}:{start:(selection:GateSelection)=>void}){
 const [events,setEvents]=useState<GateSelection[]>([]);
 const [status,setStatus]=useState('Checking the event list…');
 const [id,setId]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  let active=true;
  const deadline=setTimeout(()=>controller.abort(),10000);
  fetch('/api/site-data/events?kind=ticketed',{signal:controller.signal,cache:'no-store'})
   .then(async response=>{
    if(!response.ok)throw Error();
    const data=await response.json();
    if(!data?.ok||!Array.isArray(data.events))throw Error();
    const choices:GateSelection[]=[];
    for(const event of data.events){
     if(typeof event?.id!=='string'||!validId(event.id)||event.id.startsWith('mkt-')||
        typeof event.name!=='string'||!tourGateStatuses.includes(event.status))continue;
     choices.push({eventId:event.id,eventKind:'tour',label:[event.name,event.eventDate,event.city].filter(v=>typeof v==='string'&&v).join(' · ')});
    }
    if(active){setEvents(choices);setStatus(choices.length?'':'No public ticketed dates are listed.')}
   }).catch(()=>{if(active)setStatus('The event list is unavailable. Ask the gate lead for the event ID.')})
   .finally(()=>clearTimeout(deadline));
  return ()=>{active=false;clearTimeout(deadline);controller.abort()};
 },[]);
 const selected=events.find(v=>v.eventId===id);
 return <form style={{width:'100%',maxWidth:440,margin:'auto',padding:18,boxSizing:'border-box',lineHeight:1.5}}
  onSubmit={e=>{e.preventDefault();if(validId(id))start(selected||{eventId:id,eventKind:id.startsWith('mkt-')?'marketplace':'tour',label:id})}}>
  <a href="/admin" style={{color:'#fff'}}>← Control Room</a>
  <h1 style={{fontSize:28,lineHeight:1.1}}>Which event are you checking in?</h1>
  <p>Match the event with your gate lead before scanning. Every ticket still needs a live check.</p>
  {status&&<p role="status">{status}</p>}
  {events.length>0&&<label>Event
    <select style={control} value={selected?.eventId||''} onChange={e=>setId(e.target.value)}>
     <option value="">Choose an event</option>
     {events.map(v=><option key={v.eventId} value={v.eventId}>{v.label}</option>)}
    </select>
  </label>}
  <label style={{display:'block',marginTop:14}}>Event ID
   <input style={control} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={80} value={id}
    onChange={e=>setId(e.target.value.trim())} aria-describedby="gate-instructions"/>
  </label>
  <p id="gate-instructions" style={{fontSize:14}}>For private and organiser events, enter the exact ID from the event team. Never use a ticket code here.</p>
  <button type="submit" style={{...control,background:'#b00061',border:0,color:'white',fontWeight:700,opacity:validId(id)?1:.6}} disabled={!validId(id)}>Start checking tickets</button>
 </form>
}
