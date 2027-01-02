import {mac} from '../control-approval.mjs';
const origin='https://urbangangtour.co.ke';
const headers={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const json=(d,status=200)=>Response.json(d,{status,headers});
const safe=(x,max=140)=>String(x??'').replace(/[\x00-\x1f\x7f]/g,' ').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email]').replace(/(?:\+?\d[\d\s()-]{7,}\d)/g,'[number]').replace(/https?:\/\/\S+/gi,'[link]').trim().slice(0,max);
const label=x=>({mail:'Mail Studio',social:'Social Operator',gmail:'Gmail',zoho:'Zoho Mail',resend:'Website email relay',instagram:'Instagram',facebook:'Facebook',youtube:'YouTube',whatsapp:'WhatsApp Business'}[x]||'Provider');
const arr=x=>Array.isArray(x)?x:[];
const time=x=>Number.isFinite(x)&&x>0&&x<8640000000000000?x:null;
const maskEmail=x=>{const m=/^([^@]+)@([^@]+)$/.exec(String(x||''));return m?m[1].slice(0,1)+'•••@'+(m[2].toLowerCase()==='urbangangtour.co.ke'?'urbangangtour.co.ke':'•••'):'Recipient masked'};
const statusMap={accepted:'Provider accepted',failed:'Failed',declined:'Provider declined',unknown:'Outcome unknown',uncertain:'Outcome unknown',sending:'Attempt in progress',attempting:'Attempt in progress',ready:'Ready for dispatch',pending:'Pending review',approved:'Approved · not sent',dismissed:'Dismissed',cancelled:'Cancelled',unsubscribed:'Opted out',expired:'Expired',queued:'Scheduled',prepared:'Prepared · not published',recorded:'Recorded',completed:'Completed'};
const status=x=>Object.hasOwn(statusMap,x)?statusMap[x]:'Status not recorded';
const statusKey=x=>['accepted','completed'].includes(x)?'success':['failed','declined','unknown','uncertain','expired'].includes(x)?'attention':['ready','pending','approved','queued','prepared','sending','attempting'].includes(x)?'waiting':'neutral';
const scopeText=(c)=>[c?.comments?'Comments':null,c?.publish?'Publishing':null,c?.posts?'Posts':null].filter(Boolean).join(' · ');
const href={mail:'/admin/mail?tab=activity',social:'/admin/social',schedule:'/admin/social',ops:'/admin/ai-ops',youtube:'/admin/youtube'};
const sourceList={overview:['mail','social','schedule','youtube','ops'],communications:['mail','ops'],social:['social','schedule','youtube','ops'],'ai-ops':['ops','mail','social']};
const bounded=80;
const expectedFields={mail:['accounts','jobs'],social:['accounts','recent','notifications'],schedule:['jobs'],ops:['work','audit'],youtube:['accounts']};
const objectRows=x=>Array.isArray(x)&&x.every(v=>v&&typeof v==='object'&&!Array.isArray(v));
const optionalRows=x=>x===undefined||x===null||objectRows(x);
function validRetainedSource(name,d){
 if(!d||typeof d!=='object'||Array.isArray(d)||d.error||!expectedFields[name]?.every(k=>objectRows(d[k])))return false;
 if(name==='mail')return optionalRows(d.providers)&&d.jobs.every(j=>optionalRows(j.entries));
 if(name==='social')return d.recent.every(r=>r.kind==null||typeof r.kind==='string');
 if(name==='ops')return optionalRows(d.config?.socialAccounts)&&optionalRows(d.watch?.socialStatus);
 return true;
}
export function buildTimeline(workspace,sources,now=Date.now(),monitor=null){
 const profile=monitor?.brand==='personal'?'personal':'ugt';
 const socialMatch=a=>a.profile===profile&&(!monitor||monitor.matches(a));
 const ids=monitor?['social','schedule','ops']:sourceList[workspace]||[],connections=[],events=[],notes=[];
 if(workspace==='overview'||monitor)sources=Object.fromEntries(ids.map(k=>[k,sources[k]?.state==='ready'&&validRetainedSource(k,sources[k].data)?sources[k]:{state:'unavailable'}]));
 const push=(source,event)=>events.push({...event,source,href:href[source],at:time(event.at),status:status(event.state),tone:statusKey(event.state),sortAt:time(event.sortAt??event.at)||0});
 const add=(source,details)=>connections.push({source,href:href[source],...details});
 const data=k=>ids.includes(k)&&sources[k]?.state==='ready'?sources[k].data:null;
 for(const source of ids)if(sources[source]?.state!=='ready')notes.push({source,label:source==='ops'?'AI Operations':source==='schedule'?'Publishing schedule':label(source),message:'Stored records unavailable. Not interpreted as zero.'});
 const mail=data('mail');
 if(mail){
  for(const a of arr(mail.accounts).slice(0,13))add('mail',{title:label(a.provider),identity:maskEmail(a.email),state:'Stored configuration',detail:a.provider==='resend'?'Relay configured; delivery is not verified.':'Mailbox grant exists; provider access not checked.'});
  if(!arr(mail.accounts).length)add('mail',{title:'Mail Studio',identity:'No mailbox records returned',state:'Not linked',detail:'No live provider check performed.'});
  for(const p of arr(mail.providers).slice(0,3))if(!arr(mail.accounts).some(a=>a.provider===p.name))add('mail',{title:label(p.name),identity:'No mailbox linked',state:p.ready?'Setup ready':'Setup required',detail:'OAuth configuration only.'});
  for(const j of arr(mail.jobs).slice(0,30)){
   const subject='Subject held in Mail Studio';
   for(const r of arr(j.entries).slice(0,100)){
    const at=time(r.at),created=time(j.created);push('mail',{at:at||created,state:r.status,title:j.group?'Group email':'Email dispatch',account:maskEmail(j.from),preview:subject+' · '+maskEmail(r.email),detail:r.status==='accepted'?'Accepted by provider; delivery not confirmed.':r.status==='unknown'?'Check native Sent folder before any retry.':r.status==='failed'?'Open Mail Studio for recorded error.':r.status==='ready'?'Reviewed and approved, not sent.':'Stored recipient status.',timeNote:at?'Dispatch attempt time':'Job creation time',group:j.group===true});
   }
  }
 }
 const matchedAccounts=arr(data('social')?.accounts).filter(socialMatch),officialSocial=new Set(matchedAccounts.map(a=>a.id));
 const op=data('ops');
 if(op){
  add('ops',{title:'AI Operations',identity:'Dot',state:op.config?.connected?'Stored linked session':op.config?'Enabled · not linked':'Not linked',detail:'Stored permission state; not a live check.'});
  if(workspace==='communications'||workspace==='ai-ops'||workspace==='overview')for(const w of arr(op.work).slice(0,50).filter(w=>workspace==='ai-ops'||workspace==='overview'||w.department==='Communications')){
   const state=Object.hasOwn(statusMap,w.status)?w.status:'unrecorded';
   // A matching provider receipt supersedes the work item for dispatch truth.
   // Keep the work row, explicitly label it as workflow state, not delivery.
   push('ops',{at:w.created,state,title:w.type==='email'?'AI email work item':'Internal work item',account:'Dot work queue',preview:['Communications','Editorial','Bookings','Events','Finance','Commerce','Website operations'].includes(w.department)?w.department:'Department not recorded',detail:w.type==='email'?'Draft body is private; open AI Operations to inspect exact record.':'Work state as stored; check the task for completion evidence.',timeNote:'Work creation time'});
  }
  // Social summaries are business-only; personal triage stays in the private
  // owner AI Operations screen. Never surface message bodies or recipient IDs.
  if(workspace==='social'){
   const selected=new Map(arr(op.config?.socialAccounts).filter(a=>a.profile===profile&&a.canReply===true&&officialSocial.has(a.id)&&(!monitor||matchedAccounts.some(m=>m.id===a.id&&m.provider===a.provider&&m.username===a.username))).map(a=>[a.id,a]));
   for(const w of arr(op.work).slice(0,50)){
    const a=selected.get(w.socialAccount);if(w.source!=='Social triage'||!a||a.provider!==w.socialProvider)continue;
    push('ops',{at:w.created,state:Object.hasOwn(statusMap,w.status)?w.status:'unrecorded',title:'Social reply review item',account:label(a.provider)+' · '+safe(a.username,70),preview:'Bounded inbound observation',detail:'Review only. No reply or resolution confirmed.',timeNote:'Work creation time'});
   }
   for(const c of arr(op.watch?.socialStatus).slice(0,12)){
    const a=selected.get(c.id);if(!a||c.provider!==a.provider)continue;
    const outcome=x=>x==='checked-bounded'?'bounded check completed':x==='not-authorized'?'not authorised':'unavailable';
    push('ops',{at:c.at,state:c.messages==='unavailable'||c.comments==='unavailable'?'unknown':'recorded',title:'Scheduled social triage',account:label(a.provider)+' · '+safe(a.username,70),preview:'Messages: '+outcome(c.messages)+'; comments: '+outcome(c.comments),detail:'Partial account coverage; not a full unread total or proof of delivery.',timeNote:'Check time'});
   }
  }
  // Audit identifies recorded operations, not external delivery. Strict allowlist
  // prevents arbitrary private action text leaking through summaries.
  const socialActions=new Set(['social_inbox','social_thread','social_review_reply','social_send_reply','social_posts','social_comments']);
  const workActions=new Set(['queue_email','create_work','email approved','email accepted','email failed','email unknown','email cancelled','email unsubscribed','work dismissed']);
  const adminActions=new Set(['OAuth connection approved','operator enabled','operator revoked','Refresh business figures','Read business figures']);
  const known=new Set(arr(op.work).filter(w=>workspace==='ai-ops'||workspace==='overview'||w.department==='Communications').map(w=>w.id));
  for(const a of arr(op.audit).slice(0,50)){
   const allowed=(workspace!=='social'&&workActions.has(a.action)&&known.has(a.id))||(workspace!=='communications'&&socialActions.has(a.action)&&officialSocial.has(a.id))||((workspace==='ai-ops'||workspace==='overview')&&adminActions.has(a.action));if(!allowed)continue;
   push('ops',{at:a.at,state:'recorded',title:safe(a.action.replaceAll('_',' '),80),account:a.actor==='Owner'?'Owner':'Dot',preview:'Audit record',detail:'Recorded workflow action, not proof of delivery.',timeNote:'Audit event time'});
  }
 }
 const social=data('social');
 if(social){
  const accounts=arr(social.accounts).slice(0,100).filter(socialMatch),lookup=new Map(accounts.map(a=>[a.id,a]));
  for(const a of accounts)add('social',{title:label(a.provider),identity:safe(a.username,80)+' · '+(a.profile==='ugt'?'Business':'Personal'),state:a.expires<=now?'Expired':'Stored grant',detail:[scopeText(a.capabilities),a.webhookSubscribedAt?'Webhook subscription recorded':'Webhook not confirmed'].filter(Boolean).join(' · ')});
  for(const p of ['facebook','instagram'])if(!accounts.some(a=>a.provider===p))add('social',{title:label(p),identity:monitor?'Exact brand account not verified':'No account linked',state:(p==='facebook'?social.facebookConfigured:social.configured)?'Setup stored':'Setup required',detail:'Provider connection not verified.'});
  for(const r of arr(social.recent).slice(0,30)){
   const a=lookup.get(r.account);if(!a)continue;push('social',{at:r.at,state:r.status==='pending'?'attempting':r.status,title:r.kind==='message'?'Message reply attempt':r.kind?.includes('comment')?'Comment reply attempt':r.kind?.includes('post')||r.kind?.includes('photo')||r.kind?.includes('publish')?'Publication attempt':'Social action attempt',account:a?label(a.provider)+' · '+safe(a.username,70):'Account no longer linked',preview:'Exact historical text not retained',detail:r.status==='accepted'?'Provider accepted; public visibility or delivery not confirmed.':['unknown','pending'].includes(r.status)?'Check native account; do not retry automatically.':'Stored attempt status only.',timeNote:'Attempt time'});
  }
  for(const n of arr(social.notifications).slice(0,60)){
   const a=lookup.get(n.account);if(!a)continue;push('social',{at:n.at,state:'recorded',title:'Inbound activity notification',account:a?label(a.provider)+' · '+safe(a.username,70):label(n.provider),preview:['message','comment','feed','messages','comments'].includes(n.kind)?n.kind:'Webhook alert',detail:'Verified webhook activity received. No customer text included.',timeNote:'Notification time'});
  }
 }
 const schedule=data('schedule');
 if(schedule)for(const j of arr(schedule.jobs).slice(0,100).filter(j=>j.profile===profile&&(!monitor||matchedAccounts.some(a=>a.id===j.account&&a.provider===j.provider&&a.username===j.username)))){
  push('schedule',{at:j.at,state:j.status,title:'Scheduled publication',account:label(j.provider)+' · '+safe(j.username,70),preview:'Caption available in Social Operator',detail:j.status==='accepted'?'Provider accepted publication; native visibility unverified.':['unknown','declined','expired'].includes(j.status)?'Check Social Operator for the recorded outcome.':j.status==='prepared'?'Media container prepared; publication not confirmed.':j.status==='queued'?'Owner-approved schedule waiting for its time.':'Stored schedule state.',timeNote:'Scheduled publication time',sortAt:j.at>now?now:j.at});
 }
 const yt=data('youtube');
 if(yt){
  for(const a of arr(yt.accounts).slice(0,30).filter(a=>a.profile==='ugt'))add('youtube',{title:'YouTube',identity:safe(a.channel?.title,80)+' · '+(a.profile==='ugt'?'Business':'Personal'),state:'Stored grant',detail:'Last verified '+(time(a.checkedAt)?new Date(a.checkedAt).toISOString().slice(0,10):'not recorded')+' · '+(a.capabilities?.writesEnabled?'Write capability enabled':'Writes disabled')});
  if(!arr(yt.accounts).some(a=>a.profile==='ugt'))add('youtube',{title:'YouTube',identity:'No channel linked',state:yt.configured?'Setup stored':'Setup required',detail:'No live Google check performed.'});
 }
 const hasData=monitor?sources.social?.state==='ready'&&matchedAccounts.length>0:ids.some(k=>sources[k]?.state==='ready');
 const counts=hasData?{retained:events.length,accepted:events.filter(e=>e.state==='accepted'&&e.source!=='ops').length,attention:events.filter(e=>e.tone==='attention').length,waiting:events.filter(e=>e.tone==='waiting').length}:null;
 // The daily executive numbers are explicitly bounded local evidence. A job's
 // creation time is not a send time; scheduled publication time is not a reply.
 const eatDay=at=>time(at)?new Date(at+3*60*60*1000).toISOString().slice(0,10):null;
 const today=eatDay(now),onDay=e=>eatDay(e.at)===today;
 const daily=workspace==='overview'?{day:today,
  mailAccepted:sources.mail?.state==='ready'&&Array.isArray(mail?.jobs)?{state:'partial',count:events.filter(e=>e.source==='mail'&&e.state==='accepted'&&e.timeNote==='Dispatch attempt time'&&onDay(e)).length}:{state:'unavailable',count:null},
  socialRepliesAccepted:sources.social?.state==='ready'&&Array.isArray(social?.recent)&&Array.isArray(social?.accounts)?{state:'partial',count:events.filter(e=>e.source==='social'&&e.state==='accepted'&&['Message reply attempt','Comment reply attempt'].includes(e.title)&&onDay(e)).length}:{state:'unavailable',count:null},
  pendingReview:sources.ops?.state==='ready'&&Array.isArray(op?.work)?{state:'partial',count:op.work.slice(0,50).filter(w=>w?.status==='pending').length}:{state:'unavailable',count:null},
  connections:{
   mail:sources.mail?.state==='ready'&&Array.isArray(mail?.accounts)?{state:'ready',count:mail.accounts.filter(a=>a&&['gmail','zoho'].includes(a.provider)).length}:{state:'unavailable'},
   social:sources.social?.state==='ready'&&Array.isArray(social?.accounts)?{state:'ready',count:social.accounts.filter(a=>a&&['facebook','instagram'].includes(a.provider)&&Number.isFinite(a.expires)&&a.expires>now).length}:{state:'unavailable'},
   youtube:sources.youtube?.state==='ready'&&Array.isArray(yt?.accounts)?{state:'ready',count:yt.accounts.length}:{state:'unavailable'},
   ops:sources.ops?.state==='ready'&&op&&Object.hasOwn(op,'config')?{state:'ready',active:!!op.config,connected:op.config?.connected===true}:{state:'unavailable'}
  }
 }:null;
 return {workspace,...(monitor?{brand:monitor.brand}:{}),checkedAt:now,...(daily?{daily}:{}),sources:Object.fromEntries(ids.map(k=>[k,sources[k]?.state||'unavailable'])),connections,events:events.sort((a,b)=>b.sortAt-a.sortAt).slice(0,bounded).map(({sortAt,...e})=>e),counts,notes,truncated:events.length>bounded,scope:monitor?'Exact brand-specific retained Meta activity only; not lifetime totals, provider delivery, live account status, YouTube or WhatsApp. Other profiles and Wakili records excluded.':'Recent locally retained records only; not all provider history or live verification. Personal and unverified-profile social records and WhatsApp are excluded.'};
}
// The Facebook reference is bound to Meta's exact Page identity, not a spoofable display name.
// Instagram's exact provider-confirmed handle and stored profile are both required.
export function exactBrandMonitor(brand,secret,owner){
 if(!['ugt','personal'].includes(brand)||!secret||!owner)return null;
 const key=mac(secret,'social-v1:'+owner.trim().toLowerCase());
 const expected=brand==='ugt'?{page:'566453709891462',ig:'urban_newsgang'}:{page:'732739453247112',ig:'eugine.micah'};
 return {brand,matches:a=>a?.profile===brand&&(a.provider==='facebook'?a.id===mac(key,'facebook:'+expected.page):a.provider==='instagram'&&a.username===expected.ig)};
}
export async function handleWorkspaceTimeline(req,current,owner,env){
 // current must already be validated by protectControlRoom against the durable
 // v2 owner session. Never use raw cookies or let a client supply the principal.
 const u=new URL(req.url),workspace=u.searchParams.get('workspace');
 if(req.method!=='POST'||u.origin!==origin||req.headers.get('Origin')!==origin||req.headers.get('X-UGT-Workspace')!=='1')return json({error:'Invalid origin/method'},403);
 if(!current||current.version!==2||current.email!==owner||typeof owner!=='string'||!owner||typeof current.id!=='string'||!current.id||!Number.isFinite(current.exp)||current.exp<=Date.now())return json({error:'Owner session required'},401);
 if(!Object.hasOwn(sourceList,workspace))return json({error:'Unknown workspace'},400);
 if(!env.UGT_RATE_LIMITER||!env.SESSION_SECRET)return json({error:'Stored records unavailable'},503);
 const brand=u.searchParams.get('brand');
 if(brand!==null&&(workspace!=='social'||u.searchParams.getAll('brand').length!==1||!['ugt','personal'].includes(brand)))return json({error:'Unknown brand scope'},400);
 const monitor=workspace==='social'?exactBrandMonitor(brand??'ugt',env.SESSION_SECRET,owner):null;
 const ns=env.UGT_RATE_LIMITER;
 const route={
  mail:['control-mail-v1','mail.internal','mail-session:','state'],
  social:['control-social-v1','social.internal','social-session:','state'],
  schedule:['control-social-v1','social.internal','social-session:','schedule-list'],
  ops:['control-ai-ops-v1','ai-ops.internal','ai-ops-session:','state'],
  youtube:['control-youtube-v1','youtube.internal','youtube-session:','state']
 };
 const read=async name=>{const [id,host,prefix,action]=route[name];try{
  const r=await ns.get(ns.idFromName(id)).fetch('https://'+host+'/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,session:mac(env.SESSION_SECRET,prefix+current.id),...(name==='ops'?{owner:true}:{}),...(name==='mail'?{origin}:{})})});
  if(!r.ok)return [name,{state:'unavailable'}];const data=await r.json();if(!validRetainedSource(name,data))return [name,{state:'unavailable'}];return [name,{state:'ready',data}];
 }catch{return [name,{state:'unavailable'}]}};
 const sources=Object.fromEntries(await Promise.all((monitor?['social','schedule','ops']:sourceList[workspace]).map(read)));
 return json(buildTimeline(workspace,sources,Date.now(),monitor));
}
