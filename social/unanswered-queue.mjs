// Encrypted, owner/account-bound signed webhook receipts. A receipt is not
// proof of a current conversation, message, recipient or reply entitlement.
// No webhook message body, name, media URL or attachment is retained here.
export const unansweredPrefix='unanswered-inbox:',
 unansweredBudgetPrefix='unanswered-budget:',unansweredPausePrefix='unanswered-pause:';
const DAY=86400000, MAX_ROWS=100, MAX_LOOKUPS=4, MAX_PER_DAY=104, MAX_TRIES=8;
const providerId=x=>typeof x==='string'&&/^[A-Za-z0-9_.:+/=\-]{1,512}$/.test(x);
const senderId=x=>typeof x==='string'&&/^\d{1,40}$/.test(x);
const currentWindow=(at,now)=>Number.isFinite(at)&&at<=now+60000&&now-at<DAY;
const matching=(a,b)=>a?.id===b?.id&&a?.profile===b?.profile&&(a?.provider||'instagram')===(b?.provider||'instagram')&&String(a?.userId)===String(b?.userId)&&String(a?.scopedId||'')===String(b?.scopedId||'')&&a?.username===b?.username;
const own=(a,id)=>[a.userId,a.scopedId].filter(Boolean).some(x=>String(x)===String(id));
const identity=a=>({id:a.id,profile:a.profile,provider:a.provider||'instagram',userId:String(a.userId),scopedId:String(a.scopedId||''),username:a.username});
const active=(r,a,now)=>matching(r.identity,a)&&currentWindow(r.at,now);
const terminal=new Set(['answered','attempted','expired','manual-review']);
const safeStatus=new Set(['accepted','unknown','declined','pending']);
function parseTime(v){
 if(typeof v!=='number'||!Number.isFinite(v))return NaN;
 return v<1e12?v*1000:v;
}
export function signedInboundReceipt(a,event,now){
 const m=event?.message,at=parseTime(event?.timestamp),sender=event?.sender?.id,mid=m?.mid;
 if(!m||m.is_echo===true||!providerId(mid)||!senderId(sender)||own(a,sender)||!own(a,event?.recipient?.id)||!currentWindow(at,now))return null;
 return {mid,sender,at,receivedAt:now};
}
export async function retainUnanswered(tx,{get,put,mac,key},a,events,now){
 if(!['personal','ugt'].includes(a.profile)||!a.username||a.expires<=now)return;
 const name=unansweredPrefix+a.id,prior=await get(tx,name);
 let rows=(Array.isArray(prior?.rows)?prior.rows:[]).filter(r=>active(r,a,now)),changed=false;
 for(const e of events.slice(0,100)){
  if(!providerId(e.mid)||!senderId(e.sender)||own(a,e.sender)||!currentWindow(e.at,now))continue;
  const receipt=mac(key,'inbound-receipt:'+a.id+':'+e.mid),current=rows.find(r=>r.sender===e.sender);
  // An exact duplicate, older receipt or retry never resets an existing read lease.
  if(rows.some(r=>r.receipt===receipt)||current&&current.at>e.at)continue;
  rows=rows.filter(r=>r.sender!==e.sender);
  rows.push({...e,receipt,identity:identity(a),status:'pending-provider',attempts:0,nextAt:now,checkedAt:null});changed=true;
 }
 if(changed){rows.sort((a,b)=>b.at-a.at||b.receivedAt-a.receivedAt);await put(tx,name,{rows:rows.slice(0,MAX_ROWS),lastReceiptAt:Math.max(prior?.lastReceiptAt||0,now),truncated:prior?.truncated===true||rows.length>MAX_ROWS},now+DAY);}
}
function sameParties(a,m,sender){
 return !!m&&Array.isArray(m.toIds)&&m.toIds.length===1&&(String(m.fromId)===sender&&own(a,m.toIds[0])||own(a,m.fromId)&&String(m.toIds[0])===sender);
}
function participantProof(a,c,sender){
 const list=c?.participants?.data;
 if(!Array.isArray(list))return null; // Some provider/account variants omit participants.
 const ids=[...new Set(list.map(x=>String(x?.id||'')))];
 return ids.length===2&&ids.includes(sender)&&ids.filter(x=>own(a,x)).length===1;
}
const resultStatus=(status,reason,extra={})=>({status,reason,...extra});
export async function resolveReceipt(a,row,{accountGraph,listMessages,eligible,recordedDm,reference},now){
 // A scoped sender filter is an optimization only. Provider may return nothing,
 // reject the field, or omit a participant. Verify exact current message history.
 const fb=(a.provider||'instagram')==='facebook';
 const p=await accountGraph(a,fb?encodeURIComponent(a.userId)+'/conversations':'me/conversations',{
  platform:fb?'MESSENGER':'instagram',user_id:row.sender,fields:'id,participants,updated_time,is_owner',limit:'3'});
 if(!Array.isArray(p?.data)||p.paging?.next||p.data.length!==1)return resultStatus('pending-provider','Conversation not uniquely visible through the selected provider account.');
 const c=p.data[0],proof=participantProof(a,c,row.sender);
 if(!providerId(c?.id)||proof===false||c?.is_owner===false)return resultStatus('pending-provider','Current conversation relationship or thread ownership was not verified.');
 const messages=await listMessages(a,c.id,2),latest=messages?.[0];
 if(!sameParties(a,latest,row.sender)||!Number.isFinite(latest.at)||latest.at>now+60000)return resultStatus('pending-provider','Current message relationship is not visible or verified.');
 if(own(a,latest.fromId)){
  if(latest.at>=row.at)return resultStatus('answered','A newer outgoing message is visible in provider history.');
  return resultStatus('pending-provider','Provider history has not caught up to the signed incoming event.');
 }
 if(latest.id!==row.mid&&latest.at<=row.at)return resultStatus('pending-provider','The signed incoming message is not yet visible in current provider history.');
 if(!currentWindow(latest.at,now))return resultStatus('expired','Normal 24-hour response window has closed.');
 const attempt=await recordedDm(a,latest);
 if(attempt)return resultStatus('attempted','A reply attempt is already recorded; never retry an uncertain result.',{attempt:safeStatus.has(attempt.status)?attempt.status:'unknown'});
 if(!eligible(a,latest))return resultStatus('manual-review','Current inbound content or provider reply window requires native review.');
 return resultStatus('ready','Current inbound message was verified; open its full thread before composing a reply.',{item:{ref:reference({kind:'conversation',account:a.id,conversation:c.id}),name:String(latest.name||'').slice(0,120),preview:String(latest.text||'').slice(0,350),at:latest.at}});
}
export async function unansweredQueue(d,a,h){
 const {storage,get,put,mac,key,check,accountView,accountGraph,listMessages,eligible,recordedDm,reference,alarm}=h;
 check(d.allowedAccount===a.id&&d.allowedProfile===a.profile&&d.allowedProvider===(a.provider||'instagram')&&d.allowedUsername===a.username,'Select the exact authorised reply-enabled social account.');
 const now=Date.now(),name=unansweredPrefix+a.id,dayName=unansweredBudgetPrefix+a.id+':'+new Date(now).toISOString().slice(0,10),pauseName=unansweredPausePrefix+a.id;
 const claimed=await storage.transaction(async tx=>{
  const taken=[];
  const current=await get(tx,'account:'+a.id);check(current&&matching(current,a)&&current.expires>now,'Account permission changed.');
  const record=await get(tx,name),pause=await get(tx,pauseName);if(!record||pause?.until>now)return taken;
  const rows=(Array.isArray(record.rows)?record.rows:[]).filter(r=>active(r,a,now)),count=await get(tx,dayName)||0;
  const candidates=rows.filter(r=>!terminal.has(r.status)&&r.nextAt<=now&&r.attempts<MAX_TRIES).sort((a,b)=>a.nextAt-b.nextAt||a.at-b.at).slice(0,Math.min(MAX_LOOKUPS,Math.max(0,MAX_PER_DAY-count)));
  const picked=new Set(candidates.map(r=>r.receipt));
  const lease=mac(key,'unanswered-lease:'+a.id+':'+now+':'+String(count));
  for(const r of rows)if(picked.has(r.receipt)){r.attempts++;r.nextAt=now+60000;r.lease=lease;taken.push({...r});}
  if(taken.length){await put(tx,dayName,count+taken.length,now+2*DAY);await put(tx,name,{...record,rows},now+DAY);}return taken;
 });
 if(claimed.length)await alarm(now+DAY);
 const ready=[];let rateWait=0;
 for(const row of claimed){
  let result;try{
   if(rateWait)result=resultStatus('pending-provider','Provider requested a pause.');
   else result=await resolveReceipt(a,row,{accountGraph,listMessages,eligible,recordedDm,reference},Date.now());
  }catch(e){rateWait=Math.max(rateWait,Number(e?.retryAfterMs)||0);result=resultStatus('pending-provider','Provider history is unavailable; no reply entitlement established.');}
  const checkedAt=Date.now();
  const kept=await storage.transaction(async tx=>{
   const current=await get(tx,'account:'+a.id),record=await get(tx,name);
   if(!current||!matching(current,a)||current.expires<=checkedAt||!record)return;
   const r=record.rows.find(x=>x.receipt===row.receipt&&x.lease===row.lease);if(!r)return;
   // No raw provider body or signed reference is retained; only evidence status.
   r.status=result.status;r.reason=result.reason;r.checkedAt=checkedAt;delete r.lease;
   if(result.attempt)r.attempt=result.attempt;
   if(r.status==='ready')r.attempts=0;
   else if(!terminal.has(r.status)&&r.attempts>=MAX_TRIES)r.status='manual-review';
   r.nextAt=checkedAt+Math.max(rateWait,60000,Math.min(10*60000,30000*2**Math.min(r.attempts,4)));
   if(rateWait){const old=await get(tx,pauseName),until=Math.max(old?.until||0,checkedAt+rateWait);await put(tx,pauseName,{until},Math.max(until,checkedAt+DAY));}
   await put(tx,name,record,checkedAt+DAY);
   return r.status==='ready'&&result.item?{receipt:r.receipt,receivedAt:r.receivedAt,checkedAt,...result.item}:null;
  });if(kept)ready.push(kept);
 }
 const current=await get(storage,'account:'+a.id);check(current&&matching(current,a)&&current.expires>Date.now(),'Account permission changed.');
 const record=await get(storage,name),rows=(record?.rows||[]).filter(r=>active(r,a,Date.now()));
 const counts={pending:0,ready:0,answered:0,attempted:0,manualReview:0};
 for(const r of rows){if(r.status==='ready')counts.ready++;else if(r.status==='answered')counts.answered++;else if(r.status==='attempted')counts.attempted++;else if(r.status==='manual-review'||r.status==='expired')counts.manualReview++;else counts.pending++;}
 const visible=ready.filter(x=>rows.some(r=>r.receipt===x.receipt&&r.status==='ready'));
 const count=await get(storage,dayName)||0,pause=await get(storage,pauseName);
 const next=rows.filter(r=>!terminal.has(r.status)).map(r=>r.nextAt);
 return {account:accountView(a),coverage:'signed-webhook-receipts-only',status:record?'checked-bounded':'no-recorded-receipts',lastReceiptAt:record?.lastReceiptAt||null,truncated:record?.truncated===true,counts,rows:visible,nextCheckAt:next.length?Math.max(pause?.until||0,Math.min(...next)):null,dailyLookupLimitReached:count>=MAX_PER_DAY,note:'No recorded receipts does not mean no unread or unanswered messages. Open each verified conversation to inspect the current full thread before reviewing and sending.'};
}
