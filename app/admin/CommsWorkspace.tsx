"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {fetchWithTimeout} from "@/lib/client/fetch-with-timeout";
import {useUnsavedWarning} from "@/lib/client/use-unsaved-warning";
import {verifiedSettingsResponse,sameSetting} from "./settings-guard";

const toggles = [
 ["notify_on_new_order","New order (before payment confirmation)"],
 ["notify_on_new_booking","New booking / contact request"],
 ["notify_on_new_signup","New customer account signup"],
 ["notify_on_admin_login","Control Room sign-in"],
 ["notify_on_failed_admin_login","Failed Control Room sign-in"],
 ["notify_on_post_published","Editorial publication (where supported)"],
 ["notify_on_payment_success","Payment succeeds"],
 ["notify_on_payment_failure","Payment fails"],
 ["notify_on_ticket_scan","Ticket scanned at the gate"],
 ["notify_on_new_subscriber","New newsletter subscriber"],
 ["notify_on_new_review","New product review submitted"],
 ["notify_on_new_organizer","New marketplace organizer application"],
] as const;
const knownKeys=new Set<string>(["notify_email",...toggles.map(([key])=>key)]);
type Value=string|boolean;
type Draft={base:unknown,value:Value};
type Saved=Record<string,unknown>;
type ReadState={state:"loading"|"ready"|"unavailable",value:Saved|null};
const emailValid=(v:Value)=>typeof v==="string"&&v.length<=200&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
function notificationSettings(status:number,body:unknown):Saved|null{
 const map=verifiedSettingsResponse(status,body);
 if(!map)return null;
 const selected=Object.fromEntries(Object.entries(map).filter(([key])=>knownKeys.has(key)));
 if(Object.entries(selected).some(([key,value])=>key==="notify_email"?typeof value!=="string":typeof value!=="boolean"))return null;
 return selected;
}
async function api(path:string,options?:RequestInit){
 try{
  const r=await fetchWithTimeout(path,{cache:"no-store",...options});
  return {status:r.status,body:await r.json().catch(()=>({}))};
 }catch{return {status:0,body:null};}
}

