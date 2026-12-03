'use client';
import { useCallback, useEffect, useState } from 'react';
import { fetchWithTimeout } from '@/lib/client/fetch-with-timeout';

// Owner-only: GET/POST /api/admin/sessions are super_admin-gated server-side.
type Session={id:string;actor:string;auth_source:string;created_at:string;expires_at:string;current:boolean};
const when=(value:string)=>{const date=new Date(value);return Number.isFinite(date.getTime())?date.toLocaleString('en-KE',{timeZone:'Africa/Nairobi',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Unknown time'};
const source=(value:string)=>value==='google_db'?'Google sign-in (staff)':value==='google_env'?'Google sign-in (owner)':value==='access_code'?'Password or access code':value||'Unknown';

export default function AdminSessions() {
  const [rows,setRows]=useState<Session[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[legacy,setLegacy]=useState(false),[loaded,setLoaded]=useState(false);
  const load=useCallback(async()=>{try{const r=await fetchWithTimeout('/api/admin/sessions',{cache:'no-store'});const d=await r.json();if(!r.ok||!Array.isArray(d.sessions))throw new Error();setRows(d.sessions);setLegacy(d.legacySession===true);setError('')}catch{setError('Could not load sessions. Try again.')}finally{setLoaded(true)}},[]);
  useEffect(()=>{void load()},[load]);
  async function revoke(id?:string) {
    if(busy||!confirm(id?'End this admin session?':'Sign out other devices, including older sessions?'))return;
    setBusy(true);setError('');
    try{const r=await fetchWithTimeout('/api/admin/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(id?{action:'revoke',id}:{action:'others'})});const d=await r.json();if(!r.ok)throw new Error();if(d.reauthenticate){location.assign('/admin');return;}await load();}catch{setError('Could not revoke sessions. Retry before assuming they are signed out.')}finally{setBusy(false)}
  }
  return <section className="cr-panel cr-sessions" aria-labelledby="cr-sessions-title">
    <div className="cr-toolbar">
      <div><h2 id="cr-sessions-title">Admin sessions</h2><p className="cr-muted">New sessions last one day and can be ended here. A password change ends other password sessions.</p></div>
      <button type="button" className="cr-secondary" disabled={busy} onClick={()=>void revoke()}>Sign out other devices</button>
    </div>
    {legacy&&<p className="cr-notice">Sign in again to register this older session. Ending other devices will also sign this older session out.</p>}
    {error&&<p className="cr-notice error" role="alert">{error} <button type="button" className="cr-text-link" onClick={()=>void load()}>Retry</button></p>}
    {!loaded&&!error&&<p className="cr-muted" role="status">Loading sessions…</p>}
    {loaded&&!error&&!rows.length&&<p className="cr-muted">No registered sessions.</p>}
    <ul className="cr-session-list">{rows.map(row=><li key={row.id}>
      <span><b>{row.actor}</b>{row.current&&<span className="cr-badge" data-state="Published">This session</span>}<small>{source(row.auth_source)} · signed in {when(row.created_at)} · ends {when(row.expires_at)}</small></span>
      <button type="button" className="cr-text-link danger" disabled={busy} onClick={()=>void revoke(row.id)}>End session</button>
    </li>)}</ul>
  </section>;
}
