'use client';
import { useCallback, useEffect, useState } from 'react';
import { fetchWithTimeout } from '@/lib/client/fetch-with-timeout';

// Owner-only: GET/POST /api/admin/sessions are super_admin-gated server-side.
type Session={id:string;actor:string;auth_source:string;created_at:string;expires_at:string;current:boolean};
const when=(value:string)=>{const date=new Date(value);return Number.isFinite(date.getTime())?date.toLocaleString('en-KE',{timeZone:'Africa/Nairobi',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Unknown time'};
const source=(value:string)=>value==='owner_approval'?'Owner approval':value==='google_db'?'Google sign-in (staff)':value==='google_env'?'Google sign-in (owner)':value==='access_code'?'Password or access code':value||'Unknown';

export default function AdminSessions() {
  const [rows,setRows]=useState<Session[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[legacy,setLegacy]=useState(false),[loaded,setLoaded]=useState(false),[unavailable,setUnavailable]=useState(false),[ownerRegistry,setOwnerRegistry]=useState(false),[partial,setPartial]=useState(false);
  const load=useCallback(async()=>{setLoaded(false);setRows([]);setError('');setUnavailable(false);setLegacy(false);setOwnerRegistry(false);setPartial(false);try{const r=await fetchWithTimeout('/api/admin/sessions',{cache:'no-store'});const d=await r.json();if(r.status===503&&d.error==='owner_session_registry_unavailable'){setUnavailable(true);return;}if(!r.ok||!Array.isArray(d.sessions))throw new Error();setRows(d.sessions);setLegacy(d.legacySession===true);setOwnerRegistry(d.scope==='owner_registry');setPartial(d.scope==='owner_registry'&&d.complete!==true);setError('')}catch{setError('Session records unavailable. Do not assume other devices are signed out.')}finally{setLoaded(true)}},[]);
  useEffect(()=>{void load()},[load]);
  async function revoke(id?:string) {
    if(!loaded||error||unavailable||busy||!confirm(ownerRegistry?(id?'End this owner approval session?':'Sign out every other owner approval session, including any not yet listed? This device stays signed in.'):(id?'End this database admin session?':'Sign out other database admin sessions? This does not end separate owner approval sessions.')))return;
    setBusy(true);setError('');
    try{const r=await fetchWithTimeout('/api/admin/sessions',{method:'POST',headers:{'Content-Type':'application/json','X-UGT-Session-Management':'1'},body:JSON.stringify(id?{action:'revoke',id}:{action:'others'})});const d=await r.json();if(r.status===503&&d.error==='owner_session_registry_unavailable'){setRows([]);setUnavailable(true);return;}if(!r.ok||d.ok!==true)throw new Error();if(d.reauthenticate){location.assign('/admin');return;}await load();}catch{setRows([]);setError('Could not revoke sessions. Retry before assuming they are signed out.')}finally{setBusy(false)}
  }
  return <section className="cr-panel cr-sessions" aria-labelledby="cr-sessions-title">
    <div className="cr-toolbar">
      <div><h2 id="cr-sessions-title">Admin sessions</h2><p className="cr-muted">{ownerRegistry?'Owner approval sessions. Database-registered staff sessions are separate.':'Database-registered sessions only. Owner approval sessions are stored separately.'}</p></div>
      <button type="button" className="cr-secondary" disabled={busy||!loaded||!!error||unavailable} onClick={()=>void revoke()}>{ownerRegistry?'Sign out all other owner sessions':'Sign out other database sessions'}</button>
    </div>
    {unavailable&&<p className="cr-notice" role="status">The owner session registry is unavailable. Other devices cannot be listed or signed out here. Use Log out to end this device's owner session. <button type="button" className="cr-text-link" onClick={()=>void load()}>Retry</button></p>}
    {partial&&!unavailable&&!error&&<p className="cr-notice" role="status">Older owner sessions that have not revisited the Control Room may not appear yet. Signing out all other owner sessions also blocks those unseen sessions.</p>}
    {legacy&&!unavailable&&!error&&<p className="cr-notice">Sign in again to register this older session. Ending other database sessions will also sign this older session out.</p>}
    {error&&<p className="cr-notice error" role="alert">{error} <button type="button" className="cr-text-link" onClick={()=>void load()}>Retry</button></p>}
    {!loaded&&!error&&<p className="cr-muted" role="status">Loading sessions…</p>}
    {loaded&&!error&&!unavailable&&!rows.length&&<p className="cr-muted">{ownerRegistry?'No listed owner sessions.':'No registered database sessions. Owner approval sessions are not included.'}</p>}
    <ul className="cr-session-list">{rows.map(row=><li key={row.id}>
      <span><b>{row.actor}</b>{row.current&&<span className="cr-badge" data-state="Published">This session</span>}<small>{source(row.auth_source)} · signed in {when(row.created_at)} · ends {when(row.expires_at)}</small></span>
      <button type="button" className="cr-text-link danger" disabled={busy||!loaded||!!error||unavailable} onClick={()=>void revoke(row.id)}>End session</button>
    </li>)}</ul>
  </section>;
}
