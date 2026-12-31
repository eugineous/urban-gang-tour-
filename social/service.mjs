import {mac,seal,unseal} from '../control-approval.mjs';
import {randomUUID} from 'node:crypto';

const day=86400000, origin='https://urbangangtour.co.ke', callback=origin+'/admin/social/callback/instagram';
const graph='https://graph.instagram.com/v27.0/', scopes=['instagram_business_basic','instagram_business_manage_messages'];
export const socialHeaders={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
export const json=(body,status=200)=>Response.json(body,{status,headers:socialHeaders});
export class SocialError extends Error{}
const check=(x,msg='Check this request and try again.')=>{if(!x)throw new SocialError(msg)};
const id=value=>{check(typeof value==='string'&&/^[A-Za-z0-9_.:+/=\-]{1,512}$/.test(value),'Invalid provider identifier.');return value};
const plain=(x,n=350)=>String(x??'').slice(0,n);
const accountView=a=>({id:a.id,username:a.username,profile:a.profile,expires:a.expires});
const profileOf=x=>Array.isArray(x.data)?x.data[0]:x;
async function request(url,options={},sending=false){
 let res;
 try{res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)})}
 catch{if(sending)throw Error('uncertain');throw new SocialError('Instagram unavailable. Try again later.')}
 if(!res.ok){
  if(sending&&(res.status>=500||res.status===408))throw Error('uncertain');
  const e=new SocialError(res.status===429?'Instagram rate limit reached. Pause and resume later.':res.status===401||res.status===403?'Instagram permissions expired or were denied. Reconnect or check App Review.':'Instagram declined this request. Check account and permission settings.');
  if(res.status===429){const h=res.headers.get('Retry-After');e.retryAfterMs=Math.max(60000,Number.isFinite(+h)?+h*1000:Date.parse(h)-Date.now()||0)}
  throw e;
 }
 let data;
 try{data=await res.json()}catch{if(sending)throw Error('uncertain');throw new SocialError('Instagram returned an invalid response.')}
 if(data?.error){if(sending)throw Error('uncertain');throw new SocialError('Instagram reported an error. Check the connection.')}
 return data;
}
const getGraph=(token,path,params={})=>request(graph+path+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+token}});
const dateMs=value=>typeof value==='number'?(value<1e12?value*1000:value):typeof value==='string'&&/^\d+$/.test(value)?dateMs(Number(value)):Date.parse(value);
const owns=(a,providerId)=>[a.userId,a.scopedId].includes(String(providerId));
async function messageDetails(a,msg){
 const data=await getGraph(a.token,encodeURIComponent(id(msg)),{fields:'id,created_time,from,to,message'});
 return {id:id(String(data.id)),at:dateMs(data.created_time),fromId:id(String(data.from?.id||'')),toIds:(data.to?.data||[]).map(x=>id(String(x.id))),name:plain(data.from?.username||'Instagram user',120),text:plain(data.message||'[No plain text available; open Instagram for media.]',4000)};
}
async function listMessages(a,conversation,limit=10){
 const data=await getGraph(a.token,encodeURIComponent(id(conversation)),{fields:'messages'});
 const messages=(data.messages?.data||[]).filter(x=>x?.id&&Number.isFinite(dateMs(x.created_time))).sort((x,y)=>dateMs(y.created_time)-dateMs(x.created_time)).slice(0,limit);
 const out=[];
 for(const m of messages)out.push(await messageDetails(a,String(m.id)));
 return out;
}
const inbound=(a,m)=>m&&!owns(a,m.fromId)&&m.toIds.some(x=>owns(a,x));
const eligible=(a,m)=>inbound(a,m)&&Number.isFinite(m.at)&&m.at<=Date.now()+60000&&Date.now()-m.at<day;
export async function socialAlarm(storage){
 let next=Infinity;
 for(const prefix of ['nonce:','review:','dispatch:','budget:'])for(const [key,row] of await storage.list({prefix})){
  if(row.until<=Date.now())await storage.delete(key);else next=Math.min(next,row.until);
 }
 if(Number.isFinite(next))await storage.setAlarm(next);
}
export async function socialAction(storage,env,d){
 const owner=String(env.CONTROL_ROOM_APPROVER||'').trim().toLowerCase();check(owner&&env.SESSION_SECRET&&typeof d.session==='string');
 const key=mac(env.SESSION_SECRET,'social-v1:'+owner);
 const put=(tx,name,value,until=0)=>tx.put(name,{until,box:seal(key,value)});
 const get=async(tx,name)=>{const row=await tx.get(name);return row&&(!row.until||row.until>Date.now())?unseal(key,row.box):null};
 const list=async prefix=>[...(await storage.list({prefix,limit:100})).values()].filter(x=>!x.until||x.until>Date.now()).map(x=>unseal(key,x.box));
 const alarm=async when=>{const old=await storage.getAlarm();if(!old||old>when)await storage.setAlarm(when)};
 const config=await get(storage,'instagram-app');
 const account=async (ref)=>{check(typeof ref==='string'&&/^[a-f0-9]{64}$/.test(ref),'Select an account.');const a=await get(storage,'account:'+ref);check(a,'Account disconnected.');return a};
 const access=async a=>{
  check(a.expires>Date.now(),'Instagram token expired. Connect the account again.');
  if(a.expires>Date.now()+7*day)return a;
  const fresh=await request('https://graph.instagram.com/refresh_access_token?'+new URLSearchParams({grant_type:'ig_refresh_token',access_token:a.token}));
  check(typeof fresh.access_token==='string'&&Number(fresh.expires_in)>0,'Instagram token refresh failed.');
  const updated={...a,token:fresh.access_token,expires:Date.now()+Number(fresh.expires_in)*1000};
  await storage.transaction(async tx=>{const current=await get(tx,'account:'+a.id);check(current?.token===a.token,'Account changed. Reload.');await put(tx,'account:'+a.id,updated)});
  return updated;
 };
 const reference=(value)=>seal(key,{...value,session:d.session,expires:Date.now()+15*60000});
 const openRef=value=>{check(typeof value==='string'&&value.length<=5000);let r;try{r=unseal(key,value)}catch{throw new SocialError('Review this item again.')}
  check(r.session===d.session&&r.expires>Date.now(),'Review this item again.');return r};
 if(d.action==='state')return {configured:!!config,accounts:(await list('account:')).map(accountView),recent:(await list('dispatch:')).map(x=>({status:x.status,at:x.at,account:x.account})).sort((a,b)=>b.at-a.at).slice(0,30)};
 if(d.action==='configure'){
  check(d.confirm===true&&typeof d.appId==='string'&&/^\d{5,40}$/.test(d.appId)&&typeof d.secret==='string'&&d.secret.length>=16&&d.secret.length<=512,'Enter your Instagram App ID and Secret and confirm.');
  check(!(await list('account:')).length,'Disconnect all Instagram accounts before changing the app.');
  await put(storage,'instagram-app',{appId:d.appId,secret:d.secret});return {ok:true};
 }
 if(d.action==='connect'){
  check(config,'Configure the Instagram app first.');check(['personal','ugt'].includes(d.profile),'Choose the correct profile.');
  const state=randomUUID();
  await put(storage,'nonce:'+state,{session:d.session,profile:d.profile,appId:config.appId},Date.now()+600000);await alarm(Date.now()+601000);
  return {url:'https://www.instagram.com/oauth/authorize?'+new URLSearchParams({client_id:config.appId,redirect_uri:callback,response_type:'code',scope:scopes.join(','),state,enable_fb_login:'false',force_reauth:'true'})};
 }
 if(d.action==='callback'){
  check(config&&typeof d.state==='string'&&/^[a-f0-9-]{36}$/.test(d.state)&&typeof d.code==='string'&&d.code.length>=8&&d.code.length<=4096,'Authorization expired. Connect again.');
  const nonce=await storage.transaction(async tx=>{const n=await get(tx,'nonce:'+d.state);check(n&&n.session===d.session&&n.appId===config.appId,'Authorization expired. Connect again.');await tx.delete('nonce:'+d.state);return n});
  const form=new FormData();for(const [name,val] of Object.entries({client_id:config.appId,client_secret:config.secret,grant_type:'authorization_code',redirect_uri:callback,code:d.code}))form.set(name,val);
  const short=profileOf(await request('https://api.instagram.com/oauth/access_token',{method:'POST',body:form}));
  const granted=Array.isArray(short?.permissions)?short.permissions:String(short?.permissions||'').split(/[,\s]+/);
  check(scopes.every(s=>granted.includes(s))&&typeof short.access_token==='string','Approve Instagram basic and message access for this professional account.');
  const long=await request('https://graph.instagram.com/access_token?'+new URLSearchParams({grant_type:'ig_exchange_token',client_secret:config.secret,access_token:short.access_token}));
  check(typeof long.access_token==='string'&&Number(long.expires_in)>0,'Instagram token exchange failed.');
  const user=profileOf(await getGraph(long.access_token,'me',{fields:'user_id,username,account_type,id'}));
  const userId=id(String(user?.user_id||short.user_id||'')),scopedId=id(String(user?.id||short.user_id||userId)),username=plain(user?.username,120);
  check(username&&/^[a-zA-Z0-9_.]+$/.test(username),'Instagram did not confirm the account identity.');
  check(['BUSINESS','MEDIA_CREATOR','CREATOR'].includes(String(user.account_type||'').toUpperCase()),'Only Instagram Business or Creator accounts are supported.');
  const ref=mac(key,'instagram:'+userId);
  await storage.transaction(async tx=>{const existing=await get(tx,'account:'+ref);check(!existing||existing.profile===nonce.profile,'This account belongs to the other profile. Disconnect it there before switching.');await put(tx,'account:'+ref,{id:ref,userId,scopedId,username,profile:nonce.profile,token:long.access_token,expires:Date.now()+Number(long.expires_in)*1000})});
  return {ok:true};
 }
 if(d.action==='disconnect'){
  const a=await account(d.id);check(d.confirm===true,'Confirm removal.');await storage.delete('account:'+a.id);return {ok:true};
 }
 if(d.action==='inbox'){
  const a=await access(await account(d.id));
  let cursor;if(d.cursor){const r=openRef(d.cursor);check(r.kind==='cursor'&&r.account===a.id);cursor=plain(r.value,2000)}
  const result=await getGraph(a.token,'me/conversations',{platform:'instagram',limit:'20',...(cursor?{after:cursor}:{})});
  return {account:accountView(a),rows:(Array.isArray(result.data)?result.data:[]).slice(0,20).map(m=>({updated:plain(m.updated_time,100),ref:reference({kind:'conversation',account:a.id,conversation:id(String(m.id))})})),next:result.paging?.next&&result.paging?.cursors?.after?reference({kind:'cursor',account:a.id,value:plain(result.paging.cursors.after,2000)}):null};
 }
 if(d.action==='thread'){
  const ref=openRef(d.ref);check(ref.kind==='conversation');const a=await access(await account(ref.account));
  const messages=await listMessages(a,ref.conversation,10),latest=messages[0];
  return {account:accountView(a),messages:messages.map(m=>({name:owns(a,m.fromId)?'You':m.name,text:m.text,at:m.at,own:owns(a,m.fromId)})),reply:eligible(a,latest)?reference({kind:'reply',account:a.id,conversation:ref.conversation,message:latest.id,recipient:latest.fromId,recipientName:latest.name}):null};
 }
 if(d.action==='review'){
  const r=openRef(d.ref);check(r.kind==='reply');const a=await account(r.account);
  check(typeof d.text==='string'&&d.text.trim()&&Buffer.byteLength(d.text.trim())<=1000,'Enter up to 1,000 UTF-8 bytes.');
  const text=d.text.trim();
  return {from:a.username,to:r.recipientName,text,ticket:reference({...r,kind:'approval',text})};
 }
 if(d.action==='approve'){
  check(d.confirm===true,'Review and confirm the exact reply.');const r=openRef(d.ticket);check(r.kind==='approval');
  const a=await access(await account(r.account));
  const slot='dispatch:'+mac(key,a.id+':'+r.message),fingerprint=mac(key,r.text);
  const existing=await get(storage,slot);
  if(existing){check(existing.fingerprint===fingerprint,'This inbound message already has a recorded reply attempt. Check Instagram.');return {status:existing.status}}
  const latest=(await listMessages(a,r.conversation,1))[0];
  check(eligible(a,latest)&&latest.id===r.message&&latest.fromId===r.recipient,'The conversation changed or the 24-hour reply window closed. Open Instagram or review the newest message.');
  const claim=await storage.transaction(async tx=>{
   const prior=await get(tx,slot);if(prior){check(prior.fingerprint===fingerprint,'Another reply is already recorded.');return {already:prior.status}}
   const pace='budget:pace',dayKey='budget:'+new Date(Date.now()).toISOString().slice(0,10),current=await get(tx,pace),count=await get(tx,dayKey)||0;
   check(!current||current.until<=Date.now(),'A reply is in progress or the provider asked us to wait.');
   check(count<50,'Daily social reply limit reached. Resume tomorrow.');
   await put(tx,dayKey,count+1,Date.now()+2*day);
   await put(tx,pace,{until:Date.now()+60000},Date.now()+day);
   await put(tx,slot,{status:'pending',fingerprint,account:a.id,at:Date.now()},Date.now()+30*day);
   return {ok:true};
  });
  if(claim.already)return {status:claim.already};
  await alarm(Date.now()+day);
  let status='accepted',cooldown=1500;
  try{
   // Fail closed if account was disconnected or replaced during review.
   check((await account(a.id)).token===a.token,'Account connection changed.');
   const result=await request(graph+encodeURIComponent(a.userId)+'/messages',{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({recipient:{id:r.recipient},message:{text:r.text}})},true);
   if(!result.message_id)throw Error('uncertain');
  }catch(e){status=e instanceof SocialError?'declined':'unknown';if(e.retryAfterMs)cooldown=Math.max(cooldown,e.retryAfterMs)}
  await storage.transaction(async tx=>{const existing=await get(tx,slot);await put(tx,slot,{...existing,status},Date.now()+30*day);await put(tx,'budget:pace',{until:Date.now()+cooldown},Date.now()+Math.max(day,cooldown+1000))});
  return {status};
 }
 throw new SocialError('Unknown action.');
}
