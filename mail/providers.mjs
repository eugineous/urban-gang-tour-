import {randomUUID} from 'node:crypto';
import {address,check,MailError} from './letter.mjs';

const google='https://gmail.googleapis.com/gmail/v1/users/me';
const graph='https://graph.microsoft.com/v1.0/me';
export const gmailScope='https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.settings.basic';
export function config(env,provider){
 const region=env.ZOHO_REGION||'com';
 check(['com','eu','in','com.au','jp','ca','sa'].includes(region),'Unsupported Zoho region.');
 const zoho='https://accounts.zoho.'+region+'/oauth/v2';
 const ms='https://login.microsoftonline.com/common/oauth2/v2.0';
 const options={
  gmail:{id:env.GOOGLE_OAUTH_CLIENT_ID,secret:env.GOOGLE_OAUTH_CLIENT_SECRET,token:'https://oauth2.googleapis.com/token',scope:gmailScope},
  zoho:{id:env.ZOHO_CLIENT_ID,secret:env.ZOHO_CLIENT_SECRET,auth:zoho+'/auth',token:zoho+'/token',api:'https://mail.zoho.'+region+'/api',scope:'ZohoMail.accounts.READ,ZohoMail.messages.READ,ZohoMail.messages.CREATE,ZohoMail.folders.READ'},
  outlook:{id:env.MICROSOFT_CLIENT_ID,secret:env.MICROSOFT_CLIENT_SECRET,auth:ms+'/authorize',token:ms+'/token',scope:'offline_access User.Read Mail.Read Mail.Send'}
 };
 check(Object.hasOwn(options,provider));return options[provider];
}
export function localSender(env){
 if(!env.RESEND_API_KEY)return null;
 const raw=env.BOOKINGS_FROM||'admin@urbangangtour.co.ke';
 const email=address(raw.match(/<([^<>]+)>$/)?.[1]||raw);
 return email.endsWith('@urbangangtour.co.ke')?{provider:'resend',email,addresses:[email],id:'official'}:null;
}
async function request(url,init={},sending=false){
 let res;
 try{res=await fetch(url,{...init,redirect:'manual',signal:AbortSignal.timeout(15000)})}
 catch{if(sending)throw Error('uncertain');throw new MailError('Mail provider unreachable. Try again.')}
 if(!res.ok){
  if(sending&&(res.status>=500||res.status===408))throw Error('uncertain');
  const error=new MailError(res.status===429?'Provider limit reached. Wait before sending again.':
   res.status===401||res.status===403?'Mailbox access denied. Reconnect and check permissions.':'Provider declined the request. Check account settings.');
  if(res.status===429){
   const retry=res.headers.get('Retry-After'),seconds=Number(retry),when=Date.parse(retry);
   error.retryAfterMs=Math.max(60000,retry&&Number.isFinite(seconds)?seconds*1000:Number.isFinite(when)?when-Date.now():0);
  }
  throw error;
 }
 if(res.status===202||res.status===204)return {};
 const data=await res.json();
 if(data.status?.code&&Number(data.status.code)>=400)throw new MailError('Zoho declined the request.');
 return data;
}
export async function grant(settings,form){
 const data=await request(settings.token,{method:'POST',body:new URLSearchParams({client_id:settings.id,client_secret:settings.secret,...form})});
 check(data.access_token,'No access token. Reconnect the account.');
 return data;
}
function api(account,token,env){
 const zoho=account.provider==='zoho';
 const base=zoho?config(env,'zoho').api:account.provider==='gmail'?google:graph;
 return (path,body)=>request(base+path,{headers:{Authorization:(zoho?'Zoho-oauthtoken ':'Bearer ')+token,...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{method:'POST',body:JSON.stringify(body)}:{})},!!body);
}
export async function identify(provider,token,env){
 const get=api({provider},token,env);
 let email,aliases=[],accountId='';
 if(provider==='gmail'){
  const profile=await get('/profile');
  email=address(profile.emailAddress);
  const list=await get('/settings/sendAs');
  aliases=list.sendAs.filter(a=>a.verificationStatus==='accepted').map(a=>a.sendAsEmail);
 }else if(provider==='zoho'){
  const {data}=await get('/accounts');
  const profile=data.find(x=>x.type==='ZOHO_ACCOUNT'&&x.enabled!==false);
  check(profile,'No enabled Zoho mailbox found.');
  email=address(profile.primaryEmailAddress);accountId=String(profile.accountId);
  check(/^\d+$/.test(accountId));
  aliases=(profile.emailAddress||[]).filter(a=>a.isConfirmed&&a.isAlias).map(a=>a.mailId);
 }else{
  const profile=await get('?$select=mail,userPrincipalName');email=address(profile.mail||profile.userPrincipalName);
 }
 const addresses=new Set([email]);
 for(const alias of aliases){try{addresses.add(address(alias))}catch{/* Ignore unsupported sender formats. */}}
 return {provider,email,accountId,addresses:[...addresses]};
}
function header(headers,name){return (headers||[]).find(h=>h.name.toLowerCase()===name.toLowerCase())?.value||''}
// Provider previews and HTML parts may contain entities. Decode exactly once,
// after removing markup. The Mail Studio renders these values using textContent;
// actual MIME text/plain parts must not be passed through this conversion.
const namedEntities=Object.freeze({
 amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ensp:' ',emsp:' ',
 ndash:'–',mdash:'—',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…',
 bull:'•',middot:'·',copy:'©',reg:'®',trade:'™',euro:'€',pound:'£',
 yen:'¥',cent:'¢',laquo:'«',raquo:'»',times:'×',divide:'÷'
});
function decodeEntities(source){
 return source.replace(/&(#(?:[xX][0-9a-fA-F]+|[0-9]+)|[a-zA-Z][a-zA-Z0-9]*);/g,(original,name)=>{
  if(name[0]!=='#')return Object.hasOwn(namedEntities,name)?namedEntities[name]:original;
  const hex=name[1]==='x'||name[1]==='X',code=Number.parseInt(name.slice(hex?2:1),hex?16:10);
  if(!Number.isFinite(code)||code===0||code>0x10ffff||(code>=0xd800&&code<=0xdfff))return '�';
  return code===160?' ':String.fromCodePoint(code);
 });
}
function plain(source){
 const stripped=String(source||'').slice(0,150000).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<br\s*\/?>|<\/p>/gi,'\n').replace(/<[^>]+>/g,'');
 return decodeEntities(stripped).trim();
}
function part(node,type){
 if(node.filename)return '';
 if(node.mimeType===type&&node.body?.data)return Buffer.from(node.body.data.slice(0,200000),'base64url').toString();
 for(const item of node.parts||[]){const text=part(item,type);if(text)return text}
 return '';
}
function gmailMessage(m){
 const headers=m.payload.headers;
 return {id:m.id,thread:m.threadId,from:header(headers,'From'),subject:header(headers,'Subject'),date:Number(m.internalDate),snippet:plain(m.snippet),messageId:header(headers,'Message-ID')};
}
export async function inbox(account,token,env,cursor){
 const get=api(account,token,env);
 const page=String(cursor||'').slice(0,500);
 if(account.provider==='gmail'){
  const list=await get('/messages?labelIds=INBOX&maxResults=10'+(page?'&pageToken='+encodeURIComponent(page):''));
  const messages=[];
  for(let i=0;i<(list.messages||[]).length;i+=4){
   const batch=list.messages.slice(i,i+4);
   const rows=await Promise.all(batch.map(m=>get('/messages/'+encodeURIComponent(m.id)+'?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Message-ID')));
   messages.push(...rows.map(gmailMessage));
  }
  return {messages,next:list.nextPageToken||''};
 }
 const offset=Number(page||0);
 check(Number.isInteger(offset)&&offset>=0&&offset<=100000);
 if(account.provider==='zoho'){
  const base='/accounts/'+account.accountId;
  const folders=await get(base+'/folders');
  const folder=folders.data.find(f=>String(f.folderType).toLowerCase()==='inbox'||f.folderName==='Inbox');
  check(folder,'Zoho Inbox folder unavailable.');
  const data=await get(base+'/messages/view?folderId='+encodeURIComponent(folder.folderId)+'&start='+(offset+1)+'&limit=20');
  const messages=data.data.map(m=>({id:String(m.messageId),folder:String(m.folderId),from:m.fromAddress,subject:m.subject,date:Number(m.receivedTime),snippet:plain(m.summary)}));
  return {messages,next:messages.length===20?String(offset+20):''};
 }
 const data=await get('/mailFolders/inbox/messages?$top=20&$skip='+offset+'&$select=id,subject,from,receivedDateTime,bodyPreview&$orderby=receivedDateTime%20desc');
 return {messages:data.value.map(m=>({id:m.id,subject:m.subject,from:m.from?.emailAddress?.address,date:Date.parse(m.receivedDateTime),snippet:m.bodyPreview})),next:data['@odata.nextLink']?String(offset+20):''};
}
export async function readMessage(account,token,env,m){
 check(/^[A-Za-z0-9_=+\/-]{1,512}$/.test(m.id));
 const get=api(account,token,env),id=encodeURIComponent(m.id);
 if(account.provider==='gmail'){
  const data=await get('/messages/'+id+'?format=full');
  return part(data.payload,'text/plain')||plain(part(data.payload,'text/html'))||plain(data.snippet);
 }
 if(account.provider==='zoho'){
  check(/^\d+$/.test(m.folder));
  const data=await get('/accounts/'+account.accountId+'/folders/'+m.folder+'/messages/'+id+'/content');
  return plain(data.data.content);
 }
 const data=await get('/messages/'+id+'?$select=body');
 return plain(data.body.content);
}
const encoded=text=>Buffer.from(text).toString('base64');
export async function deliver(env,account,token,{from,to,subject,html,text,reply,unsubscribe,key,fromName}){
 const send=api(account,token,env);
 const unsubscribeHeaders=unsubscribe?{'List-Unsubscribe':'<'+unsubscribe+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}:{};
 if(account.provider==='resend'){
  const result=await request('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},
   body:JSON.stringify({from:'Urban Gang Tour <'+from+'>',to:[to],subject,html,text,headers:unsubscribeHeaders})},true);
  if(!result.id)throw Error('uncertain');
 }else if(account.provider==='gmail'){
  const boundary=randomUUID();
  const headers=['From: '+(fromName?'=?UTF-8?B?'+encoded(fromName)+'?=':'Urban Gang Tour')+' <'+from+'>','To: '+to,'Subject: =?UTF-8?B?'+encoded(subject)+'?=','MIME-Version: 1.0','Content-Type: multipart/alternative; boundary="'+boundary+'"'];
  if(reply?.messageId&&/^<[^<>\s]+>$/.test(reply.messageId))headers.push('In-Reply-To: '+reply.messageId,'References: '+(Array.isArray(reply.references)&&reply.references.length<=21&&reply.references.every(x=>/^<[^<>\s]{1,400}>$/.test(x))?reply.references.join(' '):reply.messageId));
  for(const [k,v] of Object.entries(unsubscribeHeaders))headers.push(k+': '+v);
  for(const [type,value] of [['plain',text],['html',html]])headers.push('','--'+boundary,'Content-Type: text/'+type+'; charset=UTF-8','Content-Transfer-Encoding: base64','',encoded(value).match(/.{1,76}/g).join('\r\n'));
  headers.push('--'+boundary+'--','');
  const data=await send('/messages/send',{raw:Buffer.from(headers.join('\r\n')).toString('base64url'),threadId:reply?.thread});
  if(typeof data.id!=='string'||!validProviderId(data.id)||fromName&&data.threadId!==reply?.thread)throw Error('uncertain');return {providerId:data.id,threadId:typeof data.threadId==='string'?data.threadId:null};
 }else if(account.provider==='zoho'){
  const result=await send('/accounts/'+account.accountId+'/messages'+(reply?'/'+encodeURIComponent(reply.id):''),{fromAddress:from,toAddress:to,subject,content:html,mailFormat:'html',...(reply?{action:'reply'}:{})});
  if(Number(result.status?.code)!==200)throw Error('uncertain');return {providerId:exactZohoId(result.data?.messageId)||null};
 }else{
  const message={subject,body:{contentType:'HTML',content:html},toRecipients:[{emailAddress:{address:to}}]};
  if(reply)await send('/messages/'+encodeURIComponent(reply.id)+'/reply',{message});
  else await send('/sendMail',{message,saveToSentItems:true});
 }
}

