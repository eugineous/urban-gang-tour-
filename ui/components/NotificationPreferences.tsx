'use client';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {formsMessages,type CustomerIssue,factoryIssue,fromError} from '@/ui/i18n/catalogues/forms';
import {useCallback,useEffect,useRef,useState} from 'react';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {pushEnvironment} from '@/app/_components/Notify/push-client';
import {IosCoachMark,TopicToggles,topicChoice,TITLE as PUSH_TITLE} from '@/app/_components/PushPrompt';
import {savedTopics,setAlertsOn} from '@/lib/client/push-prompt';
import {currentSubscription,pushConfig,turnOffAlerts,turnOnAlerts,updateAlertTopics,type PushConfig} from '@/lib/client/push-subscription';
import pushStyles from '@/app/_components/PushPrompt.module.css';

export type PushSettingsState='loading'|'unconfigured'|'unsupported'|'ios-install'|'blocked'|'off'|'on';
/** What /settings/notifications shows for this browser. */
export function pushSettingsState(input:{config:PushConfig|null;env:ReturnType<typeof pushEnvironment>;subscribed:boolean}):PushSettingsState{
 if(!input.config)return 'unconfigured';
 if(input.env.iosNeedsInstall)return 'ios-install';
 if(!input.env.supported)return 'unsupported';
 if(input.env.permission==='denied')return 'blocked';
 return input.env.permission==='granted'&&input.subscribed?'on':'off';
}
const PUSH_COPY:Record<Exclude<PushSettingsState,'loading'>,{title:string;body:string}>={
 unconfigured:{title:'Alerts aren’t available yet',body:'Breaking News alerts are not switched on for Urban News yet. Please check back soon.'},
 unsupported:{title:'This browser can’t receive alerts',body:'Open Urban News in a current version of Chrome, Edge, Firefox or Safari to get Breaking News alerts.'},
 'ios-install':{title:'Add Urban News to your Home Screen',body:'On iPhone and iPad, alerts work in the Home Screen app. Add it once, then open it and come back to this page.'},
 blocked:{title:'Alerts are blocked',body:'Your browser blocks notifications for this site. Allow them in your browser’s site settings, then reload this page.'},
 off:{title:PUSH_TITLE,body:'Only the biggest stories, never more than three alerts a day per edition. Choose your topics, then turn alerts on.'},
 on:{title:'Breaking News alerts are on',body:'Change what this device is alerted about, or turn alerts off.'},
};

/**
 * Device alert settings for /settings/notifications. No account needed: the
 * subscription belongs to this browser. Permission is requested only inside
 * the "Turn on alerts" click.
 */
export function PushNotificationPreferences(){
 const[state,setState]=useState<PushSettingsState>('loading'),[config,setConfig]=useState<PushConfig|null>(null);
 const[choice,setChoice]=useState(()=>topicChoice([]));
 const[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{let live=true;void(async()=>{
  const value=await pushConfig();const env=pushEnvironment();
  const subscribed=value&&env.supported&&env.permission==='granted'?Boolean(await currentSubscription()):false;
  if(!live)return;
  if(value){setChoice(topicChoice(savedTopics()??[],value.topics));if(env.permission==='granted')setAlertsOn(subscribed)}
  setConfig(value);setState(pushSettingsState({config:value,env,subscribed}));
 })();return()=>{live=false}},[]);
 function turnOn(){
  if(busy||!config)return;const topics=choice.require();if(!topics)return;
  setBusy(true);setMessage('');
  // Synchronous call: the permission request happens inside this click.
  void turnOnAlerts(config.publicKey,topics).then(result=>{
   setBusy(false);
   if(result==='subscribed'){setState('on');setMessage('Breaking News alerts are on.')}
   else if(result==='denied')setState('blocked');
   else if(result==='dismissed')setMessage('Alerts stay off. You can turn them on any time.');
   else setMessage('Couldn’t turn on alerts. Check your connection and try again.');
  });
 }
 function save(){
  if(busy)return;const topics=choice.require();if(!topics)return;
  setBusy(true);setMessage('');
  void updateAlertTopics(topics).then(result=>{
   setBusy(false);
   if(result==='saved')setMessage('Topics saved.');
   else if(result==='not-subscribed'){setAlertsOn(false);setState('off');setMessage('This browser is no longer subscribed. Turn alerts on again.')}
   else setMessage('Couldn’t save your topics. Please try again.');
  });
 }
 function turnOff(){
  if(busy)return;setBusy(true);setMessage('');
  void turnOffAlerts().then(ok=>{setBusy(false);if(ok){setState('off');setMessage('Breaking News alerts are off on this device.')}else setMessage('Couldn’t turn alerts off. Please try again.')});
 }
 const copy=state==='loading'?{title:'Checking this browser…',body:''}:PUSH_COPY[state];
 return <section className={pushStyles.settings} aria-labelledby="push-settings-title" aria-busy={state==='loading'||undefined} data-push-settings={state}>
  <h2 id="push-settings-title" className={pushStyles.settingsTitle}>{copy.title}</h2>
  {copy.body?<p className={pushStyles.body}>{copy.body}</p>:null}
  {state==='ios-install'?<IosCoachMark/>:null}
  {(state==='on'||state==='off')&&config?<TopicToggles choice={choice} offered={config?.topics??[]} disabled={busy}/>:null}
  <p className={pushStyles.status} role="status" aria-live="polite">{message}</p>
  {state==='off'?<div className={pushStyles.actions}><button type="button" className={pushStyles.primary} aria-disabled={busy||undefined} onClick={turnOn}>{busy?'Turning on…':'Turn on alerts'}</button></div>:null}
  {state==='on'?<div className={pushStyles.actions}><button type="button" className={pushStyles.primary} aria-disabled={busy||undefined} onClick={save}>{busy?'Saving…':'Save topics'}</button><button type="button" className={pushStyles.ghost} aria-disabled={busy||undefined} onClick={turnOff}>Turn off alerts</button></div>:null}
 </section>;
}

