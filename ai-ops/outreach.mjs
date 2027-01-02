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
export const outreachDomainKey=(key,email)=>'outreach:domain:'+mac(key,String(email).split('@').at(-1).toLowerCase());
export async function rememberOutreachDomains(tx,{get,put,key}){const g=await get(tx,scopeKey);for(const row of (g?.rows||[])){if(row.status==='approved')continue;const item=await get(tx,'work:'+row.id);if(!item?.to||typeof item.to!=='string'||!item.to.includes('@'))continue;const attempt=await get(tx,'outreach:recipient:'+mac(key,item.to));if(attempt?.id!==item.id)continue;const d=outreachDomainKey(key,item.to);if(!await get(tx,d))await put(tx,d,{id:item.id,day:attempt.day||g.day});}}
const sealDraft=(key,item)=>mac(key,JSON.stringify([item.id,item.mailbox,item.from,item.to,item.subject,item.body,item.ref??null]));
const slug=x=>x.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const sourceOk=v=>{try{const u=new URL(v);return clean(v,500)&&u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&u.hostname.includes('.')&&!/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(u.hostname)}catch{return false}};
const publicGrant=(g,config)=>g&&g.epoch===config?.hash&&g.day===day()&&!g.revoked?{id:g.id,day:g.day,mailbox:g.mailbox,rows:g.rows.map(({fingerprint,...r})=>r),remaining:g.rows.filter(r=>r.status==='approved').length}:null;
export const outreachEnvelope=p=>JSON.stringify(['outreach-mail:v1',p.action,p.outreachId,p.id??null,p.from??null,p.to??null,p.subject??null,p.body??null,p.ticket??null,p.session,p.expires]);
export const outreachStatus=publicGrant;
const proposalKey='outreach:proposal';
const PROPOSAL_MS=15*60*1000;
const link=id=>'https://urbangangtour.co.ke/admin/ai-ops?outreach='+encodeURIComponent(id);
const proposalId=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const fingerprint=(key,dayValue,mailbox,rows)=>mac(key,JSON.stringify([dayValue,mailbox,rows.map(r=>[r.id,r.kind,r.organization,r.source,r.fingerprint])]));
const visibleProposal=p=>({id:p.id,status:'pending-owner-review',day:p.day,expires:p.expires,count:p.rows.length,approval_url:link(p.id)});
function normalizedRows(rows){
 if(!Array.isArray(rows)||rows.length<1||rows.length>10)fail();
 const seenKinds={company:0,'international-school':0},ids=new Set(),orgSet=new Set();
 return rows.map(r=>{if(!exact(r,['id','kind','organization','source'])||!clean(r.id,100)||!kinds.has(r.kind)||!clean(r.organization,150)||!slug(r.organization)||!sourceOk(r.source)||ids.has(r.id)||++seenKinds[r.kind]>5||orgSet.has(slug(r.organization)))fail();ids.add(r.id);orgSet.add(slug(r.organization));return r});
}
async function freezeRows(tx,h,mailbox,requested){
 const {get,key}=h,recipients=new Set(),rows=[],items=[];
 for(const r of requested){const item=await get(tx,'work:'+r.id);
  if(!item||item.type!=='email'||item.status!=='pending'||item.ref||item.mailbox!==mailbox||item.from!==FROM||recipients.has(item.to))fail();
  recipients.add(item.to);if(await get(tx,'outreach:recipient:'+mac(key,item.to))||await get(tx,'outreach:org:'+mac(key,slug(r.organization))))fail();
  rows.push({...r,fingerprint:sealDraft(key,item),status:'approved'});items.push(item);
 }
 return {rows,items};
}
async function currentScope(tx,h,mailbox){
 const {get,config}=h,latest=await get(tx,'config'),w=await get(tx,'watch'),prior=await get(tx,scopeKey);
 if(latest?.hash!==config?.hash||w?.paused?.includes('Communications')||prior?.day===day()||!latest?.mailboxes?.some(m=>m.id===mailbox&&supported(m)))fail();
}
async function checkMailbox(h,mailbox){
 const {mailboxes,mailCatalogue}=h;if(!mailboxes?.some(m=>m.id===mailbox&&supported(m)))fail();
 const live=(await mailCatalogue()).find(m=>m.id===mailbox&&m.provider==='zoho'&&m.email===FROM&&m.addresses.includes(FROM));if(!live)fail();
}
function currentProposal(p,config){return p?.status==='pending'&&p.epoch===config?.hash&&p.day===day()&&p.expires>Date.now();}
async function validateProposal(tx,h,p){
 if(!currentProposal(p,h.config)||!await h.verifyCloud(tx,p.cloudGrant))fail();
 await currentScope(tx,h,p.mailbox);
 const requested=normalizedRows(p.rows.map(({id,kind,organization,source})=>({id,kind,organization,source})));
 const frozen=await freezeRows(tx,h,p.mailbox,requested);
 if(p.fingerprint!==fingerprint(h.key,p.day,p.mailbox,frozen.rows))fail();
 return frozen;
}
export async function outreachPrepare(h,data){
 const {storage,get,put,key,config,cloudRelay,grant,hash,verifyCloud,audit}=h;
 if(!cloudRelay||!grant||!exact(data,['mailbox_id','rows_json'])||!clean(data.mailbox_id,100)||typeof data.rows_json!=='string'||data.rows_json.length>12000)fail();
 let requested;try{requested=normalizedRows(JSON.parse(data.rows_json))}catch{fail()}
 await checkMailbox(h,data.mailbox_id);
 const prepared=await storage.transaction(async tx=>{
  const auth=await get(tx,'oauth-access:'+hash);if(auth?.cloudRelay!==true||auth.epoch!==config.hash||auth.expires<=Date.now()||!await verifyCloud(tx,auth))fail();
  await currentScope(tx,h,data.mailbox_id);
  const frozen=await freezeRows(tx,h,data.mailbox_id,requested),today=day(),digest=fingerprint(key,today,data.mailbox_id,frozen.rows),prior=await get(tx,proposalKey);
  if(currentProposal(prior,config)){if(prior.fingerprint===digest&&await verifyCloud(tx,prior.cloudGrant))return {p:prior,reused:true};fail();}
  const untilMidnight=Date.parse(today+'T00:00:00Z')+86400000-10800000;
  const expires=Math.min(Date.now()+PROPOSAL_MS,untilMidnight,auth.expires,auth.grantExpires??Infinity);
  if(expires<=Date.now())fail();
  const cloudGrant={cloudRelay:true,...(auth.delegationId?{delegationId:auth.delegationId,grantExpires:auth.grantExpires}:{})};
  const p={id:randomUUID(),status:'pending',day:today,epoch:config.hash,expires,mailbox:data.mailbox_id,rows:frozen.rows,fingerprint:digest,cloudGrant};
  await put(tx,proposalKey,p);return {p,reused:false};
 });
 if(!prepared.reused)await audit('Outreach proposal prepared; owner review required',prepared.p.id);return visibleProposal(prepared.p);
}
export async function outreachOwner(h,data){
 const {storage,get,put,key,config,mailboxes,revision,watch,mailCatalogue,audit}=h;
 if(data.action==='outreach_revoke'){
  await storage.transaction(async tx=>{const g=await get(tx,scopeKey);if(g)await put(tx,scopeKey,{...g,revoked:true});const p=await get(tx,proposalKey);if(p?.status==='pending')await put(tx,proposalKey,{...p,status:'revoked'});});
  await audit('Outreach batch revoked','');return {ok:true};
 }
 if(data.action==='outreach_proposal_review'){
  if(!config||!proposalId(data.proposal_id))fail();
  const reviewed=await storage.transaction(async tx=>{const p=await get(tx,proposalKey);if(p?.id!==data.proposal_id)fail();const f=await validateProposal(tx,h,p);return {p,...f}});
  return {proposal:visibleProposal(reviewed.p),fingerprint:reviewed.p.fingerprint,expectedRevision:revision,mailbox:reviewed.p.mailbox,rows:reviewed.rows.map((r,i)=>({id:r.id,kind:r.kind,organization:r.organization,source:r.source,from:reviewed.items[i].from,to:reviewed.items[i].to,subject:reviewed.items[i].subject,body:reviewed.items[i].body}))};
 }
 if(data.action==='outreach_proposal_dismiss'){
  if(!config||!proposalId(data.proposal_id)||data.confirm!==true||data.expectedRevision!==revision)fail();
  await storage.transaction(async tx=>{const p=await get(tx,proposalKey);if(!currentProposal(p,config)||p.id!==data.proposal_id)fail();await put(tx,proposalKey,{...p,status:'dismissed'});});
  await audit('Owner dismissed outreach proposal',data.proposal_id);return {ok:true};
 }
 if(!config||data.confirm!==true||data.expectedRevision!==revision||watch.paused.includes('Communications'))fail();
 const byProposal=data.action==='outreach_proposal_approve';
 let proposal=null,mailbox,requested;
 if(byProposal){if(!proposalId(data.proposal_id)||typeof data.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(data.fingerprint)||data.rows!==undefined||data.mailbox_id!==undefined)fail();proposal=await get(storage,proposalKey);if(!currentProposal(proposal,config)||proposal.id!==data.proposal_id||proposal.fingerprint!==data.fingerprint)fail();mailbox=proposal.mailbox;requested=normalizedRows(proposal.rows.map(({id,kind,organization,source})=>({id,kind,organization,source})));
 }else if(data.action==='outreach_grant'){mailbox=data.mailbox_id;requested=normalizedRows(data.rows)}else fail();
 await checkMailbox(h,mailbox);
 const granted=await storage.transaction(async tx=>{
  await currentScope(tx,h,mailbox);
  let rows;
  if(byProposal){const current=await get(tx,proposalKey);if(current?.id!==proposal.id||current.fingerprint!==proposal.fingerprint)fail();const checked=await validateProposal(tx,h,current);rows=checked.rows;await put(tx,proposalKey,{...current,status:'approved'});}
  else{rows=(await freezeRows(tx,h,mailbox,requested)).rows;const p=await get(tx,proposalKey);if(p?.status==='pending')await put(tx,proposalKey,{...p,status:'superseded'});}
  const g={id:randomUUID(),day:day(),epoch:config.hash,mailbox,rows};await put(tx,scopeKey,g);return g;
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
  await put(tx,countKey,count+1);await put(tx,recipientKey,{id,day:day()});await put(tx,orgKey,{id,day:day()});const domainKey=outreachDomainKey(key,item.to);if(!await get(tx,domainKey))await put(tx,domainKey,{id,day:day()});
  r.status='reserved';await put(tx,scopeKey,g);await put(tx,'work:'+id,{...item,status:'outreach-reserved'});return {g,r,item};
 });
 const {g,item}=claim;
 const finish=async(status,jobId=null)=>{await storage.transaction(async tx=>{
  const work=await get(tx,'work:'+id);if(work?.status==='outreach-reserved')await put(tx,'work:'+id,{...work,status,...(jobId?{job:jobId}:{})});
  const latest=await get(tx,scopeKey);if(latest?.id===g.id){const row=latest.rows.find(x=>x.id===id);if(row?.status==='reserved'){row.status=status;await put(tx,scopeKey,latest)}}
 });await audit('Outreach '+status,id);return {id,status,jobId};};
 return deliverFrozenOutreach(h,{item,sessionKey:g.id,current:()=>current(storage),finish});
}
export async function deliverFrozenOutreach(h,{item,sessionKey,current,finish}){
 const {key,grant,mail,env}=h,id=item.id;
 const call=async(action,p)=>{await current();const request={action,outreachId:id,session:mac(key,'outreach:'+sessionKey),expires:Math.min(Date.now()+30000,grant.expires),...p};request.proof=mac(env.SESSION_SECRET,outreachEnvelope(request));return mail(request);};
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
