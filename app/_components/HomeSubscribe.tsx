'use client';
import {useRef,useState,type FormEvent} from 'react';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {installApp,useInstallableApp} from './InstallableApp';
import styles from './HomeFront.module.css';
import {NotificationCard} from './Notify/NotificationCard';

type Status={kind:'idle'|'ok'|'error';message:string};

/** Maps the /api/subscribe answer to reader copy. The route is double opt-in. */
export function subscribeMessage(ok:boolean,data:{ok?:unknown;pending?:unknown;error?:unknown}):Status{
  if(ok&&data.ok===true)return {kind:'ok',message:data.pending===false?'You’re subscribed to Urban Gang Tour updates.':'Check your inbox and confirm to start getting updates.'};
  if(data.error==='invalid_email')return {kind:'error',message:'Check your email address and try again.'};
  if(data.error==='too_many_requests')return {kind:'error',message:'Too many attempts. Wait a minute and try again.'};
  return {kind:'error',message:'We couldn’t subscribe you right now. Please try again later.'};
}

function NewsletterCard(){
  const [email,setEmail]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState<Status>({kind:'idle',message:''});
  const pending=useRef(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(pending.current)return;
    pending.current=true;setBusy(true);setStatus({kind:'idle',message:''});
    try{
      const response=await fetchWithTimeout('/api/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim()})},15000);
      const data=await response.json().catch(()=>({}));
      const next=subscribeMessage(response.ok,data);setStatus(next);if(next.kind==='ok')setEmail('');
    }catch{setStatus(subscribeMessage(false,{}))}
    finally{pending.current=false;setBusy(false)}
  }
  return <div className={styles.ctaCard} data-home-newsletter>
    <h3>Hear about new dates first</h3>
    <p>Event and tour updates by email, including when tickets go on sale. Unsubscribe any time.</p>
    <form onSubmit={submit} className={styles.ctaForm} aria-busy={busy}>
      <label htmlFor="home-newsletter-email" className="sr-only">Email address</label>
      <input id="home-newsletter-email" type="email" name="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" value={email} disabled={busy} onChange={event=>setEmail(event.target.value)}/>
      <button type="submit" className={styles.primaryAction} disabled={busy}>{busy?'Subscribing…':'Subscribe'}</button>
      <label className={styles.consent}><input type="checkbox" required disabled={busy}/><span>I want event and tour updates by email. <a href="/privacy-policy">Privacy policy</a></span></label>
    </form>
    {status.message&&<NotificationCard inline tone={status.kind==='error'?'error':'success'} title={status.kind==='error'?'Couldn’t subscribe':'Thanks for signing up'} body={status.message} onDismiss={()=>setStatus({kind:'idle',message:''})}/>}
  </div>;
}

function AppCard(){
  const app=useInstallableApp();
  return <div className={styles.ctaCard} data-home-app>
    <h3>Install the Urban Gang Tour app</h3>
    <p>Tickets, events and Urban News one tap away on your home screen. No app store needed.</p>
    {app.installed?<p className={styles.ctaOk} role="status">The app is installed on this device.</p>
      :app.prompt?<button type="button" className={styles.primaryAction} onClick={()=>void installApp()} disabled={app.installing}>{app.installing?'Installing…':'Install the app'}</button>
      :app.ios?<p>On iPhone: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</p>
      :<a className={styles.primaryAction} href="/app">Get the app</a>}
    {app.installResult==='dismissed'&&<p>No problem. You can install it later from the <a href="/app">app page</a>.</p>}
  </div>;
}

/** Newsletter sign-up and app install, side by side on desktop and stacked on phones. */
export default function HomeSubscribe(){
  return <section className={`wrap ${styles.cta}`} data-section="subscribe" aria-labelledby="home-subscribe">
    <h2 id="home-subscribe" className="sr-only">Stay in the loop</h2>
    <NewsletterCard/>
    <AppCard/>
  </section>;
}
