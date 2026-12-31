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
export function classify(message){
 const text=message.subject+' '+message.snippet;
 if(/rate card|appearance fee|performance fee/i.test(text)){
  const price=text.match(/(?:KES|KSHS?\.?|USD)\s*[\d,.]+/i)?.[0];
  return ['Bookings','Rate card',price?'Possible fee '+price+'. Confirm scope, travel, tax and validity in the original.':'Check the original for the amount, travel and validity.'];
 }
 if(/sponsor|partnership|activation/i.test(text))return ['Communications','Partner enquiry','Thank you for contacting Urban Gang Tour. Which audience, campaign dates and outcomes should we plan around? We can then propose an activation and reporting plan.'];
 if(/school|principal|campus|student/i.test(text))return ['Bookings','School enquiry','Thank you for considering Urban Gang Tour. Could you confirm your preferred date, venue, expected attendance and school safeguarding requirements? We can then prepare a programme and itemised quote.'];
}
export function lines(w){
 return [...(w.figures?.values||[]).filter(x=>!w.paused.includes(x.department)).map(x=>x.label+' · '+x.count),
 ...w.pages.filter(p=>p.warning).map(p=>p.path+' · '+p.warning)];
}
export async function runWatch(storage,env,mail,read=fetch){
 const key=mac(env.SESSION_SECRET,'ugt-ai-ops:v1');
 const get=async(tx,k)=>{const v=await tx.get(k);return v?unseal(key,v):null};
 const put=(tx,k,v)=>tx.put(k,seal(key,v));
 const before=await get(storage,'watch');
 if(!before?.checks)return;
 const config=await get(storage,'config');
 const selected=config?.mailboxes?.find(m=>m.id===before.mailbox&&m.canRead);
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
  if(!w?.checks||w.revision!==before.revision||current?.hash!==config?.hash)return;
  w.pages=pages;w.checked=now;w.mailStatus=mailStatus;
  let count=0;
  for(const m of messages){
   const match=classify(m);
   if(!match||w.paused.includes(match[0]))continue;
   const fingerprint=mac(key,JSON.stringify([selected.id,m.from,m.date,m.subject]));
   if(w.seen.includes(fingerprint))continue;
   const id=now+'-'+randomUUID();
   await put(tx,'work:'+id,{id,created:now,department:match[0],type:'work',status:'pending',mailbox:selected.id,
    title:match[1]+' · '+String(m.subject).slice(0,130),details:match[2],due:date(now+day),source:'Inbox rules'});
   w.seen=[fingerprint,...w.seen].slice(0,300);count++;
  }
  if(new Date(now+10800000).getUTCHours()>=7&&w.briefs[0]?.date!==date(now)){
   const pending=[...(await tx.list({prefix:'work:',reverse:true,limit:100})).values()].map(v=>unseal(key,v)).filter(x=>x.status==='pending');
   const due=pending.filter(i=>i.due&&i.due<=date(now)).length;
   w.briefs=[{date:date(now),lines:[pending.length+' pending in latest 100 · '+due+' due',w.figures?.values?.length?'Figures as of '+new Date(w.figures.at).toISOString():'No verified business figures',...lines(w)]},...w.briefs].slice(0,7);
  }
  await put(tx,'watch',w);
  await put(tx,'audit:'+now+':'+randomUUID(),{action:'Scheduled checks · '+count+' review items · '+pages.filter(x=>x.warning).length+' web alerts',at:now,actor:'Scheduler',status:mailStatus||'Checked'});
 });
}