// This short-lived authorization is separate from ordinary inbox access.
// Only the linked company mailbox may receive a new alias.
export async function addZohoAlias(env,token,box,alias){
 const base=config(env,'zoho').api;
 const headers={Authorization:'Zoho-oauthtoken '+token};
 const profile=(await request(base+'/accounts',{headers})).data.find(a=>String(a.accountId)===box.accountId&&a.primaryEmailAddress?.toLowerCase()===box.email);
 check(profile&&profile.enabled!==false,'Approve with the administrator of the linked company mailbox.');
 const org=String(profile.zoid||profile.organizationId||profile.policyId?.zoid),user=String(profile.zuid);
 check(/^\d+$/.test(org)&&/^\d+$/.test(user),'Zoho did not return the organisation or mailbox ID.');
 const result=await request(base+'/organization/'+org+'/accounts/'+user,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({zuid:user,mode:'addEmailAlias',emailAlias:[alias]})},true);
 check(result.status?.code===200&&result.data?.some(row=>row[alias]),'Check the address in Zoho before trying again.');
}

function addressesIn(value){
 const raw=(Array.isArray(value)?value.flatMap(v=>typeof v==='object'&&v?[v.address,v.email,v.mailId]:[v]):[value]).filter(Boolean).join(',').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>');
 return [...new Set((raw.match(/[a-z0-9_+%.-]+@[a-z0-9.-]+\.[a-z]{2,63}/gi)||[]).map(x=>x.toLowerCase()))];
}
function historyDirection(row,account,contact){
 let sender;try{sender=address(String(row.from||'').match(/<([^<>]+)>\s*$/)?.[1]||row.from)}catch{return null}
 const own=new Set(account.addresses),recipients=addressesIn([row.to,row.cc,row.bcc].flat());
 if(sender===contact)return 'inbound';
 if(own.has(sender)&&recipients.includes(contact))return 'sent';
 return null;
}
export async function correspondentHistory(account,token,env,contact,cursor,requireRawEmpty=false){
 contact=address(contact);check(['gmail','zoho'].includes(account.provider));
 const get=api(account,token,env),page=cursor||{};let rows=[],next=null;
 if(requireRawEmpty)check(account.provider==='zoho'&&!cursor,'Exact Zoho first-page search required.');
 if(account.provider==='gmail'){
  const params=new URLSearchParams({q:'{from:'+contact+' to:'+contact+' cc:'+contact+' bcc:'+contact+'} -in:drafts -in:spam -in:trash',maxResults:'10'});
  if(page.token){check(typeof page.token==='string'&&page.token.length<=2000);params.set('pageToken',page.token)}
  const listing=await get('/messages?'+params);
  for(let i=0;i<(listing.messages||[]).length;i+=4){
   const full=await Promise.all(listing.messages.slice(i,i+4).map(m=>get('/messages/'+encodeURIComponent(m.id)+'?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Bcc&metadataHeaders=Subject&metadataHeaders=Message-ID')));
   rows.push(...full.filter(m=>!(m.labelIds||[]).some(l=>['DRAFT','SPAM','TRASH'].includes(l))).map(m=>({...gmailMessage(m),to:header(m.payload.headers,'To'),cc:header(m.payload.headers,'Cc'),bcc:header(m.payload.headers,'Bcc')})));
  }
  if(listing.nextPageToken)next={token:listing.nextPageToken};
 }else{
  const start=page.start??1,until=page.until??Date.now();
  check(Number.isSafeInteger(start)&&start>=1&&start<=100000&&Number.isSafeInteger(until)&&until>0&&until<=Date.now());
  const base='/accounts/'+account.accountId;
  const params=new URLSearchParams({searchKey:'sender:'+contact+'::or:to:'+contact+'::or:cc:'+contact,start:String(start),limit:'20',includeto:'true',receivedTime:String(until)});
  const [listing,folders]=await Promise.all([get(base+'/messages/search?'+params),get(base+'/folders')]);
  check(Array.isArray(listing.data),'Zoho search response unavailable.');check(Array.isArray(folders.data),'Zoho folders unavailable.');
  const drafts=new Set(folders.data.filter(f=>['draft','drafts','spam','trash'].includes(String(f.folderType||f.folderName||'').toLowerCase())).map(f=>String(f.folderId)));
  const messages=listing.data;
  if(requireRawEmpty){check(Number(listing.status?.code)===200&&Number(folders.status?.code)===200,'Explicit provider search coverage unavailable.');const declaredMore=listing.hasMore===true||listing.moreRecords===true||listing.has_more===true||!!listing.next||!!listing.nextPageToken||!!listing.nextPage||Number(listing.totalCount||0)>messages.length;return {messages:[],next:declaredMore?{unknown:true}:null,rawHits:messages.length};}
  rows=messages.filter(m=>!drafts.has(String(m.folderId))).map(m=>({id:String(m.messageId),folder:String(m.folderId),from:m.fromAddress,to:m.toAddress,cc:m.ccAddress,bcc:m.bccAddress,subject:m.subject,date:Number(m.receivedTime||m.receivedtime||m.sentDateInGMT),snippet:plain(m.summary),messageId:m.internetMessageId||''}));
  if(messages.length===20&&start<=99980)next={start:start+20,until};
 }
 const messages=rows.map(r=>({...r,direction:historyDirection(r,account,contact)})).filter(r=>r.direction&&Number.isFinite(r.date)&&r.date>0&&r.id);
 return {messages,next};
}

