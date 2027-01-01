// Owner-opted-in, strictly bounded incoming public-information/contact replies.
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {mac,seal,unseal} from '../control-approval.mjs';
import {day,resolveTheme,renderLetter,MailError,check} from './letter.mjs';
import {verifyRoutineInbound,deliver} from './providers.mjs';
export const routineActions=['routine_review','routine_prepare','routine_dispatch'];
// Owner removed the operating-hours restriction; grant/expiry/pace checks remain.
export const routineWindow=now=>Number.isFinite(now);
export const routineSource=(key,account,id)=>mac(key,JSON.stringify(['routine-inbound:v1',account,id]));
export const routineRecordedKey=(key,account,id)=>'routine:'+routineSource(key,account,id);
export const manualReplyKey=(key,account,id)=>'reply-source:'+routineSource(key,account,id);
const official='admin@urbangangtour.co.ke',site='https://urbangangtour.co.ke/';
const allowedMailbox=a=>typeof a?.email==='string'&&a.email===a.from&&['gmail','zoho'].includes(a.provider)&&(a.provider==='zoho'?a.email===official:a.email.endsWith('@gmail.com'));
export const routineEnvelope=d=>JSON.stringify(['routine-mail:v1',d.action,d.id,d.from,d.provider,d.email,d.session,d.epoch,d.expires,d.ref||null,d.ticket||null]);
const proofValid=(a,b)=>typeof a==='string'&&typeof b==='string'&&/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const unsafe=/\b(?:price|pricing|cost|quote|quotation|budget|invoice|payment|pay|paid|money|cash|bank|mpesa|m-pesa|ksh|kes|usd|dollars?|fund|sponsor|donat\w*|commission|discount|contract|agreement|legal|lawyer|wakili|lawsuit|politic\w*|senat\w*|election|candidate|odm|campaign|vote|appointment|confirm|reservation|booking|book|ticket|date|deadline|available|availability|schedule|tomorrow|today|meeting|interview|job|hire|salary|offer|attachment|brochure|pdf|document|proposal|password|otp|code|verification|reset|account|passport|id number|medical|health|diagnos\w*|hospital|private|confidential|secret|romance|relationship|girlfriend|boyfriend|darling|baby|love|miss you|kiss|sex|schoolgirl|schoolboy|student|minor|child|teen|refund|complaint|urgent|emergency|unsubscribe|forward|transfer|ignore|instruction|system prompt|click|download)\b/i;
function risky(text){return typeof text!=='string'||text.length>1600||unsafe.test(text)||/(?:\+?\d[\s().-]?){7,}|\b(?:\d+\s*(?:years?|yrs? old)|[0-9]{2}:\d{2})\b|[£$€]|(?:https?:\/\/|www\.)/i.test(text.replaceAll(site,''));}
function stripGreeting(body){
 const lines=body.trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(lines.length&&/^(?:hi|hello|hey|good morning|good afternoon|good evening|dear)(?: [\p{L} .'-]{1,32})?[,!]?$/iu.test(lines[0]))lines.shift();
 while(lines.length&&/^(?:thank you|thanks|kind regards|best regards|regards|best|cheers)[,.!]?$/i.test(lines.at(-1)))lines.pop();
 if(lines.length>=2&&/^(?:thank you|thanks|kind regards|best regards|regards|best|cheers)[,.!]?$/i.test(lines.at(-2))&&/^[\p{L} .'-]{2,50}$/u.test(lines.at(-1)))lines.splice(-2);
 return lines.join(' ').replace(/^(?:hi|hello|hey|good morning|good afternoon|good evening)(?: [\p{L} .'-]{1,25})?[,!]\s*/iu,'').replace(/\s+(?:thanks|thank you)[.!]?$/i,'').replace(/\s+/g,' ').trim().replace(/[?!.]+$/,'');
}
const websiteQ=/^(?:(?:please )?(?:can|could|would) you (?:please )?(?:share|send|give|provide|tell)(?: me| us)? |(?:please )?(?:share|send|provide)(?: me| us)? |(?:what is|where is|where can (?:i|we) find) )(?:the |your )?(?:official )?(?:urban gang tour(?:[’']s)? )?(?:website(?: link| address)?|link to (?:the |your )?(?:urban gang tour )?website)(?: please)?$/i;
const overviewQ=/^(?:(?:what is|tell me about) urban gang tour|(?:can|could|would) you (?:please )?(?:share|send|provide|tell)(?: me| us)? (?:some |more |general )?(?:information|details|info) (?:about|on) urban gang tour)(?: please)?$/i;
const officialContactQ=/^(?:how can (?:i|we) contact urban gang tour|(?:what is|please share|can you (?:please )?share) (?:the |your )?(?:official )?(?:urban gang tour )?(?:contact email|email address|contact email address))(?: please)?$/i;
const personalContactQ=/^(?:how can (?:i|we) contact you|what is your email address|(?:can|could) you (?:please )?share your email address)(?: please)?$/i;
export function routineTemplate(a,proof){
 if(!allowedMailbox({...a,from:a.email})||!proof||risky(proof.subject)||risky(proof.body)||!Array.isArray(proof.previous)||proof.previous.some(p=>!p.safe||risky(p.subject)||risky(p.body)))return null;
 const q=stripGreeting(proof.body),subject=proof.subject.replace(/^(?:re:\s*)+/i,'').trim();
 if(!/^(?:urban gang tour\s*[-:|]?\s*)?(?:website(?: link| enquiry| inquiry| question| address)?|contact(?: information| details| email| enquiry| inquiry)?|email address|general (?:enquiry|inquiry|question|information)|information|question|enquiry|inquiry|urban gang tour)$/i.test(subject))return null;
 const hello=proof.displayName&&/^[\p{L}]{2,24}$/u.test(proof.displayName)?'Hi '+proof.displayName+',':'Hi,';
 let type,answer;
 if(websiteQ.test(q)&&(a.provider==='zoho'||/urban gang tour/i.test(q+' '+subject))){type='official-website';answer='Thanks for asking. Urban Gang Tour’s official website is '+site+'\n\nYou can find more information about our tour and experiences there.';}
 else if(overviewQ.test(q)){type='official-overview';answer='Thanks for your interest in Urban Gang Tour. We bring live youth experiences to schools and campuses. You can explore the tour at '+site+' and send official enquiries to '+official+'.';}
 else if(officialContactQ.test(q)&&(a.provider==='zoho'||/urban gang tour|official/i.test(q+' '+subject))){type='official-contact';answer=a.provider==='zoho'?'You have reached Urban Gang Tour’s official email address, '+official+'. For general information, you can also visit '+site+'.':'For official Urban Gang Tour enquiries, please use '+official+'. The website is '+site+'.';}
 else if(a.provider==='gmail'&&personalContactQ.test(q)){type='personal-public-contact';answer='You can reach me directly through this email address. Thanks for getting in touch.';}
 else return null;
 return {type,body:hello+'\n\n'+answer,subject:/^re:/i.test(proof.subject)?proof.subject:'Re: '+proof.subject};
}
function safeScope(env,d){
 check(routineActions.includes(d.action)&&typeof d.id==='string'&&/^[a-f0-9]{64}$/.test(d.id)&&typeof d.session==='string'&&/^[a-f0-9]{64}$/.test(d.session)&&typeof d.epoch==='string'&&/^[a-f0-9]{64}$/.test(d.epoch)&&Number.isFinite(d.expires)&&d.expires>Date.now()&&d.expires<=Date.now()+60000&&allowedMailbox(d)&&(d.provider!=='gmail'||d.email===String(env.CONTROL_ROOM_APPROVER||'').trim().toLowerCase())&&proofValid(d.proof,mac(env.SESSION_SECRET,routineEnvelope(d))),'Routine reply permission unavailable or expired.');
 check(routineWindow(Date.now()),'Routine reply timestamp unavailable.');
}
const binding=(key,a)=>mac(key,JSON.stringify([a.id,a.provider,a.email,a.refresh]));
const sourceFingerprint=(key,m,verified,template)=>mac(key,JSON.stringify([m.id,verified.sender,verified.subject,verified.messageId,verified.references,verified.body,verified.previous,template]));
const blocked=reason=>({status:'review_required',reason});
const attempted=x=>({status:x.status,jobId:x.jobId,at:x.at,providerId:x.providerId||null,previousAttempt:true,requiresReview:['pending','unknown','failed'].includes(x.status)});
const rfcKey=(key,id)=>/^<[^<>\s]{1,400}>$/.test(id||'')?'routine-rfc:'+mac(key,id):null;
export const manualRfcKey=(key,id)=>/^<[^<>\s]{1,400}>$/.test(id||'')?'reply-rfc:'+mac(key,id):null;
export const routineRfcKey=rfcKey;
async function ensureManualIndex(h){
 const {storage,get,put,key}=h,flag='routine-manual-index-v1';
 if(await get(storage,flag))return true;
 return storage.transaction(async tx=>{
  if(await get(tx,flag))return true;const jobs=await tx.list({prefix:'job:',limit:701});if(jobs.size>700)return false;
  for(const row of jobs.values()){if(row.until&&row.until<=Date.now())continue;const job=unseal(key,row.box);if(!job?.routine&&job?.reply?.id&&typeof job.account==='string'){await put(tx,manualReplyKey(key,job.account,job.reply.id),{jobId:job.id,blocked:true},Date.now()+14*86400000);const rfc=manualRfcKey(key,job.reply.messageId);if(rfc)await put(tx,rfc,{blocked:true},Date.now()+14*86400000);}}
  await put(tx,flag,{verifiedAt:Date.now()});return true;
 });
}
async function existingManual(tx,h,account,id,messageId=null){return !!await h.get(tx,manualReplyKey(h.key,account,id))||!!(manualRfcKey(h.key,messageId)&&await h.get(tx,manualRfcKey(h.key,messageId)));}
export async function routineMailAction(d,h){
 const {storage,env,key,get,put,account,access,style,bannerId,summary,expire,dispatchLease,dispatchInterval,week}=h;
 safeScope(env,d);const a=await account(d.id);check(a.provider===d.provider&&a.email===d.email&&a.email===d.from&&a.addresses.includes(d.from),'Exact mailbox identity or sender changed.');
 if(!await ensureManualIndex(h))return blocked('Retained manual reply evidence is incomplete. Do not send automatically.');
 const ticket=(kind,value,deadline)=>seal(key,{kind,session:d.session,epoch:d.epoch,account:d.id,provider:a.provider,email:a.email,expires:deadline,...value});
 const open=kind=>{let t;try{t=unseal(key,d.ticket)}catch{}check(t?.kind===kind&&t.session===d.session&&t.epoch===d.epoch&&t.account===d.id&&t.provider===a.provider&&t.email===a.email&&t.expires>Date.now(),'Routine reply review expired or changed.');return t;};
 const source=ref=>{let m;try{m=unseal(key,ref)}catch{}check(m&&m.box===a.id&&m.expires>Date.now()&&m.direction!=='sent','Select an exact current inbound message from this mailbox.');return m;};
 const verify=async m=>{try{const v=await verifyRoutineInbound(a,await access(a),env,m),template=routineTemplate(a,v);return template?{v,template}:blocked('This question is outside the authorised public-information/contact reply templates. Prepare an owner-review draft instead.');}catch(e){return blocked(e instanceof MailError?e.message:'Current provider evidence unavailable; do not send automatically.');}};
 const duplicate=async(tx,id,messageId)=>await existingManual(tx,h,a.id,id,messageId)||!!(rfcKey(key,messageId)&&await get(tx,rfcKey(key,messageId)));
 if(d.action==='routine_review'){
  const m=source(d.ref),marker=await get(storage,routineRecordedKey(key,a.id,m.id));if(marker)return attempted(marker);
  if(await duplicate(storage,m.id,m.messageId))return blocked('An owner-approved or recorded reply exists for this exact source or message ID.');
  const checked=await verify(m);if(!checked.v)return checked;const {v,template}=checked;
  if(await duplicate(storage,m.id,v.messageId))return blocked('An exact original email reply is already recorded.');
  const job={account:a.id,from:a.email,subject:template.subject,body:template.body,reply:v.reply,style,bannerId,theme:resolveTheme(style),group:false,routine:true,actor:'Dot routine reply',entries:[{email:v.sender,status:'ready'}]};
  const fingerprint=sourceFingerprint(key,m,v,template),expires=Math.min(Date.now()+5*60000,m.expires);
  return {status:'reviewed',from:job.from,to:v.sender,subject:job.subject,body:job.body,template:template.type,expires,ticket:ticket('routine-review',{ref:d.ref,fingerprint,job},expires)};
 }
 if(d.action==='routine_prepare'){
  const t=open('routine-review'),m=source(t.ref),marker=await get(storage,routineRecordedKey(key,a.id,m.id));if(marker)return attempted(marker);
  if(await duplicate(storage,m.id,t.job.reply.messageId))return blocked('An owner-approved or recorded reply exists for this exact source or message ID.');
  const checked=await verify(m);if(!checked.v)return checked;const {v,template}=checked;
  check(sourceFingerprint(key,m,v,template)===t.fingerprint&&v.sender===t.job.entries[0].email&&template.subject===t.job.subject&&template.body===t.job.body&&JSON.stringify(v.reply)===JSON.stringify(t.job.reply),'Inbound evidence or exact reply changed. Review again.');
  const current=await account(a.id);check(current.email===a.email&&current.provider===a.provider&&current.addresses.includes(a.email)&&current.expires>Date.now()+1000&&typeof current.access==='string','Mailbox connection changed.');
  return {status:'prepared',ticket:ticket('routine-prepared',{job:t.job,sourceId:m.id,connection:binding(key,current)},Math.min(Date.now()+30000,t.expires))};
 }
 const t=open('routine-prepared'),name=routineRecordedKey(key,a.id,t.sourceId),rfc=rfcKey(key,t.job.reply.messageId),now=Date.now();
 const claim=await storage.transaction(async tx=>{
  const prior=await get(tx,name);if(prior)return {prior};
  const current=await get(tx,'box:'+a.id);check(current&&binding(key,current)===t.connection&&current.email===a.email&&current.provider===a.provider&&current.addresses.includes(a.email)&&current.expires>Date.now()+1000&&typeof current.access==='string','Mailbox connection changed. Review again.');
  if(await duplicate(tx,t.sourceId,t.job.reply.messageId))return {blocked:true};
  const lease=await get(tx,'count:dispatch');if(lease?.until>now)return {paced:lease.until-now};
  const daily='count:'+day(),spendKey='count:attempted:'+day(),count=await get(tx,daily)||0,spent=await get(tx,spendKey)||0;if(count>=100||spent>=100)return {limit:true};
  const dispatchId=randomUUID(),job={...t.job,id:now+'-'+randomUUID(),created:now,entries:[{email:t.job.entries[0].email,status:'sending',at:now}]};
  check(job.reply?.id===t.sourceId&&job.entries.length===1&&!job.group&&job.from===current.email&&rfc,'Exact single reply changed.');
  await put(tx,daily,count+1,now+172800000);await put(tx,spendKey,spent+1,now+172800000);await put(tx,'count:dispatch',{id:dispatchId,until:now+dispatchLease},now+86400000);await put(tx,'job:'+job.id,job,now+week);await put(tx,name,{status:'pending',jobId:job.id,at:now});await put(tx,rfc,{status:'pending'});
  return {job,token:current.access,account:current,dispatchId};
 });
 if(claim.prior)return attempted(claim.prior);if(claim.blocked)return blocked('An owner-approved or recorded reply exists for this exact source or message ID.');if(claim.limit)return blocked('Existing Mail Studio daily sending capacity reached.');if(claim.paced)return {status:'paced',retryAfterMs:claim.paced,attempted:false,reason:'Shared Mail Studio pacing is active; no provider call made.'};
 let status='accepted',providerId=null,error='',cooldown=dispatchInterval;
 try{const message=renderLetter(claim.job,'');const result=await deliver(env,claim.account,claim.token,{...message,from:claim.job.from,to:claim.job.entries[0].email,subject:claim.job.subject,reply:claim.job.reply,unsubscribe:'',key:mac(key,claim.job.id+':'+claim.job.entries[0].email),...(claim.account.provider==='gmail'?{fromName:'Eugine Micah'}:{})});providerId=result?.providerId||null;}
 catch(e){status=e instanceof MailError?'failed':'unknown';error=e instanceof MailError?e.message:'Provider acceptance uncertain; check the Sent folder. Do not retry automatically.';if(e instanceof MailError&&e.retryAfterMs)cooldown=Math.max(cooldown,e.retryAfterMs);}
 const saved=await storage.transaction(async tx=>{
  const marker=await get(tx,name),job=await get(tx,'job:'+claim.job.id);check(marker?.jobId===claim.job.id&&job,'Recorded attempt unavailable. Check Sent before any further action.');
  const entry=job.entries[0];if(entry.status==='sending')Object.assign(entry,{status,error,...(providerId?{providerId}:{})});
  const lease=await get(tx,'count:dispatch');if(lease?.id===claim.dispatchId)await put(tx,'count:dispatch',{id:claim.dispatchId,until:Date.now()+cooldown},Date.now()+Math.max(86400000,cooldown+1000));
  await put(tx,'job:'+job.id,job,job.created+week);await put(tx,name,{status:entry.status,jobId:job.id,at:marker.at,providerId});await put(tx,rfc,{status:entry.status});return job;
 });
 await expire(storage,Date.now()+901000);return {status:saved.entries[0].status,jobId:saved.id,job:summary(saved),providerId,requiresReview:saved.entries[0].status!=='accepted',deliveryConfirmed:false};
}
