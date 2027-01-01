'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchWithTimeout } from '@/lib/client/fetch-with-timeout';
import { CAMPAIGN_STATUSES, parseCampaign, fromNairobiInput, toNairobiInput, type Campaign, type CampaignInput } from '@/lib/marketing-campaigns';
import { CampaignCreative } from '@/app/_components/CampaignDisplays';
import styles from './Campaigns.module.css';
import ImageUploadField from './ImageUploadField';
const empty: CampaignInput = { name:'',headline:'',description:'',format:'banner',kind:'announcement',status:'draft',image:'',href:'/shop',ctaLabel:'Explore',startsAt:null,endsAt:null,targets:['/shop'],priority:0,cooldownHours:24,delaySeconds:12,promoId:null,sponsored:false };
export default function Campaigns() {
  const [rows,setRows]=useState<Campaign[]>([]),[edit,setEdit]=useState<CampaignInput|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[promos,setPromos]=useState<Array<{id:number;name:string}>>([]);
  const [imageBusy,setImageBusy]=useState(false);
  const [loaded,setLoaded]=useState(false), [loading,setLoading]=useState(true), [promoReady,setPromoReady]=useState(false);
  const writeLock=useRef(false), request=useRef(0);
  const [reviewRequired,setReviewRequired]=useState(false);
  const valid=(c:unknown):c is Campaign=>!!parseCampaign(c)&&typeof (c as Campaign).id==='string'&&Number.isSafeInteger((c as Campaign).version);
  const matches=(c:Campaign,input:CampaignInput)=>Object.keys(empty).every(key=>key==='sponsored' ? Boolean(c.sponsored)===Boolean(input.sponsored) : JSON.stringify(c[key as keyof Campaign])===JSON.stringify(input[key as keyof CampaignInput]));
  const load=useCallback(async()=>{const seq=++request.current;setLoading(true);setLoaded(false);
    try{const r=await fetchWithTimeout('/api/admin/campaigns',{cache:'no-store'});const d=await r.json();
      if(!r.ok||!Array.isArray(d.campaigns)||!d.campaigns.every(valid))throw new Error();
      if(seq!==request.current)return null;setRows(d.campaigns);setLoaded(true);setError('');return d.campaigns as Campaign[];
    }catch{if(seq===request.current)setError('Campaign records are unavailable. Retry before editing.');return null;}
    finally{if(seq===request.current)setLoading(false);}
  },[]);
  const loadPromos=useCallback(()=>{setPromoReady(false);void fetchWithTimeout('/api/admin/ops?view=promos').then(async r=>{const d=await r.json();if(!r.ok||!d.ok||!Array.isArray(d.rows))throw Error();setPromos(d.rows);setPromoReady(true)}).catch(()=>setPromoReady(false));},[]);
  useEffect(()=>{void load();loadPromos();},[load,loadPromos]);
  async function save(value: CampaignInput) {
    if(writeLock.current||busy||imageBusy||!loaded||loading||reviewRequired)return;
    if(value.kind==='deal'&&!promoReady){setError('Checkout promotions are unavailable. Reload before saving a deal.');return;}
    writeLock.current=true;setBusy(true);setError('');setNotice('');
    try{const r=await fetchWithTimeout('/api/admin/campaigns',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});const d=await r.json();
      if(!r.ok){setError(d.error==='campaign_conflict'?'Someone else updated this campaign. Reload before saving.':d.error==='deal_promo_unavailable'?'Choose an active checkout promotion for this deal.':'Could not confirm save. Check the dates and fields, then review the list.');setLoaded(false);if(r.status>=500||d.error==='campaign_conflict')setReviewRequired(true);return;}
      const saved=d.campaign;
      if(!valid(saved)||!matches(saved,value)||(value.id&&(saved.id!==value.id||saved.version!==Number(value.version)+1))){setError('The save acknowledgement could not be confirmed. Your draft is kept; reload and inspect the record before retrying.');setLoaded(false);setReviewRequired(true);return;}
      const current=await load();
      if(!current?.some(c=>c.id===saved.id&&c.version===saved.version&&matches(c,value))){setLoaded(false);setReviewRequired(true);setError('Save acknowledged, but the saved record could not be verified. Your draft is kept; reload and inspect before retrying.');return;}
      setEdit(null);setNotice('Saved and verified in campaign records. Public display depends on publication status, dates and eligible pages.');
    }catch{setLoaded(false);setReviewRequired(true);setError('Connection interrupted. Your draft is kept. Check the list before retrying.')}finally{writeLock.current=false;setBusy(false)}
  }
  function setDate(key:'startsAt'|'endsAt',value:string){try{if(edit)setEdit({...edit,[key]:fromNairobiInput(value)});setError('')}catch{setError('Enter a valid Nairobi date and time.')}}
  return <section className={styles.panel}><header><div><h2>Campaigns</h2><p>Banners and pop-ups. Checkout discounts stay in Promos.</p></div><button type="button" disabled={!loaded||loading||busy||!!edit} onClick={()=>{setEdit({...empty});setError('');setNotice('');setReviewRequired(false);}}>New campaign</button></header>{loading&&<p role="status">Loading campaign records…</p>}{!loaded&&!loading&&!error&&<p role="alert">Campaign records are unavailable. <button type="button" disabled={busy} onClick={()=>{void load();loadPromos();}}>Reload</button></p>}{error&&<p role="alert">{error} <button type="button" disabled={busy||loading} onClick={()=>{void load();loadPromos();}}>Reload</button></p>}{notice&&<p role="status">{notice}</p>}{reviewRequired&&<p role="alert">Review the saved list before retrying. {edit?'Cancel this draft and reopen the current record; copy any unsaved text first.':'Reload the list before reopening a campaign.'}</p>}
    {edit ? <form onSubmit={e=>{e.preventDefault();void save(edit)}}><fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}><div className={styles.fields}>
      {(['name','headline','description','ctaLabel','href'] as const).map(key=><label key={key}>{({name:'Internal name',headline:'Headline',description:'Short description',ctaLabel:'Button label',href:'Site link',image:'Owned image URL'})[key]}<input required={['name','headline','ctaLabel','href'].includes(key)} maxLength={key==='description'?240:key==='href'?300:key==='headline'?100:key==='name'?80:40} value={edit[key]} onChange={e=>setEdit({...edit,[key]:e.target.value})}/></label>)}
      <label>Presentation<select value={edit.format} onChange={e=>setEdit({...edit,format:e.target.value as Campaign['format']})}><option value="banner">Banner</option><option value="popup">Pop-up</option></select></label>
      <label>Campaign type<select value={edit.kind} onChange={e=>setEdit({...edit,kind:e.target.value as Campaign['kind']})}>{['announcement','event','deal'].map(kind=><option key={kind}>{kind}</option>)}</select></label>
      <label><input type="checkbox" checked={edit.sponsored===true} onChange={e=>setEdit({...edit,sponsored:e.target.checked})}/> Paid campaign (shows a “Sponsored” label)<small>Tick only when an advertiser paid for this campaign. Our own announcements stay unticked.</small></label>
      <label>Publication<select value={edit.status} onChange={e=>setEdit({...edit,status:e.target.value as Campaign['status']})}>{CAMPAIGN_STATUSES.map(status=><option key={status}>{status}</option>)}</select></label>
      {edit.kind==='deal'&&<label>Checkout promotion{!promoReady&&<small>Promotion records unavailable. <button type="button" onClick={loadPromos}>Retry promotions</button></small>}<select disabled={!promoReady||busy} value={edit.promoId??''} onChange={e=>setEdit({...edit,promoId:e.target.value?Number(e.target.value):null})}><option value="">Choose promotion</option>{promos.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label>Starts · Nairobi<input type="datetime-local" value={toNairobiInput(edit.startsAt)} onChange={e=>setDate('startsAt',e.target.value)}/></label><label>Ends · Nairobi<input type="datetime-local" value={toNairobiInput(edit.endsAt)} onChange={e=>setDate('endsAt',e.target.value)}/></label>
      <label>Pages · comma-separated<input value={edit.targets.join(', ')} onChange={e=>setEdit({...edit,targets:e.target.value.split(',').map(v=>v.trim()).filter(Boolean)})}/><small>Use * for public pages. Payment, booking and account pages are excluded.</small></label>
      {(['priority','cooldownHours','delaySeconds'] as const).map(key=><label key={key}>{({priority:'Priority · 0–100',cooldownHours:'Dismissal cooldown · hours',delaySeconds:'Pop-up delay · seconds'})[key]}<input type="number" min={key==='priority'?0:key==='delaySeconds'?5:1} max={key==='priority'?100:key==='delaySeconds'?120:720} value={edit[key]} onChange={e=>setEdit({...edit,[key]:Number(e.target.value)})}/></label>)}
    </div><ImageUploadField label="Campaign artwork" purpose="campaigns" value={edit.image} disabled={busy||imageBusy} onBusyChange={setImageBusy} onChange={url=>setEdit(current=>current?{...current,image:url}:current)}/><div className={styles.preview} aria-label="Campaign preview"><CampaignCreative campaign={edit} preview/></div></fieldset><div className={styles.actions}><button type="submit" disabled={busy||imageBusy||!loaded||loading||reviewRequired||(edit.kind==='deal'&&!promoReady)}>{busy?'Saving…':'Save campaign'}</button><button type="button" onClick={()=>{setEdit(null);setReviewRequired(false);}} disabled={busy||imageBusy}>Cancel</button></div></form> : <div className={styles.list}>{loaded&&!loading&&!rows.length&&<p>No campaigns yet. Nothing will appear until you publish one.</p>}{rows.map(c=><article key={c.id}><div><h3>{c.name}</h3><p>{c.status} · {c.format} · {c.targets.join(', ')}</p></div><div className={styles.actions}><button type="button" disabled={!loaded||loading||busy} onClick={()=>{setEdit(c);setNotice('');setReviewRequired(false)}}>Edit & preview</button><button type="button" disabled={busy||imageBusy||!loaded||loading||reviewRequired} onClick={()=>void save({...c,status:c.status==='paused'?'draft':'paused'})}>{c.status==='paused'?'Return to draft':'Pause'}</button></div></article>)}</div>}
  </section>;
}
