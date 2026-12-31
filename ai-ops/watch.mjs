import {catalogueResult} from './catalogue.mjs';
import {mac,seal,unseal} from '../control-approval.mjs';
import {randomUUID} from 'node:crypto';
const day=86400000;
const date=t=>new Date(t+10800000).toISOString().slice(0,10);
export const emptyWatch=()=>({paused:[],checks:false,mailbox:null,seen:[],pages:[],briefs:[]});
const mappings={
 bookings:['Bookings','New enquiries'],school_followups:['Bookings','School follow-ups due'],
 partner_followups:['Communications','Partner follow-ups due'],content:['Editorial','Unpublished posts'],
 events:['Events','Active events'],checklists:['Events','Open production tasks'],
 fulfilment:['Commerce','Orders in fulfilment'],orders:['Commerce','Paid orders to review']
};
export async function companyTotals(read){
 const [queue,sales]=await Promise.all(['worklist','today'].map(async view=>{
  try{const r=await read(view);if(r.ok){const v=await r.json();if(v.ok)return v}}catch{/* Preserve missing source status. */}
 }));
 const values=[];
 for(const item of queue?.items||[]){
  if(Object.hasOwn(mappings,item.key)&&Number.isFinite(item.count)){
   const [department,label]=mappings[item.key];values.push({department,label,count:item.count});
  }
 }
 const t=sales?.today;
 if(t&&!t.partial&&t.day===date(Date.now())){
  for(const [k,label] of Object.entries({revenue:'Revenue today (KES)',paidOrders:'Paid orders today',ticketsIssued:'Tickets issued today',pendingOrders:'Pending orders today'})){
   if(Number.isFinite(t[k]))values.push({department:'Finance',label,count:t[k]});
  }
 }
 return {at:Date.now(),values};
}
// Inbox snippets are untrusted and frequently include quoted outgoing pitches.
// Rules only create internal review tasks for clear evidence; never draft a reply
// based on a keyword in a quoted subject or an automated ticket receipt.
const addressOf=from=>String(from||'').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]?.toLowerCase()||String(from||'').trim().toLowerCase();
export const caseSubject=subject=>String(subject||'').replace(/^(?:(?:re|fw|fwd)\s*:\s*|\[external\]\s*)+/i,'').replace(/\s+/g,' ').trim().toLowerCase();
const acknowledgement=/^(?:request received|ticket received|auto(?:matic)?[ -]?reply|out of office|delivery status notification|undeliverable|mail delivery failed|message template state)/i;
const automated=/\b(?:automated (?:reply|response|message)|do not reply|this is an automated|your (?:request|ticket|case|inquiry|enquiry) (?:has been |was )?(?:received|created|logged)|thank you for contacting|we have received your (?:request|email|message|query)|your ticket number|we will get back to you shortly)\b/i;
export function classify(message,ownAddresses=[]){
 const from=addressOf(message.from),subject=String(message.subject||''),topic=caseSubject(subject);
 if(!from||!topic||ownAddresses.map(addressOf).includes(from)||/^(?:no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer-daemon|postmaster)@/.test(from)||acknowledgement.test(topic))return;
 const body=String(message.snippet||'').split(/(?:\bOn .{0,90} wrote:|-----Original Message-----|\bFrom:|\bSent:)/i)[0].trim();
 if(!body||automated.test(body))return;
 const text=topic+' '+body;
 const interested=/\b(?:can (?:we|you)|could (?:we|you)|would (?:we|you)|please (?:send|share|confirm|provide|advise|let us know)|interested in|we (?:would like|want|need|are planning|can offer|are available)|looking for|kindly (?:send|share|confirm)|request (?:a|your|for))\b|\?/i.test(body);
 const price=body.match(/(?:KES|KSHS?\.?|USD)\s*[\d,.]+/i)?.[0];
 if(/rate card|appearance fee|performance fee/i.test(text)&&(price||/\b(?:attached|our rate|the fee|my rate|quotation)\b/i.test(body)))return ['Bookings','Rate card',price?'Possible fee '+price+'. Confirm scope, travel, tax and validity against the original.':'Review the original rate card and confirm terms.'];
 const partner=/sponsor|partnership|activation/i.test(text);
 if(partner&&(/^(?:re|fw|fwd)\s*:/i.test(subject)||/resolution update/i.test(topic)||interested))return ['Communications','Partner response','Review the original thread and distinguish a genuine reply from prior outreach. Record any confirmed next step; do not assume funding or send a generic acknowledgment.'];
 if(interested&&/school|principal|campus|student/i.test(text)&&/visit|book|event|tour|programme|program|talent|quote|proposal|performance/i.test(text))return ['Bookings','School enquiry','Review the original inquiry and verify school identity, requested dates, programme and safeguarding needs before drafting a tailored reply.'];
 if(interested&&/booking|book us|event|concert|festival|corporate/i.test(text))return ['Bookings','Event enquiry','Read the original request and verify date, venue, audience and scope before responding.'];
}
export function lines(w){
 return [...(w.figures?.values||[]).filter(x=>!w.paused.includes(x.department)).map(x=>x.label+' · '+x.count),
 ...w.pages.filter(p=>p.warning).map(p=>p.path+' · '+p.warning)];
}
export async function runWatch(storage,env,mail,read=fetch,social){
 const key=mac(env.SESSION_SECRET,'ugt-ai-ops:v1');
 const get=async(tx,k)=>{const v=await tx.get(k);return v?unseal(key,v):null};
 const put=(tx,k,v)=>tx.put(k,seal(key,v));
 const before=await get(storage,'watch');
 if(!before?.checks)return;
 const config=await get(storage,'config');
 const selected=config?.mailboxes?.find(m=>m.id===before.mailbox&&m.canRead);
 // One selected reply-enabled social account per 30-minute check. This is a
 // bounded inbox review, not a send or evidence of provider-wide unread totals.
 const socialGrants=config&&(config.expires==null||config.expires>Date.now())&&Array.isArray(config.socialAccounts)?config.socialAccounts.filter(a=>a.canReply===true&&/^[a-f0-9]{64}$/.test(a.id)&&['facebook','instagram'].includes(a.provider)&&['personal','ugt'].includes(a.profile)):[];
 const triageEnabled=before.socialTriage!==false&&!before.paused.includes('Communications');
 const socialIndex=Number.isSafeInteger(before.socialCursor)&&before.socialCursor>=0?before.socialCursor:0;
 const socialAccount=triageEnabled&&socialGrants.length?socialGrants[socialIndex%socialGrants.length]:null;
 let socialResult=null;
 if(socialAccount){
  try{
   if(typeof social!=='function')throw Error();
   const result=await social({action:'triage',id:socialAccount.id,session:mac(key,'social-triage:'+config.hash),allowedAccount:socialAccount.id,allowedProfile:socialAccount.profile,allowedProvider:socialAccount.provider});
   if(result.account?.id!==socialAccount.id||result.account?.profile!==socialAccount.profile||result.account?.provider!==socialAccount.provider||!Array.isArray(result.candidates)||!['checked-bounded','unavailable'].includes(result.states?.messages)||!['checked-bounded','unavailable','not-authorized'].includes(result.states?.comments))throw Error();
   socialResult=result;
  }catch{socialResult={states:{messages:'unavailable',comments:'unavailable'},candidates:[]};}
 }
 let messages=[],mailStatus='';
 if(selected&&!before.paused.includes('Communications')){
  try{
   const result=await mail({action:'inbox',id:selected.id});
   if(!Array.isArray(result.messages))throw Error();
   messages=result.messages.slice(0,20);mailStatus='Inbox checked';
  }catch{mailStatus='Inbox unavailable'}
 }
 const pages=before.paused.includes('Website operations')?[]:await Promise.all(['/','/events','/shop','/gallery','/api/site-data/events','/api/site-data/products'].map(async path=>{
  const start=Date.now();
  try{
   const r=await read('https://urbangangtour.co.ke'+path,{redirect:'manual',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(path.startsWith('/api/')){
    const result=await catalogueResult(r,path.split('/').pop());
    const warning={unavailable:'HTTP '+result.http,unexpected_response:'Invalid catalogue response',empty:'No public listings',readable:''}[result.state];
    return {path,warning,count:result.count,ms:Date.now()-start};
   }
   const html=r.ok?await r.text():'';
   if(!r.bodyUsed)await r.body?.cancel();
   const warning=!r.ok?'HTTP '+r.status:!/<title[^>]*>[^<]+/i.test(html)?'Missing title':!/<meta[^>]+name=["']description/i.test(html)?'Missing description':'';
   return {path,warning,ms:Date.now()-start};
  }catch{return {path,warning:'Check unavailable'}}
 }));
 await storage.transaction(async tx=>{
  const w=await get(tx,'watch'),current=await get(tx,'config'),now=Date.now();
  if(!w?.checks||w.revision!==before.revision||current?.hash!==config?.hash||socialAccount&&current?.expires!=null&&current.expires<=now)return;
  w.pages=pages;w.checked=now;w.mailStatus=mailStatus;
  let count=0,socialCount=0;
  // Migrate only superseded *generated review tasks* after a successful inbox
  // fetch. Keep all manual tasks and all provider emails. Re-evaluate the
  // fetched messages once so the stricter classifier does not lose real leads.
  if(selected&&mailStatus==='Inbox checked'&&w.classifierVersion!==2){
   for(const [id,box] of await tx.list({prefix:'work:',reverse:true,limit:100})){
    const item=unseal(key,box);
    if(item.status==='pending'&&item.type==='work'&&item.source==='Inbox rules'&&item.mailbox===selected.id&&!item.caseKey){
     await put(tx,id,{...item,status:'dismissed',dismissReason:'Superseded by inbox triage quality update'});
    }
   }
   w.seen=[];w.classifierVersion=2;
  }
  const pendingCases=new Set([...(await tx.list({prefix:'work:',reverse:true,limit:100})).values()].map(v=>unseal(key,v)).filter(x=>selected&&x.status==='pending'&&x.source==='Inbox rules'&&x.mailbox===selected.id).map(x=>x.caseKey||mac(key,JSON.stringify([selected.id,caseSubject(String(x.title||'').split(' · ').slice(1).join(' · '))]))));
  for(const m of messages){
   const match=classify(m,config.mailboxes.map(x=>x.from));
   if(!match||w.paused.includes(match[0]))continue;
   const fingerprint=mac(key,JSON.stringify([selected.id,m.from,m.date,m.subject]));
   const caseKey=mac(key,JSON.stringify([selected.id,caseSubject(m.subject)]));
   if(w.seen.includes(fingerprint)||pendingCases.has(caseKey))continue;
   const id=now+'-'+randomUUID();
   await put(tx,'work:'+id,{id,created:now,department:match[0],type:'work',status:'pending',mailbox:selected.id,
    title:match[1]+' · '+String(m.subject).slice(0,130),details:match[2],due:date(now+day),source:'Inbox rules',caseKey});
   pendingCases.add(caseKey);
   w.seen=[fingerprint,...w.seen].slice(0,300);count++;
  }
  // Aging out is not evidence an item was answered. Keep history, but no
  // stale DM/older comment qualifies as a fresh pending triage item.
  for(const [id,box] of await tx.list({prefix:'work:',reverse:true,limit:100})){
   const task=unseal(key,box);
   if(task.source==='Social triage'&&task.status==='pending'){
    if(!socialGrants.some(a=>a.id===task.socialAccount&&a.provider===task.socialProvider&&a.profile===task.socialProfile))await put(tx,id,{...task,status:'expired',details:'Reply grant no longer selected. No reply or resolution confirmed.'});
    else if(Number.isFinite(task.inboundAt)&&now-task.inboundAt>=day)await put(tx,id,{...task,status:'expired',details:'Earlier inbound observation aged out of the bounded triage window. No reply or resolution confirmed.'});
   }
  }
  w.socialStatus=(Array.isArray(w.socialStatus)?w.socialStatus:[]).filter(x=>socialGrants.some(a=>a.id===x.id));
  if(socialAccount&&socialResult){
   w.socialCursor=socialIndex+1;
   w.socialStatus=[{id:socialAccount.id,provider:socialAccount.provider,profile:socialAccount.profile,username:socialAccount.username,at:now,...socialResult.states},...w.socialStatus.filter(s=>s.id!==socialAccount.id)].slice(0,12);
   w.socialSeen=(Array.isArray(w.socialSeen)?w.socialSeen:[]).filter(x=>Number.isFinite(x.at)&&now-x.at<2*day).slice(0,299);
   for(const c of socialResult.candidates.slice(0,4)){
    if(!['message','comment'].includes(c.kind)||socialResult.states[c.kind==='message'?'messages':'comments']!=='checked-bounded'||! /^[a-f0-9]{64}$/.test(c.key)||!Number.isFinite(c.at)||c.at>now+60000||now-c.at>=day)continue;
    const fingerprint=mac(key,JSON.stringify([socialAccount.id,c.kind,c.key]));
    if(w.socialSeen.some(x=>x.key===fingerprint))continue;
    const id=now+'-'+randomUUID();
    await put(tx,'work:'+id,{id,created:now,department:'Communications',type:'work',status:'pending',socialAccount:socialAccount.id,socialProvider:socialAccount.provider,socialProfile:socialAccount.profile,source:'Social triage',title:'Review '+socialAccount.provider+' '+c.kind+' · '+String(socialAccount.username||'').slice(0,110),details:'Recent qualifying inbound item observed in a bounded check. Open Social Operator for the current conversation or comment; recheck provider history and eligibility before sending. No reply sent.',inboundAt:c.at,caseKey:fingerprint,due:date(now)});
    w.socialSeen=[{key:fingerprint,at:now},...w.socialSeen].slice(0,300);socialCount++;
   }
  }
  if(new Date(now+10800000).getUTCHours()>=7&&w.briefs[0]?.date!==date(now)){
   const pending=[...(await tx.list({prefix:'work:',reverse:true,limit:100})).values()].map(v=>unseal(key,v)).filter(x=>x.status==='pending');
   const due=pending.filter(i=>i.due&&i.due<=date(now)).length;
   w.briefs=[{date:date(now),lines:[pending.length+' pending in latest 100 · '+due+' due',w.figures?.values?.length?'Figures as of '+new Date(w.figures.at).toISOString():'No verified business figures',...lines(w)]},...w.briefs].slice(0,7);
  }
  await put(tx,'watch',w);
  await put(tx,'audit:'+now+':'+randomUUID(),{action:'Scheduled checks · '+count+' inbox review items · '+socialCount+' social pending reviews · '+pages.filter(x=>x.warning).length+' web alerts',at:now,actor:'Scheduler',status:mailStatus||'Checked'});
 });
}
