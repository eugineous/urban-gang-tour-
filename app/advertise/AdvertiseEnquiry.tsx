'use client';
import {useRef,useState,type FormEvent} from 'react';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {ADVERTISING_LIMITS,EMPTY_ADVERTISING_DRAFT,PLACEMENT_CHOICES,PROMOTION_KINDS,advertisingEnquiryBody,advertisingError,type AdvertisingDraft} from './enquiry';
import styles from './advertise.module.css';

/** Posts to the existing rate-limited POST /api/contact; no new endpoint. */
export default function AdvertiseEnquiry(){
  const [draft,setDraft]=useState<AdvertisingDraft>(EMPTY_ADVERTISING_DRAFT);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[reference,setReference]=useState('');
  const sending=useRef(false),attempt=useRef<{snapshot:string;requestId:string}|null>(null);
  const locked=busy||!!reference;

  function update<K extends keyof AdvertisingDraft>(key:K,value:AdvertisingDraft[K]){setDraft(current=>({...current,[key]:value}));setError('');}
  function togglePlacement(choice:string,on:boolean){update('placements',on?[...draft.placements.filter(item=>item!==choice),choice]:draft.placements.filter(item=>item!==choice));}

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(sending.current||reference)return;
    const form=event.currentTarget,snapshot=JSON.stringify(draft);
    // One request id per distinct draft, so a retry of the same draft is idempotent.
    if(attempt.current?.snapshot!==snapshot)attempt.current={snapshot,requestId:crypto.randomUUID()};
    sending.current=true;setBusy(true);setError('');
    try{
      const body=advertisingEnquiryBody(draft,attempt.current.requestId,String(new FormData(form).get('website')||''));
      const response=await fetchWithTimeout('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)},15000);
      const data=await response.json().catch(()=>({}));
      if(!response.ok||data.ok!==true||typeof data.id!=='string'){setError(advertisingError(data.error));return;}
      setReference(data.id);
    }catch{setError(advertisingError('network'));}
    finally{sending.current=false;setBusy(false);}
  }
  function startNew(){setDraft(EMPTY_ADVERTISING_DRAFT);setReference('');setError('');attempt.current=null;}

  return <form className={styles.form} onSubmit={submit} aria-busy={busy} aria-labelledby="enquiry-heading">
    <div className={styles.fieldPair}>
      <label htmlFor="ad-name">Your name<input id="ad-name" name="name" required minLength={2} maxLength={ADVERTISING_LIMITS.name} autoComplete="name" value={draft.name} disabled={locked} onChange={event=>update('name',event.target.value)}/></label>
      <label htmlFor="ad-email">Email<input id="ad-email" name="email" type="email" required maxLength={ADVERTISING_LIMITS.email} autoComplete="email" placeholder="you@example.com" value={draft.email} disabled={locked} onChange={event=>update('email',event.target.value)}/></label>
    </div>
    <div className={styles.fieldPair}>
      <label htmlFor="ad-organisation">Organisation or brand<input id="ad-organisation" name="organisation" required minLength={2} maxLength={ADVERTISING_LIMITS.organisation} autoComplete="organization" value={draft.organisation} disabled={locked} onChange={event=>update('organisation',event.target.value)}/></label>
      <label htmlFor="ad-promoting">What are you promoting?<select id="ad-promoting" name="promoting" value={draft.promoting} disabled={locked} onChange={event=>update('promoting',event.target.value)}>{PROMOTION_KINDS.map(kind=><option key={kind} value={kind}>{kind}</option>)}</select></label>
    </div>
    <fieldset className={styles.choices} disabled={locked}>
      <legend>Placements you are interested in</legend>
      {PLACEMENT_CHOICES.map(choice=><label key={choice} className={styles.choice}><input type="checkbox" name="placements" value={choice} checked={draft.placements.includes(choice)} onChange={event=>togglePlacement(choice,event.target.checked)}/><span>{choice}</span></label>)}
    </fieldset>
    <label htmlFor="ad-timing">Dates or timing <span className={styles.optional}>(optional)</span><input id="ad-timing" name="timing" maxLength={ADVERTISING_LIMITS.timing} placeholder="For example, two weeks before 14 February" value={draft.timing} disabled={locked} onChange={event=>update('timing',event.target.value)}/></label>
    <label htmlFor="ad-message">About your campaign<textarea id="ad-message" name="message" required minLength={10} maxLength={ADVERTISING_LIMITS.message} rows={5} value={draft.message} disabled={locked} onChange={event=>update('message',event.target.value)}/></label>
    <div aria-hidden="true" className={styles.trap}><label>Leave this field empty<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
    {!reference&&<label className={styles.consent}><input type="checkbox" required disabled={busy}/><span>I have read the <a href="/privacy-policy">privacy policy</a> and agree that Urban Gang Tour may use these details to reply to this enquiry.</span></label>}
    {error&&<p className={styles.error} role="alert">{error}</p>}
    {reference
      ?<div className={styles.sent} role="status"><p><strong>Thanks. Your enquiry has been received.</strong> We will reply by email about rates and availability.</p><p>Reference: <strong>{reference}</strong></p><button className={styles.secondary} type="button" onClick={startNew}>Send another enquiry</button></div>
      :<button className={styles.submit} type="submit" disabled={busy}>{busy?'Sending…':'Ask for our rate card'}</button>}
  </form>;
}