const interests=['concerts','festivals','school-events','campus-events','merchandise'];
export default function NotificationPreferences(){
 const t=useMessages(formsMessages);
 const[email,setEmail]=useState(false),[selected,setSelected]=useState<string[]>([]),[message,setMessage]=useState<CustomerIssue|null>({"key":"copy.loading_your_preferences"}),[ready,setReady]=useState(false),[busy,setBusy]=useState(false);
 const mounted=useRef(false),loading=useRef<AbortController|null>(null);
 const load=useCallback(async()=>{loading.current?.abort();const controller=new AbortController();loading.current=controller;setMessage({"key":"copy.loading_your_preferences"});try{const r=await fetchWithTimeout('/api/account/preferences',{signal:controller.signal});const b=await r.json();if(!r.ok)throw Error(r.status===401?'Sign in to manage your preferences.':'Preferences are unavailable. Please retry.');if(typeof b.preferences?.marketing_email!=='boolean'||!Array.isArray(b.preferences.event_interests)||b.preferences.event_interests.some((v:unknown)=>typeof v!=='string'||!interests.includes(v)))throw Error('Preferences are unavailable. Please retry.');if(!mounted.current||controller.signal.aborted)return;setEmail(b.preferences.marketing_email);setSelected(b.preferences.event_interests);setReady(true);setMessage(null)}catch(e){if(mounted.current&&!controller.signal.aborted){setReady(false);setMessage(fromError(e))}}},[]);
 useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;loading.current?.abort()}},[load]);
 return <form className="booking-form" onSubmit={async e=>{e.preventDefault();if(!ready)return;setBusy(true);try{const r=await fetchWithTimeout('/api/account/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({marketing_email:email,event_interests:selected})});if(!r.ok)throw Error(r.status===401?'Sign in again to save preferences.':'Could not save. Your selection remains here; please retry.');if(mounted.current)setMessage({"key":"copy.preferences_saved"})}catch(e){if(mounted.current)setMessage(fromError(e))}finally{if(mounted.current)setBusy(false)}}}>
 <h2>{t("copy.stay_in_the_loop_your_way")}</h2><p>{t("copy.these_choices_control_newsletter_recipients_transactional_purchase_confirmations_remain_enabled_no")}</p><label><input type="checkbox" checked={email} disabled={!ready||busy} onChange={e=>setEmail(e.target.checked)}/> {t("copy.email_me_event_and_merchandise_updates")}</label><fieldset disabled={!ready||busy}><legend>{t("copy.what_interests_you_leave_all_unchecked_for_every_topic")}</legend>{interests.map(v=><label key={v}><input type="checkbox" checked={selected.includes(v)} onChange={e=>setSelected(s=>e.target.checked?[...s,v]:s.filter(x=>x!==v))}/>{t(factoryIssue(({concerts:'concerts',festivals:'festivals','school-events':'school events','campus-events':'campus events',merchandise:'merchandise'} as Record<string,string>)[v]).key)}</label>)}</fieldset><p role="status">{message?t(message.key,message.values):null}</p><button type="submit" className="button" disabled={!ready||busy}>{busy?t("copy.saving"):t("copy.save_preferences")}</button>{!ready&&<><button type="button" className="button secondary" onClick={()=>void load()}>{t("copy.retry_loading")}</button><a href="/account">{t("copy.go_to_your_account")}</a></>}
 </form>;
}
