'use client';
import {useCallback,useEffect,useState} from 'react';
import type {NewsProviderReadiness,UrbanNewsConfig} from '@/lib/shared/urban-news';
import {KEY_CHECK_MODELS,KEY_PROVIDERS,KEY_PROVIDER_NAMES as names,classifyProviderKey,validProviderKey,type KeyProvider} from '@/lib/shared/news-provider-key';
import styles from './UrbanNewsDesk.module.css';

export type KeyCheck={provider:KeyProvider;valid:boolean;modelListed:boolean;latencyMs:number;code?:string};
type KeyHint={configured:boolean;keySource:'managed'|'environment'|'none';last4:string|null;active?:boolean};
type AccessResult={
 ok?:boolean;active?:boolean;
 access?:'public_catalogue'|'authenticated_public_catalogue'|'private_catalogue';
 providers?:NewsProviderReadiness;
 config?:UrbanNewsConfig;
 configRevision?:number;
 check?:KeyCheck;
 keyHint?:{provider:KeyProvider;last4:string};
};
type Props={
 busy:boolean;
 config:UrbanNewsConfig;
 providers:NewsProviderReadiness|null;
 /** Resolves null on failure; `report` receives the human wording, so a 422 never shows as raw JSON. */
 send:(payload:Record<string,unknown>,report?:(failure:{code:string;message:string})=>void)=>Promise<AccessResult|null>;
 onProviderState:(state:AccessResult)=>void;
};
/** Detection runs on the device only, 300ms after the owner stops typing or pasting. */
export const KEY_DETECT_DELAY_MS=300;

async function loadKeyHints(signal?:AbortSignal):Promise<Record<string,KeyHint>|null>{
 try{
  const response=await fetch('/api/admin/urban-news?view=keys',{credentials:'same-origin',cache:'no-store',signal});
  if(!response.ok)return null;
  const data=await response.json() as {keys?:Record<string,KeyHint>};
  return data.keys&&typeof data.keys==='object'?data.keys:null;
 }catch{return null}
}

