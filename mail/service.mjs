import {randomUUID} from 'node:crypto';
import {mac,seal,unseal} from '../control-approval.mjs';
import {addZohoAlias,config,grant,identify,deliver,inbox,localSender,readMessage} from './providers.mjs';
import {site,cleanStyle,defaults,day,resolveTheme,renderLetter,MailError,address,line,check} from './letter.mjs';

const week=7*86400000;
export const mailHeaders={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY'};
export const response=(data,status=200)=>Response.json(data,{status,headers:mailHeaders});
const expire=(storage,when)=>storage.getAlarm().then(old=>!old||old>when?storage.setAlarm(when):undefined);
export async function mailAlarm(storage){
 await storage.transaction(async tx=>{
  let next=Infinity;
  for(const prefix of ['job:','nonce:','count:']){
   for(const [key,row] of await tx.list({prefix})){
    if(row.until<=Date.now())await tx.delete(key);
    else next=Math.min(next,row.until);
   }
  }
  if(Number.isFinite(next))await tx.setAlarm(next);
 });
}
function signatureKey(key){return mac(key,'mail-unsubscribe-v1')}
export function optOutEmail(key,value){
 try{return address(unseal(signatureKey(key),value).email)}catch{return null}
}
const accountView=({id,email,addresses,provider})=>({id,email,addresses,provider});
const summary=job=>({id:job.id,subject:job.subject,from:job.from,created:job.created,entries:job.entries,theme:job.theme,group:job.group});
export async function mailAction(storage,env,data){
 const {action,session,origin}=data;
 const key=mac(env.SESSION_SECRET,'mail-v1:'+env.CONTROL_ROOM_APPROVER.trim().toLowerCase());
 const put=(tx,id,value,until=0)=>tx.put(id,{until,box:seal(key,value)});
 const get=async(tx,id)=>{
  const row=await tx.get(id);
  return row&&(!row.until||row.until>Date.now())?unseal(key,row.box):null;
 };
 const list=async(prefix,limit)=>[...await storage.list({prefix,limit,reverse:true}).then(m=>m.values())].filter(r=>!r.until||r.until>Date.now()).map(r=>unseal(key,r.box));
 const suppression=email=>'stop:'+mac(env.SESSION_SECRET,'optout:'+email);
 if(action==='unsubscribe'){
  const email=optOutEmail(env.SESSION_SECRET,data.token);
  check(email,'This link is invalid.');
  await storage.put(suppression(email),true);
  return {ok:true};
 }
 // Provider hosts are fixed in providers.mjs. Secrets never leave this object.
 const configured={};
 for(const provider of ['zoho']){
  const saved=await get(storage,'app:'+provider);
  if(saved&&!config(env,provider).id){
   configured[provider]=true;
   env=Object.assign(Object.create(env),provider==='zoho'
    ?{ZOHO_CLIENT_ID:saved.id,ZOHO_CLIENT_SECRET:saved.secret,ZOHO_REGION:saved.region}
    :{MICROSOFT_CLIENT_ID:saved.id,MICROSOFT_CLIENT_SECRET:saved.secret});
  }
 }
 if(action==='provider'){
  const provider=data.provider;
  check(provider==='zoho','Only Zoho provider configuration is supported.');
  check(configured[provider]||!config(env,provider).id,'This provider is managed by the server.');
  check(!(await list('box:',12)).some(a=>a.provider===provider),'Disconnect these mailboxes first.');
  if(data.remove===true)await storage.delete('app:'+provider);
  else{
   const id=line(data.clientId,256),secret=line(data.secret,1024),region=data.region||'com';
   check(id.length>=6&&secret.length>=8&&['com','eu','in','com.au','jp','ca','sa'].includes(region),'Check the application ID, secret and region.');
   await put(storage,'app:'+provider,{id,secret,region});
  }
  return {ok:true};
 }
 const official=localSender(env);
 if(action==='banner'){
  if(data.restore===true){await storage.delete('active-art');return {ok:true}}
  check(typeof data.image==='string'&&data.image.length<=106668,'Choose a banner up to 80 KB.');
  const bytes=Buffer.from(data.image,'base64');
  const type=bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':bytes.subarray(0,3).toString('hex')==='ffd8ff'?'image/jpeg':'';
  check(type&&bytes.length<=80000,'Choose a JPEG or PNG up to 80 KB.');
  const id=randomUUID();
  await storage.put({['art:'+id]:{bytes:Uint8Array.from(bytes)},'active-art':id});
  return {id};
 }
 const bannerId=await storage.get('active-art');
 const savedStyle=(await get(storage,'style'))||defaults;
 const style=savedStyle.name==='Urban Gang Tour'&&savedStyle.role==='Events & production'?{...savedStyle,name:defaults.name,role:defaults.role}:savedStyle;
 const account=async id=>{
  check(typeof id==='string'&&/^[a-z0-9-]{1,80}$/.test(id));
  const a=id==='official'?official:await get(storage,'box:'+id);
  check(a&&['gmail','zoho','resend'].includes(a.provider),'This mailbox is disconnected or no longer supported.');return a;
 };
 const access=async a=>{
  if(a.provider==='resend')return '';
  const settings=config(env,a.provider);
  check(settings.id&&settings.secret,'Provider configuration is incomplete.');
  if(a.access&&a.expires>Date.now()+60000)return a.access;
  const result=await grant(settings,{refresh_token:a.refresh,grant_type:'refresh_token'});
  await storage.transaction(async tx=>{
   const current=await get(tx,'box:'+a.id);
   check(current?.refresh===a.refresh,'The connection changed. Reload Mail.');
   await put(tx,'box:'+a.id,{...current,refresh:result.refresh_token||a.refresh,access:result.access_token,expires:Date.now()+Number(result.expires_in||3600)*1000});
  });
  return result.access_token;
 };
 if(action==='state'){
  const boxes=(await list('box:',12)).filter(a=>['gmail','zoho'].includes(a.provider));
  const jobs=(await list('job:',30)).sort((a,b)=>b.created-a.created);
  return {style,accounts:[...boxes,...(official?[official]:[])].map(accountView),jobs:jobs.map(summary),
   providers:['gmail','zoho'].map(name=>{const s=config(env,name);return {name,ready:!!(s.id&&s.secret),editable:!!configured[name]||!s.id}})};
 }
 if(action==='style'){
  const updated=cleanStyle(data.style);await put(storage,'style',updated);return {style:updated};
 }
 if(action==='sample'){
  const settings=cleanStyle(data.style);
  return renderLetter({bannerId,subject:'Preview',body:'Thank you for getting in touch. We look forward to working with you.',style:settings,from:official?.email||'admin@urbangangtour.co.ke',theme:resolveTheme(settings)});
 }
 if(action==='sync'){
  const a=await account(data.id);
  check(a.provider!=='resend');
  const info=await identify(a.provider,await access(a),env);
  check(info.email===a.email);
  await storage.transaction(async tx=>{
   const latest=await get(tx,'box:'+a.id);check(latest);
   await put(tx,'box:'+a.id,{...latest,...info});
  });
  return {ok:true};
 }
 if(action==='disconnect'){
  const a=await account(data.id);check(a.provider!=='resend');
  await storage.delete('box:'+a.id);return {ok:true};
 }
 if(action==='connect'||action==='callback'){
  let provider=data.provider,aliasRequest;
  if(action==='connect'){
   check(['gmail','zoho'].includes(provider),'Only Gmail and Zoho are supported.');
   const settings=config(env,provider);
   check(settings.id&&settings.secret,'Provider keys are missing.');
   if(provider!=='gmail'){
    if(data.alias){
     const box=await account(data.id);
     check(provider==='zoho'&&box.provider==='zoho'&&box.email.endsWith('@urbangangtour.co.ke'),'Use a connected company Zoho mailbox.');
     const alias=address(data.alias);
     check(alias.endsWith('@urbangangtour.co.ke')&&!box.addresses.includes(alias)&&data.confirm===true,'Confirm a new address for this domain.');
     aliasRequest={id:box.id,alias};
     settings.scope='ZohoMail.accounts.READ,ZohoMail.organization.accounts.UPDATE';
    }
    const state=randomUUID();
    await put(storage,'nonce:'+state,{provider,origin,session,aliasRequest},Date.now()+600000);
    await expire(storage,Date.now()+601000);
    return {url:settings.auth+'?'+new URLSearchParams({client_id:settings.id,scope:settings.scope,redirect_uri:origin+'/admin/mail/callback',state,response_type:'code',prompt:'consent',...(provider==='zoho'?{access_type:aliasRequest?'online':'offline'}:{})})};
   }
  }else{
   check(/^[a-f0-9-]{36}$/.test(data.state));
   const auth=await storage.transaction(async tx=>{
    const saved=await get(tx,'nonce:'+data.state);
    check(saved&&saved.session===session&&saved.origin===origin,'Connection expired. Please try again.');
    await tx.delete('nonce:'+data.state);return saved;
   });
   provider=auth.provider;aliasRequest=auth.aliasRequest;
  }
  check(['gmail','zoho'].includes(provider),'Only Gmail and Zoho are supported.');
  check(typeof data.code==='string'&&data.code.length>=8&&data.code.length<=4096);
  const settings=config(env,provider);
  const token=await grant(settings,{code:data.code,redirect_uri:provider==='gmail'?origin:origin+'/admin/mail/callback',grant_type:'authorization_code'});
  if(aliasRequest){
   const box=await account(aliasRequest.id);
   await addZohoAlias(env,token.access_token,box,aliasRequest.alias);
   return {alias:true};
  }
  const info=await identify(provider,token.access_token,env);
  const id=mac(key,provider+':'+info.email);
  const previous=await get(storage,'box:'+id);
  check(previous||(await storage.list({prefix:'box:',limit:12})).size<12,'Disconnect a mailbox before adding another.');
  const refresh=token.refresh_token||previous?.refresh;
  check(refresh,'No offline access. Reconnect and grant access to the mailbox.');
  const record={...info,id,refresh,access:token.access_token,expires:Date.now()+Number(token.expires_in||3600)*1000};
  await put(storage,'box:'+id,record);return {account:accountView(record)};
 }
 if(action==='inbox'||action==='read'){
  const a=await account(data.id);check(a.provider!=='resend');
  const token=await access(a);
  if(action==='inbox'){
   const result=await inbox(a,token,env,data.cursor);
   return {...result,messages:result.messages.map(m=>{
    const message={id:m.id,folder:m.folder,thread:m.thread,messageId:m.messageId,from:String(m.from||'').slice(0,350),subject:String(m.subject||'').slice(0,300),box:a.id,expires:Date.now()+3600000};
    return {from:message.from,subject:message.subject,date:m.date,snippet:String(m.snippet||'').slice(0,170),ref:seal(key,message)};
   })};
  }
  const m=unseal(key,data.ref);check(m.box===a.id&&m.expires>Date.now(),'Refresh the inbox to open this email.');
  return {body:String(await readMessage(a,token,env,m)||'').slice(0,100000)};
 }
 if(action==='review'){
  const a=await account(data.id);
  const from=address(data.from);check(a.addresses.includes(from),'Choose a verified sender.');
  const subject=line(data.subject,170);
  const body=String(data.body||'').trim();
  check(subject&&body&&body.length<=10000,'Enter a subject and up to 10,000 characters.');
  const recipients=[...new Set(String(data.to).split(/[,;\n]/).filter(s=>s.trim()).map(address))];
  check(recipients.length&&recipients.length<=50,'Choose between 1 and 50 recipients.');
  const group=recipients.length>1||data.group===true;
  check(!group||data.consent===true,'Confirm permission for all group recipients.');
  let reply=null;
  if(data.ref){
   const m=unseal(key,data.ref);
   check(m.box===a.id&&m.expires>Date.now()&&!group&&address(m.from.match(/<([^<>]+)>\s*$/)?.[1]||m.from)===recipients[0],'Use the original mailbox and sender for a reply.');
   reply={id:m.id,thread:m.thread,messageId:m.messageId};
  }
  const now=Date.now();
  const id=now+'-'+randomUUID();
  const job={id,bannerId,created:now,account:a.id,from,subject,body,reply,style,theme:resolveTheme(style),group,entries:recipients.map(email=>({email,status:'ready'}))};
  check(Buffer.byteLength(JSON.stringify(job))<65000,'Shorten the message.');
  const preview=renderLetter(job,group?site+'/mail/unsubscribe':'');
  return {job:summary(job),html:preview.html,ticket:seal(key,{...job,session,expires:now+900000})};
 }
 if(action==='approve'){
  const draft=unseal(key,data.ticket);
  check(draft.expires>Date.now()&&draft.session===session,'Review this message again before sending.');
  const a=await account(draft.account);check(a.addresses.includes(draft.from));
  const job=await storage.transaction(async tx=>{
   const found=await get(tx,'job:'+draft.id);
   if(found)return found;
   const dedupe='nonce:'+mac(key,JSON.stringify([draft.from,draft.subject,draft.body,draft.entries.map(e=>e.email).sort()]));
   const prior=await get(tx,dedupe);
   if(prior){const saved=await get(tx,'job:'+prior);if(saved)return saved}
   const countKey='count:'+day();
   const count=await get(tx,countKey)||0;
   check(count+draft.entries.length<=100,'Daily limit reached. Review your sending history tomorrow.');
   await put(tx,countKey,count+draft.entries.length,Date.now()+172800000);
   await put(tx,dedupe,draft.id,Date.now()+900000);
   await put(tx,'job:'+draft.id,draft,draft.created+week);
   return draft;
  });
  await expire(storage,Date.now()+901000);
  return {job:summary(job)};
 }
 if(action==='next'||action==='cancel'){
  const name='job:'+line(data.id,80);
  const claim=await storage.transaction(async tx=>{
   const job=await get(tx,name);check(job,'This send has expired.');
   if(action==='cancel'){
    for(const entry of job.entries)if(entry.status==='ready')entry.status='cancelled';
    await put(tx,name,job,job.created+week);return {job};
   }
   const pending=job.entries.find(e=>e.status==='sending');
   if(pending){
    if(Date.now()-pending.at<90000)return {job};
    pending.status='unknown';
   }
   for(const entry of job.entries){
    if(entry.status!=='ready')continue;
    if(job.group&&await tx.get(suppression(entry.email))){entry.status='unsubscribed';continue}
    entry.status='sending';entry.at=Date.now();
    await put(tx,name,job,job.created+week);return {job,email:entry.email};
   }
   await put(tx,name,job,job.created+week);return {job};
  });
  const {job,email}=claim;
  if(!email)return {job:summary(job)};
  let status='accepted',error='',attempted=false;
  try{
   const a=await account(job.account);check(a.addresses.includes(job.from),'Sender unavailable.');
   const token=await access(a);
   const unsubscribe=job.group?site+'/mail/unsubscribe/'+seal(signatureKey(env.SESSION_SECRET),{email}):'';
   const message=renderLetter(job,unsubscribe);
   attempted=true;
   await deliver(env,a,token,{...message,from:job.from,to:email,subject:job.subject,reply:job.reply,unsubscribe,key:mac(key,job.id+':'+email)});
  }catch(e){
   status=attempted&&!(e instanceof MailError)?'unknown':'failed';
   error=e instanceof MailError?e.message:status==='unknown'?'Check the sender’s Sent folder before retrying.':'Check the mailbox connection.';
  }
  const saved=await storage.transaction(async tx=>{
   const current=await get(tx,name);check(current);
   const entry=current.entries.find(e=>e.email===email);
   Object.assign(entry,{status,error});
   await put(tx,name,current,current.created+week);return current;
  });
  return {job:summary(saved)};
 }
 throw new MailError('Unknown action.');
}
