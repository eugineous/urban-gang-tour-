import {mac,seal,unseal} from '../control-approval.mjs';
import {randomUUID} from 'node:crypto';

const day=86400000, origin='https://urbangangtour.co.ke', callback=origin+'/admin/social/callback/instagram';
const graph='https://graph.instagram.com/v27.0/', scopes=['instagram_business_basic','instagram_business_manage_messages'];
const fbGraph='https://graph.facebook.com/v27.0/', fbCallback=origin+'/admin/social/callback/facebook';
const fbBaseScopes=['pages_show_list','pages_messaging','pages_manage_metadata','pages_read_engagement'];
const fbScopes=[...fbBaseScopes,'pages_read_user_content','pages_manage_engagement','pages_manage_posts'];
const providerOf=a=>a?.provider||'instagram';
const label=p=>p==='facebook'?'Facebook':'Instagram';
const provider=p=>{check(p===undefined||['instagram','facebook'].includes(p),'Choose a supported provider.');return p||'instagram'};
const pageToken=t=>typeof t==='string'&&t.length>=8&&t.length<=4096;
const pageId=t=>{check(typeof t==='string'&&/^\d{1,40}$/.test(t),'Invalid Facebook Page identifier.');return t};
export const socialHeaders={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
export const json=(body,status=200)=>Response.json(body,{status,headers:socialHeaders});
export class SocialError extends Error{}
const check=(x,msg='Check this request and try again.')=>{if(!x)throw new SocialError(msg)};
const id=value=>{check(typeof value==='string'&&/^[A-Za-z0-9_.:+/=\-]{1,512}$/.test(value),'Invalid provider identifier.');return value};
const plain=(x,n=350)=>String(x??'').slice(0,n);
const accountView=a=>({id:a.id,username:a.username,profile:a.profile,expires:a.expires,provider:providerOf(a),...(providerOf(a)==='facebook'?{capabilities:a.capabilities||{posts:false,comments:false,publish:false}}:{})});
const profileOf=x=>Array.isArray(x.data)?x.data[0]:x;
async function request(url,options={},sending=false){
 const name=new URL(url).hostname==='graph.facebook.com'?'Facebook':'Instagram';
 let res;
 try{res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)})}
 catch{if(sending)throw Error('uncertain');throw new SocialError(name+' unavailable. Try again later.')}
 if(!res.ok){
  if(sending&&(res.status>=500||res.status===408))throw Error('uncertain');
  let code;try{code=(await res.json())?.error?.code}catch{}
  const throttled=res.status===429||[4,17,32,613,80006].includes(code);
  const e=new SocialError(throttled?name+' rate limit reached. Pause and resume later.':res.status===401||res.status===403?name+' permissions expired or were denied. Reconnect or check App Review.':name+' declined this request. Check account and permission settings.');
  if(throttled){const h=res.headers.get('Retry-After');e.retryAfterMs=Math.max(60000,Number.isFinite(+h)?+h*1000:Date.parse(h)-Date.now()||0)}
  throw e;
 }
 let data;
 try{data=await res.json()}catch{if(sending)throw Error('uncertain');throw new SocialError(name+' returned an invalid response.')}
 if(data?.error){if(sending)throw Error('uncertain');throw new SocialError(name+' reported an error. Check the connection.')}
 return data;
}
const getGraph=(token,path,params={})=>request(graph+path+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+token}});
const fbGet=(token,path,params={},proof)=>request(fbGraph+path+'?'+new URLSearchParams({...params,...(proof?{appsecret_proof:proof}:{})}),{headers:{Authorization:'Bearer '+token}});
const accountGraph=(a,path,params={})=>providerOf(a)==='facebook'?fbGet(a.token,path,params,a.proof):getGraph(a.token,path,params);
async function facebookAuthorization(config,code){
 // Meta's confidential-server OAuth flow uses state plus a code exchange with the app secret.
 const short=await request(fbGraph+'oauth/access_token?'+new URLSearchParams({client_id:config.appId,client_secret:config.secret,redirect_uri:fbCallback,code}));
 check(pageToken(short.access_token),'Facebook token exchange failed.');
 const long=await request(fbGraph+'oauth/access_token?'+new URLSearchParams({client_id:config.appId,client_secret:config.secret,grant_type:'fb_exchange_token',fb_exchange_token:short.access_token}));
 check(pageToken(long.access_token),'Facebook long-lived token exchange failed.');
 const token=long.access_token, proof=mac(config.secret,token);
 const granted=await fbGet(token,'me/permissions',{},proof);
 const permissions=(granted.data||[]).filter(x=>x.status==='granted').map(x=>x.permission);
 check(fbBaseScopes.every(p=>permissions.includes(p)),'Grant Facebook Page Messaging permissions.');
 const result=[];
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
 const messages=(data.messages?.data||[]).filter(x=>x?.id&&Number.isFinite(dateMs(x.created_time))).sort((x,y)=>dateMs(y.created_time)-dateMs(x.created_time)).slice(0,limit);
 const out=[];
 for(const m of messages)out.push(await messageDetails(a,String(m.id)));
 return out;
}
const inbound=(a,m)=>m&&!owns(a,m.fromId)&&m.toIds.some(x=>owns(a,x));
const eligible=(a,m)=>inbound(a,m)&&(providerOf(a)!=='facebook'||m.toIds.length===1&&/^\d{1,40}$/.test(m.fromId))&&Number.isFinite(m.at)&&m.at<=Date.now()+60000&&Date.now()-m.at<day;
export async function socialAlarm(storage){
 let next=Infinity;
 for(const prefix of ['nonce:','review:','dispatch:','budget:','facebook-select:'])for(const [key,row] of await storage.list({prefix})){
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
 const config=await get(storage,'instagram-app'),fbConfig=await get(storage,'facebook-app');
 const selectionKey='facebook-select:'+mac(key,d.session);
 const account=async (ref)=>{check(typeof ref==='string'&&/^[a-f0-9]{64}$/.test(ref),'Select an account.');const a=await get(storage,'account:'+ref);check(a,'Account disconnected.');return a};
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
 const getPost=async(a,post)=>{
  check(typeof post==='string'&&post.startsWith(a.userId+'_')&&/^\d+_\d+$/.test(post),'Select a published post belonging to this Page.');
  const p=await accountGraph(a,encodeURIComponent(post),{fields:'id,from,created_time,message,is_published'});
  check(p.id===post&&String(p.from?.id)===a.userId&&p.is_published===true,'This post is no longer published by the selected Page.');
  return p;
 };
 const getComments=async(a,post,cursor)=>accountGraph(a,encodeURIComponent(post)+'/comments',{fields:'id,from,message,created_time,can_comment,is_private,is_hidden',filter:'toplevel',limit:'25',...(cursor?{after:cursor}:{})});
 const commentEligible=(a,c)=>c?.can_comment===true&&c?.is_private!==true&&c?.is_hidden!==true&&typeof c.from?.id==='string'&&c.from.id!==a.userId&&typeof c.message==='string'&&Boolean(c.message)&&typeof c.id==='string';
 const commentFingerprint=c=>mac(key,JSON.stringify([c.id,c.from?.id,c.message,c.created_time]));
 const claimWrite=async(a,slot,fingerprint,kind)=>{
  return storage.transaction(async tx=>{
   const prior=await get(tx,slot);if(prior){check(prior.fingerprint===fingerprint,'Another action is already recorded.');return {already:prior.status}}
   const pace='budget:pace',dayKey='budget:'+new Date(Date.now()).toISOString().slice(0,10),current=await get(tx,pace),count=await get(tx,dayKey)||0;
   check(!current||current.until<=Date.now(),'A social action is in progress or the provider asked us to wait.');
   check(count<50,'Daily social action limit reached. Resume tomorrow.');
   await put(tx,dayKey,count+1,Date.now()+2*day);
   await put(tx,pace,{until:Date.now()+60000},Date.now()+day);
   await put(tx,slot,{status:'pending',fingerprint,account:a.id,kind,at:Date.now()},Date.now()+30*day);
   return {ok:true};
  });
 };
 const finishWrite=async(a,slot,perform)=>{
  await alarm(Date.now()+day);
  let status='accepted',cooldown=1500;
  try{check((await account(a.id)).token===a.token,'Account connection changed.');await perform()}
  catch(e){status=e instanceof SocialError?'declined':'unknown';if(e.retryAfterMs)cooldown=Math.max(cooldown,e.retryAfterMs)}
  await storage.transaction(async tx=>{const existing=await get(tx,slot);await put(tx,slot,{...existing,status},Date.now()+30*day);await put(tx,'budget:pace',{until:Date.now()+cooldown},Date.now()+Math.max(day,cooldown+1000))});
  return {status};
 };
 const openRef=value=>{check(typeof value==='string'&&value.length<=5000);let r;try{r=unseal(key,value)}catch{throw new SocialError('Review this item again.')}
  check(r.session===d.session&&r.expires>Date.now(),'Review this item again.');return r};
 if(d.action==='state'){
  const pending=await get(storage,selectionKey);
  return {configured:!!config,facebookConfigured:!!fbConfig,facebookPending:pending&&fbConfig&&pending.configProof===mac(fbConfig.secret,fbConfig.appId+':'+(fbConfig.configId||''))?{profile:pending.profile,pages:pending.pages.map(x=>({id:x.page,name:x.name}))}:null,accounts:(await list('account:')).map(accountView),recent:(await list('dispatch:')).map(x=>({status:x.status,at:x.at,account:x.account,kind:x.kind||'message'})).sort((a,b)=>b.at-a.at).slice(0,30)};
 }
 if(d.action==='configure'){
  const p=provider(d.provider);
  check(d.confirm===true&&typeof d.appId==='string'&&/^\d{5,40}$/.test(d.appId)&&typeof d.secret==='string'&&d.secret.length>=16&&d.secret.length<=512,'Enter your '+label(p)+' App ID and Secret and confirm.');
  check(!(await list('account:')).some(a=>providerOf(a)===p),'Disconnect all '+label(p)+' accounts before changing the app.');
  const configId=d.configId||'';
  check(p!=='facebook'||typeof configId==='string'&&(!configId||/^\d{5,40}$/.test(configId)),'Enter a valid Facebook configuration ID, or leave blank.');
  await storage.transaction(async tx=>{
   check(![...(await tx.list({prefix:'account:'})).values()].some(r=>providerOf(unseal(key,r.box))===p),'Disconnect accounts first.');
   await put(tx,p+'-app',{appId:d.appId,secret:d.secret,...(p==='facebook'?{configId}:{})});
  });
  return {ok:true};
 }
 if(d.action==='connect'){
  const p=provider(d.provider),c=p==='facebook'?fbConfig:config;
  check(c,'Configure the '+label(p)+' app first.');check(['personal','ugt'].includes(d.profile),'Choose the correct profile.');
  const state=randomUUID();
  if(p==='facebook')await storage.delete(selectionKey);
  await put(storage,'nonce:'+state,{session:d.session,profile:d.profile,appId:c.appId,provider:p,configProof:mac(c.secret,c.appId+':'+(c.configId||''))},Date.now()+600000);await alarm(Date.now()+601000);
  if(p==='facebook')return {url:'https://www.facebook.com/v27.0/dialog/oauth?'+new URLSearchParams({client_id:c.appId,redirect_uri:fbCallback,response_type:'code',display:'page',state,...(c.configId?{config_id:c.configId,override_default_response_type:'true'}:{scope:fbScopes.join(',')})})};
  return {url:'https://www.instagram.com/oauth/authorize?'+new URLSearchParams({client_id:config.appId,redirect_uri:callback,response_type:'code',scope:scopes.join(','),state,enable_fb_login:'false',force_reauth:'true'})};
 }
 if(d.action==='callback'){
  const p=provider(d.provider),c=p==='facebook'?fbConfig:config;
  check(c&&typeof d.state==='string'&&/^[a-f0-9-]{36}$/.test(d.state)&&typeof d.code==='string'&&d.code.length>=8&&d.code.length<=4096,'Authorization expired. Connect again.');
  const configProof=mac(c.secret,c.appId+':'+(c.configId||''));
  const nonce=await storage.transaction(async tx=>{const n=await get(tx,'nonce:'+d.state);check(n&&n.session===d.session&&n.appId===c.appId&&providerOf(n)===p&&(!n.configProof&&p==='instagram'||n.configProof===configProof),'Authorization expired. Connect again.');await tx.delete('nonce:'+d.state);return n});
  if(p==='facebook'){
   const pages=await facebookAuthorization(c,d.code);
   await storage.transaction(async tx=>{const current=await get(tx,'facebook-app');check(current&&mac(current.secret,current.appId+':'+(current.configId||''))===configProof,'Facebook configuration changed. Connect again.');await put(tx,selectionKey,{profile:nonce.profile,pages,configProof},Date.now()+600000)});
   await alarm(Date.now()+601000);
   return {ok:true,pending:true};
  }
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
 if(d.action==='select-facebook'){
  check(d.confirm===true&&fbConfig,'Confirm the Facebook Page selection.');
  const selected=pageId(d.page),pending=await get(storage,selectionKey);
  const proof=mac(fbConfig.secret,fbConfig.appId+':'+(fbConfig.configId||''));
  check(pending&&pending.configProof===proof&&pending.profile===d.profile,'Page selection expired. Connect Facebook again.');
  const page=pending.pages.find(x=>x.page===selected);check(page,'Select an authorized Facebook Page.');
  const identity=await verifyFacebookPage(fbConfig,page),ref=mac(key,'facebook:'+selected);
  await storage.transaction(async tx=>{
   const pendingNow=await get(tx,selectionKey),current=await get(tx,'facebook-app');
   check(pendingNow&&pendingNow.configProof===proof&&pendingNow.profile===pending.profile&&pendingNow.pages.some(x=>x.page===selected&&x.token===page.token)&&current&&mac(current.secret,current.appId+':'+(current.configId||''))===proof,'Page selection changed. Connect again.');
   const existing=await get(tx,'account:'+ref);
   check(!existing||existing.profile===pending.profile,'This Page belongs to the other profile. Disconnect it there before switching.');
   await put(tx,'account:'+ref,{id:ref,provider:'facebook',userId:selected,scopedId:selected,username:identity.username,profile:pending.profile,token:page.token,proof:page.proof,expires:identity.expires,capabilities:identity.capabilities});
   await tx.delete(selectionKey);
  });
  return {ok:true};
 }
 if(d.action==='disconnect'){
  const a=await account(d.id);check(d.confirm===true,'Confirm removal.');await storage.delete('account:'+a.id);return {ok:true};
 }
 if(d.action==='facebook-posts'){
  const a=await fbAccount(d.id,'posts');let cursor;
  if(d.cursor){const r=openRef(d.cursor);check(r.kind==='fb-post-cursor'&&r.account===a.id);cursor=plain(r.value,2000)}
  const result=await accountGraph(a,encodeURIComponent(a.userId)+'/published_posts',{fields:'id,from,message,created_time',limit:'15',...(cursor?{after:cursor}:{})});
  return {account:accountView(a),rows:(Array.isArray(result.data)?result.data:[]).filter(p=>typeof p.id==='string'&&p.id.startsWith(a.userId+'_')&&/^\d+_\d+$/.test(p.id)&&String(p.from?.id)===a.userId).slice(0,15).map(p=>({text:plain(p.message||'[Media or link post]',2000),at:plain(p.created_time,100),ref:reference({kind:'fb-post',account:a.id,post:p.id})})),next:result.paging?.next&&result.paging?.cursors?.after?reference({kind:'fb-post-cursor',account:a.id,value:plain(result.paging.cursors.after,2000)}):null};
 }
 if(d.action==='facebook-comments'){
  const r=openRef(d.ref);check(['fb-post','fb-comment-cursor'].includes(r.kind));const a=await fbAccount(r.account,'comments');
  const post=await getPost(a,r.post),cursor=r.kind==='fb-comment-cursor'?plain(r.value,2000):'';
  const data=await getComments(a,r.post,cursor);
  return {account:accountView(a),post:plain(post.message||'[Media or link post]',2000),rows:(Array.isArray(data.data)?data.data:[]).slice(0,25).map(c=>({text:plain(c.message||'[No plain text]',4000),name:plain(c.from?.name||'Facebook user',120),at:plain(c.created_time,100),ref:commentEligible(a,c)?reference({kind:'fb-comment',account:a.id,post:r.post,comment:id(c.id),fingerprint:commentFingerprint(c),cursor,name:plain(c.from?.name||'Facebook user',120)}):null})),next:data.paging?.next&&data.paging?.cursors?.after?reference({kind:'fb-comment-cursor',account:a.id,post:r.post,value:plain(data.paging.cursors.after,2000)}):null};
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
  check(isComment||r.kind==='fb-post-approval','Review the public action again.');
  const a=await fbAccount(r.account,isComment?'comments':'publish');
  const fingerprint=mac(key,JSON.stringify([r.text,r.link||'']));
  const slot='dispatch:'+mac(key,a.id+':'+(isComment?'comment:'+r.comment:'post:'+fingerprint));
  const existing=await get(storage,slot);if(existing){check(existing.fingerprint===fingerprint,'This action already has a recorded attempt. Check Facebook.');return {status:existing.status}}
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
  const claim=await claimWrite(a,slot,fingerprint,isComment?'comment':'post');if(claim.already)return {status:claim.already};
  return finishWrite(a,slot,async()=>{
   const target=isComment?encodeURIComponent(r.comment)+'/comments':encodeURIComponent(a.userId)+'/feed';
   const result=await request(fbGraph+target+'?'+new URLSearchParams({appsecret_proof:a.proof}),{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({message:r.text,...(!isComment&&r.link?{link:r.link}:{}),...(!isComment?{published:true}:{})})},true);
   if(!result.id)throw Error('uncertain');
  });
 }
 if(d.action==='inbox'){
  const a=await access(await account(d.id));
  let cursor;if(d.cursor){const r=openRef(d.cursor);check(r.kind==='cursor'&&r.account===a.id);cursor=plain(r.value,2000)}
  const result=await accountGraph(a,providerOf(a)==='facebook'?encodeURIComponent(a.userId)+'/conversations':'me/conversations',{platform:providerOf(a)==='facebook'?'MESSENGER':'instagram',limit:'20',...(cursor?{after:cursor}:{})});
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
  return {from:a.username,provider:providerOf(a),to:r.recipientName,text,ticket:reference({...r,kind:'approval',text})};
 }
 if(d.action==='approve'){
  check(d.confirm===true,'Review and confirm the exact reply.');const r=openRef(d.ticket);check(r.kind==='approval');
  const a=await access(await account(r.account));
  const slot='dispatch:'+mac(key,a.id+':'+r.message),fingerprint=mac(key,r.text);
  const existing=await get(storage,slot);
  if(existing){check(existing.fingerprint===fingerprint,'This inbound message already has a recorded reply attempt. Check '+label(providerOf(a))+'.');return {status:existing.status}}
  const latest=(await listMessages(a,r.conversation,1))[0];
  check(eligible(a,latest)&&latest.id===r.message&&latest.fromId===r.recipient,'The conversation changed or the 24-hour reply window closed. Open '+label(providerOf(a))+' or review the newest message.');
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
   const fb=providerOf(a)==='facebook',url=(fb?fbGraph:graph)+encodeURIComponent(a.userId)+'/messages'+(fb?'?'+new URLSearchParams({appsecret_proof:a.proof}):'');
   const result=await request(url,{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify({...fb?{messaging_type:'RESPONSE'}:{},recipient:{id:r.recipient},message:{text:r.text}})},true);
   if(!result.message_id)throw Error('uncertain');
  }catch(e){status=e instanceof SocialError?'declined':'unknown';if(e.retryAfterMs)cooldown=Math.max(cooldown,e.retryAfterMs)}
  await storage.transaction(async tx=>{const existing=await get(tx,slot);await put(tx,slot,{...existing,status},Date.now()+30*day);await put(tx,'budget:pace',{until:Date.now()+cooldown},Date.now()+Math.max(day,cooldown+1000))});
  return {status};
 }
 throw new SocialError('Unknown action.');
}
