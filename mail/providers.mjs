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
function plain(source){
 return String(source||'').slice(0,150000).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<br\s*\/?>|<\/p>/gi,'\n').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&').trim();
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
  return part(data.payload,'text/plain')||plain(part(data.payload,'text/html'))||data.snippet;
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
export async function deliver(env,account,token,{from,to,subject,html,text,reply,unsubscribe,key}){
 const send=api(account,token,env);
 const unsubscribeHeaders=unsubscribe?{'List-Unsubscribe':'<'+unsubscribe+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}:{};
 if(account.provider==='resend'){
  const result=await request('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},
   body:JSON.stringify({from:'Urban Gang Tour <'+from+'>',to:[to],subject,html,text,headers:unsubscribeHeaders})},true);
  if(!result.id)throw Error('uncertain');
 }else if(account.provider==='gmail'){
  const boundary=randomUUID();
  const headers=['From: Urban Gang Tour <'+from+'>','To: '+to,'Subject: =?UTF-8?B?'+encoded(subject)+'?=','MIME-Version: 1.0','Content-Type: multipart/alternative; boundary="'+boundary+'"'];
  if(reply?.messageId&&/^<[^<>\s]+>$/.test(reply.messageId))headers.push('In-Reply-To: '+reply.messageId,'References: '+reply.messageId);
  for(const [k,v] of Object.entries(unsubscribeHeaders))headers.push(k+': '+v);
  for(const [type,value] of [['plain',text],['html',html]])headers.push('','--'+boundary,'Content-Type: text/'+type+'; charset=UTF-8','Content-Transfer-Encoding: base64','',encoded(value).match(/.{1,76}/g).join('\r\n'));
  headers.push('--'+boundary+'--','');
  const data=await send('/messages/send',{raw:Buffer.from(headers.join('\r\n')).toString('base64url'),threadId:reply?.thread});
  if(!data.id)throw Error('uncertain');
 }else if(account.provider==='zoho'){
  const result=await send('/accounts/'+account.accountId+'/messages'+(reply?'/'+encodeURIComponent(reply.id):''),{fromAddress:from,toAddress:to,subject,content:html,mailFormat:'html',...(reply?{action:'reply'}:{})});
  if(Number(result.status?.code)!==200)throw Error('uncertain');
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
