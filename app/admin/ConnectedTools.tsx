'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {verifiedKeyList,confirmedIssue,confirmedRevoke,type ToolKey as Key} from './connected-tools-state';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
const endpoint='/api/admin/connected-tools';
const control:React.CSSProperties={minHeight:44,padding:'10px 12px',border:'1px solid #ccc',borderRadius:8,maxWidth:'100%',font:'inherit'};
export default function ConnectedTools(){
 const [keys,setKeys]=useState<Key[]>([]),[label,setLabel]=useState('Local Codex'),[days,setDays]=useState('7'),[poster,setPoster]=useState(true),[draft,setDraft]=useState(true);
 const [token,setToken]=useState<{id:string;token:string}|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [readState,setReadState]=useState<'loading'|'ready'|'unavailable'>('loading'),[loadedAt,setLoadedAt]=useState(0);
 const [uncertain,setUncertain]=useState(false);
 const active=useRef(false),lock=useRef(false),readVersion=useRef(0),verified=useRef(false),uncertainWrite=useRef(false);
 const load=useCallback(async()=>{
  const version=++readVersion.current;verified.current=false;setReadState('loading');
  try{
   const response=await fetchWithTimeout(endpoint,{cache:'no-store'});
   const next=verifiedKeyList(response.status,await response.json().catch(()=>null));
   if(!active.current||version!==readVersion.current)return false;
   if(next===null){setReadState('unavailable');return false}
   setKeys(next);setLoadedAt(Date.now());verified.current=true;setReadState('ready');return true;
  }catch{if(active.current&&version===readVersion.current)setReadState('unavailable');return false}
 },[]);
 useEffect(()=>{active.current=true;void load();return()=>{active.current=false;verified.current=false;readVersion.current++}},[load]);
 const blocked=busy||readState!=='ready'||uncertain;
 const begin=()=>{
  if(lock.current||!verified.current||uncertainWrite.current)return false;
  lock.current=true;setBusy(true);setMessage('');return true;
 };
 const end=()=>{lock.current=false;if(active.current)setBusy(false)};
 const unconfirmed=(action:'issue'|'revoke')=>{
  uncertainWrite.current=true;verified.current=false;
  setUncertain(true);setReadState('unavailable');
  setMessage(action==='issue'?'Issue result not confirmed. The credential may already exist. Refresh and inspect the list before deciding what to do; do not issue again blindly.':'Revocation result not confirmed. Refresh and inspect the list before deciding whether another action is needed.');
 };
 async function issue(event:React.FormEvent){
  event.preventDefault();
  if(token||(!poster&&!draft)||!begin())return;
  try{
   const response=await fetchWithTimeout(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,expiresInDays:Number(days),scopes:[...(poster?['poster:upload']:[]),...(draft?['event:draft']:[])]})});
   const result=confirmedIssue(response.status,await response.json().catch(()=>null));
   if(!active.current)return;
   if(!result){unconfirmed('issue');return}
   setToken(result);
   const refreshed=await load();
   if(active.current)setMessage(refreshed?'Credential issued. Copy it now; it cannot be retrieved again.':'Credential issue confirmed. Copy it now; list refresh failed, so existing records are unverified.');
  }catch{if(active.current)unconfirmed('issue')}finally{end()}
 }
 async function revoke(id:string){
  if(blocked||!keys.some(k=>k.id===id&&!k.revoked_at&&Date.parse(k.expires_at)>Date.now())||!begin())return;
  try{
   const response=await fetchWithTimeout(endpoint,{method:'DELETE',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});
   const confirmed=confirmedRevoke(response.status,await response.json().catch(()=>null));
   if(!active.current)return;
   if(!confirmed){unconfirmed('revoke');return}
   setToken(current=>current?.id===id?null:current);
   const refreshed=await load();
   if(active.current)setMessage(refreshed?'Credential revoked. Future requests are blocked.':'Revocation confirmed. List refresh failed; displayed records are unverified.');
  }catch{if(active.current)unconfirmed('revoke')}finally{end()}
 }
 return <section aria-labelledby="connected-tools-title" style={{maxWidth:900,padding:'16px 0'}}>
  <h2 id="connected-tools-title">Connected tools</h2>
  <p>Give your local Codex workflow permission to upload event posters and prepare drafts for staff review. Credentials expire and can be revoked here.</p>
  <p>These credentials cannot publish events, change existing events, sell tickets, take payments or manage people.</p>
  <form onSubmit={issue} style={{display:'grid',gap:16,maxWidth:520,marginBlock:24}}>
   <label>Credential name<input style={{...control,display:'block',width:'100%',marginTop:6}} value={label} onChange={e=>setLabel(e.target.value)} required maxLength={80} autoComplete="off" /></label>
   <label>Expires after<select style={{...control,display:'block',width:'100%',marginTop:6}} value={days} onChange={e=>setDays(e.target.value)}><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option></select></label>
   <fieldset style={{border:'1px solid #ddd',borderRadius:8,padding:12}}><legend>Allowed actions</legend>
    <label style={{display:'flex',alignItems:'center',gap:10,minHeight:44}}><input type="checkbox" checked={poster} onChange={e=>setPoster(e.target.checked)}/>Upload PNG, JPEG or WebP posters (up to 5 MiB)</label>
    <label style={{display:'flex',alignItems:'center',gap:10,minHeight:44}}><input type="checkbox" checked={draft} onChange={e=>setDraft(e.target.checked)}/>Create event drafts</label>
   </fieldset>
   <button style={{...control,background:'var(--brand, #d6006d)',color:'#fff',border:0}} disabled={blocked||!!token||(!poster&&!draft)} type="submit">{busy?'Working…':'Issue credential'}</button>
  </form>
  <p role="status" aria-live="polite">{message}</p>
   {uncertain&&readState==='ready'&&<div role="status"><p>Review the refreshed credentials, including the requested label or credential ID. The preceding mutation was not confirmed. This is not a retry.</p><button style={control} type="button" disabled={busy} onClick={()=>{uncertainWrite.current=false;setUncertain(false);setMessage('List reviewed. No additional credential change has been sent.')}}>I reviewed the list</button></div>}
  {token&&<div style={{padding:16,border:'2px solid #d6006d',borderRadius:10,marginBlock:20}}>
   <label htmlFor="one-time-tool-token"><strong>Shown once — keep this credential private</strong></label>
   <p>Anyone holding it can use the selected actions until expiry or revocation. Save it in an environment variable or the ignored local credential file described in the setup guide.</p>
   <textarea id="one-time-tool-token" readOnly value={token.token} spellCheck={false} autoComplete="off" rows={3} style={{...control,width:'100%',fontFamily:'monospace'}}/>
   <button style={control} type="button" onClick={async()=>{try{await navigator.clipboard.writeText(token.token);setMessage('Credential copied. Store it privately.')}catch{setMessage('Clipboard unavailable. Select the credential and copy it manually.')}}}>Copy credential</button>{' '}
   <button style={control} type="button" onClick={()=>setToken(null)}>Hide credential</button>
  </div>}
  <p><a href="/api/editor-tools/openapi" target="_blank" rel="noreferrer">OpenAPI contract</a> · <a href="/guides/connected-tools" target="_blank" rel="noreferrer">Codex and ChatGPT setup</a></p>
  <p>6 successful writes per minute and 30 per day per credential. Posters belong to the credential that uploaded them. Review and publish drafts in Events.</p>
  <h3>Issued credentials</h3>
  <button style={control} type="button" disabled={busy||readState==='loading'} onClick={()=>void load()}>{readState==='loading'?'Checking credentials…':'Refresh credentials'}</button>
   {readState==='unavailable'&&<p role="alert">Credentials could not be verified. Previously seen records are not current; issuing and revoking are disabled until a successful refresh.</p>}
   {readState!=='ready'&&loadedAt>0&&<p>Last verified {new Date(loadedAt).toLocaleString()}. The list below is not current.</p>}
   {readState==='ready'&&keys.length===0?<p>No credentials issued.</p>:keys.length>0?<ul style={{padding:0,listStyle:'none',display:'grid',gap:12}}>{keys.map(key=>{
   const expired=Date.parse(key.expires_at)<=loadedAt;
   return <li key={key.id} style={{border:'1px solid #ddd',padding:16,borderRadius:10,overflowWrap:'anywhere'}}>
    <strong>{key.label}</strong><p>{key.scopes.join(' · ')}</p><p>{readState!=='ready'?'Last verified: ':''}{key.revoked_at?'Revoked':expired?'Expired':'Active'} · Expires {new Date(key.expires_at).toLocaleString()}</p>
    <p>Issued by {key.issuer} · Last used {key.last_used_at?new Date(key.last_used_at).toLocaleString():'never'}</p>
    {!key.revoked_at&&!expired&&<button style={control} type="button" disabled={blocked} onClick={()=>void revoke(key.id)}>Revoke {key.label}</button>}
   </li>
  })}</ul>:null}
 </section>
}