export default function NewsProviderAccess({busy,config,providers,send,onProviderState}:Props){
 const [selected,setSelected]=useState<KeyProvider|''>(''),[paste,setPaste]=useState(''),[visible,setVisible]=useState(false);
 const [settled,setSettled]=useState('');
 const [lastProvider,setLastProvider]=useState<KeyProvider|null>(null),[status,setStatus]=useState('');
 const [check,setCheck]=useState<KeyCheck|null>(null),[checking,setChecking]=useState(false);
 const [hints,setHints]=useState<Record<string,KeyHint>|null>(null);
 const key=paste.trim(),pending=settled!==key,detection=classifyProviderKey(settled);
 const detected=!pending&&detection.state==='detected'?detection.provider:null;
 const destination:KeyProvider|''=selected||detected||'';
 const provider:KeyProvider=destination||lastProvider||config.provider;
 const readiness=providers?.providers as Partial<Record<KeyProvider,{configured:boolean;keySource:string}>>|undefined;
 const stored=readiness?.[provider],hint=hints?.[provider];
 const valid=!pending&&!!destination&&validProviderKey(destination,key);
 const modelFor=(p:KeyProvider)=>p===config.provider?config.model:KEY_CHECK_MODELS[p];

 useEffect(()=>{const timer=setTimeout(()=>setSettled(key),KEY_DETECT_DELAY_MS);return()=>clearTimeout(timer)},[key]);
 const refreshHints=useCallback((signal?:AbortSignal)=>loadKeyHints(signal).then(next=>{if(next&&!signal?.aborted)setHints(next)}),[]);
 useEffect(()=>{const controller=new AbortController();void refreshHints(controller.signal);return()=>controller.abort()},[refreshHints]);

 function clearPaste(){setPaste('');setSettled('');setVisible(false)}
 async function runCheck(target:KeyProvider,saved=false){
  const prefix=saved?'Key saved. ':'',model=modelFor(target);
  setChecking(true);setCheck(null);
  setStatus(prefix+'Checking '+names[target]+' access…');
  let problem='';
  const result=await send({action:'key.check',provider:target,model},failure=>{problem=failure.message});
  setChecking(false);
  if(result?.check)setCheck(result.check);
  const outcome=result?.access;
  if(outcome==='authenticated_public_catalogue'){
   setStatus(prefix+'NVIDIA authenticated the key. Its public catalogue lists '+model+'. Drafting access remains untested.');
  }else if(outcome==='public_catalogue'){
   setStatus(prefix+'NVIDIA lists '+model+' publicly. Its account service declined the identity check. Check the key and its NGC permissions.');
  }else if(outcome==='private_catalogue'){
   setStatus(prefix+names[target]+' accepted the key for the model catalogue and listed '+model+'.');
  }else if(result?.check&&!result.check.valid){
   setStatus(prefix+names[target]+' rejected this key. It may be revoked, expired or mistyped. Paste a new key from the provider console.');
  }else if(result?.check&&!result.check.modelListed){
   setStatus(prefix+names[target]+' accepted the key but does not list '+model+' for this account.');
  }else{
   setStatus(prefix+(problem||'Access check incomplete. Review the provider error and retry Check key.'));
  }
 }
 async function save(){
  if(!valid||!destination)return;
  const target=destination,value=key;
  clearPaste();setCheck(null);
  let problem='';
  const result=await send({action:'key.save',provider:target,key:value},failure=>{problem=failure.message});
  if(!result?.providers){setStatus(problem||'Key save was not confirmed. Reload provider settings to check.');return}
  onProviderState(result);setLastProvider(target);setSelected('');
  if(result.keyHint?.provider===target)setHints(old=>({...old,[target]:{configured:true,keySource:'managed',last4:result.keyHint!.last4}}));
  else void refreshHints();
  await runCheck(target,true);
 }
 async function remove(){
  const result=await send({action:'key.delete',provider});
  if(result?.providers){onProviderState(result);setCheck(null);setHints(old=>old?{...old,[provider]:{configured:false,keySource:'none',last4:null}}:old);void refreshHints();setStatus('Key removed.')}
 }
 /** Owner switch: an off key stays saved but is never used for writing (on by default). */
 async function toggle(target:KeyProvider,active:boolean){
  setHints(old=>old?{...old,[target]:{...old[target],active}}:old);
  let problem='';
  const result=await send({action:'key.toggle',provider:target,active},failure=>{problem=failure.message});
  if(!result?.ok){setHints(old=>old?{...old,[target]:{...old[target],active:!active}}:old);setStatus(problem||'The switch was not saved. Try again.');return}
  if(result.providers)onProviderState(result);
  setStatus(names[target]+(active?' is on and writes stories automatically.':' is off. Its key stays saved; turn it back on any time.'));
 }
 function select(next:KeyProvider|''){
  if(destination&&next!==destination)clearPaste();
  setSelected(next);setStatus('');setCheck(null);
 }
 function message():string{
  if(!key||pending)return '';
  if(detection.state==='forbidden')return 'This is an admin or management key. Create a standard API key in the provider console. Admin keys are never stored.';
  if(key.startsWith('sk-sp-'))return 'This Qwen Token Plan key uses a separate endpoint. Paste a Singapore Pay-As-You-Go key.';
  const prefix=detection.state==='detected'&&detection.basis==='prefix'?detection.provider:null;
  if(prefix&&selected&&prefix!==selected)return 'The key prefix belongs to '+names[prefix]+'. Discard the paste and choose its provider.';
  if(detection.state==='ambiguous'&&!selected)return 'Keys that start with “sk-” come from '+detection.candidates.map(p=>names[p]).join(', ').replace(/, ([^,]*)$/,' or $1')+'. Choose the provider that issued this key.';
  if(!destination)return 'Choose the provider that issued this key.';
  if(!valid)return 'Paste the complete, unmasked key.';
  if(!selected&&detection.state==='detected'&&detection.basis==='shape')return 'This looks like a Mistral key (32 letters and numbers, no prefix). Check key confirms it after saving.';
  if(prefix&&!selected)return 'Recognized '+names[prefix]+' key format.';
  return 'Selected provider: '+names[destination]+'.';
 }
 const note=message(),ambiguous=!pending&&detection.state==='ambiguous'&&!selected;
 const keyLine=hint?.active===false?'Saved key is switched off':stored?.keySource==='managed'?(stored.configured?'Encrypted key saved':'Saved key cannot be read. Replace it'):stored?.keySource==='environment'?'Server key configured':'No key saved';
 const checkOk=!!check&&check.valid&&check.modelListed;
 const saved=(KEY_PROVIDERS as readonly KeyProvider[]).flatMap(p=>{const h=hints?.[p];return h&&h.keySource==='managed'&&(h.configured||h.active===false)?[[p,h] as const]:[]});
 return <section>
  <h3>Provider access</h3>
  <p>Paste a full key. The provider is identified on this device from the key’s prefix. Saving encrypts the key, switches it on and checks access. Every key that is on writes stories automatically; with several on, they share the work and cover for each other.</p>
  {saved.length>0&&<ul className={styles.keySwitches} aria-label="Saved keys">{saved.map(([p,h])=>{const on=h.active!==false;return <li key={p}>
   <span><strong>{names[p]}</strong>{h.last4?<> · <span className={styles.keyTail}>••••{h.last4}</span></>:null}</span>
   <label className={styles.keySwitch}><input type="checkbox" role="switch" aria-label={names[p]+' API key'} aria-checked={on} checked={on} disabled={busy} onChange={e=>void toggle(p,e.target.checked)}/><span aria-hidden="true"/>{on?'On':'Off'}</label>
  </li>})}</ul>}
  <label>API key<input type={visible?'text':'password'} spellCheck={false} autoCapitalize="none" autoComplete="off" value={paste} disabled={busy} maxLength={4096} aria-describedby="news-key-note" onChange={e=>{setPaste(e.target.value);setStatus('');setCheck(null)}}/></label>
  <label>Credential provider<select aria-label="Credential provider" className={ambiguous?styles.attention:undefined} value={selected||detected||''} disabled={busy} onChange={e=>select(e.target.value as KeyProvider|'')}>
   <option value="">Identify from key</option>
   {KEY_PROVIDERS.map(p=><option key={p} value={p}>{names[p]}</option>)}
  </select></label>
  <p id="news-key-note" className={ambiguous||detection.state==='forbidden'?styles.keyNoteWarn:styles.help} aria-live="polite">{note}</p>
  {provider==='qwen'&&<p className={styles.help}>Use a Singapore Pay-As-You-Go application key for QwenCloud.</p>}
  <p>{names[provider]} · {keyLine}{hint?.keySource==='environment'&&hint.configured&&hint.last4?<> · ends in <span className={styles.keyTail}>••••{hint.last4}</span></>:''}.</p>
  <div className={styles.actions}>
   <button type="button" disabled={busy||!paste} onClick={()=>setVisible(!visible)}>{visible?'Hide pasted key':'Show pasted key'}</button>
   <button type="button" disabled={busy||!paste} onClick={()=>{clearPaste();setStatus('')}}>Discard paste</button>
   <button type="button" disabled={busy||!valid} onClick={()=>void save()}>Save key</button>
   <button type="button" className={styles.quiet} disabled={busy||!!paste||stored?.keySource!=='managed'} onClick={()=>void remove()}>Remove key</button>
   <button type="button" className={styles.quiet} disabled={busy||!!paste||!stored?.configured} onClick={()=>void runCheck(provider)}>{checking?'Checking…':'Check key'}</button>
  </div>
  {/* Live regions stay mounted so a new result is announced, not inserted together with its region. */}
  <div role="status" aria-live="polite">{check&&<p className={checkOk?styles.checkOk:styles.checkBad}><strong>{checkOk?'Key works':check.valid?'Model not available':'Key rejected'}</strong><span>{names[check.provider]??check.provider}</span><span>{check.valid?'Valid key':'Invalid key'}</span><span>{check.modelListed?'Model listed':'Model not listed'}</span><span>{Math.max(0,Math.round(check.latencyMs))} ms</span></p>}</div>
  <p role="status" aria-live="polite">{status}</p>
 </section>;
}
