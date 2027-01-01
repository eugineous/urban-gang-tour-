'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { OC, card, btnMagenta, btnSmall, inp, h3, fmtDate, opsGet, opsPost, FilterableEventSelect, Toast, useToast, type OpsEvent } from './ui';
type Row = {id:number; label:string; done_at?:string|null};
type ReadState = 'loading'|'ready'|'failed';
const validRows=(rows:unknown):rows is Row[]=>Array.isArray(rows)&&rows.every(r=>r&&Number.isSafeInteger(Number(r.id))&&typeof r.label==='string');
export default function Checklists(){
  const [events,setEvents]=useState<OpsEvent[]>([]), [eventState,setEventState]=useState<ReadState>('loading');
  const [eventId,setEventId]=useState<number|null>(null), selected=useRef<number|null>(null);
  const [items,setItems]=useState<Row[]>([]),[itemState,setItemState]=useState<ReadState>('loading');
  const [templates,setTemplates]=useState<Row[]>([]),[tplState,setTplState]=useState<ReadState>('loading');
  const [newItem,setNewItem]=useState(''),[newTpl,setNewTpl]=useState(''),[showTpl,setShowTpl]=useState(false);
  const [edits,setEdits]=useState<Record<number,string>>({});
  const [busy,setBusy]=useState(false),lock=useRef(false),itemSeq=useRef(0),templateSeq=useRef(0);
  const [toast,say]=useToast();
  const loadEvents=useCallback(async()=>{
    setEventState('loading');const {data}=await opsGet('events');
    if(data.error||!data.ok||!Array.isArray(data.rows)||!data.rows.every((r:any)=>r&&Number.isSafeInteger(Number(r.id))&&typeof r.name==='string')){setEventState('failed');return;}
    setEvents(data.rows);setEventState('ready');
  },[]);
  const loadTemplates=useCallback(async()=>{
    const seq=++templateSeq.current;setTplState('loading');const {data}=await opsGet('checklist_templates');
    if(seq!==templateSeq.current)return null;
    if(data.error||!data.ok||!validRows(data.rows)){setTplState('failed');return null;}
    setTemplates(data.rows);setTplState('ready');return data.rows as Row[];
  },[]);
  useEffect(()=>{void loadEvents();},[loadEvents]);
  const loadItems=useCallback(async(id:number)=>{
    const seq=++itemSeq.current;setItemState('loading');const {data}=await opsGet('event',{id});
    if(seq!==itemSeq.current||selected.current!==id)return null;
    if(data.error||!data.ok||!validRows(data.checklist)){setItemState('failed');return null;}
    setItems(data.checklist);setItemState('ready');return data.checklist as Row[];
  },[]);
  function choose(id:number|null){selected.current=id;setEventId(id);setItems([]);setNewItem('');itemSeq.current++;if(id)void loadItems(id);}
  async function mutate(kind:string, payload:any, before:Row[], template=false, onConfirmed?:()=>void){
    const id=selected.current; if(lock.current||busy||(template?tplState!=='ready':eventState!=='ready'||itemState!=='ready'||!id))return;
    lock.current=true;setBusy(true);
    const reload=()=>template?loadTemplates():loadItems(id!);
    const fail=()=>{if(template)setTplState('failed');else if(selected.current===id)setItemState('failed');say('Change could not be verified. Check the saved record before retrying.');};
    try{
      // Compare current records before sending changes; the legacy endpoint does not yet enforce atomic revision checks.
      const current=await reload();
      if(!current){fail();return;}
      if(JSON.stringify(current)!==JSON.stringify(before)){say('Records changed. Review the latest list before editing again.');return;}
      const old=before.find(r=>Number(r.id)===Number(payload.id));
      const expected=kind==='checklist.init'?{expectedCount:before.length,expectedTemplates:templates.map(t=>t.label)}:old?{expectedLabel:old.label,...(template?{}:{eventId:id,expectedDoneAt:old.done_at??null,...(kind.endsWith('.toggle')?{done:!old.done_at}:{})})}:{};
      const {data}=await opsPost(kind,{protocol:2,...payload,...expected});
      if(data.error||!data.ok){fail();return;}
      const row=data.row as Row|undefined;
      if(kind.endsWith('.save')||kind.endsWith('.add')||kind.endsWith('.toggle')){
        if(!row||!validRows([row])||(payload.id&&Number(row.id)!==Number(payload.id))||(payload.label&&row.label!==payload.label)){fail();return;}
        if(kind.endsWith('.toggle')&&(!before.some(r=>r.id===payload.id)||Boolean(row.done_at)===Boolean(before.find(r=>r.id===payload.id)?.done_at))){fail();return;}
      }
      const after=await reload();if(!after){fail();return;}
      let confirmed=false;
      if(kind.endsWith('.delete'))confirmed=!after.some(r=>Number(r.id)===Number(payload.id));
      else if(kind.endsWith('.init'))confirmed=Number.isSafeInteger(data.added)&&data.added>=0&&after.length===before.length+data.added&&templates.every(t=>after.some(r=>r.label===t.label));
      else if(row)confirmed=after.some(r=>Number(r.id)===Number(row.id)&&r.label===row.label&&Boolean(r.done_at)===Boolean(row.done_at));
      if(!confirmed){fail();return;}
      onConfirmed?.();say('Change saved and verified in checklist records.');
    }finally{lock.current=false;setBusy(false);}
  }
  const tplDisabled=busy||tplState!=='ready',itemDisabled=busy||itemState!=='ready'||eventState!=='ready';
  const done=items.filter(i=>i.done_at).length;
  const retry=(fn:()=>unknown)=> <button style={btnSmall} disabled={busy} onClick={()=>void fn()}>Retry loading records</button>;
  return <div style={{display:'grid',gap:14}}><Toast msg={toast}/>
    <div style={card}><div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginBottom:8}}><h3 style={h3}>EVENT CHECKLISTS</h3><button style={btnSmall} disabled={busy} onClick={()=>{setShowTpl(!showTpl);if(!showTpl)void loadTemplates();}}>{showTpl?'Hide master template':'Edit master template'}</button></div>
    {eventState==='loading'?<p>Loading event records…</p>:eventState==='failed'?<p role="alert">Event records unavailable. {retry(loadEvents)}</p>:events.length===0?<p>No events recorded.</p>:<div style={{pointerEvents:busy?'none':'auto'}}><FilterableEventSelect events={events} value={eventId} onChange={id=>{if(!lock.current)choose(id);}} allowNone/></div>}</div>
    {showTpl&&<div style={card}><h3 style={h3}>MASTER TEMPLATE {tplState==='ready'&&('('+templates.length+' items)')}</h3>
      <p>Copy this list onto an event when needed. Editing it does not change existing event checklists.</p>
      {tplState==='loading'?<p>Loading master template…</p>:tplState==='failed'?<p role="alert">Master template records unavailable. {retry(loadTemplates)}</p>:templates.length===0?<p>No master template items recorded.</p>:null}
      {tplState==='ready'&&templates.map(t=><div key={t.id} style={{display:'flex',gap:6,alignItems:'center',marginBottom:6}}><input aria-label={`Template item ${t.id}`} style={inp} disabled={tplDisabled} value={edits[t.id]??t.label} onChange={e=>setEdits(prev=>({...prev,[t.id]:e.target.value}))}/><button style={btnSmall} disabled={tplDisabled||!edits[t.id]?.trim()||edits[t.id].trim()===t.label} onClick={()=>void mutate('checklist.template.save',{id:t.id,label:edits[t.id].trim()},templates,true,()=>setEdits(prev=>{const next={...prev};delete next[t.id];return next;}))}>Save item</button><button style={btnSmall} disabled={tplDisabled} onClick={()=>{if(confirm('Remove this master template item?'))void mutate('checklist.template.delete',{id:t.id},templates,true);}}>Remove</button></div>)}
      <div style={{display:'flex',gap:6}}><input style={inp} placeholder="New template item" value={newTpl} onChange={e=>setNewTpl(e.target.value)} disabled={tplDisabled}/><button style={btnSmall} disabled={tplDisabled||!newTpl.trim()} onClick={()=>void mutate('checklist.template.save',{label:newTpl.trim()},templates,true,()=>setNewTpl(''))}>Add template item</button></div>
    </div>}
    {eventId!==null&&<div style={card}><h3 style={h3}>CHECKLIST</h3>
      {itemState==='loading'?<p>Loading checklist records…</p>:itemState==='failed'?<p role="alert">Checklist records unavailable. {retry(()=>loadItems(eventId))}</p>:<><p>{done} / {items.length} done</p>
      {!items.length&&<><p>No checklist items recorded for this event.</p><button style={btnMagenta} disabled={itemDisabled||tplState!=='ready'||!templates.length} onClick={()=>void mutate('checklist.init',{eventId},items)}>Copy master template onto this event</button>{tplState!=='ready'&&<button style={btnSmall} disabled={busy||tplState==='loading'&&showTpl} onClick={()=>void loadTemplates()}>Load master template</button>}</>}
      {items.map(i=><div key={i.id} style={{display:'flex',gap:8,alignItems:'center',border:'1px solid #ddd',borderRadius:10,padding:'8px 10px',background:i.done_at?'#E7F5EE':'#fff'}}><input aria-label={i.label} type="checkbox" checked={!!i.done_at} disabled={itemDisabled} style={{width:18,height:18,accentColor:OC.green}} onChange={()=>void mutate('checklist.item.toggle',{id:i.id},items)}/><span style={{flex:1}}>{i.label}</span>{i.done_at&&<span>{fmtDate(i.done_at)}</span>}<button style={btnSmall} disabled={itemDisabled} onClick={()=>{if(confirm('Remove this checklist item?'))void mutate('checklist.item.delete',{id:i.id},items);}}>Remove</button></div>)}</>}
      <div style={{display:'flex',gap:6,marginTop:10}}><input style={inp} placeholder="Add a custom item for this event" value={newItem} disabled={itemDisabled} onChange={e=>setNewItem(e.target.value)}/><button style={btnSmall} disabled={itemDisabled||!newItem.trim()} onClick={()=>void mutate('checklist.item.add',{eventId,label:newItem.trim()},items,false,()=>setNewItem(''))}>Add item</button></div></div>}
    {eventId===null&&eventState==='ready'&&events.length>0&&<div style={card}>Pick an event to run its checklist, or edit the master template above.</div>}
  </div>;
}