// Explicit owner-selected Gmail thread; only the signed mailbox/message reference
// supplies the thread identifier. No automatic thread expansion or provider writes.
export async function readGmailThread(account,token,env,m){
 check(account.provider==='gmail'&&typeof m.thread==='string'&&/^[A-Za-z0-9_=+\/-]{1,512}$/.test(m.thread),'Gmail thread ID unavailable.');
 const d=await api(account,token,env)('/threads/'+encodeURIComponent(m.thread)+'?format=full');
 check(d.id===m.thread&&Array.isArray(d.messages)&&d.messages.some(r=>r.id===m.id&&r.threadId===m.thread),'Thread did not match selected message.');
 const valid=d.messages.filter(r=>r.threadId===m.thread&&!(r.labelIds||[]).some(l=>['DRAFT','SPAM','TRASH'].includes(l))&&r.payload?.headers).sort((a,b)=>Number(a.internalDate)-Number(b.internalDate));
 const rows=valid.slice(-40).map(r=>({...gmailMessage(r),to:header(r.payload.headers,'To'),cc:header(r.payload.headers,'Cc'),bcc:header(r.payload.headers,'Bcc'),direction:(r.labelIds||[]).includes('SENT')?'sent':'received',body:(part(r.payload,'text/plain')||plain(part(r.payload,'text/html'))||plain(r.snippet)).slice(0,12000)}));
 return {messages:rows,truncated:valid.length>40,excluded:d.messages.length-valid.length};
}


