'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import UrbanNewsCoverage from './UrbanNewsCoverage';
import NewsProviderAccess,{type KeyCheck} from './NewsProviderAccess';
import {KEY_PROVIDERS,KEY_PROVIDER_NAMES,type KeyProvider} from '@/lib/shared/news-provider-key';
import ImageUploadField from './ImageUploadField';
import NewsMarketPreview from './NewsMarketPreview';
import UrbanNewsCommunityReplies from './UrbanNewsCommunityReplies';
import {NEWS_CATEGORIES,NEWS_DRAFT_MODELS,type NewsProvider,type UrbanNewsItem,type UrbanNewsDraft,type UrbanNewsConfig,type NewsProviderReadiness,type NewsEvidence} from '@/lib/shared/urban-news';
import styles from './UrbanNewsDesk.module.css';

type ResponseData={limited?:boolean;added?:number;duplicates?:number;access?:'public_catalogue'|'private_catalogue'|'authenticated_public_catalogue';ok?:boolean;error?:string;code?:string;state?:string;item?:UrbanNewsItem;items?:UrbanNewsItem[];nextCursor?:string|null;counts?:Record<string,number>;config?:UrbanNewsConfig;configRevision?:number;providers?:NewsProviderReadiness;canPublish?:boolean;enabled?:boolean;check?:KeyCheck;keyHint?:{provider:KeyProvider;last4:string};engine?:EngineSettings;engineRevision?:number;banner?:BannerState;proposals?:BreakingProposal[]|null;canClear?:boolean;hosts?:{slug:string;name:string}[];you?:{host:string|null;canDecide:boolean};cleared?:boolean;approvedBy?:string;push?:{sent:boolean;reason?:string;delivered?:number;complete?:boolean}|null;rejected?:boolean};
type EngineSettings={enabled:boolean;factBriefs:boolean;aiDrafts:boolean;dailyStoryLimit:number;perRunLimit:number};
type BannerState={live:{id:string;headline:string;url:string;expiresAt:string}|null;active:boolean;source:'engine'|'desk'|null;approvedBy:string|null};
type BreakingProposal={id:string;headline:string;url:string|null;live:boolean;edition:string|null;score:number|null;outlets:number|null;watchlisted:string[];status:string;createdAt:string|null;expiresAt:string|null};
/** A failed request still resolves to null; `report` receives its code and human wording. */
type Failure={code:string;message:string};
type Send=(payload:Record<string,unknown>,report?:(failure:Failure)=>void)=>Promise<ResponseData|null>;
class DeskError extends Error{constructor(readonly code:string){super(code)}}
const clone=<T,>(value:T):T=>JSON.parse(JSON.stringify(value));
const initialConfig:UrbanNewsConfig={discoveryEnabled:false,draftingEnabled:false,provider:'gemini',model:'gemini-3.5-flash-lite',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:false};
const baseMessages:Record<string,string>={provider_non_json:'The source returned an unreadable response. Try the Kenya music brief or retry discovery later.',provider_json_invalid:'The source returned incomplete data. Try again later.',provider_output_invalid:'The source returned an unexpected format. Check the source before retrying.',provider_body_too_large:'The source response was too large to import.',provider_backoff:'The provider asked the newsroom to wait. Try again after 15 minutes.',provider_outcome_unknown:'The previous request has no confirmed result. Refresh the inbox to check it.',news_storage_unavailable:'Newsroom storage is unavailable. Refresh the inbox before retrying.',news_model_not_listed:'The provider did not list the selected model. Check model access in your provider console.',provider_unavailable:'The provider could not complete the request. Check its status and model availability.',provider_timeout:'The provider did not respond in time.',provider_auth_rejected:'The provider rejected this key or model access. Check the key’s workspace and permissions.',insufficient_evidence:'Add a checked source excerpt before generating a draft.',news_key_unavailable:'Save a full API key for the selected writing provider.',provider_rate_limited:'The provider has reached its quota. Check its usage dashboard.',daily_budget_exhausted:'The daily provider limit is reached. No additional draft request was sent.',monthly_budget_exhausted:'The monthly AI budget reservation limit is reached. No paid request was sent.',news_provider_disabled:'This provider is switched off in budget controls. No paid request was sent.',news_config_changed:'Provider settings changed. Reload them before saving or generating. Your edits remain here.',news_capacity_reached:'The discovery inbox is full. Review the existing candidates before importing more.',news_terms_required:'Confirm provider terms in Provider access and save settings before requesting work.',unauthorized:'Your session has expired. Sign in again.',forbidden:'Your account cannot perform this action.',news_conflict:'The saved version changed. Your text is preserved. Reload the saved version to compare.',invalid_news_request:'Check the story fields and source details.',news_evidence_required:'Add and check the evidence for this story.',news_claim_evidence_required:'Link the draft’s claims to checked sources.',news_independent_sources_required:'This story needs the required independent sources.',news_image_rights_required:'Add an original owned or licensed photo with alt text.',news_editorial_exclusion:'Urban News excludes advertorials, gambling and adult material.',news_correction_note_required:'Explain the correction before publishing a new live version.',news_review_checks_required:'Complete the review checks before publication.',news_risk_review_required:'Review the story’s risk classification first.',news_sensitive_notes_required:'Record the additional review for sensitive reporting.',news_incomplete_draft:'Complete the headline, summary and story before publication.',too_many_requests:'Too many requests. Wait a moment, then retry.',newsroom_unavailable:'The newsroom is unavailable. Check the connection and retry.'};
const messages:Record<string,string>={...baseMessages,
 news_key_provider_unknown:'We could not tell which provider issued this key. Choose the provider from the list, then save again.',
 breaking_not_found:'This breaking proposal no longer exists. Refresh the list.',
 breaking_approver_required:'Sign in with your own admin account to approve a breaking alert.',
 breaking_already_decided:'Another host already decided this proposal. Refresh the list.',
 breaking_expired:'This proposal is too old to send as breaking news.',
 breaking_story_not_live:'Publish the story first. The banner can only link to a live story.',
 breaking_host_required:'Only Eugine Micah, Lucy Ogunde or the owner can decide breaking proposals.',
 breaking_host_mismatch:'You can only approve as the host your admin account belongs to. Refresh the desk.',
 breaking_banner_in_use:'A banner set from the desk is still live. Clear it first, then approve this proposal.',
};
/** Human wording for any server error code. Raw codes and JSON never reach the page. */
export function describeNewsError(code:string|null|undefined):string{
 if(code&&Object.hasOwn(messages,code))return messages[code];
 if(code?.startsWith('breaking_'))return 'The breaking proposal could not be updated. Refresh the list and try again.';
 return 'The request could not be completed. Check the saved version and retry.';
}
const PUSH_OUTCOMES:Record<string,string>={daily_cap:'Push not sent: today’s limit of breaking alerts for this edition is reached.',push_unavailable:'Push not sent: web push is not configured yet.',not_approved:'Push not sent: only Eugine Micah or Lucy Ogunde can approve a public alert.',already_sent:'Push was already sent for this story.',blocked_content:'Push not sent: the headline failed the content filter.',invalid_story:'Push not sent: the story link could not be confirmed.',push_failed:'Push not sent: the push service did not respond. The banner is live.',not_host:'Push not sent: only Eugine Micah or Lucy Ogunde, signed in with their own admin account, can send the public alert. The banner is live.'};
const label=(value:string)=>value.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
async function request(path:string,payload?:Record<string,unknown>,parent?:AbortSignal):Promise<ResponseData>{
 const controller=new AbortController(),abort=()=>controller.abort();parent?.addEventListener('abort',abort,{once:true});if(parent?.aborted)abort();const timer=setTimeout(abort,15000);
 try{const response=await fetch(path,{method:payload?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,...(payload?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});const data:ResponseData=await response.json();if(!response.ok)throw new DeskError(data.error||'request_failed');return data}
 finally{clearTimeout(timer);parent?.removeEventListener('abort',abort)}
}

export default function UrbanNewsDesk(){
 const [rows,setRows]=useState<UrbanNewsItem[]>([]),[counts,setCounts]=useState<Record<string,number>>({}),[cursor,setCursor]=useState<string|null>(null),[query,setQuery]=useState(''),[stage,setStage]=useState('all'),[loading,setLoading]=useState(true);
 const [item,setItem]=useState<UrbanNewsItem|null>(null),[draft,setDraft]=useState<UrbanNewsDraft|null>(null),[owner,setOwner]=useState(false),[enabled,setEnabled]=useState(true),[config,setConfig]=useState(initialConfig),[providers,setProviders]=useState<NewsProviderReadiness|null>(null);
 const [savedConfig,setSavedConfig]=useState<UrbanNewsConfig|null>(null),[configRevision,setConfigRevision]=useState<number|null>(null),[configConflict,setConfigConflict]=useState(false);
 const providerSnapshot=useRef<{config:UrbanNewsConfig;revision:number}|null>(null);
 const [deskTerms,setDeskTerms]=useState(false);
 const [budgetDraft,setBudgetDraft]=useState<{monthlyLimitCents:number;enabledProviders:Partial<Record<KeyProvider,boolean>>;revision:number}|null>(null);
 const [busy,setBusy]=useState(false),[imageBusy,setImageBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[checks,setChecks]=useState({facts:false,rights:false,attribution:false}),[reviewNotes,setReviewNotes]=useState(''),[correction,setCorrection]=useState(''),[schedule,setSchedule]=useState('');
 const [source,setSource]=useState({url:'',title:'',publisher:'',country:'Global'}),[unconfirmed,setUnconfirmed]=useState<UrbanNewsDraft|null>(null);
 const lock=useRef(false),selected=useRef<string|null>(null),listController=useRef<AbortController|null>(null),jobKeys=useRef<Record<string,string>>({});
 const dirty=!!item&&!!draft&&JSON.stringify(item.draft)!==JSON.stringify(draft);
 const apply=useCallback((value:UrbanNewsItem)=>{selected.current=value.id;setItem(value);setDraft(clone(value.draft));setChecks({facts:false,rights:false,attribution:false});setReviewNotes('');setCorrection('');setSchedule('');setUnconfirmed(null);setRows(old=>old.map(row=>row.id===value.id?value:row))},[]);
 const adoptProviderState=useCallback((data:ResponseData,force=false,preserveEdits=false)=>{
  if(!data.config||!Number.isSafeInteger(data.configRevision)||Number(data.configRevision)<0){setConfigConflict(true);return}
  const revision=Number(data.configRevision),previous=providerSnapshot.current;if(previous&&revision<previous.revision)return;if(data.providers){setProviders(data.providers);if(data.providers.budget)setBudgetDraft(data.providers.budget)}

  if(previous&&!force){if(previous.revision!==revision){setConfigConflict(true);setError(messages.news_config_changed)}return}
  providerSnapshot.current={config:data.config,revision};setSavedConfig(data.config);setConfigRevision(revision);setConfigConflict(false);if(!preserveEdits)setConfig(data.config);
 },[]);
 const load=useCallback(async(more?:string)=>{
  listController.current?.abort();const controller=new AbortController();listController.current=controller;setLoading(true);
  try{const params=new URLSearchParams({q:query,stage});if(more)params.set('cursor',more);const data=await request('/api/admin/urban-news?'+params,undefined,controller.signal);if(controller.signal.aborted)return;const items=data.items||[];setRows(old=>more?[...old,...items.filter(row=>!old.some(previous=>previous.id===row.id))]:items);setCounts(data.counts||{});setCursor(data.nextCursor||null);setOwner(data.canPublish===true);setEnabled(data.enabled!==false);adoptProviderState(data);if(!selected.current&&items[0])apply(items[0])}
  catch(e){if(!controller.signal.aborted)setError(e instanceof DeskError?messages[e.code]||'The newsroom could not load. Retry when the connection is available.':'The newsroom could not load. Retry when the connection is available.')}
  finally{if(!controller.signal.aborted)setLoading(false)}
 },[query,stage,apply,adoptProviderState]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),200);return()=>{clearTimeout(timer);listController.current?.abort()}},[load]);
 useEffect(()=>{if(!dirty)return;const protect=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};addEventListener('beforeunload',protect);return()=>removeEventListener('beforeunload',protect)},[dirty]);
 async function send(payload:Record<string,unknown>,report?:(failure:Failure)=>void){
  if(lock.current)return null;lock.current=true;setBusy(true);setError('');setNotice('');
  const fail=(code:string,message:string)=>{report?.({code,message});setError(message);return null};
  try{const data=await request('/api/admin/urban-news',payload);if(data.ok===false){if(data.code==='news_config_changed')setConfigConflict(true);return fail(data.code||'request_failed',payload.action==='discover'&&['provider_unavailable','provider_timeout'].includes(data.code||'')?'The discovery feeds did not respond. Your writing key was not used. Try Open Kenya music brief or retry later.':messages[data.code||'']||'This request did not complete. Refresh the inbox and check the last run.')}return data}
  catch(e){if(e instanceof DeskError){if(e.code==='news_config_changed')setConfigConflict(true);return fail(e.code,describeNewsError(e.code))}if(payload.action==='save'&&draft)setUnconfirmed(clone(draft));return fail('unconfirmed','The response was not confirmed. Check the saved version before retrying.')}
  finally{lock.current=false;setBusy(false);}
 }
 async function choose(value:UrbanNewsItem){if(busy||imageBusy)return;if(dirty&&!confirm('Discard unsaved changes and open this story?'))return;setError('');setNotice('');apply(value)}
 async function reloadSaved(){
  if(!item||busy)return;
  if(!unconfirmed&&dirty&&!confirm('Discard unsaved changes and reload the saved version?'))return;
  try{const data=await request('/api/admin/urban-news?id='+encodeURIComponent(item.id));if(!data.item)throw Error();if(unconfirmed&&JSON.stringify(data.item.draft)!==JSON.stringify(unconfirmed)){setError('The saved version differs. Your draft is preserved. Review it before replacing the saved story.');return}apply(data.item);setError('');setNotice(unconfirmed?'Saved draft recovered.':'Saved version loaded.')}
  catch{setError('The saved version could not be checked. Your draft is preserved.')}
 }
 async function save(){if(!item||!draft)return;const result=await send({action:'save',id:item.id,expectedRevision:item.revision,draft});if(result?.item){apply(result.item);setNotice('Saved draft.')}}
 async function discover(){const result=await send({action:'discover',requestId:crypto.randomUUID()});if(result?.ok){setNotice('Discovery complete. Added '+(result.added??0)+' new sources. Already in the inbox: '+(result.duplicates??0)+'.'+(result.limited?' The inbox is full. Review existing leads before importing the rest.':''));void load()}}
 async function generate(){if(!item||dirty||!generationReady||!savedConfig||configRevision===null)return;const fingerprint=item.id+':'+item.revision+':'+configRevision,id=jobKeys.current[fingerprint]||(jobKeys.current[fingerprint]=crypto.randomUUID());const result=await send({action:'generate',id:item.id,expectedRevision:item.revision,requestId:id,expectedConfigRevision:configRevision,provider:savedConfig.provider,model:savedConfig.model});if(result?.ok){delete jobKeys.current[fingerprint];await reloadSaved();setNotice('Draft prepared. Review every claim before publication.')}}
 function update<K extends keyof UrbanNewsDraft>(field:K,value:UrbanNewsDraft[K]){setDraft(old=>old?{...old,[field]:value}:old);setNotice('')}
 function evidence(index:number,value:Partial<NewsEvidence>){if(!draft)return;update('evidence',draft.evidence.map((record,i)=>i===index?{...record,...value}:record))}
 async function publish(){
  if(!item||!draft||dirty)return;
  let scheduledAt:string|undefined;
  if(schedule){const date=new Date(schedule);if(!Number.isFinite(date.getTime())){setError('Choose a valid publication time.');return}scheduledAt=date.toISOString()}
  const result=await send({action:'publish',publication:{id:item.id,expectedRevision:item.revision,expectedLiveRevision:item.liveRevision,approvedHash:item.draftHash,checks:{...checks,...(reviewNotes?{sensitiveNotes:reviewNotes}:{})},...(correction?{correctionNote:correction}:{}),...(scheduledAt?{scheduledAt}:{})}});
  if(result?.item){apply(result.item);setNotice(result.item.stage==='approved'?'Scheduled reviewed story.':'Published reviewed story.')}
 }
 async function changeState(action:'hold'|'retract'){if(!item||dirty)return;const reason=prompt(action==='retract'?'Why are you taking this story offline?':'Why should this draft be held for review?');if(!reason)return;const result=await send({action,id:item.id,expectedRevision:item.revision,reason});if(result?.item){apply(result.item);setNotice(action==='retract'?'Story retracted.':'Draft held for review.')}}
 async function reloadProviderSettings(){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const data=await request('/api/admin/urban-news');adoptProviderState(data,true);setNotice('Provider settings reloaded. Review them before drafting.')}catch{setConfigConflict(true);setError('Provider settings could not load. Your edits remain here.')}finally{lock.current=false;setBusy(false)}}
 const providerReady=configRevision!==null&&!configConflict&&!!providers?.providers[config.provider]?.configured&&config.termsConfirmed;
 const generationReady=providerReady&&providers?.budget?.enabledProviders[config.provider]!==false&&!!savedConfig&&configRevision!==null&&!configConflict&&JSON.stringify(config)===JSON.stringify(savedConfig)&&!!providers?.providers[savedConfig.provider]?.configured&&savedConfig.termsConfirmed;
 const [previewOpen,setPreviewOpen]=useState(false);
 return <section className={styles.desk} aria-label="Urban News desk">
  <header className={styles.heading}><div><p className={styles.eyebrow}>Urban News</p><h2>Newsroom</h2><p>Find the story. Check the sources. Publish with confidence.</p></div><div className={styles.actions}><button type="button" disabled={busy||!providers?.discoveryAvailable} onClick={()=>void discover()}>Find stories</button>{owner&&<button type="button" className={styles.quiet} disabled={busy||dirty||!providers?.storageAvailable} onClick={async()=>{
   const result=await send({action:'chart.prepare',requestId:crypto.randomUUID()});
   if(result?.item){apply(result.item);setNotice('Kenya chart brief opened. Check its dated source before publishing.');void load()}
  }}>Open Kenya music brief</button>}<button type="button" className={styles.quiet} disabled={loading} onClick={()=>void load()}>Refresh inbox</button></div></header>
  <div className={styles.readiness}><span>{providers?.storageAvailable?'Newsroom connected':loading?'Checking newsroom…':'Storage unavailable'}</span><span>{providers?.providers[config.provider]?.configured?`${label(config.provider)} key configured`:'Writing provider not configured'}</span><span>{providers?`${providers.draftsUsedToday} / ${config.dailyDraftLimit} drafts today`:'Provider usage unavailable'}</span>{providers?.budget&&<span>AI budget reservations: ${(providers.budget.reservedCents/100).toFixed(2)} of ${(providers.budget.monthlyLimitCents/100).toFixed(2)} this UTC month</span>}{!enabled&&<span>Public news mode is disabled</span>}</div>
  {owner&&<details className={styles.setup}><summary>Provider access and automation</summary><button type="button" className={styles.quiet} disabled={busy} onClick={()=>void reloadProviderSettings()}>Reload provider settings</button><div className={styles.fields}><NewsProviderAccess busy={busy} config={config} providers={providers} send={send} onProviderState={data=>adoptProviderState(data,true)}/><EngineSettingsPanel busy={busy} send={send}/><section><h3>AI spending and provider switches</h3>
 <p>Budget values are conservative reservations, not actual provider invoices. They include uncertain sends. Check provider-side billing alerts. No automatic paid fallback is configured.</p>
 {budgetDraft&&<><label>Monthly AI budget in USD ($3 to $5)<input type="number" min={3} max={5} step={1} value={budgetDraft.monthlyLimitCents/100} disabled={busy} onChange={e=>setBudgetDraft({...budgetDraft,monthlyLimitCents:Number(e.target.value)*100})}/></label>
 {KEY_PROVIDERS.map(p=><label key={p} className={styles.check}><input type="checkbox" disabled={busy} checked={budgetDraft.enabledProviders[p]===true} onChange={e=>setBudgetDraft({...budgetDraft,enabledProviders:{...budgetDraft.enabledProviders,[p]:e.target.checked}})}/>{KEY_PROVIDER_NAMES[p]} API enabled</label>)}
 <button type="button" disabled={busy||!Number.isSafeInteger(budgetDraft.monthlyLimitCents)||budgetDraft.monthlyLimitCents<300||budgetDraft.monthlyLimitCents>500} onClick={async()=>{const result=await send({action:'budget.save',budget:{monthlyLimitCents:budgetDraft.monthlyLimitCents,enabledProviders:budgetDraft.enabledProviders},expectedBudgetRevision:budgetDraft.revision});if(result?.providers?.budget){setProviders(result.providers);setBudgetDraft(result.providers.budget);setNotice('Provider switches and monthly budget saved.')}}}>Save AI budget and switches</button></>}
 </section><section><h3>Automatic work</h3>
 <label>Daily automatic chart brief limit across all markets<input type="number" min={1} max={15} value={config.dailyPublicationLimit??10} disabled={busy} onChange={e=>setConfig({...config,dailyPublicationLimit:Number(e.target.value)})}/></label>
 <label className={styles.check}><input type="checkbox" checked={config.automaticChartBriefs??false} disabled={busy} onChange={e=>setConfig({...config,automaticChartBriefs:e.target.checked})}/>Publish verified chart briefs automatically</label>
 <p>Qwen and NVIDIA can draft different stories concurrently within your saved monthly budget. Entertainment reports go to editorial review.</p>
 <label className={styles.check}><input type="checkbox" checked={deskTerms} disabled={busy} onChange={e=>setDeskTerms(e.target.checked)}/>I confirm editorial use for both providers and authorize automatic chart publication.</label>
 <button type="button" disabled={busy||configConflict||configRevision===null||!deskTerms||!providers?.providers.qwen?.configured||!providers?.providers.nvidia?.configured||!budgetDraft||!Number.isInteger(config.dailyPublicationLimit??10)||(config.dailyPublicationLimit??10)<1||(config.dailyPublicationLimit??10)>15} onClick={async()=>{const result=await send({action:'desk.start',expectedConfigRevision:configRevision,expectedBudgetRevision:budgetDraft?.revision,termsConfirmed:deskTerms,dailyPublicationLimit:config.dailyPublicationLimit??10});if(result?.config){adoptProviderState(result,true);setDeskTerms(false);setNotice('Qwen and NVIDIA enabled. Discovery, drafting and verified chart publication are scheduled.')}}}>Start newsroom with Qwen and NVIDIA</button><label>Writing provider<select aria-label="Writing provider" value={config.provider} disabled={busy} onChange={e=>setConfig({...config,provider:e.target.value as NewsProvider,model:NEWS_DRAFT_MODELS[e.target.value as NewsProvider][0],draftingEnabled:false,termsConfirmed:false})}><option value="gemini">Google Gemini</option><option value="openai">OpenAI</option><option value="qwen">QwenCloud · Singapore</option><option value="nvidia">NVIDIA</option></select></label><label>Model<select aria-label="Model" value={config.model} disabled={busy} onChange={e=>setConfig({...config,model:e.target.value,draftingEnabled:false})}>{NEWS_DRAFT_MODELS[config.provider].map(model=><option key={model} value={model}>{model}</option>)}</select></label><fieldset disabled={busy}><legend>Additional writing providers</legend><p>Give each selected provider a different checked story in the same run. Each uses the same monthly budget.</p>
 {(Object.keys(NEWS_DRAFT_MODELS) as NewsProvider[]).filter(p=>p!==config.provider).map(p=><label className={styles.check} key={p}><input type="checkbox" checked={config.parallelProviders?.includes(p)??false} disabled={!config.parallelProviders?.includes(p)&&(!providers?.providers[p]?.configured||!providers?.budget?.enabledProviders[p])} onChange={e=>{const pool=(config.parallelProviders??[]).filter(v=>v!==p&&v!==config.provider);setConfig({...config,parallelProviders:e.target.checked?[...pool,p]:pool,termsConfirmed:false,draftingEnabled:false})}}/>{label(p)}{!providers?.providers[p]?.configured?' · key needed':!providers?.budget?.enabledProviders[p]?' · enable API above':''}</label>)}</fieldset>
 <label>Daily story target per market<input type="number" min={1} max={20} value={config.dailyMarketTarget??5} disabled={busy} onChange={e=>setConfig({...config,dailyMarketTarget:Number(e.target.value)})}/></label>
 <p className={styles.help}>The desk rotates through 14 markets. Five stories per market would mean 70 a day. Evidence, the daily draft limit and the monthly budget determine how many can be prepared. Publication requires editorial approval.</p>
 <label>House writing style<textarea rows={3} maxLength={1000} disabled={busy} placeholder="Lead with the entertainment news. Name the source. Explain why fans care." value={config.voice??''} onChange={e=>setConfig({...config,voice:e.target.value})}/></label>
 <div className={styles.fields}><label>Daily draft limit<input type="number" min={1} max={100} value={config.dailyDraftLimit} disabled={busy} onChange={e=>setConfig({...config,dailyDraftLimit:Number(e.target.value)})}/></label><label>Daily discovery limit<input type="number" min={1} max={96} value={config.dailyDiscoveryLimit} disabled={busy} onChange={e=>setConfig({...config,dailyDiscoveryLimit:Number(e.target.value)})}/></label></div><label className={styles.check}><input type="checkbox" checked={config.termsConfirmed} disabled={busy} onChange={e=>setConfig({...config,termsConfirmed:e.target.checked,draftingEnabled:false})}/>I checked that this provider/project permits this editorial use</label><p className={styles.help}><a href="https://aistudio.google.com/docs/terms" target="_blank" rel="noopener noreferrer">Google terms</a> · <a href="https://openai.com/policies/business-terms/" target="_blank" rel="noopener noreferrer">OpenAI terms</a> · <a href="https://docs.qwencloud.com/api-reference/preparation/api-key" target="_blank" rel="noopener noreferrer">QwenCloud API access</a>. Model quotas and costs depend on your account.</p><label className={styles.check}><input type="checkbox" checked={config.discoveryEnabled} disabled={busy} onChange={e=>setConfig({...config,discoveryEnabled:e.target.checked})}/>Automatically discover stories</label><label className={styles.check}><input type="checkbox" checked={config.draftingEnabled} disabled={busy||!providerReady} onChange={e=>setConfig({...config,draftingEnabled:e.target.checked})}/>Automatically draft stories</label><p className={styles.help}>Editors review reported stories before publication. Verified chart briefs can publish under the automatic chart setting.</p><button type="button" disabled={busy||configConflict||configRevision===null||!Number.isInteger(config.dailyMarketTarget??5)||(config.dailyMarketTarget??5)<1||(config.dailyMarketTarget??5)>20} onClick={async()=>{const result=await send({action:'config.save',config:{...config,dailyMarketTarget:config.dailyMarketTarget??5},expectedConfigRevision:configRevision});if(result?.config){adoptProviderState(result,true);setNotice('Automation settings saved.')}}}>Save settings</button></section></div></details>}
  {providers?.lastRun&&<p className={styles.help}>Last newsroom run · {new Date(providers.lastRun.at).toLocaleString()} · {label(providers.lastRun.state)}{providers.lastRun.code?' · '+(messages[providers.lastRun.code]||label(providers.lastRun.code)):''}</p>}
  <p className={error?styles.error:undefined} role="alert">{error}</p><p className={notice?styles.notice:undefined} role="status" aria-live="polite">{notice}</p>
  <BreakingControls busy={busy} send={send}/>
  <details onToggle={event=>setPreviewOpen(event.currentTarget.open)}><summary>Market preview</summary>{previewOpen&&<NewsMarketPreview/>}</details>
  <UrbanNewsCoverage target={savedConfig?.dailyMarketTarget??5}/>
  <UrbanNewsCommunityReplies/>
  <div className={styles.workspace}>
   <aside className={styles.inbox}><h3>Story inbox <span>{Object.values(counts).reduce((total,n)=>total+(Number(n)||0),0)}</span></h3><label>Search stories<input type="search" value={query} maxLength={100} onChange={e=>setQuery(e.target.value)}/></label><label>Show<select value={stage} onChange={e=>setStage(e.target.value)}><option value="all">All stories</option>{['discovered','draft','review','approved','live','held','retracted','archived'].map(value=><option key={value} value={value}>{label(value)}</option>)}</select></label>
    {loading&&!rows.length?<p role="status">Loading stories…</p>:!rows.length?<p>No stories in this view. Add a source or run discovery.</p>:<div className={styles.storyList}>{rows.map(row=><button type="button" key={row.id} aria-pressed={row.id===item?.id} disabled={busy||imageBusy} onClick={()=>void choose(row)}><strong>{row.draft.headline||'Untitled story'}</strong><span>{label(row.stage)} · {row.draft.country||'Global'}</span></button>)}</div>}
    {cursor&&<button type="button" className={styles.quiet} disabled={loading} onClick={()=>void load(cursor)}>Load more stories</button>}
    <details className={styles.addSource}><summary>Add a source</summary><label>Source URL<input type="url" value={source.url} maxLength={2048} onChange={e=>setSource({...source,url:e.target.value})}/></label><label>Source title<input value={source.title} maxLength={240} onChange={e=>setSource({...source,title:e.target.value})}/></label><label>Publisher<input value={source.publisher} maxLength={120} onChange={e=>setSource({...source,publisher:e.target.value})}/></label><button type="button" disabled={busy||!source.url||!source.title||!source.publisher} onClick={async()=>{if(dirty&&!confirm('Discard unsaved changes and create another draft?'))return;const result=await send({action:'create',candidate:source,requestId:crypto.randomUUID()});if(result?.item){setRows(old=>[result.item!,...old.filter(row=>row.id!==result.item!.id)]);apply(result.item);setSource({url:'',title:'',publisher:'',country:'Global'});setNotice('Source added. Complete the evidence and draft.')}}}>Create draft</button></details>
   </aside>
   <div className={styles.editor}>
    {!item||!draft?<div className={styles.empty}><h3>Choose a story</h3><p>Start from a discovered source or add your own reporting. Nothing publishes until its saved version is reviewed.</p></div>:<>
     <div className={styles.editorTop}><div><h3>{item.liveRevision?'Edit a new revision':'Draft story'}</h3><p>{label(item.stage)} · Revision {item.revision}{dirty?' · Unsaved changes':''}{item.liveRevision?` · Approved revision ${item.liveRevision}`:''}</p></div><div className={styles.actions}><button type="button" disabled={busy||imageBusy||!dirty} onClick={()=>void save()}>Save draft</button><button type="button" className={styles.quiet} disabled={busy||dirty||!generationReady} onClick={()=>void generate()}>Generate draft</button><button type="button" className={styles.quiet} disabled={busy} onClick={()=>void reloadSaved()}>Reload saved version</button></div></div>
     {item.liveRevision&&<p className={styles.help}>The approved version stays public while you edit. Holding this draft does not retract the live story.</p>}
     <label>Headline<input value={draft.headline} maxLength={160} disabled={busy} onChange={e=>update('headline',e.target.value)}/></label><label>Summary<textarea aria-label="Summary" value={draft.dek} rows={2} maxLength={500} disabled={busy} onChange={e=>update('dek',e.target.value)}/></label><label>Story<textarea aria-label="Story" value={draft.body.join('\n\n')} rows={12} disabled={busy} onChange={e=>update('body',e.target.value.split(/\n\s*\n/))}/></label>
     <div className={styles.fields}><label>Category<select value={draft.category} disabled={busy} onChange={e=>update('category',e.target.value as UrbanNewsDraft['category'])}>{NEWS_CATEGORIES.map(value=><option key={value} value={value}>{label(value)}</option>)}</select></label><label>Coverage country<input value={draft.country} disabled={busy} maxLength={6} placeholder="Global or KE" onChange={e=>update('country',e.target.value.toLowerCase()==='global'?'Global':e.target.value.toUpperCase())}/></label><label>Verification<select value={draft.verification} disabled={busy} onChange={e=>update('verification',e.target.value as UrbanNewsDraft['verification'])}>{['confirmed','attributed','developing'].map(value=><option key={value} value={value}>{label(value)}</option>)}</select></label><label>Subject<select value={draft.subjectKind} disabled={busy} onChange={e=>update('subjectKind',e.target.value as UrbanNewsDraft['subjectKind'])}><option value="unknown">Not reviewed</option><option value="public_figure">Public figure</option><option value="organization">Organization</option></select></label><label>Risk review<select value={draft.risk} disabled={busy} onChange={e=>update('risk',e.target.value as UrbanNewsDraft['risk'])}><option value="unknown">Not reviewed</option><option value="routine">Routine entertainment</option><option value="sensitive">Sensitive reporting</option></select></label></div>
     <fieldset className={styles.evidence}><legend>Evidence and attribution</legend><p className={styles.help}>Check every statement against its sources. A source link or AI draft is not a fact check.</p>{draft.evidence.map((record,index)=><details key={record.id} open={draft.evidence.length===1}><summary>{record.publisher||'Source'} · {record.checked?'Checked':'Needs review'}</summary><div className={styles.fields}><label>Source URL<input value={record.url} disabled={busy} onChange={e=>evidence(index,{url:e.target.value,checked:false})}/></label><label>Publisher<input value={record.publisher} disabled={busy} onChange={e=>evidence(index,{publisher:e.target.value,checked:false})}/></label></div><label>Source title<input value={record.title} disabled={busy} onChange={e=>evidence(index,{title:e.target.value,checked:false})}/></label><label>Evidence notes<textarea aria-label="Evidence notes" rows={4} value={record.excerpt} disabled={busy} onChange={e=>evidence(index,{excerpt:e.target.value,checked:false})}/></label><div className={styles.fields}><label>Source role<select value={record.role} disabled={busy} onChange={e=>evidence(index,{role:e.target.value as NewsEvidence['role'],checked:false})}><option value="primary">Primary source</option><option value="report">Published report</option></select></label><label>Reuse rights<select value={record.rights} disabled={busy} onChange={e=>evidence(index,{rights:e.target.value as NewsEvidence['rights'],checked:false})}>{['unknown','link_only','public_facts','owned','licensed'].map(value=><option key={value} value={value}>{label(value)}</option>)}</select></label><label>Independent source key<input value={record.independenceKey} disabled={busy} onChange={e=>evidence(index,{independenceKey:e.target.value,checked:false})}/></label></div><label className={styles.check}><input type="checkbox" checked={record.checked} disabled={busy} onChange={e=>evidence(index,{checked:e.target.checked})}/>I checked this source and its evidence</label></details>)}<div className={styles.actions}><button type="button" className={styles.quiet} disabled={busy||draft.evidence.length>=10} onClick={()=>update('evidence',[...draft.evidence,{id:'e-'+crypto.randomUUID(),url:'',publisher:'',title:'',observedAt:new Date().toISOString(),publishedAt:null,excerpt:'',rights:'unknown',role:'report',independenceKey:'',checked:false}])}>Add evidence</button><button type="button" className={styles.quiet} disabled={busy||!draft.evidence.some(e=>e.checked)||!draft.body.some(p=>p.trim())} onClick={()=>{update('claims',draft.body.filter(p=>p.trim()).map(p=>({text:p.slice(0,1000),evidenceIds:draft.evidence.filter(e=>e.checked).map(e=>e.id)})));setNotice('Checked source references linked. Review each statement before saving.')}}>Link checked sources</button></div><p className={styles.help}>{draft.claims.length} claims linked · {draft.evidence.filter(record=>record.checked).length} sources checked</p></fieldset>
     <details><summary>Article image and disclosure</summary><ImageUploadField label="Article image" value={draft.image} purpose="stories" disabled={busy} onBusyChange={setImageBusy} onChange={value=>update('image',value)}/><label>Image description<input value={draft.imageAlt} disabled={busy} onChange={e=>update('imageAlt',e.target.value)}/></label><label>Image rights<select value={draft.imageRights} disabled={busy} onChange={e=>update('imageRights',e.target.value as UrbanNewsDraft['imageRights'])}><option value="none">No article photograph</option><option value="owned">Owned image</option><option value="licensed">Licensed image</option></select></label><label>Writing disclosure<textarea aria-label="Writing disclosure" rows={2} value={draft.disclosure} disabled={busy} onChange={e=>update('disclosure',e.target.value)}/></label></details>
     <div className={styles.actions}><button type="button" className={styles.quiet} disabled={busy||dirty} onClick={()=>void changeState('hold')}>Hold draft</button>{owner&&item.liveRevision&&<button type="button" className={styles.danger} disabled={busy||dirty} onClick={()=>void changeState('retract')}>Retract story</button>}</div>
     {owner&&<fieldset className={styles.review}><legend>Publish reviewed version</legend><p className={styles.help}>These checks apply to the saved revision only. Unconfirmed labels do not remove legal risk.</p>{([['facts','Facts checked'],['rights','Rights cleared'],['attribution','Attribution checked']] as const).map(([field,text])=><label className={styles.check} key={field}><input type="checkbox" checked={checks[field]} disabled={busy} onChange={e=>setChecks({...checks,[field]:e.target.checked})}/>{text}</label>)}{draft.risk!=='routine'&&<label>Additional editorial review<textarea aria-label="Additional editorial review" rows={3} value={reviewNotes} disabled={busy} onChange={e=>setReviewNotes(e.target.value)}/></label>}{item.publishedAt&&<label>Correction note<textarea aria-label="Correction note" rows={2} value={correction} disabled={busy} onChange={e=>setCorrection(e.target.value)}/></label>}<label>Schedule (optional)<input type="datetime-local" value={schedule} disabled={busy} onChange={e=>setSchedule(e.target.value)}/></label><small>Schedule uses your device’s local time.</small><button type="button" disabled={busy||imageBusy||dirty||!checks.facts||!checks.rights||!checks.attribution} onClick={()=>void publish()}>{busy?'Working…':schedule?'Schedule story':'Publish now'}</button></fieldset>}
    </>}
   </div>
  </div>

 </section>;
}

