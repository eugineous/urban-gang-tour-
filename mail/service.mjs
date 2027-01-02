import {outreachEnvelope} from '../ai-ops/outreach.mjs';
import {routineActions,routineMailAction,routineRecordedKey,manualReplyKey,routineRfcKey,manualRfcKey} from './routine-reply.mjs';
import {randomUUID} from 'node:crypto';
import {mac,seal,unseal} from '../control-approval.mjs';
import {addZohoAlias,config,grant,identify,deliver,inbox,localSender,readMessage,correspondentHistory,readGmailThread} from './providers.mjs';
import {site,cleanStyle,defaults,day,resolveTheme,renderLetter,MailError,address,line,check} from './letter.mjs';

const week=7*86400000,dispatchInterval=1000,dispatchLease=90000;
export const mailHeaders={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY'};
export const response=(data,status=200)=>Response.json(data,{status,headers:mailHeaders});
const expire=(storage,when)=>storage.getAlarm().then(old=>!old||old>when?storage.setAlarm(when):undefined);
export async function mailAlarm(storage){
 await storage.transaction(async tx=>{
  let next=Infinity;
  for(const prefix of ['job:','nonce:','count:','reply-source:','reply-rfc:']){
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
const participantText=x=>Array.isArray(x)?x.map(participantText).filter(Boolean).join(', ').slice(0,2000):x&&typeof x==='object'?String(x.address||x.email||x.mailId||'').slice(0,350):String(x||'').slice(0,2000);
const summary=job=>({id:job.id,subject:job.subject,from:job.from,created:job.created,entries:job.entries,theme:job.theme,group:job.group,...(job.routine?{routine:true,actor:'Dot routine reply'}:{})});
export async function mailAction(storage,env,data){
 let {action}=data;const {session,origin}=data;
 const outreachAction=['outreach_review','outreach_approve','outreach_next'].includes(action);
 if(outreachAction){check(typeof data.outreachId==='string'&&data.outreachId.length<=100&&data.expires>Date.now()&&data.expires<=Date.now()+30000&&typeof data.proof==='string'&&data.proof===mac(env.SESSION_SECRET,outreachEnvelope(data)),'Outreach grant unavailable.');action=action.slice('outreach_'.length);}
 const key=mac(env.SESSION_SECRET,'mail-v1:'+env.CONTROL_ROOM_APPROVER.trim().toLowerCase());
 const put=(tx,id,value,until=0)=>tx.put(id,{until,box:seal(key,value)});
 const get=async(tx,id)=>{
  const row=await tx.get(id);
  return row&&(!row.until||row.until>Date.now())?unseal(key,row.box):null;
 };
 const list=async(prefix,limit)=>[...await storage.list({prefix,limit,reverse:true}).then(m=>m.values())].filter(r=>!r.until||r.until>Date.now()).map(r=>unseal(key,r.box));
 const suppression=email=>'stop:'+mac(env.SESSION_SECRET,'optout:'+email);
 const prospectKey=email=>'prospect:'+mac(key,'school-prospect:'+email);
 const relationship=['contacted','warm','inbound','replied'];
 const saveProspect=async(tx,r,mailboxId='')=>{
  const id=prospectKey(r.email),prior=await get(tx,id);
  const evidence={source:r.source,date:r.date,mailbox:mailboxId};
  const evidenceList=[...prior?.evidence||[]].filter(e=>JSON.stringify(e)!==JSON.stringify(evidence)).slice(-4);
  const status=prior&&relationship.indexOf(prior.status)>relationship.indexOf(r.status)?prior.status:r.status;
  const row={email:r.email,school:prior?.school||r.school,status,date:[r.date,prior?.date||''].sort().at(-1),evidence:[...evidenceList,evidence],mailboxes:[...new Set([...(prior?.mailboxes||[]),...(mailboxId?[mailboxId]:[])])],updatedAt:Date.now()};
  await put(tx,id,row);
  return {added:!prior,row};
 };
 if(action==='prospect_import'){
  check(data.verified===true,'Confirm these are verified school contacts.');
  check(Array.isArray(data.rows)&&data.rows.length&&data.rows.length<=100,'Import between 1 and 100 school contacts.');
  const contacts=data.rows.map(r=>({school:line(r.school,140),email:address(r.email),status:line(r.status,20),source:line(r.source,400),date:line(r.date,10)}));
  check(contacts.every(r=>r.school&&r.source&&relationship.includes(r.status)&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isFinite(Date.parse(r.date))&&new Date(r.date).toISOString().startsWith(r.date)),'Check school name, email, relationship, source and date.');
  return storage.transaction(async tx=>{let added=0,updated=0;for(const r of contacts){if((await saveProspect(tx,r)).added)added++;else updated++}return {added,updated}});
 }
 if(action==='prospect_save'){
  let m;try{m=unseal(key,data.ref)}catch{throw new MailError('Refresh the original authorised mailbox and message.')}
  check(m&&m.box===data.id&&m.expires>Date.now(),'Refresh the original authorised mailbox and message.');
  const box=await get(storage,'box:'+m.box);
  check(box&&['gmail','zoho'].includes(box.provider),'Original mailbox unavailable.');
  const school=line(data.school,140);check(school,'Enter the verified school name.');
  const email=address(String(m.from||'').match(/<([^<>]+)>\s*$/)?.[1]||m.from);
  check(!box.addresses.includes(email),'This is your own sender, not a school contact.');
  const date=Number.isFinite(m.date)&&Number.isFinite(new Date(m.date).getTime())?new Date(m.date).toISOString().slice(0,10):day();
  const r={school,email,status:'inbound',date,source:'Inbound message: '+String(m.subject||'No subject').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,280)};
  return (await storage.transaction(tx=>saveProspect(tx,r,box.id))).row;
 }
 if(action==='prospect_list'){
  const cursor=data.cursor;check(cursor===undefined||typeof cursor==='string'&&/^prospect:[a-f0-9]{64}$/.test(cursor),'Invalid contact page.');
  const page=[...await storage.list({prefix:'prospect:',limit:101,...(cursor?{startAfter:cursor}:{})})];
  const filter=data.id;
  const rows=await Promise.all(page.slice(0,100).map(async ([,v])=>{
   const row=unseal(key,v.box);
   if(filter&&!row.mailboxes.includes(filter))return null;
   return filter?{...row,evidence:row.evidence.filter(x=>x.mailbox===filter),mailboxes:[filter]}:row;
  }));
  return {rows:rows.filter(Boolean),next:page.length>100?page[99][0]:null};
 }
 const subscriberKey=email=>'newsletter:'+mac(key,'subscriber:'+email);
 const approvedSubscribers=async emails=>{
  check(Array.isArray(emails)&&emails.length>0&&emails.length<=100,'Choose up to 100 school subscribers.');
  const unique=[...new Set(emails.map(address))];
  for(const email of unique){
   const row=await get(storage,subscriberKey(email));
   check(row&&row.active===true&&!await storage.get(suppression(email)),'Select active school subscribers. An address may have unsubscribed.');
  }
  return unique;
 };
 if(action==='newsletter_list'){
  const cursor=data.cursor;
  check(cursor===undefined||typeof cursor==='string'&&/^newsletter:[a-f0-9]{64}$/.test(cursor),'Invalid list page.');
  const page=[...await storage.list({prefix:'newsletter:',limit:101,...(cursor?{startAfter:cursor}:{})})];
  const rows=await Promise.all(page.slice(0,100).map(async ([,value])=>{
   const row=unseal(key,value.box);
   const stopped=!!await storage.get(suppression(row.email));
   return {...row,active:row.active&&!stopped,status:stopped?'unsubscribed':row.active?'subscribed':'removed'};
  }));
  return {rows,next:page.length>100?page[99][0]:null};
 }
 if(action==='newsletter_import'){
  check(data.consent===true,'Confirm recorded newsletter consent for every school.');
  check(Array.isArray(data.rows)&&data.rows.length>0&&data.rows.length<=100,'Add between 1 and 100 school contacts.');
  const rows=data.rows.map(r=>({school:line(r.school,140),email:address(r.email),source:line(r.source,240)}));
  check(rows.every(r=>r.school&&r.source),'Each school must have a name and consent source.');
  const counts=await storage.transaction(async tx=>{
   let added=0,existing=0,blocked=0;
   for(const r of rows){
    if(await tx.get(suppression(r.email))){blocked++;continue}
    const id=subscriberKey(r.email);
    if(await get(tx,id)){existing++;continue}
    await put(tx,id,{...r,active:true,subscribedAt:Date.now()});added++;
   }
   return {added,existing,blocked};
  });
  return counts;
 }
 if(action==='newsletter_remove'){
  const email=address(data.email),id=subscriberKey(email);
  await storage.transaction(async tx=>{
   const row=await get(tx,id);check(row,'School subscriber not found.');
   await put(tx,id,{...row,active:false,removedAt:Date.now()});
   await tx.put(suppression(email),true);
  });
  return {ok:true};
 }
 if(action==='newsletter_prepare')return {emails:await approvedSubscribers(data.emails)};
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
 if(routineActions.includes(action))return routineMailAction(data,{storage,env,key,get,put,account,access,style,bannerId,summary,expire,dispatchLease,dispatchInterval,week});
 if(action==='state'){
  const boxes=(await list('box:',12)).filter(a=>['gmail','zoho'].includes(a.provider));
  const jobs=(await list('job:',30)).sort((a,b)=>b.created-a.created);
  return {style,accounts:[...boxes,...(official?[official]:[])].map(accountView),jobs:jobs.map(summary),
   providers:['gmail','zoho'].map(name=>{const s=config(env,name);return {name,ready:!!(s.id&&s.secret),editable:!!configured[name]||!s.id}})};
 }
 if(action==='job_detail'){const job=await get(storage,'job:'+line(data.id,80));check(job,'Stored send record expired or unavailable.');return {job:summary(job),body:typeof job.body==='string'?job.body:null,reply:!!job.reply};}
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
 if(action==='history'){
  const a=await account(data.id);check(a.provider!=='resend','Choose a connected mailbox.');
  const contact=address(data.contact);
  check(!a.addresses.includes(contact),'Choose an external correspondent.');
  let page=null;
  if(data.cursor){
   check(typeof data.cursor==='string'&&data.cursor.length<=12000,'Invalid history page.');
   let saved;try{saved=unseal(key,data.cursor)}catch{throw new MailError('Refresh the history search.')}
   check(saved&&saved.box===a.id&&saved.contact===contact&&saved.expires>Date.now(),'Refresh the history search.');
   page=saved.page;
  }
  const result=await correspondentHistory(a,await access(a),env,contact,page);
  const expires=Date.now()+3600000;
  return {next:result.next?seal(key,{box:a.id,contact,page:result.next,expires}):null,messages:result.messages.map(m=>{
   const message={id:m.id,folder:m.folder,thread:m.thread,messageId:m.messageId,from:String(m.from||'').slice(0,350),subject:String(m.subject||'').slice(0,300),box:a.id,date:Number(m.date),direction:m.direction,expires};
   const stableId=mac(key,'history-copy:'+a.id+':'+m.id);
   const threadKey=m.thread?mac(key,'provider-thread:'+a.id+':'+m.thread):null;
   const duplicateKey=/^<[^<>\s]{1,512}>$/.test(m.messageId||'')?mac(key,'history-message:'+m.direction+':'+m.messageId):stableId;
   return {stableId,duplicateKey,threadKey,to:participantText(m.to),cc:participantText(m.cc),bcc:participantText(m.bcc),from:message.from,subject:message.subject,date:message.date,direction:m.direction,snippet:String(m.snippet||'').slice(0,170),ref:seal(key,message)};
  })};
 }
 if(action==='thread'){
  const a=await account(data.id);check(a.provider==='gmail','Exact provider thread view is available for Gmail.');
  let m;try{m=unseal(key,data.ref)}catch{throw new MailError('Refresh history to open the thread.')}
  check(m.box===a.id&&m.expires>Date.now()&&m.thread,'Refresh history to open the thread.');
  const result=await readGmailThread(a,await access(a),env,m);return {...result,messages:result.messages.map(r=>({from:String(r.from||'').slice(0,350),to:participantText(r.to),cc:participantText(r.cc),bcc:participantText(r.bcc),subject:String(r.subject||'').slice(0,300),date:r.date,direction:r.direction,body:r.body}))};
 }
 if(action==='inbox'||action==='read'){
  const a=await account(data.id);check(a.provider!=='resend');
  const token=await access(a);
  if(action==='inbox'){
   const result=await inbox(a,token,env,data.cursor);
   return {...result,messages:result.messages.map(m=>{
    const message={id:m.id,folder:m.folder,thread:m.thread,messageId:m.messageId,from:String(m.from||'').slice(0,350),subject:String(m.subject||'').slice(0,300),box:a.id,date:Number(m.date),expires:Date.now()+3600000};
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
  check(recipients.length&&recipients.length<=100,'Choose between 1 and 100 distinct recipients.');
  if(outreachAction){check(a.provider==='zoho'&&a.email==='admin@urbangangtour.co.ke'&&from===a.email&&recipients.length===1&&!data.ref&&!data.group&&!data.newsletter,'Use the exact official Zoho sender and a single approved recipient.');check(!await storage.get(suppression(recipients[0])),'Recipient has opted out.');const prior=(await list('job:',100)).some(j=>j.from===from&&j.entries?.some(e=>e.email===recipients[0]&&['ready','sending','accepted','unknown'].includes(e.status)));check(!prior,'An earlier send job exists. Reconcile the mailbox before outreach.');const history=await correspondentHistory(a,await access(a),env,recipients[0]);check(Array.isArray(history.messages)&&!history.messages.length&&!history.next,'Existing or incomplete correspondence requires a separate reviewed follow-up.');}
  const newsletter=data.newsletter===true;
  if(newsletter){check(a.provider==='zoho'&&from==='admin@urbangangtour.co.ke','Use the official connected Zoho mailbox for school newsletters.');await approvedSubscribers(recipients);}
  const group=newsletter||recipients.length>1||data.group===true;
  check(!group||data.consent===true,'Confirm permission for all group recipients.');
  let reply=null;
  if(data.ref){
   const m=unseal(key,data.ref);
   check(m.box===a.id&&m.expires>Date.now()&&m.direction!=='sent'&&!group&&address(m.from.match(/<([^<>]+)>\s*$/)?.[1]||m.from)===recipients[0],'Use the original mailbox and sender for a reply.');
   reply={id:m.id,thread:m.thread,messageId:m.messageId};
  }
  const now=Date.now();
  const id=now+'-'+randomUUID();
  const job={id,bannerId,created:now,...(outreachAction?{outreachId:data.outreachId}:{}),account:a.id,from,subject,body,reply,style,theme:resolveTheme(style),group,consent:group?true:false,entries:recipients.map(email=>({email,status:'ready'}))};
  check(Buffer.byteLength(JSON.stringify(job))<65000,'Shorten the message.');
  const preview=renderLetter(job,group?site+'/mail/unsubscribe':'');
  return {job:summary(job),html:preview.html,ticket:seal(key,{...job,session,expires:now+900000})};
 }
 if(action==='approve'){
  const draft=unseal(key,data.ticket);
  check(outreachAction?draft.outreachId===data.outreachId:!draft.outreachId,'Outreach approval must use the exact grant.');
  check(draft.expires>Date.now()&&draft.session===session,'Review this message again before sending.');
  const a=await account(draft.account);check(a.addresses.includes(draft.from));
  const job=await storage.transaction(async tx=>{
   if(draft.reply?.id){const auto=await get(tx,routineRecordedKey(key,draft.account,draft.reply.id)),rfc=routineRfcKey(key,draft.reply.messageId),other=rfc?await get(tx,rfc):null;check(![auto,other].some(x=>x&&['pending','accepted','unknown','sending'].includes(x.status)),'A routine reply attempt already exists. Check Sent before another reply.');}
   const found=await get(tx,'job:'+draft.id);
   if(found)return found;
   const dedupe='nonce:'+mac(key,JSON.stringify([draft.from,draft.subject,draft.body,draft.entries.map(e=>e.email).sort()]));
   const prior=await get(tx,dedupe);
   if(prior){const saved=await get(tx,'job:'+prior);if(saved){check(!outreachAction||saved.outreachId===data.outreachId,'A corresponding mail job already exists.');return saved}}
   const countKey='count:'+day();
   const count=await get(tx,countKey)||0;
   check(count+draft.entries.length<=100,'Daily limit reached. Review your sending history tomorrow.');
   await put(tx,countKey,count+draft.entries.length,Date.now()+172800000);
   await put(tx,dedupe,draft.id,Date.now()+(draft.group?week:900000));
   await put(tx,'job:'+draft.id,draft,draft.created+week);
   if(draft.reply?.id){await put(tx,manualReplyKey(key,draft.account,draft.reply.id),{jobId:draft.id,blocked:true},Date.now()+14*86400000);const rfc=manualRfcKey(key,draft.reply.messageId);if(rfc)await put(tx,rfc,{blocked:true},Date.now()+14*86400000);}
   return draft;
  });
  await expire(storage,Date.now()+901000);
  return {job:summary(job)};
 }
 if(action==='next'||action==='cancel'){
  const name='job:'+line(data.id,80);
  const claim=await storage.transaction(async tx=>{
   const job=await get(tx,name);check(job,'This send has expired.');
   check(action==='cancel'||(outreachAction?job.outreachId===data.outreachId:!job.outreachId),'Outreach dispatch requires the exact grant.');
   if(action==='cancel'){
    for(const entry of job.entries)if(entry.status==='ready')entry.status='cancelled';
    await put(tx,name,job,job.created+week);return {job};
   }
   const pending=job.entries.find(e=>e.status==='sending');
   if(pending){
    if(Date.now()-pending.at<dispatchLease)return {job,retryAfterMs:Math.max(250,dispatchLease-(Date.now()-pending.at))};
    pending.status='unknown';
   }
   if(job.reply?.id&&!job.routine){const auto=await get(tx,routineRecordedKey(key,job.account,job.reply.id)),rfc=routineRfcKey(key,job.reply.messageId),other=rfc?await get(tx,rfc):null;check(![auto,other].some(x=>x&&['pending','accepted','unknown','sending'].includes(x.status)),'A routine reply attempt already exists. Check Sent before another reply.');}
   for(const entry of job.entries){
    if(entry.status!=='ready')continue;
    if((job.group||job.outreachId)&&await tx.get(suppression(entry.email))){entry.status='unsubscribed';continue}
    const now=Date.now(),lease=await get(tx,'count:dispatch');
    if(lease?.until>now){await put(tx,name,job,job.created+week);return {job,retryAfterMs:lease.until-now}}
    const spendKey='count:attempted:'+day(),spent=await get(tx,spendKey)||0;
    if(spent>=100){await put(tx,name,job,job.created+week);return {job,halt:true,reason:'Daily sending limit reached. Resume tomorrow.'}}
    await put(tx,spendKey,spent+1,now+172800000);
    const dispatchId=randomUUID();
    await put(tx,'count:dispatch',{id:dispatchId,until:now+dispatchLease},now+86400000);
    entry.status='sending';entry.at=now;
    await put(tx,name,job,job.created+week);return {job,email:entry.email,dispatchId};
   }
   await put(tx,name,job,job.created+week);return {job};
  });
  const {job,email,dispatchId,retryAfterMs,halt,reason}=claim;
  if(!email)return {job:summary(job),...(retryAfterMs?{retryAfterMs}:{}),...(halt?{halt,reason}:{})};
  let status='accepted',error='',attempted=false,cooldown=dispatchInterval;
  try{
   const a=await account(job.account);check(a.addresses.includes(job.from),'Sender unavailable.');if(job.outreachId)check(a.provider==='zoho'&&a.email==='admin@urbangangtour.co.ke'&&job.from===a.email,'Exact outreach sender unavailable.');
   const token=await access(a);
   if(job.outreachId)check(outreachAction&&data.expires>Date.now(),'Outreach dispatch proof expired.');
   // Recheck immediately before dispatch; provider refresh may take time.
   if((job.group||job.outreachId)&&await storage.get(suppression(email)))status='unsubscribed';
   else{
    const unsubscribe=(job.group||job.outreachId)?site+'/mail/unsubscribe/'+seal(signatureKey(env.SESSION_SECRET),{email}):'';
    const message=renderLetter(job,unsubscribe);
    attempted=true;
    await deliver(env,a,token,{...message,from:job.from,to:email,subject:job.subject,reply:job.reply,unsubscribe,key:mac(key,job.id+':'+email)});
   }
  }catch(e){
   status=attempted&&!(e instanceof MailError)?'unknown':'failed';
   error=e instanceof MailError?e.message:status==='unknown'?'Check the sender’s Sent folder before retrying.':'Check the mailbox connection.';
   if(e instanceof MailError&&e.retryAfterMs)cooldown=Math.max(dispatchInterval,e.retryAfterMs);
  }
  const saved=await storage.transaction(async tx=>{
   const current=await get(tx,name);check(current);
   const entry=current.entries.find(e=>e.email===email);
   // A stale provider completion cannot overwrite a newer claim's pacing lease.
   if(entry.status==='sending')Object.assign(entry,{status,error});
   const lease=await get(tx,'count:dispatch');
   if(lease?.id===dispatchId)await put(tx,'count:dispatch',{id:dispatchId,until:Date.now()+cooldown},Date.now()+Math.max(86400000,cooldown+1000));
   await put(tx,name,current,current.created+week);return current;
  });
  return {job:summary(saved),...(cooldown>dispatchInterval?{halt:true,reason:'Provider limit reached. Sending paused. Resume after the provider allows it.',retryAfterMs:cooldown}:{})};
 }
 throw new MailError('Unknown action.');
}