// Fail-closed provider proof for a narrow owner-authorized routine reply.
function routineAddress(value){const raw=String(value||'').trim(),matches=addressesIn(raw);if(matches.length!==1||/[\r\n,;]/.test(raw.replace(/^[^<>]*<[^<>]+>$/,'')))return null;try{return address(raw.match(/<([^<>]+)>\s*$/)?.[1]||raw)}catch{return null}}
function headerBag(rows){check(Array.isArray(rows),'Mail header evidence unavailable.');const map=new Map();for(const row of rows){check(typeof row?.name==='string'&&typeof row?.value==='string','Mail header evidence incomplete.');const k=row.name.toLowerCase();if(!map.has(k))map.set(k,[]);map.get(k).push(row.value);}return map;}
const first=(h,key)=>h.get(key)?.length===1?h.get(key)[0]:'';
const messageIdOK=x=>typeof x==='string'&&/^<[^<>\s]{1,400}>$/.test(x);
function routineHeaderEvidence(h,account,m){
 const from=first(h,'from'),to=first(h,'to'),subject=first(h,'subject'),messageId=first(h,'message-id'),sender=routineAddress(from),recipient=routineAddress(to);
 check(sender&&recipient===account.email&&!account.addresses.includes(sender)&&sender===routineAddress(m.from)&&subject===m.subject&&messageIdOK(messageId),'Inbound sender, recipient, subject or message ID could not be verified.');
 check(!h.has('cc')&&!h.has('bcc')&&(!h.has('reply-to')||routineAddress(first(h,'reply-to'))===sender),'Group or alternate reply address requires owner review.');
 check(!/(?:no[._-]?reply|do[._-]?not[._-]?reply|mailer[._-]?daemon|postmaster|bounce|notifications?|automated|alerts?)@/i.test(sender),'Automated sender requires owner review.');
 check(!['list-id','list-unsubscribe','list-post','x-auto-response-suppress','x-autoreply','x-autorespond','x-failed-recipients','resent-from','resent-to'].some(k=>h.has(k))&&(!h.has('auto-submitted')||first(h,'auto-submitted').toLowerCase()==='no')&&!/bulk|list|junk|auto_reply/i.test(first(h,'precedence'))&&first(h,'return-path')!=='<>','Automated, mailing-list or bounce message requires owner review.');
 check(!/[\r\n]/.test(subject)&&subject.length>0&&subject.length<=150,'Subject requires owner review.');
 const refs=first(h,'references').trim(),references=refs?refs.split(/\s+/):[];
 check(references.length<=20&&references.every(messageIdOK),'Conversation references incomplete.');if(m.messageId)check(m.messageId===messageId,'Inbound Message-ID changed.');
 const named=from.match(/^([\p{L}][\p{L} .'-]{1,50})\s*</u)?.[1]?.trim().split(/\s+/)[0],displayName=named&&/^[\p{L}]{2,24}$/u.test(named)?named:null;
 return {sender,displayName,subject,messageId,inReplyTo:first(h,'in-reply-to'),references:[...new Set([...references,messageId])]};
}
function safeMime(node){if(!node||typeof node.mimeType!=='string'||node.filename||node.body?.attachmentId)return false;if(node.mimeType==='multipart/alternative')return Array.isArray(node.parts)&&node.parts.length>0&&node.parts.every(safeMime);return ['text/plain','text/html'].includes(node.mimeType)&&!(node.parts||[]).length;}
const validProviderId=x=>typeof x==='string'&&/^[A-Za-z0-9_=+\/-]{1,512}$/.test(x);
const exactZohoId=x=>typeof x==='string'&&/^\d+$/.test(x)?x:Number.isSafeInteger(x)&&x>=0?String(x):null;
export async function verifyRoutineInbound(account,token,env,m){
 check(['gmail','zoho'].includes(account.provider)&&account.addresses.includes(account.email)&&validProviderId(m.id)&&Number.isFinite(m.date)&&m.date>Date.now()-14*86400000&&m.date<=Date.now()+60000,'Recent exact inbound message required; older messages need review.');
 const get=api(account,token,env);
 if(account.provider==='gmail'){
  check(validProviderId(m.thread),'Exact Gmail thread unavailable.');const thread=await get('/threads/'+encodeURIComponent(m.thread)+'?format=full');
  check(thread.id===m.thread&&Array.isArray(thread.messages)&&thread.messages.length>0&&thread.messages.length<=40,'Gmail thread evidence incomplete.');const messages=thread.messages;
  check(messages.every(r=>r.threadId===m.thread&&validProviderId(r.id)&&Array.isArray(r.labelIds)&&Number.isFinite(Number(r.internalDate))&&r.payload?.headers),'Gmail thread metadata incomplete.');
  const target=messages.find(r=>r.id===m.id);check(target&&Number(target.internalDate)===m.date&&target.labelIds.includes('INBOX')&&!target.labelIds.some(l=>['SENT','DRAFT','SPAM','TRASH'].includes(l)),'Message is no longer a current inbound Inbox item.');
  check(!messages.some(r=>r.id!==m.id&&(Number(r.internalDate)>=m.date||r.labelIds.includes('DRAFT'))),'There is a newer message, sent response or pending draft.');
  check(safeMime(target.payload),'Attachments, forwarded or protected content requires owner review.');
  const proof=routineHeaderEvidence(headerBag(target.payload.headers),account,m),body=part(target.payload,'text/plain')||plain(part(target.payload,'text/html'));check(body&&body.length<=1000,'Message text requires owner review.');
  const previous=messages.filter(r=>r.id!==m.id).map(r=>({subject:header(r.payload.headers,'Subject'),body:safeMime(r.payload)?part(r.payload,'text/plain')||plain(part(r.payload,'text/html')):'',safe:safeMime(r.payload),sent:r.labelIds.includes('SENT')}));
  const q=new URLSearchParams({q:'in:sent to:'+proof.sender+' after:'+Math.floor(m.date/1000),maxResults:'1'});const sent=await get('/messages?'+q);
  check((Array.isArray(sent.messages)&&sent.messages.length===0||sent.messages===undefined&&sent.resultSizeEstimate===0)&&!sent.nextPageToken&&(!Number.isFinite(sent.resultSizeEstimate)||sent.resultSizeEstimate===0),'Sent-folder evidence indicates a reply or is incomplete.');
  return {...proof,body,previous,reply:{id:m.id,thread:m.thread,messageId:proof.messageId,references:proof.references}};
 }
 check(/^\d+$/.test(m.id)&&/^\d+$/.test(m.folder)&&/^\d+$/.test(account.accountId),'Exact Zoho Inbox message unavailable.');
 const base='/accounts/'+account.accountId,path=base+'/folders/'+m.folder+'/messages/'+m.id;
 const [folders,details,headersResult,content]=await Promise.all([get(base+'/folders'),get(path+'/details'),get(path+'/header?raw=false'),get(path+'/content')]);
 check(Array.isArray(folders.data)&&folders.data.some(f=>exactZohoId(f.folderId)===m.folder&&String(f.folderType||f.folderName).toLowerCase()==='inbox'),'Message is no longer a verified Zoho Inbox item.');
 const d=details.data,rawHeaders=headersResult.data?.headerContent;
 check(d&&exactZohoId(d.messageId)===m.id&&exactZohoId(d.folderId)===m.folder&&Number(d.receivedTime)===m.date&&String(d.status2)==='0'&&String(d.hasAttachment)==='0'&&String(d.hasInline).toLowerCase()==='false'&&d.subject===m.subject,'Zoho current message, unreplied status or attachment proof unavailable.');
 check(rawHeaders&&typeof rawHeaders==='object'&&!Array.isArray(rawHeaders),'Zoho exact header evidence unavailable.');
 const headerRows=[];for(const [name,values] of Object.entries(rawHeaders)){check(Array.isArray(values)&&values.every(v=>typeof v==='string'),'Zoho header evidence malformed.');for(const value of values)headerRows.push({name,value});}
 const proof=routineHeaderEvidence(headerBag(headerRows),account,m);
 check(routineAddress(d.fromAddress)===proof.sender&&routineAddress(decodeEntities(String(d.toAddress||'')))===account.email&&(!d.ccAddress||d.ccAddress==='Not Provided')&&(!d.bccAddress||d.bccAddress==='Not Provided'),'Zoho exact single-recipient evidence unavailable.');
 const excluded=new Map(folders.data.filter(f=>['draft','drafts','spam','trash'].includes(String(f.folderType||f.folderName).toLowerCase())).map(f=>[exactZohoId(f.folderId),String(f.folderType||f.folderName)]));
 let found=false,finished=false;const upper=Date.now();
 for(let start=1;start<=21;start+=20){const params=new URLSearchParams({searchKey:'sender:'+proof.sender+'::or:to:'+proof.sender,start:String(start),limit:'20',includeto:'true',receivedTime:String(upper)});const result=await get(base+'/messages/search?'+params);check(Array.isArray(result.data)&&result.data.length<=20,'Zoho correspondent search unavailable.');
  for(const row of result.data){const id=exactZohoId(row.messageId),folder=exactZohoId(row.folderId),at=Number(row.receivedTime||row.receivedtime||row.sentDateInGMT);check(id&&folder&&Number.isFinite(at)&&at>0,'Zoho correspondent metadata incomplete.');
   if(excluded.has(folder)){check(!/draft/i.test(excluded.get(folder)),'A pending draft needs owner review.');continue;}
   const sender=routineAddress(row.fromAddress),recipients=addressesIn(row.toAddress);check(sender&&recipients.length,'Zoho correspondent participants unavailable.');
   if(id===m.id){check(folder===m.folder&&sender===proof.sender&&recipients.length===1&&recipients[0]===account.email&&String(row.status2)==='0','Zoho current reply evidence changed.');found=true;continue;}
   if(at>=m.date&&(sender===proof.sender||account.addresses.includes(sender)&&recipients.includes(proof.sender)))check(false,'There is newer inbound or sent correspondence; review manually.');
  }if(result.data.length<20){finished=true;break;}
 }
 check(found&&finished,'Zoho full bounded correspondent reconciliation unavailable.');
 const body=typeof content.data?.content==='string'?plain(content.data.content):'';check(body&&body.length<=1000,'Message text requires owner review.');
 check(!proof.inReplyTo&&!proof.references.slice(0,-1).length,'Zoho earlier thread context needs owner review.');
 return {...proof,body,previous:[],reply:{id:m.id,messageId:proof.messageId,references:proof.references}};
}
