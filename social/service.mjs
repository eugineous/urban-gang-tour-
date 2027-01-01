import {readConversationPage} from './inbox-pages.mjs';
import {shoutActions,shoutService,shoutSources,shoutClassify,retainShoutout} from './shout-outs.mjs';
import {deskActions,conversationDesk} from './conversation-desk.mjs';
import {historyPrefix,historyRowPrefix,historyBudgetPrefix,historyAction} from './historical.mjs';
import {unansweredPrefix,unansweredBudgetPrefix,unansweredPausePrefix,signedInboundReceipt,retainUnanswered,unansweredQueue} from './unanswered-queue.mjs';
import {mac,seal,unseal} from '../control-approval.mjs';
import {randomUUID,randomBytes,timingSafeEqual} from 'node:crypto';

const day=86400000, origin='https://urbangangtour.co.ke', callback=origin+'/admin/social/callback/instagram';
const graph='https://graph.instagram.com/v27.0/', igBaseScopes=['instagram_business_basic','instagram_business_manage_messages'];
const scopes=[...igBaseScopes,'instagram_business_manage_comments','instagram_business_content_publish'];
const fbGraph='https://graph.facebook.com/v27.0/', fbCallback=origin+'/admin/social/callback/facebook';
const fbBaseScopes=['pages_show_list','pages_messaging','pages_manage_metadata','pages_read_engagement'];
const fbScopes=[...fbBaseScopes,'pages_read_user_content','pages_manage_engagement','pages_manage_posts'];
const providerOf=a=>a?.provider||'instagram';
// Old grants have no generation, preserving their existing encrypted proof.
const appConfigProof=a=>mac(a.secret,a.appId+':'+(a.configId||'')+(a.configGeneration?':'+a.configGeneration:''));
const label=p=>p==='facebook'?'Facebook':'Instagram';
const provider=p=>{check(p===undefined||['instagram','facebook'].includes(p),'Choose a supported provider.');return p||'instagram'};
const pageToken=t=>typeof t==='string'&&t.length>=8&&t.length<=4096;
const pageId=t=>{check(typeof t==='string'&&/^\d{1,40}$/.test(t),'Invalid Facebook Page identifier.');return t};
export const socialHeaders={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
export const json=(body,status=200)=>Response.json(body,{status,headers:socialHeaders});
export class SocialError extends Error{}
const check=(x,msg='Check this request and try again.')=>{if(!x)throw new SocialError(msg)};
// One shared pace/backoff remains across all accounts and publications. Reply and
// publication attempt budgets are separated; preserve the pre-upgrade combined
// counter as a conservative floor for the remainder of its UTC day. Every
// accepted/declined/unknown attempt reserves capacity before contacting Meta.
export async function reserveSocialAttempt(tx,get,put,accountId,kind,now=Date.now()){
 const date=new Date(now).toISOString().slice(0,10),expiry=now+2*day;
 const combined='budget:'+date,legacyKey='budget:v2:legacy:'+date,pace='budget:pace';
 const current=await get(tx,pace);
 check(!current||current.until<=now,'A social action is in progress or the provider asked us to wait.');
 const previous=await get(tx,combined)||0;
 let legacy=await get(tx,legacyKey);
 if(legacy===null||legacy===undefined){legacy=previous;await put(tx,legacyKey,legacy,expiry)}
 const reply=['message','comment','instagram-comment'].includes(kind);
 if(reply){
  const globalKey='budget:v2:replies:'+date,accountKey='budget:v2:reply-account:'+date+':'+accountId;
  const total=await get(tx,globalKey)||0,account=await get(tx,accountKey)||0;
  check(legacy+account<100,'Daily reply limit for this account reached. Resume tomorrow.');
  check(legacy+total<400,'Daily social reply limit reached. Resume tomorrow.');
  await put(tx,accountKey,account+1,expiry);await put(tx,globalKey,total+1,expiry);
 }else{
  const key='budget:v2:publications:'+date,count=await get(tx,key)||0;
  check(legacy+count<50,'Daily social publication limit reached. Resume tomorrow.');
  await put(tx,key,count+1,expiry);
 }
 await put(tx,combined,previous+1,expiry); // retain historical combined counter and safe rollback behaviour
 await put(tx,pace,{until:now+60000},now+day);
}

const id=value=>{check(typeof value==='string'&&/^[A-Za-z0-9_.:+/=\-]{1,512}$/.test(value),'Invalid provider identifier.');return value};
const plain=(x,n=350)=>String(x??'').slice(0,n);
const accountView=a=>({id:a.id,username:a.username,profile:a.profile,expires:a.expires,provider:providerOf(a),webhookSubscribedAt:a.webhookSubscribedAt||null,capabilities:a.capabilities||(providerOf(a)==='instagram'?{posts:true,comments:false,publish:false}:{posts:false,comments:false,publish:false})});
const profileOf=x=>Array.isArray(x.data)?x.data[0]:x;
async function request(url,options={},sending=false,timeoutMs=12000){
 const name=new URL(url).hostname==='graph.facebook.com'?'Facebook':'Instagram';
 let res;
 // Older Cloudflare Worker compatibility dates reject redirect:'error' before fetch.
 // Manual mode never forwards credentials and rejects every redirect explicitly.
 try{res=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.timeout(timeoutMs)})}
 catch(e){if(sending)throw Error('uncertain');throw new SocialError(name+(e?.name==='TimeoutError'||e?.name==='AbortError'?' request timed out.':' connection failed. Try again later.'))}
 if(res.status>=300&&res.status<400){if(sending)throw Error('uncertain');throw new SocialError(name+' returned an unexpected redirect. Credentials were not forwarded.');}
 if(!res.ok){
  if(sending&&(res.status>=500||res.status===408))throw Error('uncertain');
  let code;try{code=(await res.json())?.error?.code}catch{}
  const throttled=res.status===429||[4,17,32,613,80001,80002,80006].includes(code);
  const e=new SocialError(throttled?name+' rate limit reached. Pause and resume later.':res.status===401||res.status===403||[10,102,190,200].includes(code)?name+' permissions expired or were denied. Reconnect or check App Review.':name+' declined this request. Check account and permission settings.');
  if(Number.isSafeInteger(code)&&code>=0&&code<=999999)e.providerCode=code;
  if(throttled){const h=res.headers.get('Retry-After');e.retryAfterMs=Math.max(60000,Number.isFinite(+h)?+h*1000:Date.parse(h)-Date.now()||0)}
  throw e;
 }
 let data;
 try{data=await res.json()}catch{if(sending)throw Error('uncertain');throw new SocialError(name+' returned an invalid response.')}
 if(data?.error){if(sending)throw Error('uncertain');throw new SocialError(name+' reported an error. Check the connection.')}
 return data;
}
const getGraph=(token,path,params={},timeout)=>request(graph+path+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+token}},false,timeout);
const fbGet=(token,path,params={},proof,timeout)=>request(fbGraph+path+'?'+new URLSearchParams({...params,...(proof?{appsecret_proof:proof}:{})}),{headers:{Authorization:'Bearer '+token}},false,timeout);
const accountGraph=(a,path,params={},timeout)=>providerOf(a)==='facebook'?fbGet(a.token,path,params,a.proof,timeout):getGraph(a.token,path,params,timeout);
async function facebookAuthorization(config,code){
 // Meta's confidential-server OAuth flow uses state plus a code exchange with the app secret.
 let stage='code-exchange';try{
 const short=await request(fbGraph+'oauth/access_token?'+new URLSearchParams({client_id:config.appId,client_secret:config.secret,redirect_uri:fbCallback,code}));
 check(pageToken(short.access_token),'Facebook token exchange failed.');
 stage='long-token';const long=await request(fbGraph+'oauth/access_token?'+new URLSearchParams({client_id:config.appId,client_secret:config.secret,grant_type:'fb_exchange_token',fb_exchange_token:short.access_token}));
 check(pageToken(long.access_token),'Facebook long-lived token exchange failed.');
 const token=long.access_token, proof=mac(config.secret,token);
 stage='permissions';const granted=await fbGet(token,'me/permissions',{},proof);
 const permissions=(granted.data||[]).filter(x=>x.status==='granted').map(x=>x.permission);
 check(fbBaseScopes.every(p=>permissions.includes(p)),'Grant Facebook Page Messaging permissions.');
 stage='pages';const result=[];
 let storedBytes=0;let cursor;for(let i=0;i<5;i++){
  const batch=await fbGet(token,'me/accounts',{fields:'id,name,access_token,tasks',limit:'25',...(cursor?{after:cursor}:{})},proof);
  for(const p of batch.data||[]){
   if(typeof p.id!=='string'||!/^\d{1,40}$/.test(p.id)||!pageToken(p.access_token)||!Array.isArray(p.tasks)||!p.tasks.includes('MESSAGING')||!String(p.name||'').trim())continue;
   if(result.some(x=>x.page===p.id))continue;
   const candidate={page:p.id,name:plain(p.name,120),token:p.access_token,proof:mac(config.secret,p.access_token),tasks:p.tasks.filter(x=>['MESSAGING','MODERATE','CREATE_CONTENT'].includes(x)),permissions:permissions.filter(x=>fbScopes.includes(x))};
   storedBytes+=Buffer.byteLength(JSON.stringify(candidate));
   check(storedBytes<=50000&&result.length<50,'Too many Pages selected. Authorize only the intended Pages in Meta, then reconnect.');
   result.push(candidate);
  }
  if(!batch.paging?.next||typeof batch.paging?.cursors?.after!=='string')break;
  const next=batch.paging.cursors.after;check(next!==cursor&&next.length<=2000,'Facebook returned an invalid cursor.');cursor=next;
 }
 check(result.length,'No Facebook Pages with the Messaging task were returned. Select the Page and permissions in Meta first.');
 return result;
 }catch(e){const error=new SocialError('Facebook '+stage+' failed. '+(e instanceof SocialError?e.message:'Check the connection.'));error.connectionStage=stage;if(Number.isSafeInteger(e?.providerCode))error.providerCode=e.providerCode;throw error}
}
async function verifyFacebookPage(config,page){
 const identity=await fbGet(page.token,'me',{fields:'id,name'},page.proof);
 check(identity.id===page.page&&String(identity.name||'').trim(),'Facebook did not verify this Page identity.');
 const debug=await fbGet(config.appId+'|'+config.secret,'debug_token',{input_token:page.token},undefined);
 const d=debug.data;
 check(d?.is_valid===true&&String(d.app_id)===config.appId&&String(d.type).toUpperCase()==='PAGE'&&(!d.profile_id||String(d.profile_id)===page.page)&&Array.isArray(d.scopes)&&fbBaseScopes.filter(x=>x!=='pages_show_list').every(p=>d.scopes.includes(p)),'Facebook did not verify Page authority and message permissions.');
 const limits=[d.expires_at,d.data_access_expires_at].filter(t=>Number(t)>0).map(t=>Number(t)*1000);
 // No permanent-token assumption: renew locally every 60 days or on provider expiry.
 const expires=Math.min(Date.now()+60*86400000,...limits);
 check(expires>Date.now(),'Facebook Page access has expired. Connect again.');
 const allowed=p=>page.permissions?.includes(p)&&d.scopes.includes(p);
 const tasks=page.tasks||[],moderate=tasks.includes('MODERATE'),create=tasks.includes('CREATE_CONTENT');
 const capabilities={posts:(moderate||create)&&allowed('pages_read_user_content'),comments:moderate&&allowed('pages_read_user_content')&&allowed('pages_manage_engagement'),publish:create&&allowed('pages_manage_posts')};
 return {username:plain(identity.name,120),expires,capabilities};
}
const dateMs=value=>typeof value==='number'?(value<1e12?value*1000:value):typeof value==='string'&&/^\d+$/.test(value)?dateMs(Number(value)):Date.parse(value);
const owns=(a,providerId)=>[a.userId,a.scopedId].includes(String(providerId));
const parseMessage=(a,data)=>({id:id(String(data.id||'')),at:dateMs(data.created_time),fromId:id(String(data.from?.id||'')),toIds:(data.to?.data||[]).map(x=>id(String(x.id))),name:plain(data.from?.username||data.from?.name||label(providerOf(a))+' user',120),text:plain(data.message||'[No plain text available; open '+label(providerOf(a))+' for media.]',4000)});
async function messageDetails(a,msg){
 const data=await accountGraph(a,encodeURIComponent(id(msg)),{fields:'id,created_time,from,to,message'});
 return parseMessage(a,data);
}
async function listMessages(a,conversation,limit=10){
 if(providerOf(a)==='facebook'){
  const data=await accountGraph(a,encodeURIComponent(id(conversation))+'/messages',{fields:'id,created_time,from,to,message',limit:'25'});
  check(Array.isArray(data.data),'Facebook did not return conversation messages.');
  return data.data.map(m=>parseMessage(a,m)).sort((x,y)=>y.at-x.at).slice(0,limit);
 }
 const data=await accountGraph(a,encodeURIComponent(id(conversation)),{fields:'messages'});
 check(Array.isArray(data.messages?.data),'Instagram did not return conversation messages.');
 const messages=data.messages.data.filter(x=>x?.id&&Number.isFinite(dateMs(x.created_time))).sort((x,y)=>dateMs(y.created_time)-dateMs(x.created_time)).slice(0,limit);
 const out=[];
 for(const m of messages)out.push(await messageDetails(a,String(m.id)));
 return out;
}
const inbound=(a,m)=>m&&!owns(a,m.fromId)&&m.toIds.some(x=>owns(a,x));
const eligible=(a,m)=>inbound(a,m)&&m.toIds.length===1&&(providerOf(a)!=='facebook'||/^\d{1,40}$/.test(m.fromId))&&typeof m.text==='string'&&Boolean(m.text.trim())&&!m.text.startsWith('[No plain text available')&&Number.isFinite(m.at)&&m.at<=Date.now()+60000&&Date.now()-m.at<day;
const scheduleTerminal=new Set(['accepted','declined','unknown','cancelled','expired']);
const connectionBinding=(key,a)=>a.connectionId||mac(key,a.token);
const scheduleView=j=>({id:j.id,group:j.group,account:j.account,profile:j.profile,provider:j.provider,username:j.username,text:j.text,image:j.image||'',link:j.link||'',aiGenerated:j.aiGenerated,at:j.at,status:j.status,reason:j.reason||''});
async function imageFingerprint(url){
 // Only caller-validated canonical, public UGT static JPEG assets may be read.
 let res;try{res=await fetch(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(timeoutMs)})}catch{throw new SocialError('Could not verify approved image bytes.')}
 check(res.status===200&&res.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()==='image/jpeg'&&res.body,'Image must be an accessible public JPEG without redirects.');
 const reader=res.body.getReader(),chunks=[];let size=0;
 for(;;){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>8*1024*1024){await reader.cancel();throw new SocialError('Image exceeds 8 MB.')}chunks.push(x.value)}
 const bytes=Buffer.concat(chunks);check(bytes.length>=4&&bytes[0]===255&&bytes[1]===216,'Image is not a JPEG.');
 return Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
}
async function runScheduled(storage,env){
 const owner=String(env.CONTROL_ROOM_APPROVER||'').trim().toLowerCase();if(!owner||!env.SESSION_SECRET)return Infinity;
 const key=mac(env.SESSION_SECRET,'social-v1:'+owner),now=Date.now(),prefix='schedule:';
 const get=async(tx,name)=>{const row=await tx.get(name);return row?unseal(key,row.box):null};
 const put=(tx,name,j)=>tx.put(name,{until:j.at+31*day,box:seal(key,j)});
 let jobs=[];for(const [name,row] of await storage.list({prefix})){try{const j=unseal(key,row.box);if(row.until<=now&&scheduleTerminal.has(j.status)){await storage.delete(name);continue}jobs.push(j)}catch{/* corrupt jobs never execute */}}
 for(const j of jobs.filter(j=>j.status==='running'&&j.runAt<=now-120000)){
  await storage.transaction(async tx=>{const current=await get(tx,prefix+j.id);if(current?.status==='running'&&current.runAt===j.runAt)await put(tx,prefix+j.id,{...current,status:'unknown',reason:'Execution interrupted. Check the native account; no automatic retry.'})});
 }
 const due=jobs.filter(j=>['queued','prepared'].includes(j.status)&&j.nextAt<=now).sort((a,b)=>a.nextAt-b.nextAt)[0];
 if(due){
  const job=await storage.transaction(async tx=>{const current=await get(tx,prefix+due.id);if(!current||!['queued','prepared'].includes(current.status)||current.nextAt>Date.now())return null;if(Date.now()>current.at+15*60000){await put(tx,prefix+due.id,{...current,status:'expired',reason:'Scheduled window elapsed without publication.'});return null}
   const pace=await get(tx,'budget:pace');if(pace?.until>Date.now()){await put(tx,prefix+due.id,{...current,nextAt:Math.min(current.at+15*60000+1,pace.until)});return null}
   const claimed={...current,status:'running',previous:current.status,runAt:Date.now()};await put(tx,prefix+due.id,claimed);return claimed;
  });
  if(job){
   const watchdog=Date.now()+120000;await storage.setAlarm(watchdog);
   let status='declined',reason='Preflight or permission check failed; review in the native account.';
   try{
    const a=await get(storage,'account:'+job.account);
    check(a&&providerOf(a)===job.provider&&a.profile===job.profile&&a.username===job.username&&a.userId===job.userId&&connectionBinding(key,a)===job.binding&&a.capabilities?.publish,'Account changed. Create a new approval.');
    if(job.image)check(await imageFingerprint(job.image)===job.imageHash,'Image changed since approval.');
    const session='scheduled:'+job.id,kind=job.provider==='instagram'?'ig-photo-approval':job.image?'fb-photo-approval':'fb-post-approval';
    const ticket=seal(key,{kind,account:job.account,text:job.text,image:job.image||'',link:job.link||'',rightsConfirmed:job.rightsConfirmed,session,expires:Date.now()+15*60000});
    const res=await socialAction(storage,env,{action:job.provider+'-approve',session,ticket,confirm:true,publishPrepared:job.previous==='prepared'});
    status=res.status==='pending'?'unknown':res.status;
    if(!['accepted','declined','unknown','prepared'].includes(status))status='unknown';
    reason=status==='accepted'?'Provider accepted publication.':status==='prepared'?'Instagram photo prepared; waiting for readiness.':status==='unknown'?'Verify in native account; no automatic retry.':'Provider declined publication; review first.';
   }catch(e){status=e instanceof SocialError?'declined':'unknown';reason=status==='unknown'?'Result not confirmed; no automatic retry.':'Preflight or permission check failed; review in the native account.';}
   await storage.transaction(async tx=>{const current=await get(tx,prefix+job.id);if(current?.status==='running'&&current.runAt===job.runAt)await put(tx,prefix+job.id,{...current,status,reason,...(status==='prepared'?{nextAt:Date.now()+61000}:{})})});
  }
 }
 let next=Infinity;for(const [name,row] of await storage.list({prefix})){let j;try{j=unseal(key,row.box)}catch{continue}if(scheduleTerminal.has(j.status))next=Math.min(next,row.until);else if(j.status==='running')next=Math.min(next,j.runAt+120000);else next=Math.min(next,Math.max(Date.now()+2000,j.nextAt));}
 return next;
}
export async function socialAlarm(storage,env){
 let next=env?await runScheduled(storage,env):Infinity;
 for(const prefix of ['nonce:','review:','dispatch:','budget:','facebook-select:','webhook-inbox:',unansweredPrefix,unansweredBudgetPrefix,unansweredPausePrefix,'shout:scan-cursor:'])for(const [key,row] of await storage.list({prefix})){
  if(row.until<=Date.now())await storage.delete(key);else next=Math.min(next,row.until);
 }
 // Historical metadata expires in bounded chunks; never walk an unbounded index in an alarm.
 for(const prefix of [historyPrefix,historyBudgetPrefix,historyRowPrefix]){
  const rows=await storage.list({prefix,limit:100});
  let expired=0;for(const [k,r] of rows){if(r.until<=Date.now()){await storage.delete(k);expired++;}else next=Math.min(next,r.until);}
  if(rows.size===100&&expired)next=Math.min(next,Date.now()+60000);
 }
 if(Number.isFinite(next)){const scheduled=await storage.getAlarm();await storage.setAlarm(Math.min(next,scheduled||Infinity));}
}
const hookReply=(body,status=200)=>new Response(body,{status,headers:{...socialHeaders,'Content-Type':'text/plain; charset=utf-8'}});
const equalHex=(a,b)=>typeof a==='string'&&typeof b==='string'&&/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
export async function socialWebhook(storage,request,env){
 const url=new URL(request.url),p=url.pathname.split('/').at(-1),owner=String(env.CONTROL_ROOM_APPROVER||'').trim().toLowerCase();
 if(!['instagram','facebook'].includes(p)||!owner||!env.SESSION_SECRET)return hookReply('Unavailable',503);
 const key=mac(env.SESSION_SECRET,'social-v1:'+owner);
 const get=async(tx,name)=>{const row=await tx.get(name);return row&&(!row.until||row.until>Date.now())?unseal(key,row.box):null};
 const put=(tx,name,value,until=0)=>tx.put(name,{until,box:seal(key,value)});
 const hook=await get(storage,'webhook-config:'+p),app=await get(storage,p+'-app');
 const appProof=app?appConfigProof(app):null;
 if(!hook||!app||!equalHex(appProof,hook.appProof))return hookReply('Not configured',403);
 if(request.method==='GET'){
  const token=url.searchParams.get('hub.verify_token')||'',challenge=url.searchParams.get('hub.challenge')||'';
  if(url.searchParams.get('hub.mode')!=='subscribe'||token.length>128||!/^\d{1,100}$/.test(challenge)||!equalHex(mac(key,token),hook.tokenHash))return hookReply('Forbidden',403);
  const verified=await storage.transaction(async tx=>{const current=await get(tx,'webhook-config:'+p);if(current?.tokenHash!==hook.tokenHash)return false;if(!current.verifiedAt)await put(tx,'webhook-config:'+p,{...current,verifiedAt:Date.now()});return true});
  return verified?hookReply(challenge):hookReply('Forbidden',403);
 }
 if(request.method!=='POST')return hookReply('Method unavailable',405);
 if(!hook.verifiedAt)return hookReply('Not verified',403);
 const signature=/^sha256=([a-f0-9]{64})$/.exec(request.headers.get('X-Hub-Signature-256')||'');
 if(!signature||!request.headers.get('Content-Type')?.startsWith('application/json'))return hookReply('Forbidden',403);
 const raw=Buffer.from(await request.arrayBuffer());
 if(raw.length>131072)return hookReply('Too large',413);
 if(!equalHex(mac(p==='facebook'?app.secret:hook.signingSecret,raw),signature[1]))return hookReply('Forbidden',403);
 let data;try{data=JSON.parse(raw.toString('utf8'))}catch{return hookReply('Invalid JSON',400)}
 if(data.object!==(p==='facebook'?'page':'instagram')||!Array.isArray(data.entry))return hookReply('OK');
 const accounts=[...(await storage.list({prefix:'account:',limit:100})).values()].map(r=>unseal(key,r.box)).filter(a=>providerOf(a)===p&&a.expires>Date.now());
 const byAccount=new Map(),requests=new Map(),receipts=new Map(),stamp=Date.now(),shoutAllowed=new Set(shoutSources(accounts).filter(s=>s.account).map(s=>s.account.id));
 const own=(a,x)=>[a.userId,a.scopedId].filter(Boolean).includes(String(x));
 const record=(a,kind,eventId)=>{if(typeof eventId!=='string'||eventId.length>512||!eventId)return;const rows=byAccount.get(a.id)||[];if(rows.length>=100)return;rows.push({digest:mac(key,p+':'+a.id+':'+kind+':'+eventId),kind,at:stamp});byAccount.set(a.id,rows)};
 for(const entry of data.entry.slice(0,100)){const a=accounts.find(a=>own(a,entry?.id));if(!a)continue;
  for(const e of (Array.isArray(entry.messaging)?entry.messaging:[]).slice(0,100))if(e?.message?.mid&&!e.message.is_echo&&own(a,e.recipient?.id)&&typeof e.sender?.id==='string'&&!own(a,e.sender?.id)){
   record(a,'message',e.message.mid);
   const receipt=signedInboundReceipt(a,e,stamp);if(receipt){const list=receipts.get(a.id)||[];if(list.length<100)list.push(receipt);receipts.set(a.id,list);}
   if(shoutAllowed.has(a.id)&&typeof e.message.text==='string'&&Number.isFinite(e.timestamp)&&!e.message.attachments?.length){const list=requests.get(a.id)||[];if(list.length<100)list.push({id:e.message.mid,at:e.timestamp,name:e.sender?.name||e.sender?.username||null,text:e.message.text,toIds:[e.recipient.id]});requests.set(a.id,list);}
  }
  for(const c of (Array.isArray(entry.changes)?entry.changes:[]).slice(0,100)){const v=c?.value;if(!v||own(a,v.from?.id))continue;if((p==='instagram'&&c.field==='comments')||(p==='facebook'&&c.field==='feed'&&v.item==='comment'&&v.verb==='add')){
   const commentId=String(v.id||v.comment_id||'');record(a,'comment',commentId);
   const publicProof=p==='instagram'?v.hidden===false&&(!v.parent_id)&&typeof v.media?.id==='string'&&typeof v.from?.id==='string':v.is_private===false&&v.is_hidden===false&&typeof v.post_id==='string'&&v.post_id.startsWith(a.userId+'_')&&v.parent_id===v.post_id&&typeof v.from?.id==='string';
   const at=typeof v.created_time==='number'?(v.created_time<1e12?v.created_time*1000:v.created_time):Date.parse(v.timestamp||v.created_time||''),text=p==='instagram'?v.text:v.message;
   if(shoutAllowed.has(a.id)&&a.capabilities?.comments===true&&publicProof&&Number.isFinite(at)&&typeof text==='string'){const list=requests.get(a.id)||[];if(list.length<100)list.push({kind:'comment',id:commentId,at,name:v.from?.name||v.from?.username||v.username||null,text,toIds:[a.userId]});requests.set(a.id,list);}
  }}
 }
 await storage.transaction(async tx=>{
  const current=await get(tx,'webhook-config:'+p);if(current?.tokenHash!==hook.tokenHash)return;
  for(const [accountId,rows] of byAccount){const a=await get(tx,'account:'+accountId);if(!a||providerOf(a)!==p||a.expires<=stamp)continue;const original=accounts.find(x=>x.id===accountId);if(original?.profile===a.profile&&original?.userId===a.userId&&original?.username===a.username&&String(original?.scopedId||'')===String(a.scopedId||'')&&(receipts.get(accountId)||[]).length)await retainUnanswered(tx,{get,put,mac,key},a,receipts.get(accountId),stamp);if(original?.profile===a.profile&&original?.userId===a.userId&&original?.username===a.username&&shoutAllowed.has(a.id))for(const m of requests.get(accountId)||[])await retainShoutout(tx,{get,put,mac,key},a,m);const name='webhook-inbox:'+accountId,prior=(await get(tx,name)||[]).filter(r=>r.at>stamp-7*day),seen=new Set(prior.map(r=>r.digest)),fresh=rows.filter(r=>{if(seen.has(r.digest))return false;seen.add(r.digest);return true});if(fresh.length)await put(tx,name,[...fresh,...prior].slice(0,100),stamp+7*day);}
 });
 if(byAccount.size){const when=receipts.size?stamp+day:stamp+7*day,alarm=await storage.getAlarm();if(!alarm||alarm>when)await storage.setAlarm(when)}
 return hookReply('OK');
}
export async function socialAction(storage,env,d){
 const owner=String(env.CONTROL_ROOM_APPROVER||'').trim().toLowerCase();check(owner&&env.SESSION_SECRET&&typeof d.session==='string');
 const key=mac(env.SESSION_SECRET,'social-v1:'+owner);
 const put=(tx,name,value,until=0)=>tx.put(name,{until,box:seal(key,value)});
 const get=async(tx,name)=>{const row=await tx.get(name);return row&&(!row.until||row.until>Date.now())?unseal(key,row.box):null};
 const list=async prefix=>[...(await storage.list({prefix,limit:100})).values()].filter(x=>!x.until||x.until>Date.now()).map(x=>unseal(key,x.box));
 const alarm=async when=>{const old=await storage.getAlarm();if(!old||old>when)await storage.setAlarm(when)};
 const config=await get(storage,'instagram-app'),fbConfig=await get(storage,'facebook-app');
 const selectionKey='facebook-select:'+mac(key,d.session);
 const account=async (ref)=>{check(typeof ref==='string'&&/^[a-f0-9]{64}$/.test(ref),'Select an account.');if(d.allowedAccount!==undefined)check(ref===d.allowedAccount,'Account not authorized for this operator.');const a=await get(storage,'account:'+ref);check(a,'Account disconnected.');if(d.allowedAccount!==undefined)check(a.profile===d.allowedProfile&&providerOf(a)===d.allowedProvider&&(d.allowedUsername===undefined||a.username===d.allowedUsername),'Account permission changed.');return a};
 const access=async a=>{
  check(a.expires>Date.now(),label(providerOf(a))+' token expired. Connect the account again.');
  if(providerOf(a)==='facebook')return a;
  if(a.expires>Date.now()+7*day)return a;
  const fresh=await request('https://graph.instagram.com/refresh_access_token?'+new URLSearchParams({grant_type:'ig_refresh_token',access_token:a.token}));
  check(typeof fresh.access_token==='string'&&Number(fresh.expires_in)>0,'Instagram token refresh failed.');
  const updated={...a,token:fresh.access_token,expires:Date.now()+Number(fresh.expires_in)*1000};
  await storage.transaction(async tx=>{const current=await get(tx,'account:'+a.id);check(current?.token===a.token,'Account changed. Reload.');await put(tx,'account:'+a.id,updated)});
  return updated;
 };
 const reference=(value)=>seal(key,{...value,session:d.session,expires:Date.now()+15*60000});
 const fbAccount=async(ref,capability)=>{const a=await access(await account(ref));check(providerOf(a)==='facebook'&&a.capabilities?.[capability],'This Page needs the corresponding Facebook permission and task. Reconnect with the appropriate grant.');return a};
 const igAccount=async(ref,capability)=>{const a=await access(await account(ref));check(providerOf(a)==='instagram'&&(capability==='posts'||a.capabilities?.[capability]),'Instagram needs the corresponding permission. Reconnect your professional account and grant the requested scope.');return a};
 const igNumeric=x=>{check(typeof x==='string'&&/^\d{1,40}$/.test(x),'Select a valid Instagram media or comment.');return x};
 const ownedIgMedia=async(a,media)=>{
  const m=await accountGraph(a,encodeURIComponent(igNumeric(media)),{fields:'id,owner,caption,comments_count,is_comment_enabled,media_type,timestamp'});
  check(m.id===media&&owns(a,m.owner?.id),'Instagram did not verify this account as the media owner.');
  return m;
 };
 const getIgComments=async(a,media,cursor)=>accountGraph(a,encodeURIComponent(igNumeric(media))+'/comments',{fields:'id,from,username,text,timestamp,hidden,parent_id,media',limit:'25',...(cursor?{after:cursor}:{})});
 const igEligible=(a,c,media)=>c?.hidden===false&&!c.parent_id&&String(c.media?.id)===media&&typeof c.from?.id==='string'&&!owns(a,c.from.id)&&typeof (c.from?.username||c.username)==='string'&&Boolean(c.from?.username||c.username)&&String(c.from?.username||c.username).toLowerCase()!==a.username.toLowerCase()&&typeof c.text==='string'&&Boolean(c.text)&&typeof c.id==='string'&&/^\d{1,40}$/.test(c.id);
 const igFingerprint=c=>mac(key,JSON.stringify([c.id,c.from?.id,c.from?.username||c.username,c.text,c.timestamp,c.media?.id]));
 const igIdentity=async a=>{
  const user=profileOf(await accountGraph(a,'me',{fields:'user_id,id,username'}));
  check(owns(a,user?.user_id||user?.id)&&user.username===a.username,'Instagram identity changed. Reconnect and review.');
 };
 const approvedImage=x=>{
  check(typeof x==='string'&&x.length<=400,'Use a public UGT-hosted JPEG image URL.');
  check(/^https:\/\/urbangangtour\.co\.ke\/(?:assets|design-assets|events|mail-media)\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.jpe?g$/i.test(x),'Use a public https://urbangangtour.co.ke static JPEG asset URL (no query or fragment).');
  return x;
 };
 const igWrite=(a,path,body)=>request(graph+path,{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify(body)},true);
 const getPost=async(a,post)=>{
  check(typeof post==='string'&&post.startsWith(a.userId+'_')&&/^\d+_\d+$/.test(post),'Select a published post belonging to this Page.');
  const p=await accountGraph(a,encodeURIComponent(post),{fields:'id,from,created_time,message,is_published'});
  check(p.id===post&&String(p.from?.id)===a.userId&&p.is_published===true,'This post is no longer published by the selected Page.');
  return p;
 };
 const getComments=async(a,post,cursor)=>accountGraph(a,encodeURIComponent(post)+'/comments',{fields:'id,from,message,created_time,can_comment,is_private,is_hidden',filter:'toplevel',limit:'25',...(cursor?{after:cursor}:{})});
 const commentEligible=(a,c)=>c?.can_comment===true&&c?.is_private!==true&&c?.is_hidden!==true&&typeof c.from?.id==='string'&&c.from.id!==a.userId&&typeof c.message==='string'&&Boolean(c.message)&&typeof c.id==='string';
 const commentFingerprint=c=>mac(key,JSON.stringify([c.id,c.from?.id,c.message,c.created_time]));
 const claimWrite=async(a,slot,fingerprint,kind,commentAudit=null)=>{
  return storage.transaction(async tx=>{
   const prior=await get(tx,slot);if(prior){check(prior.fingerprint===fingerprint,'Another action is already recorded.');return {already:prior.status}}
   await reserveSocialAttempt(tx,get,put,a.id,kind);
   await put(tx,slot,{status:'pending',fingerprint,account:a.id,kind,at:Date.now(),...(commentAudit||{})},Date.now()+30*day);
   return {ok:true};
  });
 };
 const finishWrite=async(a,slot,perform)=>{
  await alarm(Date.now()+day);
  let status='accepted',cooldown=1500,providerReplyId;
  try{check((await account(a.id)).token===a.token,'Account connection changed.');providerReplyId=await perform()}
  catch(e){status=e instanceof SocialError?'declined':'unknown';if(e.retryAfterMs)cooldown=Math.max(cooldown,e.retryAfterMs)}
  await storage.transaction(async tx=>{const existing=await get(tx,slot);await put(tx,slot,{...existing,status,...(typeof providerReplyId==='string'?{providerReplyId}: {})},Date.now()+30*day);await put(tx,'budget:pace',{until:Date.now()+cooldown},Date.now()+Math.max(day,cooldown+1000))});
  return {status,...(typeof providerReplyId==='string'?{providerReplyId}:{})};
 };
 const recordedComment=async(a,comment)=>{
  const prefix=providerOf(a)==='facebook'?'comment:':'ig-comment:';
  if(typeof comment!=='string'||!comment||comment.length>512)return null;
  const row=await get(storage,'dispatch:'+mac(key,a.id+':'+prefix+comment));
  if(!row||row.account!==a.id||!['comment','instagram-comment'].includes(row.kind))return null;
  return {status:row.status,at:row.at,actor:row.actor==='Dot connector'?'Dot connector':row.actor==='Control Room'?'Control Room':'Not recorded',text:typeof row.replyText==='string'?row.replyText:null,...(typeof row.providerReplyId==='string'?{providerReplyId:row.providerReplyId}:{})};
 };
 const commentAudit=(a,r)=>({replyText:r.text,recipientName:plain(r.name,120),actor:d.allowedAccount===a.id?'Dot connector':'Control Room'});
 const openRef=value=>{check(typeof value==='string'&&value.length<=5000);let r;try{r=unseal(key,value)}catch{throw new SocialError('Review this item again.')}
  check(r.session===d.session&&r.expires>Date.now(),'Review this item again.');return r};
 const retainShoutouts=async(a,messages)=>{
  if(d.allowedAccount!==undefined)return;messages=messages.filter(m=>shoutClassify(m.text)!=='ignore');if(!messages.length)return;
  const permitted=shoutSources(await list('account:')).some(s=>s.account?.id===a.id);
  if(!permitted)return;
  await storage.transaction(async tx=>{const current=await get(tx,'account:'+a.id);if(!current||current.profile!==a.profile||current.username!==a.username||current.userId!==a.userId||current.expires<=Date.now())return;for(const m of messages)await retainShoutout(tx,{get,put,mac,key},current,m);});
 };
 const deskHandlers={account,access,accountGraph,reference,openRef,accountView,check,id,plain,owns,parseMessage,messageDetails,inbound,eligible,recordedDm:(a,m)=>get(storage,'dispatch:'+mac(key,a.id+':'+m.id)),retainShoutouts,mac,key,dateMs,list};
 if(shoutActions.includes(d.action))return shoutService(d,{storage,get,put,key,seal,unseal,mac,check,session:d.session,accounts:()=>list('account:'),accountView,randomUUID,alarm,scan:async(a,cursor,kind)=>{
  if(kind==='comment'){
   const provider=providerOf(a);let refs=cursor?.refs||[],next=cursor?.next||null;
   if(!refs.length){const page=await socialAction(storage,env,{action:provider+'-posts',id:a.id,session:d.session,...(next?{cursor:next}:{})});refs=page.rows.map(r=>r.ref);next=page.next;}
   if(!refs.length)return {loaded:0,cursor:next?{refs:[],next}:null};
   const comments=await socialAction(storage,env,{action:provider+'-comments',ref:refs[0],session:d.session});
   // Complete the bounded page before moving to another post; provider continuation
   // stays encrypted and owner bound.
   const rest=[...(comments.next?[comments.next]:[]),...refs.slice(1)];
   return {loaded:comments.rows.length,cursor:rest.length||next?{refs:rest,next}:null};
  }
  let refs=cursor?.refs||[],next=cursor?.next||null;
  if(!refs.length){const page=await conversationDesk({action:'desk-list',id:a.id,...(next?{cursor:next}:{})},deskHandlers);refs=page.rows.map(r=>r.ref);next=page.next;}
  if(!refs.length)return {loaded:0,cursor:next?{refs:[],next}:null};
  const thread=await conversationDesk({action:'desk-thread',ref:refs[0]},{...deskHandlers,list:async()=>[]});
  const rest=[...(thread.next?[thread.next]:[]),...refs.slice(1)];return {loaded:thread.messages.length,cursor:rest.length||next?{refs:rest,next}:null};
 }});
 if(deskActions.includes(d.action))return conversationDesk(d,deskHandlers);
 if(['history-step','history-status'].includes(d.action)){
  check(d.allowedAccount===d.id&&['facebook','instagram'].includes(d.allowedProvider)&&['personal','ugt'].includes(d.allowedProfile),'Exact historical account grant required.');
  const a=await account(d.id);check(a.expires>Date.now(),'Account authorization expired.');
  return historyAction(d,a,{storage,get,put,mac,key,check,accountView,accountGraph,listMessages,eligible,recordedDm:(a,m)=>get(storage,'dispatch:'+mac(key,a.id+':'+m.id)),reference,openRef,alarm});
 }
 if(d.action==='unanswered'){
  check(d.allowedAccount===d.id&&['facebook','instagram'].includes(d.allowedProvider)&&['personal','ugt'].includes(d.allowedProfile),'Choose the exact authorised operator reply account.');
  const a=await account(d.id);check(a.expires>Date.now(),'Account authorization expired.');
  return unansweredQueue(d,a,{storage,get,put,mac,key,check,accountView,accountGraph,listMessages,eligible,recordedDm:(a,m)=>get(storage,'dispatch:'+mac(key,a.id+':'+m.id)),reference,alarm});
 }
 if(d.action==='triage'){
  // Internal scheduler only: owner-selected grant must remain exact. Never send,
  // renew tokens, reveal provider IDs or copy incoming message bodies here.
  check(d.allowedAccount===d.id&&['facebook','instagram'].includes(d.allowedProvider)&&['personal','ugt'].includes(d.allowedProfile),'Select the authorized triage account.');
  const a=await account(d.id),fb=providerOf(a)==='facebook',now=Date.now();
  check(a.expires>now,'Account authorization expired.');
  const candidates=[],states={messages:'unavailable',comments:'not-authorized'};
  const recent=at=>Number.isFinite(at)&&at<=now+60000&&now-at<day;
  const candidate=(kind,source,at)=>({kind,key:mac(key,'triage:'+a.id+':'+kind+':'+source),at});
  try{
   const data=await accountGraph(a,fb?encodeURIComponent(a.userId)+'/conversations':'me/conversations',{platform:fb?'MESSENGER':'instagram',limit:'2'});
   check(Array.isArray(data.data),'Provider did not return conversations.');
   for(const c of data.data.slice(0,2)){
    if(!recent(dateMs(c.updated_time)))continue;
    const conversation=id(String(c.id||''));
    let latest;
    if(fb){
     const messages=await accountGraph(a,encodeURIComponent(conversation)+'/messages',{fields:'id,created_time,from,to,message',limit:'5'});
     check(Array.isArray(messages.data),'Provider did not return messages.');
     latest=messages.data.map(m=>parseMessage(a,m)).sort((x,y)=>y.at-x.at)[0];
    }else{
     const messages=await accountGraph(a,encodeURIComponent(conversation),{fields:'messages'});
     check(Array.isArray(messages.messages?.data),'Provider did not return messages.');
     const newest=messages.messages.data.filter(m=>m?.id&&Number.isFinite(dateMs(m.created_time))).sort((x,y)=>dateMs(y.created_time)-dateMs(x.created_time))[0];
     if(newest)latest=await messageDetails(a,String(newest.id));
    }
    if(eligible(a,latest)&&latest.text.trim()&&!latest.text.startsWith('[No plain text available')&&!await get(storage,'dispatch:'+mac(key,a.id+':'+latest.id)))candidates.push(candidate('message',latest.id,latest.at));
   }
   states.messages='checked-bounded';
  }catch{states.messages='unavailable';}
  if(a.capabilities?.posts&&a.capabilities?.comments){
   states.comments='unavailable';
   try{
    const posts=await accountGraph(a,fb?encodeURIComponent(a.userId)+'/published_posts':encodeURIComponent(igNumeric(a.userId))+'/media',{fields:fb?'id,from,created_time':'id,owner,timestamp',limit:'1'});
    check(Array.isArray(posts.data),'Provider did not return owned posts.');
    const p=posts.data[0];
    if(p){
     const post=fb?await getPost(a,p.id):await ownedIgMedia(a,igNumeric(p.id));
     if(fb||post.is_comment_enabled!==false){
      const comments=fb?await getComments(a,p.id,''):await getIgComments(a,p.id,'');
      check(Array.isArray(comments.data),'Provider did not return comments.');
      const qualifying=comments.data.filter(c=>(fb?commentEligible(a,c):igEligible(a,c,p.id))&&recent(dateMs(fb?c.created_time:c.timestamp))).slice(0,2);
      for(const c of qualifying){
       if(await recordedComment(a,c.id))continue;
       const replies=await accountGraph(a,encodeURIComponent(c.id)+(fb?'/comments':'/replies'),{fields:fb?'id,from':'id,from,username',limit:'50'});
       if(!Array.isArray(replies.data)||replies.paging?.next||replies.data.some(x=>!x.from?.id||owns(a,x.from.id)||!fb&&(!Boolean(x.from?.username||x.username)||String(x.from?.username||x.username).toLowerCase()===a.username.toLowerCase())))continue;
       candidates.push(candidate('comment',c.id,dateMs(fb?c.created_time:c.timestamp)));
      }
     }
    }
    states.comments='checked-bounded';
   }catch{states.comments='unavailable';}
  }
  return {account:accountView(a),states,candidates:candidates.filter(x=>states[x.kind==='message'?'messages':'comments']==='checked-bounded')};
 }
 if(d.action==='state'){
  const pending=await get(storage,selectionKey),accounts=await list('account:'),webhooks={},notifications=[];
  for(const p of ['instagram','facebook']){const cfg=await get(storage,'webhook-config:'+p);webhooks[p]={configured:!!cfg,verifiedAt:cfg?.verifiedAt||null};}
  for(const a of accounts)for(const r of await get(storage,'webhook-inbox:'+a.id)||[])if(r.at>Date.now()-7*day)notifications.push({account:a.id,provider:providerOf(a),kind:r.kind,at:r.at});
  return {webhooks,notifications:notifications.sort((a,b)=>b.at-a.at).slice(0,60),configured:!!config,facebookConfigured:!!fbConfig,facebookConfigId:fbConfig?.configId||'',facebookPending:pending&&fbConfig&&pending.configProof===appConfigProof(fbConfig)?{profile:pending.profile,pages:pending.pages.map(x=>({id:x.page,name:x.name}))}:null,accounts:(await list('account:')).map(accountView),recent:(await list('dispatch:')).map(x=>({status:x.status,at:x.at,account:x.account,kind:x.kind||'message',actor:x.actor==='Dot connector'?'Dot connector':x.actor==='Control Room'?'Control Room':null,recipient:typeof x.recipientName==='string'&&x.recipientName?plain(x.recipientName,120):null,text:typeof x.replyText==='string'?plain(x.replyText,1000):null,...(typeof x.providerReplyId==='string'?{providerReplyId:x.providerReplyId}:{})})).sort((a,b)=>b.at-a.at).slice(0,30)};
 }
 if(d.action==='configure'){
  const p=provider(d.provider);
  check(d.confirm===true&&typeof d.appId==='string'&&/^\d{5,40}$/.test(d.appId)&&typeof d.secret==='string'&&d.secret.length>=16&&d.secret.length<=512,'Enter your '+label(p)+' App ID and Secret and confirm.');
  check(!(await list('account:')).some(a=>providerOf(a)===p),'Disconnect all '+label(p)+' accounts before changing the app.');
  const configId=d.configId||'';
  check(p!=='facebook'||typeof configId==='string'&&(!configId||/^\d{5,40}$/.test(configId)),'Enter a valid Facebook configuration ID, or leave blank.');
  await storage.transaction(async tx=>{
   check(![...(await tx.list({prefix:'account:'})).values()].some(r=>providerOf(unseal(key,r.box))===p),'Disconnect accounts first.');
   await put(tx,p+'-app',{appId:d.appId,secret:d.secret,...(p==='facebook'?{configId}:{})});await tx.delete('webhook-config:'+p);
  });
  return {ok:true};
 }
 if(d.action==='update-facebook-config-id'){
  check(d.confirm===true&&typeof d.configId==='string'&&/^\d{5,40}$/.test(d.configId)&&typeof d.expectedConfigId==='string'&&(!d.expectedConfigId||/^\d{5,40}$/.test(d.expectedConfigId)),'Enter a valid Facebook configuration ID and confirm.');
  return storage.transaction(async tx=>{
   const current=await get(tx,'facebook-app');check(current,'Configure the Facebook app first.');
   check((current.configId||'')===d.expectedConfigId,'Facebook configuration changed. Reload before saving.');
   if(current.configId===d.configId)return {ok:true,configId:current.configId};
   const hook=await get(tx,'webhook-config:facebook'),oldProof=appConfigProof(current);
   // Do not silently bless a webhook that was already mismatched before this update.
   if(hook)check(equalHex(hook.appProof,oldProof),'Saved webhook does not match the current app. No changes were made.');
   const updated={...current,configId:d.configId,configGeneration:randomUUID()};
   await put(tx,'facebook-app',updated);
   // Same app, same signing secret and verify token: only rebind the local proof.
   if(hook)await put(tx,'webhook-config:facebook',{...hook,appProof:appConfigProof(updated)});
   return {ok:true,configId:updated.configId};
  });
 }
 if(d.action==='verify-facebook-app'){
  check(fbConfig,'Configure the Facebook app first.');
  const response=await fbGet(fbConfig.appId+'|'+fbConfig.secret,encodeURIComponent(fbConfig.appId),{fields:'id,name'});
  check(String(response.id)===fbConfig.appId,'The saved Facebook app identity did not match.');
  return {verified:true};
 }
 if(d.action==='webhook-configure'){
  const p=provider(d.provider),app=p==='facebook'?fbConfig:config;
  check(app&&d.confirm===true,'Configure app and confirm rotation.');
  check(p==='facebook'||d.useSavedMetaSecret===true&&fbConfig||typeof d.signingSecret==='string'&&d.signingSecret.length>=16&&d.signingSecret.length<=512,'Enter the Meta App Secret from Basic app settings.');
  const signingSecret=d.useSavedMetaSecret===true?fbConfig?.secret:d.signingSecret;
  const token=randomBytes(24).toString('hex'),appProof=appConfigProof(app);
  await storage.transaction(async tx=>{const current=await get(tx,p+'-app');check(current&&appConfigProof(current)===appProof,'App configuration changed.');await put(tx,'webhook-config:'+p,{tokenHash:mac(key,token),appProof,verifiedAt:null,...(p==='instagram'?{signingSecret}:{})});});
  return {token};
 }
 if(d.action==='webhook-subscribe'){
  const a=await access(await account(d.id)),p=providerOf(a),hook=await get(storage,'webhook-config:'+p);
  check(d.confirm===true&&hook?.verifiedAt,'Verify callback in Meta before subscribing.');
  const fields=['messages',...(a.capabilities?.comments?[p==='facebook'?'feed':'comments']:[])].join(',');
  const apiRoot=p==='facebook'?fbGraph:graph;
  const query=new URLSearchParams({subscribed_fields:fields,...(p==='facebook'?{appsecret_proof:a.proof}:{})});
  const res=await request(apiRoot+encodeURIComponent(a.userId)+'/subscribed_apps?'+query,{method:'POST',headers:{Authorization:'Bearer '+a.token}});
  check(res.success===true,'Meta did not confirm subscription.');
  await storage.transaction(async tx=>{const old=await get(tx,'account:'+a.id),cfg=await get(tx,'webhook-config:'+p);check(old?.token===a.token&&cfg?.tokenHash===hook.tokenHash,'Connection changed. Verify subscription in Meta.');await put(tx,'account:'+a.id,{...old,webhookSubscribedAt:Date.now()})});
  return {ok:true};
 }
 if(d.action==='connect'){
  const p=provider(d.provider),c=p==='facebook'?fbConfig:config;
  check(c,'Configure the '+label(p)+' app first.');check(['personal','ugt'].includes(d.profile),'Choose the correct profile.');
  const state=randomUUID();
  if(p==='facebook')await storage.delete(selectionKey);
  await put(storage,'nonce:'+state,{session:d.session,profile:d.profile,appId:c.appId,provider:p,configProof:appConfigProof(c)},Date.now()+600000);await alarm(Date.now()+601000);
  if(p==='facebook')return {url:'https://www.facebook.com/v27.0/dialog/oauth?'+new URLSearchParams({client_id:c.appId,redirect_uri:fbCallback,response_type:'code',display:'page',state,...(c.configId?{config_id:c.configId,override_default_response_type:'true'}:{scope:fbScopes.join(',')})})};
  return {url:'https://www.instagram.com/oauth/authorize?'+new URLSearchParams({client_id:config.appId,redirect_uri:callback,response_type:'code',scope:scopes.join(','),state,enable_fb_login:'false',force_reauth:'true'})};
 }
 if(d.action==='callback'){
  const p=provider(d.provider),c=p==='facebook'?fbConfig:config;
  check(c&&typeof d.state==='string'&&/^[a-f0-9-]{36}$/.test(d.state)&&typeof d.code==='string'&&d.code.length>=8&&d.code.length<=4096,'Authorization expired. Connect again.');
  const configProof=appConfigProof(c);
  const nonce=await storage.transaction(async tx=>{const n=await get(tx,'nonce:'+d.state),current=await get(tx,p+'-app');check(current&&appConfigProof(current)===configProof&&n&&n.session===d.session&&n.appId===c.appId&&providerOf(n)===p&&(!n.configProof&&p==='instagram'||n.configProof===configProof),'Authorization expired. Connect again.');await tx.delete('nonce:'+d.state);return n});
  if(p==='facebook'){
   const pages=await facebookAuthorization(c,d.code);
   await storage.transaction(async tx=>{const current=await get(tx,'facebook-app');check(current&&appConfigProof(current)===configProof,'Facebook configuration changed. Connect again.');await put(tx,selectionKey,{profile:nonce.profile,pages,configProof},Date.now()+600000)});
   await alarm(Date.now()+601000);
   return {ok:true,pending:true};
  }
  const form=new FormData();for(const [name,val] of Object.entries({client_id:config.appId,client_secret:config.secret,grant_type:'authorization_code',redirect_uri:callback,code:d.code}))form.set(name,val);
  const short=profileOf(await request('https://api.instagram.com/oauth/access_token',{method:'POST',body:form}));
  const granted=Array.isArray(short?.permissions)?short.permissions:String(short?.permissions||'').split(/[,\s]+/);
  check(igBaseScopes.every(s=>granted.includes(s))&&typeof short.access_token==='string','Approve Instagram basic and message access for this professional account.');
  const long=await request('https://graph.instagram.com/access_token?'+new URLSearchParams({grant_type:'ig_exchange_token',client_secret:config.secret,access_token:short.access_token}));
  check(typeof long.access_token==='string'&&Number(long.expires_in)>0,'Instagram token exchange failed.');
  const user=profileOf(await getGraph(long.access_token,'me',{fields:'user_id,username,account_type,id'}));
  const userId=id(String(user?.user_id||short.user_id||'')),scopedId=id(String(user?.id||short.user_id||userId)),username=plain(user?.username,120);
  check(username&&/^[a-zA-Z0-9_.]+$/.test(username),'Instagram did not confirm the account identity.');
  check(['BUSINESS','MEDIA_CREATOR','CREATOR'].includes(String(user.account_type||'').toUpperCase()),'Only Instagram Business or Creator accounts are supported.');
  const ref=mac(key,'instagram:'+userId);
  const capabilities={posts:true,comments:granted.includes('instagram_business_manage_comments'),publish:granted.includes('instagram_business_content_publish')};
  await storage.transaction(async tx=>{const current=await get(tx,'instagram-app');check(current&&mac(current.secret,current.appId+':')===configProof,'Instagram configuration changed. Connect again.');const existing=await get(tx,'account:'+ref);check(!existing||existing.profile===nonce.profile,'This account belongs to the other profile. Disconnect it there before switching.');await put(tx,'account:'+ref,{id:ref,userId,scopedId,username,profile:nonce.profile,token:long.access_token,connectionId:randomUUID(),expires:Date.now()+Number(long.expires_in)*1000,capabilities})});
  if((await get(storage,'webhook-config:instagram'))?.verifiedAt)try{await socialAction(storage,env,{action:'webhook-subscribe',id:ref,session:d.session,confirm:true})}catch{}
  return {ok:true};
 }
 if(d.action==='select-facebook'){
  check(d.confirm===true&&fbConfig,'Confirm the Facebook Page selection.');
  const selected=pageId(d.page),pending=await get(storage,selectionKey);
  const proof=appConfigProof(fbConfig);
  check(pending&&pending.configProof===proof&&pending.profile===d.profile,'Page selection expired. Connect Facebook again.');
  const page=pending.pages.find(x=>x.page===selected);check(page,'Select an authorized Facebook Page.');
  const identity=await verifyFacebookPage(fbConfig,page),ref=mac(key,'facebook:'+selected);
  await storage.transaction(async tx=>{
   const pendingNow=await get(tx,selectionKey),current=await get(tx,'facebook-app');
   check(pendingNow&&pendingNow.configProof===proof&&pendingNow.profile===pending.profile&&pendingNow.pages.some(x=>x.page===selected&&x.token===page.token)&&current&&appConfigProof(current)===proof,'Page selection changed. Connect again.');
   const existing=await get(tx,'account:'+ref);
   check(!existing||existing.profile===pending.profile,'This Page belongs to the other profile. Disconnect it there before switching.');
   await put(tx,'account:'+ref,{id:ref,provider:'facebook',userId:selected,scopedId:selected,username:identity.username,profile:pending.profile,token:page.token,connectionId:randomUUID(),proof:page.proof,expires:identity.expires,capabilities:identity.capabilities});
   await tx.delete(selectionKey);
  });
  if((await get(storage,'webhook-config:facebook'))?.verifiedAt)try{await socialAction(storage,env,{action:'webhook-subscribe',id:ref,session:d.session,confirm:true})}catch{}
  return {ok:true};
 }
 if(d.action==='disconnect'){
  const a=await account(d.id);check(d.confirm===true,'Confirm removal.');await storage.transaction(async tx=>{await tx.delete('account:'+a.id);await tx.delete('webhook-inbox:'+a.id);await tx.delete(unansweredPrefix+a.id);await tx.delete(historyPrefix+a.id)});return {ok:true};
 }
 if(d.action==='schedule-review'){
  check(Array.isArray(d.targets)&&d.targets.length>=1&&d.targets.length<=8,'Choose one to eight connected accounts.');
  const group=randomUUID(),seen=new Set(),jobs=[];
  for(const t of d.targets){
   let a=await account(t.id);const p=providerOf(a),at=Number(t.at);
   check(a.capabilities?.publish&&a.expires>Date.now()&&['facebook','instagram'].includes(p),'Reconnect an account with publication permission.');
   // Backfill a stable connection generation on legacy grants; token refresh preserves it, reauthorization rotates it.
   if(!a.connectionId)a=await storage.transaction(async tx=>{const current=await get(tx,'account:'+a.id);check(current&&current.token===a.token,'Connection changed. Review again.');if(current.connectionId)return current;const updated={...current,connectionId:randomUUID()};await put(tx,'account:'+a.id,updated);return updated;});
   check(!seen.has(a.id),'Choose each account once per draft.');seen.add(a.id);
   check(Number.isSafeInteger(at)&&at>=Date.now()+60000&&at<=Date.now()+30*day,'Schedule between one minute and 30 days from now.');
   check(typeof t.text==='string'&&t.text.trim()&&Buffer.byteLength(t.text.trim())<=1500,'Enter a caption within the size limit.');
   const text=t.text.trim();check(typeof t.aiGenerated==='boolean','Declare whether this content is AI-generated or materially AI-edited.');
   check(!t.aiGenerated||/\bAI[- ](?:generated|edited|assisted)\b/i.test(text),'Include a clear AI-generated/edited/assisted disclosure in this caption.');
   let image='',imageHash='',link='';
   if(t.image){check(t.rightsConfirmed===true,'Confirm image rights and applicable consent, including guardians for minors.');image=approvedImage(t.image);imageHash=await imageFingerprint(image);}
   check(p!=='instagram'||image,'Instagram requires an approved JPEG.');
   check(!(t.link&&image)&&!(t.link&&p==='instagram'),'Choose an image or a Facebook link.');
   if(t.link){const review=await socialAction(storage,env,{action:'facebook-review',kind:'post',id:a.id,text,link:t.link,session:d.session});link=review.link;}
   const j={group,account:a.id,profile:a.profile,provider:p,username:a.username,userId:a.userId,binding:connectionBinding(key,a),at,nextAt:at,text,image,imageHash,link,rightsConfirmed:t.rightsConfirmed===true,aiGenerated:t.aiGenerated,status:'queued'};
   j.id=mac(key,JSON.stringify([a.id,text,image,link]));jobs.push({...scheduleView(j),ticket:reference({kind:'schedule-approval',job:j})});
  }
  return {group,jobs};
 }
 if(d.action==='schedule-approve'){
  check(d.confirm===true,'Review and explicitly approve this exact scheduled publication.');
  const r=openRef(d.ticket),j=r.job;check(r.kind==='schedule-approval'&&j?.at>=Date.now()+30000&&j.at<=Date.now()+30*day,'Schedule expired. Review again.');
  await account(j.account); // enforce any internal operator/account scope before claiming the ticket
  const name='schedule:'+j.id;
  const result=await storage.transaction(async tx=>{
   const a=await get(tx,'account:'+j.account);check(a&&connectionBinding(key,a)===j.binding&&a.capabilities?.publish&&a.profile===j.profile,'Connection changed. Review again.');
   const old=await get(tx,name);if(old){check(old.at===j.at&&old.text===j.text&&old.image===j.image&&old.link===j.link&&old.imageHash===j.imageHash&&old.aiGenerated===j.aiGenerated,'Identical publication already recorded. Check the queue first.');return old;}
   const all=await tx.list({prefix:'schedule:',limit:101});check(all.size<100,'Scheduling queue is full; wait for older records to expire.');
   await put(tx,name,j,j.at+31*day);return j;
  });
  if(!scheduleTerminal.has(result.status))await alarm(result.nextAt);return scheduleView(result);
 }
 if(d.action==='schedule-list')return {jobs:(await list('schedule:')).map(scheduleView).sort((a,b)=>a.at-b.at)};
 if(d.action==='schedule-cancel'){
  check(d.confirm===true&&typeof d.id==='string'&&/^[a-f0-9]{64}$/.test(d.id),'Confirm cancellation.');
  const name='schedule:'+d.id;
  return storage.transaction(async tx=>{const j=await get(tx,name);check(j&&['queued','prepared'].includes(j.status),'Only queued or prepared items may be cancelled.');const cancelled={...j,status:'cancelled',reason:'Cancelled before public publication.'};await put(tx,name,cancelled,j.at+31*day);return scheduleView(cancelled)});
 }
 if(d.action==='instagram-posts'){
  const a=await igAccount(d.id,'posts');let cursor;
  if(d.cursor){const r=openRef(d.cursor);check(r.kind==='ig-post-cursor'&&r.account===a.id);cursor=plain(r.value,2000)}
  const result=await accountGraph(a,encodeURIComponent(igNumeric(a.userId))+'/media',{fields:'id,owner,caption,timestamp,media_type',limit:'15',...(cursor?{after:cursor}:{})});
  check(Array.isArray(result.data),'Instagram did not return media.');
  return {account:accountView(a),rows:result.data.filter(p=>typeof p.id==='string'&&/^\d{1,40}$/.test(p.id)&&owns(a,p.owner?.id)).slice(0,15).map(p=>({text:plain(p.caption||'['+plain(p.media_type||'Media',40)+']',2000),at:plain(p.timestamp,100),ref:reference({kind:'ig-post',account:a.id,media:p.id})})),next:result.paging?.next&&result.paging?.cursors?.after?reference({kind:'ig-post-cursor',account:a.id,value:plain(result.paging.cursors.after,2000)}):null};
 }
 if(d.action==='instagram-comments'){
  const r=openRef(d.ref);check(['ig-post','ig-comment-cursor'].includes(r.kind));const a=await igAccount(r.account,'comments');
  const media=await ownedIgMedia(a,r.media),cursor=r.kind==='ig-comment-cursor'?plain(r.value,2000):'';
  const data=await getIgComments(a,r.media,cursor);
  check(Array.isArray(data.data),'Instagram did not return comments.');
  await retainShoutouts(a,data.data.slice(0,25).filter(c=>igEligible(a,c,r.media)).map(c=>({kind:'comment',id:c.id,at:dateMs(c.timestamp),name:c.from?.username||c.username,text:c.text,toIds:[a.userId]})));
  return {account:accountView(a),post:plain(media.caption||'[Instagram media]',2000),rows:await Promise.all(data.data.slice(0,25).map(async c=>{const attempt=await recordedComment(a,c.id);return {attempt,text:plain(c.text||'[No plain text]',4000),name:plain(c.from?.username||c.username||'Instagram user',120),at:plain(c.timestamp,100),ref:!attempt&&media.is_comment_enabled!==false&&igEligible(a,c,r.media)?reference({kind:'ig-comment',account:a.id,media:r.media,comment:igNumeric(c.id),fingerprint:igFingerprint(c),cursor,name:plain(c.from?.username||c.username,120)}):null}})),next:data.paging?.next&&data.paging?.cursors?.after?reference({kind:'ig-comment-cursor',account:a.id,media:r.media,value:plain(data.paging.cursors.after,2000)}):null};
 }
 if(d.action==='instagram-review'){
  check(['comment','photo'].includes(d.kind),'Choose the Instagram action to review.');
  check(typeof d.text==='string'&&d.text.trim()&&Buffer.byteLength(d.text.trim())<=(d.kind==='comment'?1000:1500),'Enter plain text within the size limit.');
  const text=d.text.trim();
  if(d.kind==='comment'){
   const r=openRef(d.ref);check(r.kind==='ig-comment');const a=await igAccount(r.account,'comments');
   return {from:a.username,to:r.name,text,ticket:reference({...r,kind:'ig-comment-approval',text})};
  }
  const a=await igAccount(d.id,'publish');
  check(d.rightsConfirmed===true,'Confirm that the public image is owned or licensed and all people pictured have granted publication permission (including appropriate guardian consent for minors).');
  const image=approvedImage(d.image);
  return {from:a.username,to:'Public Instagram feed',text,image,ticket:reference({kind:'ig-photo-approval',account:a.id,text,image,rightsConfirmed:true})};
 }
 if(d.action==='instagram-approve'){
  check(d.confirm===true,'Review and confirm the exact public action.');
  const r=openRef(d.ticket),comment=r.kind==='ig-comment-approval';
  check(comment||r.kind==='ig-photo-approval','Review the public action again.');
  const a=await igAccount(r.account,comment?'comments':'publish');
  const fingerprint=mac(key,JSON.stringify([r.text,r.image||'']));
  const slot='dispatch:'+mac(key,a.id+':'+(comment?'ig-comment:'+r.comment:'ig-photo:'+fingerprint));
  const existing=await get(storage,slot);
  if(existing){
   check(existing.fingerprint===fingerprint,'This public action already has a recorded attempt. Check Instagram.');
   if(comment||existing.status!=='prepared'||d.publishPrepared!==true)return {status:existing.status,...(typeof existing.providerReplyId==='string'?{providerReplyId:existing.providerReplyId}:{})};
   check(existing.tokenProof===mac(key,a.token)&&existing.container&&existing.created>Date.now()-day,'Prepared image expired or credential changed. Verify in Instagram.');
   await igIdentity(a);
   const allow=await storage.transaction(async tx=>{
    const row=await get(tx,slot);if(row?.status!=='prepared')return false;
    check(!row.lastCheck||Date.now()-row.lastCheck>=60000,'Instagram is processing the photo. Wait one minute before checking again.');
    await put(tx,slot,{...row,lastCheck:Date.now()},Date.now()+30*day);return true;
   });
   if(!allow)return {status:(await get(storage,slot))?.status||'unknown'};
   const status=await accountGraph(a,encodeURIComponent(igNumeric(existing.container)),{fields:'status_code'});
   if(status.status_code==='IN_PROGRESS')return {status:'prepared'};
   if(status.status_code!=='FINISHED'){
    const final=['ERROR','EXPIRED'].includes(status.status_code)?'declined':'unknown';
    await storage.transaction(async tx=>{const row=await get(tx,slot);if(row?.status==='prepared')await put(tx,slot,{...row,status:final},Date.now()+30*day)});
    return {status:final};
   }
   const claimed=await storage.transaction(async tx=>{
    const row=await get(tx,slot);if(row?.status!=='prepared'||row.container!==existing.container)return false;
    const pace=await get(tx,'budget:pace');check(!pace||pace.until<=Date.now(),'A social action is in progress or the provider asked us to wait.');
    await put(tx,'budget:pace',{until:Date.now()+60000},Date.now()+day);
    await put(tx,slot,{...row,status:'pending'},Date.now()+30*day);return true;
   });
   if(!claimed)return {status:(await get(storage,slot))?.status||'unknown'};
   return finishWrite(a,slot,async()=>{const result=await igWrite(a,encodeURIComponent(igNumeric(a.userId))+'/media_publish',{creation_id:existing.container});if(typeof result.id!=='string'||!result.id)throw Error('uncertain');return result.id});
  }
  if(comment){
   const media=await ownedIgMedia(a,r.media);
   check(media.is_comment_enabled!==false,'Comments are closed on this media.');
   const data=await getIgComments(a,r.media,r.cursor),c=data.data?.find(c=>c.id===r.comment);
   check(igEligible(a,c,r.media)&&igFingerprint(c)===r.fingerprint,'The Instagram comment changed, disappeared, or cannot receive a public reply.');
   const replies=await accountGraph(a,encodeURIComponent(igNumeric(r.comment))+'/replies',{fields:'id,from,username',limit:'50'});
   check(Array.isArray(replies.data)&&!replies.paging?.next&&replies.data.every(x=>x.from?.id&&!owns(a,x.from.id)&&Boolean(x.from?.username||x.username)&&String(x.from?.username||x.username).toLowerCase()!==a.username.toLowerCase()),'This comment may already have an account reply. Check Instagram directly.');
   const claim=await claimWrite(a,slot,fingerprint,'instagram-comment',commentAudit(a,r));if(claim.already)return {status:claim.already};
   return finishWrite(a,slot,async()=>{const result=await igWrite(a,encodeURIComponent(igNumeric(r.comment))+'/replies',{message:r.text});if(typeof result.id!=='string'||!result.id)throw Error('uncertain');return result.id});
  }
  check(r.rightsConfirmed===true,'Image rights confirmation required.');approvedImage(r.image);await igIdentity(a);
  const claim=await claimWrite(a,slot,fingerprint,'instagram-photo');if(claim.already)return {status:claim.already};
  await alarm(Date.now()+day);
  let status='prepared',cooldown=1500,container;
  try{
   check((await account(a.id)).token===a.token,'Account connection changed.');
   const result=await igWrite(a,encodeURIComponent(igNumeric(a.userId))+'/media',{image_url:r.image,caption:r.text});
   if(typeof result.id!=='string'||!/^\d{1,40}$/.test(result.id))throw Error('uncertain');container=result.id;
  }catch(e){status=e instanceof SocialError?'declined':'unknown';if(e.retryAfterMs)cooldown=Math.max(cooldown,e.retryAfterMs)}
  await storage.transaction(async tx=>{const row=await get(tx,slot);await put(tx,slot,{...row,status,...(container?{container,created:Date.now(),tokenProof:mac(key,a.token)}:{})},Date.now()+30*day);await put(tx,'budget:pace',{until:Date.now()+cooldown},Date.now()+Math.max(day,cooldown+1000))});
  return {status};
 }
 if(d.action==='facebook-posts'){
  const a=await fbAccount(d.id,'posts');let cursor;
  if(d.cursor){const r=openRef(d.cursor);check(r.kind==='fb-post-cursor'&&r.account===a.id);cursor=plain(r.value,2000)}
  const result=await accountGraph(a,encodeURIComponent(a.userId)+'/published_posts',{fields:'id,from,message,created_time',limit:'15',...(cursor?{after:cursor}:{})});
  check(Array.isArray(result.data),'Facebook did not return posts.');
  return {account:accountView(a),rows:result.data.filter(p=>typeof p.id==='string'&&p.id.startsWith(a.userId+'_')&&/^\d+_\d+$/.test(p.id)&&String(p.from?.id)===a.userId).slice(0,15).map(p=>({text:plain(p.message||'[Media or link post]',2000),at:plain(p.created_time,100),ref:reference({kind:'fb-post',account:a.id,post:p.id})})),next:result.paging?.next&&result.paging?.cursors?.after?reference({kind:'fb-post-cursor',account:a.id,value:plain(result.paging.cursors.after,2000)}):null};
 }
 if(d.action==='facebook-comments'){
  const r=openRef(d.ref);check(['fb-post','fb-comment-cursor'].includes(r.kind));const a=await fbAccount(r.account,'comments');
  const post=await getPost(a,r.post),cursor=r.kind==='fb-comment-cursor'?plain(r.value,2000):'';
  const data=await getComments(a,r.post,cursor);
  check(Array.isArray(data.data),'Facebook did not return comments.');
  await retainShoutouts(a,data.data.slice(0,25).filter(c=>commentEligible(a,c)&&c.is_private===false&&c.is_hidden===false&&!owns(a,c.from?.id)).map(c=>({kind:'comment',id:c.id,at:dateMs(c.created_time),name:c.from?.name,text:c.message,toIds:[a.userId]})));
  return {account:accountView(a),post:plain(post.message||'[Media or link post]',2000),rows:await Promise.all(data.data.slice(0,25).map(async c=>{const attempt=await recordedComment(a,c.id);return {attempt,text:plain(c.message||'[No plain text]',4000),name:plain(c.from?.name||'Facebook user',120),at:plain(c.created_time,100),ref:!attempt&&commentEligible(a,c)?reference({kind:'fb-comment',account:a.id,post:r.post,comment:id(c.id),fingerprint:commentFingerprint(c),cursor,name:plain(c.from?.name||'Facebook user',120)}):null}})),next:data.paging?.next&&data.paging?.cursors?.after?reference({kind:'fb-comment-cursor',account:a.id,post:r.post,value:plain(data.paging.cursors.after,2000)}):null};
 }
 if(d.action==='facebook-review'){
  check(['comment','post'].includes(d.kind),'Choose the action to review.');
  check(typeof d.text==='string'&&d.text.trim()&&Buffer.byteLength(d.text.trim())<=(d.kind==='comment'?1000:1500),'Enter plain text within the size limit.');
  const text=d.text.trim();
  if(d.kind==='comment'){
   const r=openRef(d.ref);check(r.kind==='fb-comment');const a=await fbAccount(r.account,'comments');
   return {from:a.username,to:r.name,text,ticket:reference({...r,kind:'fb-comment-approval',text})};
  }
  const a=await fbAccount(d.id,'publish');let link='';
  if(d.link){check(typeof d.link==='string'&&d.link.length<=500,'Enter a public HTTPS link.');let parsed;try{parsed=new URL(d.link)}catch{throw new SocialError('Enter a public HTTPS link.')}
   check(parsed.protocol==='https:'&&!parsed.username&&!parsed.password&&parsed.hostname.includes('.')&&!/^\d+(?:\.\d+)*$/.test(parsed.hostname)&&!/(?:^|\.)(?:localhost|local|invalid|internal|test)$/.test(parsed.hostname)&&!parsed.port,'Enter a public HTTPS link.');link=parsed.href;
  }
  return {from:a.username,to:'Public Page feed',text,link,ticket:reference({kind:'fb-post-approval',account:a.id,text,link})};
 }
 if(d.action==='facebook-approve'){
  check(d.confirm===true,'Review and confirm the exact public action.');
  const r=openRef(d.ticket),isComment=r.kind==='fb-comment-approval';
  const isPhoto=r.kind==='fb-photo-approval';
  check(isComment||isPhoto||r.kind==='fb-post-approval','Review the public action again.');
  if(isPhoto){check(r.rightsConfirmed===true,'Image rights confirmation required.');approvedImage(r.image);}
  const a=await fbAccount(r.account,isComment?'comments':'publish');
  const fingerprint=mac(key,JSON.stringify([r.text,isPhoto?r.image:r.link||'']));
  const slot='dispatch:'+mac(key,a.id+':'+(isComment?'comment:'+r.comment:'post:'+fingerprint));
  const existing=await get(storage,slot);if(existing){check(existing.fingerprint===fingerprint,'This action already has a recorded attempt. Check Facebook.');return {status:existing.status,...(typeof existing.providerReplyId==='string'?{providerReplyId:existing.providerReplyId}:{})}}
  if(isComment){
   await getPost(a,r.post);
   const data=await getComments(a,r.post,r.cursor),comment=data.data?.find(c=>c.id===r.comment);
   check(commentEligible(a,comment)&&commentFingerprint(comment)===r.fingerprint,'The comment changed, disappeared, or cannot receive a reply. Review again.');
   const replies=await accountGraph(a,encodeURIComponent(r.comment)+'/comments',{fields:'id,from',limit:'50'});
   check(Array.isArray(replies.data)&&!replies.paging?.next&&replies.data.every(x=>x.from?.id&&String(x.from.id)!==a.userId),'This comment may already have a Page reply. Check Facebook directly.');
  }else{
   const identity=await accountGraph(a,'me',{fields:'id,name'});
   check(String(identity.id)===a.userId&&String(identity.name)===a.username,'Page identity changed. Reconnect and review.');
  }
  const claim=await claimWrite(a,slot,fingerprint,isComment?'comment':'post',isComment?commentAudit(a,r):null);if(claim.already)return {status:claim.already};
  return finishWrite(a,slot,async()=>{
   const target=isComment?encodeURIComponent(r.comment)+'/comments':encodeURIComponent(a.userId)+(isPhoto?'/photos':'/feed');
   const result=await request(fbGraph+target+'?'+new URLSearchParams({appsecret_proof:a.proof}),{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify(isPhoto?{caption:r.text,url:r.image,published:true}:{message:r.text,...(!isComment&&r.link?{link:r.link}:{}),...(!isComment?{published:true}:{})})},true);
   if(typeof result.id!=='string'||!result.id)throw Error('uncertain');return result.id;
  });
 }
 if(d.action==='inbox'){
  const a=await access(await account(d.id));
  let cursor,previous;
  if(d.cursor){
   const r=openRef(d.cursor);
   check(r.kind==='cursor'&&r.account===a.id);
   cursor=r.value;
   previous=r.seen;
  }
  const page=await readConversationPage(a,{accountGraph,check,cursor,fingerprint:value=>mac(key,value),previous});
  return {
   account:accountView(a),
   rows:page.rows.map(m=>({updated:plain(m.updated_time,100),ref:reference({kind:'conversation',account:a.id,conversation:id(m.id)})})),
   next:page.cursor?reference({kind:'cursor',account:a.id,value:page.cursor,seen:page.seen}):null,
   coverage:page.coverage,pagesChecked:page.pages,
  };
 }
 if(d.action==='thread'){
  const ref=openRef(d.ref);check(ref.kind==='conversation');const a=await access(await account(ref.account));
  const messages=await listMessages(a,ref.conversation,10),latest=messages[0];
  // Never surface unrelated provider records or issue a new composer for a recorded attempt.
  const row=inbound(a,latest)?await get(storage,'dispatch:'+mac(key,a.id+':'+latest.id)):null;
  const attempt=row?.account===a.id&&row.kind==='message'?{status:row.status,at:row.at,actor:row.actor,text:row.replyText,...(typeof row.providerReplyId==='string'?{providerReplyId:row.providerReplyId}:{})}:null;
  return {account:accountView(a),messages:messages.filter(m=>owns(a,m.fromId)||inbound(a,m)).map(m=>({name:owns(a,m.fromId)?'You':m.name,text:m.text,at:m.at,own:owns(a,m.fromId)})),attempt,reply:!attempt&&eligible(a,latest)?reference({kind:'reply',account:a.id,conversation:ref.conversation,message:latest.id,recipient:latest.fromId,recipientName:latest.name}):null};
 }
 if(d.action==='review'){
  const r=openRef(d.ref);check(r.kind==='reply');const a=await account(r.account);
  check(typeof d.text==='string'&&d.text.trim()&&Buffer.byteLength(d.text.trim())<=1000,'Enter up to 1,000 UTF-8 bytes.');
  const text=d.text.trim();
  return {from:a.username,provider:providerOf(a),to:r.recipientName,text,ticket:reference({...r,kind:'approval',text})};
 }
 if(d.action==='approve'){
  check(d.confirm===true,'Review and confirm the exact reply.');const r=openRef(d.ticket);check(r.kind==='approval');
  const a=await access(await account(r.account));
  const slot='dispatch:'+mac(key,a.id+':'+r.message),fingerprint=mac(key,r.text);
  const existing=await get(storage,slot);
  if(existing){check(existing.fingerprint===fingerprint,'This inbound message already has a recorded reply attempt. Check '+label(providerOf(a))+'.');return {status:existing.status,...(typeof existing.providerReplyId==='string'?{providerReplyId:existing.providerReplyId}:{})}}
  const latest=(await listMessages(a,r.conversation,1))[0];
  check(eligible(a,latest)&&latest.id===r.message&&latest.fromId===r.recipient,'The conversation changed or the 24-hour reply window closed. Open '+label(providerOf(a))+' or review the newest message.');
  const claim=await storage.transaction(async tx=>{
   const prior=await get(tx,slot);if(prior){check(prior.fingerprint===fingerprint,'Another reply is already recorded.');return {already:prior.status,providerReplyId:prior.providerReplyId}}
   await reserveSocialAttempt(tx,get,put,a.id,'message');
   await put(tx,slot,{status:'pending',fingerprint,account:a.id,at:Date.now(),kind:'message',conversationKey:mac(key,'desk:'+a.id+':'+r.conversation),recipientName:r.recipientName,replyText:r.text,actor:d.allowedAccount===a.id?'Dot connector':'Control Room'},Date.now()+30*day);
   return {ok:true};
  });
  if(claim.already)return {status:claim.already,...(claim.providerReplyId?{providerReplyId:claim.providerReplyId}:{})};
  await alarm(Date.now()+day);
  let status='accepted',cooldown=1500,providerReplyId;
  try{
   // Fail closed if account was disconnected or replaced during review.
   check((await account(a.id)).token===a.token,'Account connection changed.');
   const fb=providerOf(a)==='facebook',url=(fb?fbGraph:graph)+encodeURIComponent(a.userId)+'/messages'+(fb?'?'+new URLSearchParams({appsecret_proof:a.proof}):'');
   const result=await request(url,{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({...fb?{messaging_type:'RESPONSE'}:{},recipient:{id:r.recipient},message:{text:r.text}})},true);
   if(typeof result.message_id!=='string'||!result.message_id||result.message_id.length>512||result.recipient_id!=null&&String(result.recipient_id)!==r.recipient)throw Error('uncertain');
   providerReplyId=result.message_id;
  }catch(e){status=e instanceof SocialError?'declined':'unknown';if(e.retryAfterMs)cooldown=Math.max(cooldown,e.retryAfterMs)}
  await storage.transaction(async tx=>{const existing=await get(tx,slot);await put(tx,slot,{...existing,status,...(providerReplyId?{providerReplyId}:{})},Date.now()+30*day);await put(tx,'budget:pace',{until:Date.now()+cooldown},Date.now()+Math.max(day,cooldown+1000))});
  return {status,...(providerReplyId?{providerReplyId}:{})};
 }
 throw new SocialError('Unknown action.');
}