/* Release 5: engine settings (owner) and breaking banner controls (newsroom staff). */
const ENGINE_LIMITS={dailyStoryLimit:{min:1,max:60,text:'Stories per day'},perRunLimit:{min:1,max:4,text:'Stories per scheduled run'}} as const;
type EngineForm={enabled:boolean;factBriefs:boolean;aiDrafts:boolean;dailyStoryLimit:string;perRunLimit:string};
type EngineLimit=keyof typeof ENGINE_LIMITS;
/** Mirrors parseEngineSettings in lib/server/news-engine/store.ts so mistakes show beside the field before any save. */
export function engineFormErrors(form:EngineForm):Partial<Record<EngineLimit,string>>{
 const errors:Partial<Record<EngineLimit,string>>={};
 for(const field of Object.keys(ENGINE_LIMITS) as EngineLimit[]){
  const {min,max}=ENGINE_LIMITS[field],raw=form[field].trim(),value=Number(raw);
  if(!/^\d{1,3}$/.test(raw)||value<min||value>max)errors[field]=`Enter a whole number from ${min} to ${max}.`;
 }
 return errors;
}
const toEngineForm=(s:EngineSettings):EngineForm=>({enabled:s.enabled,factBriefs:s.factBriefs,aiDrafts:s.aiDrafts,dailyStoryLimit:String(s.dailyStoryLimit),perRunLimit:String(s.perRunLimit)});
const fromEngineForm=(f:EngineForm):EngineSettings=>({enabled:f.enabled,factBriefs:f.factBriefs,aiDrafts:f.aiDrafts,dailyStoryLimit:Number(f.dailyStoryLimit),perRunLimit:Number(f.perRunLimit)});

