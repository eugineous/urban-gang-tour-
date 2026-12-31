import {mac,seal,unseal} from '../control-approval.mjs';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
export const origin='https://urbangangtour.co.ke', callback=origin+'/admin/youtube/callback';
export const clientId='891554517634-ca1ksf4cva8hfu32ig4bm6ol9d09se78.apps.googleusercontent.com';
const api='https://youtube.googleapis.com/youtube/v3/',tokenEndpoint='https://oauth2.googleapis.com/token';
const readScope='https://www.googleapis.com/auth/youtube.readonly',commentScope='https://www.googleapis.com/auth/youtube.force-ssl',uploadScope='https://www.googleapis.com/auth/youtube.upload';
const allowed=[readScope,commentScope,uploadScope],profiles=['ugt','personal'],day=86400000;
export const headers={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
export const json=(d,status=200)=>Response.json(d,{status,headers});
export class YouTubeError extends Error{}
const check=(x,m)=>{if(!x)throw new YouTubeError(m)};
const id=x=>typeof x==='string'&&/^UC[A-Za-z0-9_-]{22}$/.test(x);
const keyOf=e=>mac(e.SESSION_SECRET,'youtube-control:v1');
const get=async(s,key,k)=>{const v=await s.get(k);return v&&(!v.until||v.until>Date.now())?unseal(key,v.data):null};
const put=(s,key,k,v,until)=>s.put(k,{data:seal(key,v),...(until?{until}:{})});
const code=x=>typeof x==='string'&&x.length>0&&x.length<=4096&&!/[^\x21-\x7E]/.test(x);
const profile=p=>{check(profiles.includes(p),'Select Urban Gang Tour or Eugine Micah.');return p};
const token=x=>typeof x==='string'&&x.length>=12&&x.length<=8192;
const scopeList=x=>typeof x==='string'?x.split(/\s+/).filter(s=>allowed.includes(s)):[];
const capabilities=s=>({identify:s.includes(readScope),readComments:s.includes(commentScope),replyScope:s.includes(commentScope),uploadScope:s.includes(uploadScope)||s.includes(commentScope),writesEnabled:false});
const accountView=a=>a&&({channel:a.channel,profile:a.profile,scopes:a.scopes,capabilities:capabilities(a.scopes),linkedAt:a.linkedAt,checkedAt:a.checkedAt});
const safeChannel=x=>({id:x.id,title:String(x.snippet?.title||'').slice(0,150),handle:String(x.snippet?.customUrl||'').slice(0,150)});
async function request(url,opts={}){
 let r;try{r=await fetch(url,{...opts,redirect:'manual',signal:AbortSignal.timeout(12000)})}catch{throw new YouTubeError('Google unavailable. Recheck the connection.')}
 if(r.status>=300&&r.status<400)throw new YouTubeError('Unexpected Google redirect. Request stopped.');
 if(!r.ok){let e;try{e=await r.json()}catch{};throw new YouTubeError(e?.error==='invalid_grant'?'Authorization expired or revoked. Connect again.':r.status===429||e?.error?.errors?.some(x=>['quotaExceeded','dailyLimitExceeded','rateLimitExceeded'].includes(x.reason))?'YouTube quota reached. Wait for reset.':'Google denied the request. Check OAuth settings, permissions or connection.')}
 try{return await r.json()}catch{throw new YouTubeError('Google returned an invalid response.')}
}
const form=(d)=>({method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(d)});
const graph=(access,path,params)=>request(api+path+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+access}});
async function reserve(s,key,count=1){const now=Date.now();await s.transaction(async tx=>{const b=(await get(tx,key,'read-budget'))||[];const r=b.filter(x=>x>now-day);check(r.length+count<=100,'Local read limit reached. Try tomorrow.');for(let i=0;i<count;i++)r.push(now);await put(tx,key,'read-budget',r,now+day)});await arm(s,now+day)}
async function channels(access){
 const d=await graph(access,'channels',{part:'id,snippet,contentDetails',mine:'true',maxResults:'50',fields:'items(id,snippet(title,customUrl)),nextPageToken'});
 check(Array.isArray(d.items)&&!d.nextPageToken&&d.items.length>0&&d.items.length<=50,'Google did not return a bounded list of owned channels.');
 const rows=d.items.filter(x=>id(x.id)&&String(x.snippet?.title||'').trim()).map(safeChannel);
 check(rows.length&&new Set(rows.map(x=>x.id)).size===rows.length,'No verified YouTube channel identity returned.');
 return rows;
}
async function credentials(s,key,e){
 if(e.GOOGLE_OAUTH_CLIENT_ID===clientId&&typeof e.GOOGLE_OAUTH_CLIENT_SECRET==='string'&&e.GOOGLE_OAUTH_CLIENT_SECRET.length>=12)return {secret:e.GOOGLE_OAUTH_CLIENT_SECRET,source:'existing-worker-secret'};
 const c=await get(s,key,'client');return c&&{secret:c.secret,source:'encrypted-owner-setup'};
}
const proof=(key,c)=>mac(key,'youtube-client:'+c.secret);
async function arm(s,when){await s.put('youtube-clock',true);const a=await s.getAlarm();if(!a||a>when)await s.setAlarm(when)}
export async function youtubeAlarm(s){const now=Date.now();let next=Infinity;for(const [k,v] of await s.list()){if(v?.until&&v.until<=now)await s.delete(k);else if(v?.until)next=Math.min(next,v.until)}if(Number.isFinite(next))await s.setAlarm(next)}
async function refresh(s,key,e,a){
 const c=await credentials(s,key,e);check(c&&a.clientProof===proof(key,c),'OAuth client changed. Reconnect.');
 if(a.accessUntil>Date.now()+60000)return a;
 const d=await request(tokenEndpoint,form({client_id:clientId,client_secret:c.secret,refresh_token:a.refresh,grant_type:'refresh_token'}));
 check(token(d.access_token)&&Number(d.expires_in)>0,'Google did not return a usable access token.');
 const scopes=d.scope?scopeList(d.scope):a.scopes;
 check(scopes.includes(readScope),'Read permission expired. Reconnect.');
 const next={...a,access:d.access_token,accessUntil:Date.now()+Number(d.expires_in)*1000,scopes,...(token(d.refresh_token)?{refresh:d.refresh_token}:{})};
 await s.transaction(async tx=>{const current=await get(tx,key,'account:'+a.profile);check(current?.refresh===a.refresh&&current.channel.id===a.channel.id,'Account changed. Reconnect.');await put(tx,key,'account:'+a.profile,next)});
 return next;
}
async function identity(s,key,e,p){
 let a=await get(s,key,'account:'+p);check(a,'Select and connect a channel first.');a=await refresh(s,key,e,a);
 await reserve(s,key);const items=await channels(a.access);const current=items.find(x=>x.id===a.channel.id);
 check(current,'This credential no longer authorizes the selected channel.');
 // If Google ever returns multiple channels, read-only diagnostics can continue,
 // but future writes must be disabled until unambiguous channel authority exists.
 const updated={...a,channel:current,checkedAt:Date.now(),unambiguous:items.length===1};
 await s.transaction(async tx=>{const latest=await get(tx,key,'account:'+p);check(latest?.refresh===a.refresh&&latest.channel.id===a.channel.id,'Account changed.');await put(tx,key,'account:'+p,updated)});
 return updated;
}
export async function youtubeAction(s,e,d){
 const key=keyOf(e);
 if(d.action==='state'){
  const c=await credentials(s,key,e),accounts=[];
  for(const p of profiles){const a=await get(s,key,'account:'+p);if(a)accounts.push(accountView(a))}
  const pending=await get(s,key,'pending:'+d.session);
  return {clientId,callback,configured:!!c,source:c?.source||null,accounts,pending:pending&&{profile:pending.profile,channels:pending.channels,scopes:pending.scopes,expires:pending.expires}};
 }
 if(d.action==='configure'){
  check(typeof d.secret==='string'&&d.secret.length>=16&&d.secret.length<=512&&!/\s/.test(d.secret),'Enter the exact Web OAuth client secret privately.');
  check(e.GOOGLE_OAUTH_CLIENT_ID!==clientId||!e.GOOGLE_OAUTH_CLIENT_SECRET,'The matching existing Worker secret is already configured.');
  await s.transaction(async tx=>{for(const p of profiles)check(!await get(tx,key,'account:'+p),'Disconnect existing channels before replacing the client secret.');await put(tx,key,'client',{secret:d.secret})});return {ok:true};
 }
 if(d.action==='connect'){
  const p=profile(d.profile),c=await credentials(s,key,e);check(c,'Configure the exact OAuth client secret first.');
  const scopes=d.plannedWriteConsent===true?allowed:[readScope],state=randomBytes(32).toString('hex'),verifier=randomBytes(48).toString('base64url'),expires=Date.now()+300000;
  await s.transaction(async tx=>{
   const existing=await get(tx,key,'nonce-for:'+d.session);if(existing)await tx.delete('nonce:'+existing.state);
   await put(tx,key,'nonce-for:'+d.session,{state},expires);await put(tx,key,'nonce:'+state,{session:d.session,profile:p,verifier,scopes,clientProof:proof(key,c)},expires);
  });await arm(s,expires);
  const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');u.search=new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',scope:scopes.join(' '),access_type:'offline',prompt:'consent select_account',include_granted_scopes:'false',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
  return {url:u.href};
 }
 if(d.action==='callback'){
  const c=await credentials(s,key,e);check(c&&typeof d.state==='string'&&/^[a-f0-9]{64}$/.test(d.state)&&code(d.code),'Invalid OAuth response.');
  const n=await s.transaction(async tx=>{const v=await get(tx,key,'nonce:'+d.state),idx=await get(tx,key,'nonce-for:'+d.session);check(v&&v.session===d.session&&idx?.state===d.state&&v.clientProof===proof(key,c),'Authorization expired or session changed. Start again.');await tx.delete('nonce:'+d.state);await tx.delete('nonce-for:'+d.session);return v});
  const t=await request(tokenEndpoint,form({client_id:clientId,client_secret:c.secret,code:d.code,code_verifier:n.verifier,redirect_uri:callback,grant_type:'authorization_code'}));
  const scopes=scopeList(t.scope).filter(x=>n.scopes.includes(x));check(token(t.access_token)&&token(t.refresh_token)&&Number(t.expires_in)>0&&scopes.includes(readScope),'Google did not grant offline read authorization. Connect again.');
  await reserve(s,key);const items=await channels(t.access_token),expires=Date.now()+300000;
  await put(s,key,'pending:'+d.session,{profile:n.profile,channels:items,scopes,access:t.access_token,refresh:t.refresh_token,accessUntil:Date.now()+Number(t.expires_in)*1000,expires,clientProof:n.clientProof},expires);
  await arm(s,expires);return {ok:true};
 }
 if(d.action==='select'){
  check(d.confirm===true&&id(d.channelId),'Confirm the exact channel identity.');const c=await credentials(s,key,e);check(c,'Client unavailable.');
  const pending=await get(s,key,'pending:'+d.session);check(pending&&pending.clientProof===proof(key,c),'Channel selection expired.');
  await reserve(s,key);const current=await channels(pending.access);const selected=current.find(x=>x.id===d.channelId);
  check(selected&&pending.channels.some(x=>x.id===selected.id),'Channel was not returned by Google for this selection.');
  return s.transaction(async tx=>{
   const p=await get(tx,key,'pending:'+d.session);check(p?.refresh===pending.refresh&&p.profile===pending.profile,'Selection expired.');
   for(const other of profiles.filter(x=>x!==p.profile)){const a=await get(tx,key,'account:'+other);check(a?.channel.id!==selected.id,'This channel belongs to the other profile. Disconnect first.')}
   const a={profile:p.profile,channel:selected,scopes:p.scopes,access:p.access,refresh:p.refresh,accessUntil:p.accessUntil,clientProof:p.clientProof,linkedAt:Date.now(),checkedAt:Date.now(),unambiguous:current.length===1};
   await put(tx,key,'account:'+p.profile,a);await tx.delete('pending:'+d.session);return {account:accountView(a)};
  });
 }
 if(d.action==='disconnect'){const p=profile(d.profile);check(d.confirm===true,'Confirm local disconnect.');await s.delete('account:'+p);await s.delete('pending:'+d.session);return {ok:true}}
 if(d.action==='diagnostic'){const a=await identity(s,key,e,profile(d.profile));return {account:accountView(a),unambiguous:a.unambiguous,verified:true,writesEnabled:false}}
 if(d.action==='comments'){
  const a=await identity(s,key,e,profile(d.profile));check(a.scopes.includes(commentScope),'Comment read scope was not granted. Reauthorize if wanted.');
  // This is deliberately one page, public video comments only, no writing.
  await reserve(s,key);const data=await graph(a.access,'commentThreads',{part:'snippet',allThreadsRelatedToChannelId:a.channel.id,moderationStatus:'published',textFormat:'plainText',order:'time',maxResults:'20',fields:'items(id,snippet(channelId,videoId,topLevelComment(id,snippet(authorDisplayName,textOriginal,textDisplay,publishedAt)),totalReplyCount))'});
  check(Array.isArray(data.items),'Comment list not returned.');
  return {channel:a.channel,comments:data.items.filter(t=>t.snippet?.channelId===a.channel.id&&typeof t.snippet?.videoId==='string').map(t=>({id:String(t.snippet.topLevelComment?.id||''),videoId:t.snippet.videoId,author:String(t.snippet.topLevelComment?.snippet?.authorDisplayName||'').slice(0,150),text:String(t.snippet.topLevelComment?.snippet?.textOriginal||t.snippet.topLevelComment?.snippet?.textDisplay||'').slice(0,2000),publishedAt:t.snippet.topLevelComment?.snippet?.publishedAt,totalReplyCount:t.snippet.totalReplyCount||0}))};
 }
 throw new YouTubeError('Unsupported action. Publishing and replying are not enabled.');
}
