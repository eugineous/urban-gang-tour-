import {continuation, conversationRequest} from './inbox-pages.mjs';

// Provider-visible historical inventory only. NOT a transcript mirror, unread-list substitute,
// or entitlement to contact stale conversations. Each account/run uses a separate encrypted cursor.
export const historyPrefix='history-state:',historyRowPrefix='history-row:',historyBudgetPrefix='history-budget:';
const DAY=86400000,PACE=10*60000,MAX_DAILY=104,MAX_ROWS=5000,MAX_THREADS=4,TTL=31*DAY,MAX_FAILURES=8;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.:+/=\-]{1,512}$/.test(x);
const owner=(a,x)=>[a.userId,a.scopedId].filter(Boolean).some(v=>String(v)===String(x));
const bind=a=>JSON.stringify([a.id,a.profile,a.provider||'instagram',a.username,String(a.userId),String(a.scopedId||'')]);
const counts=()=>({examined:0,currentInbound:0,oldInbound:0,ownLatest:0,attempted:0,unknown:0,unreadKnown:0,unreadConversations:0,unreadMessages:0});
const terminal=new Set(['provider-pages-complete','provider-continuation-unavailable','capacity-reached','manual-review']);
const reason='Provider-visible conversations only. Instagram may expose only the latest 20 message details; this inventory stores no raw transcript. Unread is separate from unanswered. Old inbound messages are review-only, not permission to send.';
const cleanStatus=(state)=>({state:state?.status||'not-started',coverage:'provider-visible-conversation-index',startedAt:state?.startedAt||null,checkedAt:state?.checkedAt||null,nextCheckAt:state?.nextAt||null,pages:state?.pages||0,counts:state?.counts||counts(),providerContinuation:state?.status==='provider-pages-complete'?'exhausted':state?.status==='provider-continuation-unavailable'?'unknown':'not-exhausted',reason:state?.reason||reason,limits:{dailyThreadLookups:MAX_DAILY,maxConversations:MAX_ROWS,threadsPerStep:MAX_THREADS}});
export async function classifyHistory(a,c,h,now){
 const {listMessages,eligible,recordedDm,mac,key}=h;
 const messages=await listMessages(a,c.id,1),m=messages?.[0];
 const unread=Number.isSafeInteger(c.unread)&&c.unread>=0&&c.unread<=100000?c.unread:null;
 const base={conversation:c.id,unread,at:Number.isFinite(m?.at)?m.at:null,latest:null,state:'unknown'};
 if(!m||!id(m.id)||!Number.isFinite(m.at)||m.at>now+60000||!Array.isArray(m.toIds)||m.toIds.length!==1)return base;
 const own=owner(a,m.fromId),inbound=!own&&owner(a,m.toIds[0]);
 if(!inbound&&!(own&&!owner(a,m.toIds[0])))return base;
 base.latest=mac(key,'history-message:'+a.id+':'+m.id);
 if(own)return {...base,state:'ownLatest'};
 const attempt=await recordedDm(a,m);
 if(attempt)return {...base,state:'attempted',attempt:['accepted','declined','pending','unknown'].includes(attempt.status)?attempt.status:'unknown'};
 if(now-m.at>=DAY)return {...base,state:'oldInbound'};
 return {...base,state:eligible(a,m)?'currentInbound':'unknown'};
}
function tally(c,r){c.examined++;c[r.state]++;if(r.unread!==null){c.unreadKnown++;c.unreadMessages+=r.unread;if(r.unread>0)c.unreadConversations++;}}
export async function historyAction(d,a,h){
 const {storage,get,put,mac,key,check,accountView,accountGraph,reference,openRef,alarm}=h,now=Date.now();
 check(d.allowedAccount===a.id&&d.allowedProfile===a.profile&&d.allowedProvider===(a.provider||'instagram')&&d.allowedUsername===a.username,'Exact historical account grant required.');
 const stateKey=historyPrefix+a.id,binding=bind(a);let state=await get(storage,stateKey);
 if(d.action==='history-status'){
  if(!state||state.binding!==binding)return {account:accountView(a),...cleanStatus(null),rows:[],next:null};
  const prefix=historyRowPrefix+a.id+':'+state.job+':';let after;
  if(d.cursor){const r=openRef(d.cursor);check(r.kind==='history-cursor'&&r.account===a.id&&r.job===state.job&&r.value.startsWith(prefix),'Historical cursor expired or changed.');after=r.value;}
  const entries=[...await storage.list({prefix,limit:21,...(after?{startAfter:after}:{})})];
  const rows=[];for(const [k] of entries.slice(0,20)){const r=await get(storage,k);if(!r)continue;rows.push({state:r.state,at:r.at,unread:r.unread,attempt:r.attempt||null,ref:reference({kind:'conversation',account:a.id,conversation:r.conversation})});}
  return {account:accountView(a),...cleanStatus(state),rows,next:entries.length>20?reference({kind:'history-cursor',account:a.id,job:state.job,value:entries[19][0]}):null};
 }
 check(d.action==='history-step'&&/^[a-f0-9-]{36}$/.test(d.job),'Invalid historical scan job.');
 const budget=historyBudgetPrefix+a.id+':'+new Date(now).toISOString().slice(0,10);
 const work=await storage.transaction(async tx=>{
  const current=await get(tx,'account:'+a.id);check(current&&bind(current)===binding&&current.expires>now,'Account permission changed.');
  let s=await get(tx,stateKey);
  // A retry of the same job is idempotent. A new job does not overwrite a previous inventory.
  if(s&&(s.binding!==binding||s.job!==d.job))return {blocked:true,state:s};
  if(!s)s={job:d.job,binding,status:'running',startedAt:now,nextAt:now,pages:0,counts:counts(),pending:[],after:null,seenCursors:[],failures:0};
  if(terminal.has(s.status)||s.nextAt>now)return {state:s};
  const n=await get(tx,budget)||0;if(n>=MAX_DAILY){s.nextAt=Date.parse(new Date(now+DAY).toISOString().slice(0,10)+'T00:05:00Z');await put(tx,stateKey,s,now+TTL);return {state:s};}
  const lease=mac(key,'history-lease:'+d.job+':'+now+':'+n);s.lease=lease;s.nextAt=now+PACE;s.status='running';
  const max=Math.min(MAX_THREADS,MAX_DAILY-n,MAX_ROWS-s.counts.examined);await put(tx,budget,n+max,now+2*DAY);await put(tx,stateKey,s,now+TTL);return {state:s,lease,max};
 });
 if(work.blocked)return {account:accountView(a),...cleanStatus({...work.state,status:'manual-review',reason:'An earlier historical inventory is retained. Start is idempotent; no overwrite.'}),rows:[]};
 if(!work.lease)return {account:accountView(a),...cleanStatus(work.state),rows:[]};
 state=work.state;const prefix=historyRowPrefix+a.id+':'+state.job+':';const scanned=[];let failure=null;
 // A page is first staged separately; a failed message lookup retains its cursor and queue.
 try{
  if(state.counts.examined>=MAX_ROWS){state.status='capacity-reached';state.reason='Historical index capacity reached; no completeness claim.';}
  else if(!state.pending.length){
   const {path,platform}=conversationRequest(a);
   const params={platform,limit:'12',fields:'id,updated_time',...(state.after?{after:state.after}:{})};
   const page=await accountGraph(a,path,params);
   if(!Array.isArray(page?.data)||page.data.length>12||page.data.some(c=>!id(c?.id)))throw Error('Invalid provider page');
   const {cursor:next,state:coverage}=continuation(page,a,path);
   const unique=new Map();for(const c of page.data){const unread=Number.isSafeInteger(c.unread_count)&&c.unread_count>=0&&c.unread_count<=100000?c.unread_count:null;if(!unique.has(c.id))unique.set(c.id,{id:c.id,unread});else if(unique.get(c.id).unread!==unread)unique.get(c.id).unread=null;}
   state.pending=[...unique.values()];
   state.pages++;
   // No following opaque URLs. Only provider cursor values are reused, never tokens or arbitrary URLs.
   if(coverage==='continuation-unavailable'||(next&&(next===state.after||state.seenCursors.includes(mac(key,next))))){state.endStatus='provider-continuation-unavailable';state.reason='Provider continuation was missing, repeated or empty. Coverage is incomplete.';}
   else if(next){state.after=next;state.seenCursors=[...state.seenCursors,mac(key,next)].slice(-100);state.emptyPages=state.pending.length?0:(state.emptyPages||0)+1;state.endStatus=state.emptyPages>=5?'provider-continuation-unavailable':null;if(state.endStatus)state.reason='Five consecutive empty provider pages had continuations; provider visibility remains incomplete.';}
   else{
    const endedAfterEmptyPages=!state.pending.length&&state.emptyPages>0;
    state.endStatus=endedAfterEmptyPages?'provider-continuation-unavailable':'provider-pages-complete';
    if(endedAfterEmptyPages)state.reason='Provider pages ended after empty continuations. Coverage remains incomplete.';
    state.after=null;
   }
  }
  for(let i=0;i<work.max&&state.pending.length&&!terminal.has(state.status);i++){
   const c=state.pending[0],k=prefix+mac(key,c.id);
   if(scanned.some(([seen])=>seen===k)||await get(storage,k)){state.pending.shift();continue;}
   let row;try{row=await classifyHistory(a,c,h,Date.now());}catch(e){failure=e;break;}
   scanned.push([k,row]);state.pending.shift();tally(state.counts,row);
  }
  if(!failure&&!state.pending.length&&state.endStatus){state.status=state.endStatus;state.nextAt=null;}
  else if(state.counts.examined>=MAX_ROWS){state.status='capacity-reached';state.nextAt=null;}
 }catch(e){failure=e;}
 if(failure){state.failures++;state.status=state.failures>=MAX_FAILURES?'manual-review':'provider-paused';state.reason='Provider history unavailable or throttled; continuation retained. No completeness claim.';state.nextAt=terminal.has(state.status)?null:Date.now()+Math.max(PACE,Number(failure.retryAfterMs)||0,Math.min(6*3600000,PACE*2**Math.min(state.failures,5)));}
 else{state.failures=0;if(!terminal.has(state.status)){state.status='running';state.nextAt=Date.now()+PACE;}}
 state.checkedAt=Date.now();delete state.lease;
 const final=await storage.transaction(async tx=>{const current=await get(tx,'account:'+a.id),saved=await get(tx,stateKey);check(current&&bind(current)===binding&&current.expires>Date.now()&&saved?.lease===work.lease&&saved.job===state.job,'Historical account or scan changed.');for(const [k,r] of scanned)await put(tx,k,r,state.startedAt+TTL);await put(tx,stateKey,state,state.startedAt+TTL);return state;});
 await alarm(state.startedAt+TTL);
 return {account:accountView(a),...cleanStatus(final),rows:[]};
}