function EngineSettingsPanel({busy,send}:{busy:boolean;send:Send}){
 const [saved,setSaved]=useState<{settings:EngineSettings;revision:number}|null>(null),[form,setForm]=useState<EngineForm|null>(null);
 const [state,setState]=useState<'loading'|'ready'|'error'>('loading'),[formError,setFormError]=useState(''),[note,setNote]=useState('');
 // State changes only after the response, so the mount effect never sets state synchronously.
 const fetchEngine=useCallback((signal?:AbortSignal)=>request('/api/admin/urban-news?view=engine',undefined,signal).then(data=>{
  if(!data.engine||!Number.isSafeInteger(data.engineRevision))throw Error('engine_view');
  setSaved({settings:data.engine,revision:Number(data.engineRevision)});setForm(toEngineForm(data.engine));setFormError('');setState('ready');
 }).catch(()=>{if(!signal?.aborted)setState('error')}),[]);
 useEffect(()=>{const controller=new AbortController();void fetchEngine(controller.signal);return()=>controller.abort()},[fetchEngine]);
 const load=()=>{setState('loading');void fetchEngine()};
 const errors=form?engineFormErrors(form):{},invalid=Object.keys(errors).length>0;
 const changed=!!form&&!!saved&&!invalid&&JSON.stringify(fromEngineForm(form))!==JSON.stringify(saved.settings);
 async function save(){
  if(!form||!saved||invalid)return;
  setNote('');setFormError('');
  const explain=(failure:Failure)=>setFormError(failure.code==='news_config_changed'?'Someone else changed the engine settings. Reload them, then make your change again.':failure.code==='invalid_news_request'?'The server did not accept these values. Check that each number is within its range.':failure.message);
  const result=await send({action:'engine.save',settings:fromEngineForm(form),expectedRevision:saved.revision},explain);
  if(result?.engine&&Number.isSafeInteger(result.engineRevision)){setSaved({settings:result.engine,revision:Number(result.engineRevision)});setForm(toEngineForm(result.engine));setNote('Engine settings saved.');return}
  setFormError(old=>old||'Engine settings were not saved.');
 }
 const toggle=(name:'enabled'|'factBriefs'|'aiDrafts',text:string)=><label className={styles.check} key={name}><input type="checkbox" checked={form![name]} disabled={busy} onChange={e=>{setForm({...form!,[name]:e.target.checked});setNote('')}}/>{text}</label>;
 const limit=(name:EngineLimit)=>{
  const {min,max,text}=ENGINE_LIMITS[name],error=errors[name],id='engine-'+name+'-hint';
  return <div key={name} className={styles.limitField}><label>{text}<input type="number" inputMode="numeric" min={min} max={max} step={1} value={form![name]} disabled={busy} aria-invalid={!!error} aria-describedby={id} onChange={e=>{setForm({...form!,[name]:e.target.value});setNote('')}}/></label><small id={id} className={error?styles.fieldError:undefined}>{error||`${min} to ${max}`}</small></div>;
 };
 return <section className={styles.panel} aria-labelledby="news-engine-title">
  <h3 id="news-engine-title">News engine</h3>
  <p>The engine turns corroborated stories into drafts on the scheduled runs. It publishes on its own only what the existing policy allows: at least two independent newsrooms, a host byline, and no gambling or adult material. Deaths and sensitive stories always wait for a host.</p>
  {state==='loading'&&!form&&<p className={styles.help}>Loading engine settings…</p>}
  {state==='error'&&<div className={styles.inlineProblem}><p>Engine settings could not load.</p><button type="button" className={styles.quiet} disabled={busy} onClick={load}>Retry</button></div>}
  {form&&saved&&<>
   {toggle('enabled','Run the news engine on schedule')}
   {toggle('factBriefs','Write fact briefs without AI')}
   {toggle('aiDrafts','Use AI providers for full drafts')}
   <div className={styles.fields}>{limit('dailyStoryLimit')}{limit('perRunLimit')}</div>
   <p className={formError?styles.error:undefined} role="alert">{formError}</p>
   <p className={note?styles.notice:undefined} role="status" aria-live="polite">{note}</p>
   <div className={styles.actions}><button type="button" disabled={busy||!changed} onClick={()=>void save()}>Save engine settings</button><button type="button" className={styles.quiet} disabled={busy} onClick={load}>Reload engine settings</button></div>
   <p className={styles.help}>Saved revision {saved.revision}</p>
  </>}
 </section>;
}

