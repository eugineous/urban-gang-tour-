import {randomUUID} from 'node:crypto';
import {mac} from '../control-approval.mjs';
const FROM='admin@urbangangtour.co.ke';
const day=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
const kinds=new Set(['company','international-school']);
const fail=()=>{throw Error('Outreach denied. Check the exact owner-approved batch, sender, scope or retained activity.');};
const supported=(m)=>m?.provider==='zoho'&&m?.email===FROM&&m?.from===FROM&&m?.canRead===true;
const clean=(v,n)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const scopeKey='outreach:grant';
const sealDraft=(key,item)=>mac(key,JSON.stringify([item.id,item.mailbox,item.from,item.to,item.subject,item.body,item.ref??null]));
const slug=x=>x.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const sourceOk=v=>{try{const u=new URL(v);return clean(v,500)&&u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&u.hostname.includes('.')&&!/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(u.hostname)}catch{return false}};
const publicGrant=(g,config)=>g&&g.epoch===config?.hash&&g.day===day()&&!g.revoked?{id:g.id,day:g.day,mailbox:g.mailbox,rows:g.rows.map(({fingerprint,...r})=>r),remaining:g.rows.filter(r=>r.status==='approved').length}:null;
export const outreachEnvelope=p=>JSON.stringify(['outreach-mail:v1',p.action,p.outreachId,p.id??null,p.from??null,p.to??null,p.subject??null,p.body??null,p.ticket??null,p.session,p.expires]);
export const outreachStatus=publicGrant;
export async function outreachOwner(h,data){
 const {storage,get,put,key,config,mailboxes,revision,watch,mailCatalogue,audit}=h;
 if(data.action==='outreach_revoke'){
  await storage.transaction(async tx=>{const g=await get(tx,scopeKey);if(g)await put(tx,scopeKey,{...g,revoked:true});});
  await audit('Outreach batch revoked','');return {ok:true};
 }
 if(data.action!=='outreach_grant'||!config||data.confirm!==true||data.expectedRevision!==revision||watch.paused.includes('Communications')||!Array.isArray(data.rows)||data.rows.length<1||data.rows.length>10)fail();
 const mailbox=mailboxes.find(m=>m.id===data.mailbox_id&&supported(m));
 if(!mailbox)fail();
 const live=(await mailCatalogue()).find(m=>m.id===mailbox.id&&m.provider==='zoho'&&m.email===FROM&&m.addresses.includes(FROM));if(!live)fail();
 const seenKinds={company:0,'international-school':0},ids=new Set(),recipientSet=new Set(),orgSet=new Set();
 const requested=data.rows.map(r=>{
  if(!exact(r,['id','kind','organization','source'])||!clean(r.id,100)||!kinds.has(r.kind)||!clean(r.organization,150)||!slug(r.organization)||!sourceOk(r.source)||ids.has(r.id)||++seenKinds[r.kind]>5||orgSet.has(slug(r.organization)))fail();
  ids.add(r.id);orgSet.add(slug(r.organization));return r;
 });
 const granted=await storage.transaction(async tx=>{
  const latest=await get(tx,'config'),w=await get(tx,'watch');if(latest?.hash!==config.hash||w?.paused?.includes('Communications'))fail();
  const prior=await get(tx,scopeKey);if(prior?.day===day())fail();
  const rows=[];for(const r of requested){
   const item=await get(tx,'work:'+r.id);
   if(!item||item.type!=='email'||item.status!=='pending'||item.ref||item.mailbox!==mailbox.id||item.from!==FROM||recipientSet.has(item.to))fail();
   recipientSet.add(item.to);
   if(await get(tx,'outreach:recipient:'+mac(key,item.to))||await get(tx,'outreach:org:'+mac(key,slug(r.organization))))fail();
   rows.push({...r,fingerprint:sealDraft(key,item),status:'approved'});
  }
  const g={id:randomUUID(),day:day(),epoch:config.hash,mailbox:mailbox.id,rows};await put(tx,scopeKey,g);return g;
 });await audit('Owner approved exact outreach batch',granted.id);return {grant:publicGrant(granted,config)};
}
export async function outreachDispatch(h,data){
 const {storage,get,put,key,config,mailboxes,grant,hash,cloudRelay,mail,audit,env,verifyCloud}=h;
 if(!grant||!cloudRelay||data.confirm!==true||!exact(data,['work_id','confirm'])||!clean(data.work_id,100))fail();
 const id=data.work_id;
 const current=async tx=>{
  const latest=await get(tx,'config'),w=await get(tx,'watch'),auth=await get(tx,'oauth-access:'+hash),g=await get(tx,scopeKey);
  if(!g||g.revoked||g.day!==day()||g.epoch!==config.hash||latest?.hash!==config.hash||w?.paused?.includes('Communications')||auth?.epoch!==config.hash||auth?.expires<=Date.now()||auth?.cloudRelay!==true||!await verifyCloud(tx,auth)||!latest.mailboxes?.some(m=>m.id===g.mailbox&&supported(m)))fail();
  return g;
 };
 const claim=await storage.transaction(async tx=>{
  const g=await current(tx),r=g.rows.find(x=>x.id===id),item=await get(tx,'work:'+id);
  if(!r||r.status!=='approved'||!item||item.status!=='pending'||r.fingerprint!==sealDraft(key,item)||item.ref||item.from!==FROM||item.mailbox!==g.mailbox)fail();
  const countKey='outreach:count:'+day()+':'+r.kind,count=await get(tx,countKey)||0,recipientKey='outreach:recipient:'+mac(key,item.to),orgKey='outreach:org:'+mac(key,slug(r.organization));
  if(count>=5||await get(tx,recipientKey)||await get(tx,orgKey))fail();
  await put(tx,countKey,count+1);await put(tx,recipientKey,{id,day:day()});await put(tx,orgKey,{id,day:day()});
  r.status='reserved';await put(tx,scopeKey,g);await put(tx,'work:'+id,{...item,status:'outreach-reserved'});return {g,r,item};
 });
 const {g,item}=claim;
 const finish=async(status,jobId=null)=>{await storage.transaction(async tx=>{
  const work=await get(tx,'work:'+id);if(work?.status==='outreach-reserved')await put(tx,'work:'+id,{...work,status,...(jobId?{job:jobId}:{})});
  const latest=await get(tx,scopeKey);if(latest?.id===g.id){const row=latest.rows.find(x=>x.id===id);if(row?.status==='reserved'){row.status=status;await put(tx,scopeKey,latest)}}
 });await audit('Outreach '+status,id);return {id,status,jobId};};
 const call=async(action,p)=>{await current(storage);const request={action,outreachId:id,session:mac(key,'outreach:'+g.id),expires:Math.min(Date.now()+30000,grant.expires),...p};request.proof=mac(env.SESSION_SECRET,outreachEnvelope(request));return mail(request);};
 const validate=(job)=>job&&typeof job.id==='string'&&job.from===FROM&&job.subject===item.subject&&!job.group&&Array.isArray(job.entries)&&job.entries.length===1&&job.entries[0].email===item.to;
 let jobId=null;
 try{
  const review=await call('outreach_review',{id:item.mailbox,from:item.from,to:item.to,subject:item.subject,body:item.body});if(!validate(review.job)||typeof review.ticket!=='string')return finish('outreach-unknown');
  const approval=await call('outreach_approve',{ticket:review.ticket});if(!validate(approval.job)||approval.job.id!==review.job.id||approval.job.entries[0].status!=='ready')return finish('outreach-unknown');jobId=approval.job.id;
  const result=await call('outreach_next',{id:jobId});
  if(!validate(result.job)||result.job.id!==jobId)return finish('outreach-unknown',jobId);
  const state=result.job.entries[0].status;
  if(['accepted','failed','unknown','unsubscribed','cancelled'].includes(state))return finish(state==='accepted'?'accepted':state==='unknown'?'outreach-unknown':state,jobId);
  // No automatic retry, even when pacing returned ready; preserve exact job for reconciliation.
  return finish('outreach-held',jobId);
 }catch{return finish('outreach-unknown',jobId)}
}