// Outbound communication stays in the current owner-gated Mail Studio and
// Social Operator. Do not call the legacy broadcast or social endpoints here:
// they predate current review rules and could send to WhatsApp.
export default function CommsWorkspace({owner,onExpired}:{owner:boolean,onExpired:()=>void}){
 const [read,setRead]=useState<ReadState>({state:"loading",value:null});
 const [drafts,setDrafts]=useState<Record<string,Draft>>({});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const pending=useRef(false),generation=useRef(0);
 const expired=useRef(onExpired);expired.current=onExpired;
 useUnsavedWarning(Object.keys(drafts).length>0||busy);
 const refresh=useCallback(async()=>{
  if(!owner||pending.current)return;
  const version=++generation.current;
  setRead(old=>({state:"loading",value:old.value}));
  const {status,body}=await api("/api/admin/data?view=settings");
  if(version!==generation.current)return;
  if(status===401){setRead({state:"unavailable",value:null});setDrafts({});expired.current();return;}
  const value=notificationSettings(status,body);
  setRead(old=>value?{state:"ready",value}:{state:"unavailable",value:old.value});
 },[owner]);
 useEffect(()=>{if(owner)void refresh();else{setRead({state:"unavailable",value:null});setDrafts({});}return()=>{generation.current++;}},[owner,refresh]);
 const saved=read.value;
 const edit=(key:string,value:Value)=>{
  if(!saved||read.state!=="ready"||pending.current)return;
  setNotice("");
  setDrafts(old=>{
   const base=old[key]?old[key].base:saved[key],next={...old};
   if(sameSetting(value,base))delete next[key];else next[key]={base,value};
   return next;
  });
 };
 function discard(key:string){
  if(pending.current)return;
  setDrafts(old=>{const next={...old};delete next[key];return next;});
  setNotice("Showing the last verified saved value; nothing was changed on the server.");
 }
 async function save(key:string){
  const draft=drafts[key];
  if(!owner||pending.current||!knownKeys.has(key)||read.state!=="ready"||!saved||!draft||!sameSetting(saved[key],draft.base)||key==="notify_email"&&!emailValid(draft.value))return;
  pending.current=true;setBusy(true);const version=++generation.current;setNotice("Checking the saved setting before writing…");
  const valid=()=>version===generation.current;
  const receive=(status:number,body:unknown)=>{
   if(status===401){setRead({state:"unavailable",value:null});setDrafts({});expired.current();return null;}
   const value=notificationSettings(status,body);
   setRead(old=>value?{state:"ready",value}:{state:"unavailable",value:old.value});
   return value;
  };
  try{
   const current=await api("/api/admin/data?view=settings");if(!valid())return;
   const fresh=receive(current.status,current.body);
   if(!fresh){setNotice("Saving paused. Existing settings could not be checked. Your entries are retained.");return;}
   if(!sameSetting(fresh[key],draft.base)){setNotice("This setting changed since you started editing. Your entries are retained. Discard this draft to review the saved value.");return;}
   const write=await api("/api/admin/save",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"setting",data:{key,value:draft.value}})});
   if(!valid())return;
   if(write.status===401){receive(write.status,write.body);return;}
   if(write.status<200||write.status>=300||write.body?.ok!==true){setRead(old=>({state:"unavailable",value:old.value}));setNotice("Save not confirmed. Your entry is retained. Refresh and verify before retrying.");return;}
   const result=await api("/api/admin/data?view=settings");if(!valid())return;
   const actual=receive(result.status,result.body);
   if(!actual||!sameSetting(actual[key],draft.value)){setNotice("The server acknowledged the request, but the saved value could not be confirmed. Your entry is retained.");return;}
   setDrafts(old=>{const next={...old};delete next[key];return next;});setNotice("Setting saved and verified from the server.");
  }finally{pending.current=false;if(valid())setBusy(false);}
 }
 const control=(key:string)=>{
  const draft=drafts[key],conflict=!!draft&&!!saved&&!sameSetting(saved[key],draft.base),invalid=key==="notify_email"&&!!draft&&!emailValid(draft.value);
  return draft?<div className="cr-actions"><button className="cr-primary" type="button" disabled={busy||read.state!=="ready"||conflict||invalid} onClick={()=>void save(key)}>Save setting</button><button className="cr-secondary" type="button" disabled={busy} onClick={()=>discard(key)}>Discard edit</button>{conflict&&<span role="alert">Saved value changed; review before editing again.</span>}{invalid&&<span role="alert">Enter a valid email address.</span>}</div>:null;
 };
 const disabled=busy||read.state!=="ready";
 return <div className="cr-grid" style={{display:"grid",gridTemplateColumns:"minmax(0,1fr)",gap:16}}>
  <section className="cr-panel" aria-label="Announcements and communications">
   <h2>Announcements &amp; message settings</h2>
   <p>Use the current desks to review recipients, channels, access and activity before sending.</p>
   {owner?<div className="cr-actions" style={{flexWrap:"wrap"}}><a className="cr-primary" href="/admin/mail">Mail Studio · newsletters &amp; email</a><a className="cr-secondary" href="/admin/social">Social Operator · posts &amp; comments</a><a className="cr-secondary" href="/admin?tab=Site%20%26%20SEO">Site announcements</a><a className="cr-secondary" href="/api/admin/export?kind=subscribers">Historical subscriber CSV</a></div>:<p>Newsletter, social publishing and owner notification settings require owner access. Existing mail, social and website records are not changed.</p>}
   {owner&&<p className="cr-muted">The historical subscriber CSV remains available through the protected export. Mail Studio sends only after recipient review; import only recipients with documented consent.</p>}
   <p className="cr-muted">The former news-page Instagram wall is archived; its saved records are retained. WhatsApp operations remain paused and its existing settings are unchanged.</p>
  </section>
  {owner&&<section className="cr-panel" aria-label="Owner notifications">
   <div className="cr-toolbar"><h2>Owner notifications</h2><button className="cr-secondary" disabled={busy||read.state==="loading"} onClick={()=>void refresh()}>Refresh settings</button></div>
   {read.state==="loading"&&<p role="status">Loading saved notification settings…</p>}
   {read.state==="unavailable"&&<p role="alert">Notification settings are unavailable. No defaults are assumed. Saving is disabled until a verified read succeeds.</p>}
   {notice&&<p role="status">{notice}</p>}
   {saved&&<><p className="cr-muted">Each setting is saved separately and verified. Only the changed setting is written; the saved notification list is never overwritten wholesale.</p>
    <fieldset className="cr-fieldset" disabled={disabled}>
     <label className="cr-field">Notify email <input aria-label="Notify email" placeholder="Owner address if no explicit address is saved" value={String(drafts.notify_email?.value??saved.notify_email??"")} onChange={e=>edit("notify_email",e.target.value)}/></label>
     {control("notify_email")}
     {toggles.map(([key,label])=><div key={key} style={{marginBlock:12}}><label style={{display:"flex",gap:10,alignItems:"center"}}><input type="checkbox" checked={(drafts[key]?.value??saved[key]??false)===true} onChange={e=>edit(key,e.target.checked)}/><span>{label}</span></label>{control(key)}</div>)}
    </fieldset>
   </>}
  </section>}
 </div>;
}