const DECIDED=['approved','rejected','dismissed','expired'];
function BreakingControls({busy,send}:{busy:boolean;send:Send}){
 const [data,setData]=useState<{banner:BannerState;proposals:BreakingProposal[]|null;hosts:{slug:string;name:string}[];canClear:boolean;you:{host:string|null;canDecide:boolean}}|null>(null);
 const [state,setState]=useState<'loading'|'ready'|'error'>('loading'),[note,setNote]=useState(''),[problem,setProblem]=useState(''),[acting,setActing]=useState<string|null>(null);
 const hostName=data?.you.host?data.hosts.find(row=>row.slug===data.you.host)?.name??null:null,canDecide=data?.you.canDecide===true;
 const fetchBreaking=useCallback((signal?:AbortSignal)=>request('/api/admin/urban-news?view=breaking',undefined,signal).then(result=>{
  if(!result.banner)throw Error('breaking_view');
  const hosts=Array.isArray(result.hosts)?result.hosts:[];
  // The server decides who the signed-in admin approves as; it is never a choice made on this page.
  const mine=result.you;
  const you={host:mine&&typeof mine.host==='string'&&hosts.some(row=>row.slug===mine.host)?mine.host:null,canDecide:mine?.canDecide===true};
  setData({banner:result.banner,proposals:Array.isArray(result.proposals)?result.proposals:null,hosts,canClear:result.canClear===true,you});setState('ready');
 }).catch(()=>{if(!signal?.aborted)setState('error')}),[]);
 useEffect(()=>{const controller=new AbortController();void fetchBreaking(controller.signal);return()=>controller.abort()},[fetchBreaking]);
 const load=()=>{setState('loading');void fetchBreaking()};
 const report=(failure:Failure)=>setProblem(failure.message);
 const failed=(fallback:string)=>setProblem(old=>old||fallback);
 async function clear(){
  if(!confirm('Take the Breaking banner down for every reader now?'))return;
  setNote('');setProblem('');
  const result=await send({action:'breaking.clear'},report);
  if(result?.ok){setNote(result.cleared?'Breaking banner cleared.':'No banner was live.');void load()}else failed('The banner could not be cleared.');
 }
 async function approve(proposal:BreakingProposal){
  if(!canDecide)return;
  if(!confirm((hostName?'Set the public Breaking banner and send the push alert, approved by '+hostName+'?':'Set the public Breaking banner? Your account is not linked to a host, so no push alert is sent.')+'\n\n'+proposal.headline))return;
  setNote('');setProblem('');setActing(proposal.id);
  const result=await send({action:'breaking.approve',id:proposal.id},report);
  setActing(null);
  if(!result?.ok){failed('The proposal could not be approved.');return}
  const push=result.push;
  const pushNote=push?.sent?`Push sent${typeof push.delivered==='number'?' to '+push.delivered+' subscribers':''}.${push.complete===false?' The remaining subscribers are sent on the next scheduled run.':''}`:push?.reason?PUSH_OUTCOMES[push.reason]||'Push not sent.':'';
  setNote(['Breaking banner is live.',pushNote].filter(Boolean).join(' '));
  void load();
 }
 async function dismiss(proposal:BreakingProposal){
  if(!confirm('Dismiss this proposal? Nothing is sent to readers.\n\n'+proposal.headline))return;
  setNote('');setProblem('');setActing(proposal.id);
  const result=await send({action:'breaking.reject',id:proposal.id},report);
  setActing(null);
  if(result?.ok){setNote('Proposal dismissed. Nothing was sent.');void load()}else failed('The proposal could not be dismissed.');
 }
 const live=data?.banner.live;
 return <section className={styles.panel} aria-labelledby="news-breaking-title">
  <div className={styles.panelHead}><h3 id="news-breaking-title">Breaking</h3><button type="button" className={styles.quiet} disabled={state==='loading'} onClick={load}>Refresh breaking</button></div>
  {state==='loading'&&!data&&<p className={styles.help}>Checking the banner…</p>}
  {state==='error'&&!data&&<p className={styles.help}>Breaking status could not load. Refresh to try again.</p>}
  {data&&<>
   <div className={live?styles.bannerLive:styles.bannerIdle}>
    {live?<div><strong>Live now</strong><a href={live.url} target="_blank" rel="noopener noreferrer">{live.headline}</a><small>Until {new Date(live.expiresAt).toLocaleString()} · {data.banner.source==='engine'?'Raised by the news engine':'Set from the desk'}{data.banner.approvedBy?' · Approved by '+data.banner.approvedBy:''}</small></div>:<p>No breaking banner is live.</p>}
    {data.canClear&&<button type="button" className={styles.danger} disabled={busy||!data.banner.active} onClick={()=>void clear()}>Clear banner</button>}
   </div>
   <h4>Proposals waiting for a host</h4>
   <p className={styles.help}>The engine proposes; nothing reaches readers until a host approves. Approving sets the public banner for the live story and sends the push alert in the approving host’s name.</p>
   {data.proposals===null?<p className={styles.help}>Breaking proposals are not available right now.</p>:!data.proposals.length?<p className={styles.help}>No breaking proposals are waiting.</p>:<>
    {hostName?<p className={styles.help}>You approve as <strong>{hostName}</strong>. The push alert goes out in your name.</p>
     :canDecide?<p className={styles.help}>Your admin account is not linked to a host, so approving sets the banner only. The push alert needs Eugine Micah or Lucy Ogunde signed in with their own account.</p>
     :<p className={styles.help}>Only Eugine Micah, Lucy Ogunde or the owner can approve or dismiss breaking proposals.</p>}
    <ul className={styles.proposals}>{data.proposals.map(proposal=>{
     const decided=DECIDED.includes(proposal.status);
     const meta=[proposal.edition&&label(proposal.edition),proposal.outlets!==null&&proposal.outlets+' outlets in 30 min',proposal.score!==null&&'Score '+Math.round(proposal.score*100)+'%',proposal.createdAt&&new Date(proposal.createdAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),decided&&label(proposal.status)].filter(Boolean).join(' · ');
     return <li key={proposal.id}>
      <strong>{proposal.headline}</strong>
      {meta&&<small>{meta}</small>}
      {proposal.watchlisted.length>0&&<small>Watch-list: {proposal.watchlisted.join(', ')}</small>}
      {proposal.live&&proposal.url?<a href={proposal.url} target="_blank" rel="noopener noreferrer">Open the live story</a>:<small className={styles.fieldError}>The story is not published yet. Publish it first; the banner only links to a live story.</small>}
      <div className={styles.actions}>
       <button type="button" disabled={busy||decided||!proposal.live||!canDecide} onClick={()=>void approve(proposal)}>{acting===proposal.id?'Sending…':'Approve and send'}</button>
       <button type="button" className={styles.quiet} disabled={busy||decided||!canDecide} onClick={()=>void dismiss(proposal)}>Dismiss</button>
      </div>
     </li>;
    })}</ul>
   </>}
  </>}
  <p className={problem?styles.error:undefined} role="alert">{problem}</p>
  <p className={note?styles.notice:undefined} role="status" aria-live="polite">{note}</p>
 </section>;
}
