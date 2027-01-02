// Owner-only, conservative on-air request index. No automated delivery, publishing
// or private conversation transcript archive. Only qualifying exact message text is retained.
const day=86400000,limit=75;
const providers=['facebook','instagram'],profiles=['ugt','personal'];
export const shoutActions=['shout-list','shout-scan','shout-done','shout-item-done','shout-pin','shout-important','shout-history'];
export const sourceKind=a=>providers.includes(a?.provider||'instagram')&&profiles.includes(a?.profile)?(a.provider||'instagram')+':'+a.profile:null;
// Only the owner-verified Page/IG identities may be captured. Other portfolios remain separate.
const approvedPages={ugt:'566453709891462',personal:'732739453247112'};
const approvedHandles={ugt:'urban_newsgang',personal:'eugine.micah'};
export function authorizedShoutSource(a){
 const p=a?.provider||'instagram';
 return sourceKind(a)!==null&&(p==='facebook'?String(a.userId)===approvedPages[a.profile]:String(a.username||'').trim().toLowerCase()===approvedHandles[a.profile]);
}
export function shoutSources(accounts){
 const result=[],active=accounts.filter(a=>sourceKind(a)&&a.expires>Date.now());const unique=a=>!active.some(b=>b.id!==a.id&&(b.provider||'instagram')===(a.provider||'instagram')&&[b.userId,b.scopedId].filter(Boolean).some(id=>[a.userId,a.scopedId].filter(Boolean).includes(id)));for(const provider of providers)for(const profile of profiles){const candidates=accounts.filter(a=>sourceKind(a)===provider+':'+profile&&a.expires>Date.now());const selected=candidates.length===1&&authorizedShoutSource(candidates[0])&&unique(candidates[0])?candidates[0]:null;result.push({provider,profile,account:selected,status:selected?'stored-grant':candidates.length?'ambiguous-account':'not-connected'});}return result;
}
export function shoutClassify(text){
 if(typeof text!=='string'||!text.trim())return 'ignore';
 const ask=/\b(?:shout[ -]?out|shoutout|read (?:this|my|our) (?:message|name)|say (?:hi|hello)|send (?:my|our) (?:greetings|love)|mention (?:me|us|my name)|salimia|nisalimie|tuma salamu|soma (?:message|ujumbe|msg) yangu)\b/i;
 const broadcast=/\b(?:on[ -]?air|on (?:live )?tv|on television|live on (?:tv|air)|on (?:the|your|our) (?:live )?show|during (?:the|your|our) show|on urban news|on ppp tv|on campus xposure|on today's show|read (?:it|this) (?:live|on air)|kwa (?:tv|show|live)|kwenye (?:tv|show)|hewa)\b/i;
 if(!ask.test(text))return 'ignore';
 if(!broadcast.test(text))return 'review';
 if(text.length>1000||/\b(?:don't|do not|never|not for air|private|confidential|off the record|keep this between|anonymous|anonymously|secret|underage|minor|schoolgirl|schoolboy|student|pupil|high school|my school|turning (?:[0-9]|1[0-7])|form [1-4]|grade [1-9]|class [1-9]|child|teen|kid|(?:[0-9]|1[0-7])\s*(?:years? old|y\/?o)|i(?: am|'m)\s*(?:[0-9]|1[0-7])\b|medical|diagnos|patient|hospital|hiv|pregnan|assault|suicid|abuse|password|otp|pin|bank account|mpesa|m-pesa|home address|phone number|call me|text me|whatsapp me)\b/i.test(text)||/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|https?:\/\/|(?:\+?\d[\s().-]?){7,}/i.test(text))return 'review';
 return 'eligible';
}
const eat=now=>new Date(now+3*3600000).toISOString().slice(0,10);
const timestamp=v=>Number.isFinite(v)&&v>0&&v<=Date.now()+60000?Math.floor(v):null;
const pinKey=(at,id)=>'shout:important:'+String(at).padStart(15,'0')+':'+id;
const indexKey=(at,id)=>'shout:queue:'+String(at).padStart(15,'0')+':'+id;
const cleanName=x=>typeof x==='string'&&x.trim()&&!/^(?:Facebook|Instagram) user$/i.test(x.trim())&&!/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\+?\d[\s().-]?){7,}/.test(x)?x.trim().slice(0,120):null;
export async function retainShoutout(tx,h,a,m){
 const {get,put,mac,key}=h;
 if(!authorizedShoutSource(a)||!m||typeof m.id!=='string'||!m.id||m.id.length>512||!timestamp(m.at)||!Array.isArray(m.toIds)||m.toIds.length!==1)return false;
 const kind=m.kind==='comment'?'comment':'message',id=mac(key,'shout:'+sourceKind(a)+':'+a.id+':'+kind+':'+m.id),verdict=shoutClassify(m.text);
 if(verdict==='ignore')return false;
 if(verdict==='review'){if(!await get(tx,'shout:review:'+id)&&!await get(tx,'shout:item:'+id))await put(tx,'shout:review:'+id,{account:a.id,kind:sourceKind(a),provider:a.provider||'instagram',profile:a.profile,username:a.username,at:m.at,reason:'Needs human consent/sensitivity review; no private text retained.'});return false;}
 const prior=await get(tx,'shout:item:'+id),name=cleanName(m.name);
 if(prior){if(!prior.name&&name)await put(tx,'shout:item:'+id,{...prior,name});return false;}
 const row={id,account:a.id,provider:a.provider||'instagram',profile:a.profile,username:a.username,kind,name,text:m.text,at:m.at,status:'unread'};
 await put(tx,'shout:item:'+id,row);await put(tx,indexKey(row.at,id),{id,account:a.id});return true;
}
export async function shoutService(d,h){
 const {storage,get,put,key,seal,unseal,mac,check,session,accounts,accountView,scan,randomUUID,alarm}=h;
 check(d.allowedAccount===undefined,'Owner access required.');
 const sources=shoutSources(await accounts()),allowed=new Map(sources.filter(x=>x.account).map(x=>[x.account.id,x.account]));
 // Retained legacy data is preserved, but only a verified current source may expose it.
 const rowAuthorized=async(tx,r)=>{
  if(!r||typeof r.account!=='string'||!allowed.has(r.account))return false;
  const initial=allowed.get(r.account),current=await get(tx,'account:'+r.account);
  return !!current&&current.id===r.account&&current.expires>Date.now()&&authorizedShoutSource(current)&&
   (current.provider||'instagram')===(initial.provider||'instagram')&&current.profile===initial.profile&&current.username===initial.username&&
   String(current.userId||'')===String(initial.userId||'')&&String(current.scopedId||'')===String(initial.scopedId||'')&&
   r.provider===(current.provider||'instagram')&&r.profile===current.profile&&r.username===current.username;
 };
 const view=(r,showDate=eat(Date.now()))=>({...r,pinned:r.pinned===true,itemTicket:seal(key,{kind:'shout-item',session,id:r.id,account:r.account,showDate,expires:Date.now()+day})});
 const itemTicket=d=>{let t;try{t=unseal(key,d.ticket)}catch{}check(t?.kind==='shout-item'&&t.session===session&&t.expires>Date.now()&&/^[a-f0-9]{64}$/.test(t.id)&&/^\d{4}-\d{2}-\d{2}$/.test(t.showDate),'Open this exact item again.');return t;};
 const archive=async(ids,showDate,expectedAccount=null)=>{
  const now=Date.now();let archived=0,already=0,skipped=0;
  await storage.transaction(async tx=>{for(const id of ids){const r=await get(tx,'shout:item:'+id);if(!r||expectedAccount&&expectedAccount!==r.account||!await rowAuthorized(tx,r)){skipped++;continue;}if(r.status==='read'){already++;continue;}
   await put(tx,'shout:item:'+id,{...r,status:'read',showDate,readAt:now});await put(tx,'shout:archive:'+showDate+':'+String(r.at).padStart(15,'0')+':'+id,{id,account:r.account});await tx.delete(indexKey(r.at,id));archived++;}});
  return {archived,already,skipped,showDate};
 };
 const sourceView=async x=>({provider:x.provider,profile:x.profile,status:x.status,account:x.account?accountView(x.account):null,scan:x.account?await get(storage,'shout:scan:'+x.account.id+':message'):null,commentScan:x.account?await get(storage,'shout:scan:'+x.account.id+':comment'):null});
 if(d.action==='shout-scan'){
  const a=allowed.get(d.id);check(a,'Select the exact active profile; ambiguous or disconnected sources are not scanned.');const kind=d.kind||'message';check(['message','comment'].includes(kind),'Choose messages or comments.');check(kind!=='comment'||a.capabilities?.comments===true,'Public comment permission is not available for this account.');
  let continuation=null;if(d.cursor){check(typeof d.cursor==='string'&&/^[a-f0-9-]{36}$/.test(d.cursor),'Start the source scan again.');continuation=await get(storage,'shout:scan-cursor:'+d.cursor);check(continuation?.account===a.id&&continuation.kind===kind&&continuation.session===session&&continuation.expires>Date.now(),'Start the source scan again.');}
  const result=await scan(a,continuation?.cursor||null,kind);
  const status={at:Date.now(),loaded:result.loaded,hasMore:!!result.cursor,scope:'bounded history slice; not a complete inbox'};await put(storage,'shout:scan:'+a.id+':'+kind,status);
  let cursor=null;if(result.cursor){cursor=randomUUID();const expires=Date.now()+15*60000;await put(storage,'shout:scan-cursor:'+cursor,{account:a.id,kind,session,expires,cursor:result.cursor},expires);await alarm(expires);}return {account:accountView(a),status,kind,cursor};
 }
 if(d.action==='shout-list'){
  const entries=await storage.list({prefix:'shout:queue:',limit:1000}),rows=[];for(const [_,v] of entries){const index=unseal(key,v.box);if(!allowed.has(index.account))continue;const r=await get(storage,'shout:item:'+index.id);if(r?.status==='unread'&&index.account===r.account&&await rowAuthorized(storage,r)){rows.push(r);if(rows.length>limit)break;}}
  rows.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
  const visible=rows.slice(0,limit),more=rows.length>limit||entries.size===1000;
  const reviews=await storage.list({prefix:'shout:review:',limit:1000});
  let reviewCount=0;for(const v of reviews.values()){const r=unseal(key,v.box);if(await rowAuthorized(storage,r))reviewCount++;}
  const showDate=eat(Date.now());return {sources:await Promise.all(sources.map(sourceView)),rows:visible.map(r=>view(r,showDate)),more,reviewCount,reviewLimited:reviews.size===1000,showDate,snapshot:visible.length?seal(key,{kind:'shout-batch',session,ids:visible.map(r=>r.id),showDate,expires:Date.now()+day}):null};
 }
 if(d.action==='shout-done'){
  let batch;try{batch=unseal(key,d.snapshot)}catch{}check(d.confirm===true&&batch?.kind==='shout-batch'&&batch.session===session&&batch.expires>Date.now()&&Array.isArray(batch.ids)&&batch.ids.length<=limit&&/^\d{4}-\d{2}-\d{2}$/.test(batch.showDate),'Open the exact batch and confirm Done reading again.');
  return archive(batch.ids,batch.showDate);
 }
 if(d.action==='shout-item-done'){
  check(d.confirm===true,'Confirm this exact item was read.');const t=itemTicket(d);
  const result=await archive([t.id],t.showDate,t.account);const r=await get(storage,'shout:item:'+t.id);return {...result,item:r?.account===t.account&&await rowAuthorized(storage,r)?view(r,t.showDate):null};
 }
 if(d.action==='shout-pin'){
  check(typeof d.pinned==='boolean','Choose Pin or Unpin.');const t=itemTicket(d);
  return storage.transaction(async tx=>{const r=await get(tx,'shout:item:'+t.id);check(r&&r.account===t.account&&await rowAuthorized(tx,r),'Stored item unavailable.');const next={...r,pinned:d.pinned};await put(tx,'shout:item:'+r.id,next);if(d.pinned)await put(tx,pinKey(r.at,r.id),{id:r.id,account:r.account});else await tx.delete(pinKey(r.at,r.id));return {id:r.id,pinned:next.pinned,status:r.status,item:view(next)};});
 }
 if(d.action==='shout-important'){
  let after=null;if(d.cursor){try{after=unseal(key,d.cursor)}catch{}check(after?.kind==='shout-important'&&after.session===session&&after.expires>Date.now(),'Open Important again.');}
  const entries=await storage.list({prefix:'shout:important:',...(after?{startAfter:after.key}:{}),limit:limit+1}),rows=[];let lastKey=null;
  for(const [k,v] of entries){if(rows.length>=limit)break;lastKey=k;const index=unseal(key,v.box),r=await get(storage,'shout:item:'+index.id);if(r?.pinned===true&&index.account===r.account&&await rowAuthorized(storage,r))rows.push(view(r));}
  return {rows,next:entries.size>limit&&lastKey?seal(key,{kind:'shout-important',session,key:lastKey,expires:Date.now()+15*60000}):null};
 }
 if(d.action==='shout-history'){
  const date=d.date||eat(Date.now());check(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date),'Choose a show date.');
  let after=null;if(d.cursor){try{after=unseal(key,d.cursor)}catch{}check(after?.kind==='shout-history'&&after.date===date&&after.session===session&&after.expires>Date.now(),'Open the archive again.');}
  const entries=await storage.list({prefix:'shout:archive:'+date+':',...(after?{startAfter:after.key}:{}),limit:limit+1}),rows=[];let lastKey=null;
  for(const [k,v] of entries){if(rows.length>=limit)break;lastKey=k;const index=unseal(key,v.box),r=await get(storage,'shout:item:'+index.id);if(r?.status==='read'&&index.account===r.account&&await rowAuthorized(storage,r))rows.push(r);}
  return {date,rows:rows.map(r=>view(r)),next:entries.size>limit&&lastKey?seal(key,{kind:'shout-history',session,date,key:lastKey,expires:Date.now()+15*60000}):null};
 }
 throw Error('Unknown shout-out action');
}
