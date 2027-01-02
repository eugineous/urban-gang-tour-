import {isFinanceTool} from './finance.mjs';
import {companyTotals} from './watch.mjs';
import {randomBytes} from 'node:crypto';
import {mac} from '../control-approval.mjs';
import {definitions,resource,oauthScope,cloudCallback,cloudRelayTools} from './service.mjs';
import {opsScreen} from './screen.mjs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const json=(body,status=200)=>Response.json(body,{status,headers});
const issuer='https://urbangangtour.co.ke';
const metadataUrl=issuer+'/.well-known/oauth-protected-resource/api/ai-ops/mcp';
const oauth=issuer+'/api/ai-ops/oauth';
const unauthorised=()=>new Response(null,{status:401,headers:{...headers,'WWW-Authenticate':'Bearer resource_metadata="'+metadataUrl+'", scope="'+oauthScope+'"'}});
const argNames=['client_id','redirect_uri','response_type','code_challenge','code_challenge_method','scope','state','resource'];
const queryData=url=>Object.fromEntries(argNames.map(k=>[k,url.searchParams.get(k)||'']));
function consentPage(url,loggedIn,config){
 const nonce=randomBytes(16).toString('base64');
 const query=JSON.stringify(queryData(url)).replaceAll('<','\\u003c');
 const isCloud=url.searchParams.get('redirect_uri')===cloudCallback;
 const clientLabel=isCloud?'Authorize UGT Cloud Operations':(url.searchParams.get('redirect_uri')||'').startsWith('https://chatgpt.com/')?'Authorize ChatGPT':'Authorize this client';
 const safe=(text)=>String(text||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect UGT AI Operations</title><style nonce="${nonce}">body{font:16px system-ui;max-width:560px;margin:40px auto;padding:16px;background:#faf5fa;color:#241624}button,a.button{display:inline-block;border:0;border-radius:10px;padding:14px;background:#b30062;color:white;text-decoration:none;font:inherit}p{line-height:1.5}section{background:white;border:1px solid #e6d5e5;border-radius:16px;padding:20px}small{overflow-wrap:anywhere}</style><section><h1>Connect UGT AI Operations</h1>${loggedIn?config?`<p>Approve access for this OAuth client to the selected mailboxes, selected social accounts and internal work queue configured in your Control Room. Only mailboxes explicitly marked for routine inbound replies may send the exact website-reviewed public-information replies without a separate manual approval, 24/7. ${isCloud?'New outgoing email requires a separate owner-approved exact batch or the explicitly selected bounded standing outreach scope below; higher-risk replies still require separate owner approval.':'All other outgoing email, including new messages and higher-risk replies, still requires separate owner approval.'} Routine replies never send bulk mail or retry uncertain delivery. Social replies may be reviewed and sent only for accounts where you explicitly enabled reply access. Dot may also prepare private public-post drafts for those accounts, but only you can approve a schedule.</p><p>Authorised mailboxes: ${(config.mailboxes||[]).map(m=>safe(m.from)+(m.canRead===true?(m.canRoutineReply===true?' (read, draft and routine inbound reply sending enabled)':' (read and draft; routine sending disabled)'):' (draft only; routine sending disabled)')).join(', ')||'None'}. Access lasts only as authorised for this client and may be revoked; OAuth credentials rotate.</p><p>Authorised social accounts: ${(config.socialAccounts||[]).map(a=>safe(a.profile+' · '+a.provider+' · '+a.username)+(a.canReply?' (read, reply and prepare post drafts)':' (read only)')).join(', ')||'None'}.</p><p>Private historical finance ledger: ${isCloud?'Not available via the temporary cloud connector.':config.financeLedger===true?'Read, preview, and apply reviewed evidence imports/enrichments (no real money movement).':'Not authorised'}.</p><small>${isCloud?'Temporary private Cloud Operations connection: selected mailboxes and social accounts, limited work queue, no finance ledger or direct publishing or owner administration. Existing temporary authority expires January 30, 2027 (00:00 EAT). ':''}Callback: ${safe(url.searchParams.get('redirect_uri'))}</small> ${isCloud?'<p><label><input id="delegate-cloud" type="checkbox"> Authorize this exact private Cloud manager for 90 days from today. Same selected mail and social scope only; fixed expiry and revocable anytime. This does not by itself approve new outbound outreach, finance, security, or owner controls.</label></p><p><label><input id="delegate-outreach" type="checkbox"> Authorize standing outreach for this dated manager (if an active dated manager exists, selecting only this option keeps its existing expiry): at most five verified new companies and five international schools per Nairobi day, official Zoho sender only, trusted registry of independently verified visible first-party public role contacts, locked evidence-tailored messages and no ambiguous retry. Approval expires with this manager grant and can be revoked separately. No unrestricted sending or commitments. Registry availability is separate.</label></p><p><label><input id="delegate-outreach-attested" type="checkbox"> Authorize operator-attested-public-v1: I delegate Dot to personally verify visible public institutional sources and select qualified prospects. The server checks exact role address, same-domain source URLs, excerpts and date, but does not independently verify that Dot’s observations are true. At most five new companies and five international schools per Nairobi day, verified official Zoho sender, locked template, no ambiguous retry. This is a separate option; choose it instead of registry-only outreach.</label></p><p id="standing-current-expiry">'+(config.cloudDelegation?.active?'Current dated manager expires '+safe(new Date(config.cloudDelegation.expires).toISOString())+'; standing-only consent preserves this date.':'No active dated manager; choose dated manager as well.')+'</p><details><summary>Review message policy</summary><p>School notices introduce Urban Gang Tour and propose a school-approved talent, performance, mentorship and recognition programme, referencing only public institutional activity from the selected policy: trusted registry evidence or the operator’s own visible-source observations. Company notices introduce a youth creativity and brand visibility collaboration, referencing the evidenced public programme focus. Both ask for a short introductory meeting, without payment, sponsorship amount, unsupported claims or attachments. No arbitrary written body or recipient may be injected.</p></details>':''}<p><button id="approve">${clientLabel}</button></p><p id="status" role="status"></p>`:'<p>Configure operator access in the Control Room first.</p><a class="button" target="_blank" rel="noopener" href="/admin/ai-ops">Open AI Operations</a><p>Then return here and refresh.</p>':'<p>Sign into your Control Room first. Return here after approving sign-in and refresh this page.</p><a class="button" target="_blank" rel="noopener" href="/admin?signin=1">Sign in securely</a>'}</section><script nonce="${nonce}">const b=document.getElementById('approve');if(b)b.onclick=async()=>{b.disabled=true;try{const r=await fetch('/api/ai-ops/oauth/authorize',{method:'POST',headers:{'Content-Type':'application/json','X-UGT-AI-Ops':'1'},body:JSON.stringify({...(${query}),...(document.getElementById('delegate-cloud')?{delegate_cloud:document.getElementById('delegate-cloud').checked===true,delegate_outreach:document.getElementById('delegate-outreach')?.checked===true,delegate_outreach_attested:document.getElementById('delegate-outreach-attested')?.checked===true,standing_policy:document.getElementById('delegate-outreach-attested')?.checked===true?'operator-attested-public-v1':undefined,expected_delegation_id:${JSON.stringify(config?.cloudDelegation?.id??null)},expected_delegation_expiry:${JSON.stringify(config?.cloudDelegation?.expires??null)},expected_standing_revision:${JSON.stringify(config?.standingConsentRevision??'none')},expected_revision:${JSON.stringify(config?.accessRevision||'').replaceAll('<','\\u003c')}}:{})})});const j=await r.json();if(!r.ok)throw Error(j.error||'Authorization failed');location.assign(j.redirect)}catch(e){document.getElementById('status').textContent=e.message;b.disabled=false}};</script>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}

async function readBody(req,limit=30000){
 const reader=req.body?.getReader();if(!reader)throw Error('Body required');
 let size=0;const chunks=[];
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Body too large')}chunks.push(value)}
 return Buffer.concat(chunks).toString();
}
async function parse(req){if(!req.headers.get('content-type')?.startsWith('application/json'))throw Error('JSON required');return JSON.parse(await readBody(req));}
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function validArgument(value,rule){
 return typeof value===rule.type&&(!rule.maxLength||value.length<=rule.maxLength)&&(!rule.enum||rule.enum.includes(value))&&(!Object.hasOwn(rule,'const')||value===rule.const);
}
const supportedProtocols=['2025-11-25','2025-06-18','2025-03-26'];
export const opsLink=`function opsShortcut(){const nav=document.querySelector('.cr-sidebar nav');const owner=nav?.querySelector('a[href="/admin/mail"],a[href="/admin/trivia"],a[href*="tab=Inbox"]');if(!owner||nav.querySelector('a[href="/admin/ai-ops"]'))return;const link=document.createElement('a');link.href='/admin/ai-ops';link.className='cr-nav-item';link.textContent='AI Operations';owner.after(link)}opsShortcut();`;
export async function handleOps(req,current,live,env,ctx){
 const url=new URL(req.url),path=url.pathname.replace(/\/+$/,''),origin=url.origin;
 if(!['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke'].includes(origin))return json({error:'Official website required'},403);
 if(!env.SESSION_SECRET||!env.UGT_RATE_LIMITER||!env.CONTROL_ROOM_APPROVER)return json({error:'AI Operations unavailable'},503);
 const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-ai-ops-v1'));
 const call=p=>stub.fetch('https://ai-ops.internal/action',{method:'POST',body:JSON.stringify(p)});
 try{
  if(req.method==='GET'&&(path==='/.well-known/oauth-protected-resource/api/ai-ops/mcp'||path==='/.well-known/oauth-protected-resource'))return json({resource,authorization_servers:[issuer],scopes_supported:[oauthScope],bearer_methods_supported:['header']});
  if(req.method==='GET'&&path==='/.well-known/oauth-authorization-server')return json({issuer,authorization_endpoint:oauth+'/authorize',token_endpoint:oauth+'/token',registration_endpoint:oauth+'/register',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],scopes_supported:[oauthScope],authorization_response_iss_parameter_supported:true});
  if(path==='/api/ai-ops/oauth/register'&&req.method==='POST'){
   const input=await parse(req),r=await call({action:'oauth_register',redirect_uris:input.redirect_uris,token_endpoint_auth_method:input.token_endpoint_auth_method});
   const data=await r.json();return r.ok?json(data,201):json({error:'invalid_client_metadata'},400);
  }
  if(path==='/api/ai-ops/oauth/token'&&req.method==='POST'){
   if(!req.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded'))return json({error:'invalid_request'},400);
   const length=Number(req.headers.get('Content-Length')||0);if(length>16000)return json({error:'invalid_request'},400);
   const form=await readBody(req,16000);
   const input=Object.fromEntries(new URLSearchParams(form));
   const r=await call({action:'oauth_exchange',grant_type:input.grant_type,client_id:input.client_id,redirect_uri:input.redirect_uri,code:input.code,code_verifier:input.code_verifier,refresh_token:input.refresh_token,resource:input.resource});
   const data=await r.json();return r.ok?json(data):json({error:'invalid_grant'},400);
  }
  if(path==='/api/ai-ops/mcp'){
   if(req.method!=='POST')return json({error:'Method not allowed'},405);
   if(req.headers.get('Origin')&&!['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke','https://chatgpt.com'].includes(req.headers.get('Origin')))return json({error:'Invalid origin'},403);
   const token=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
   if(!token)return unauthorised();
   const auth=await call({action:'authenticate',token});if(!auth.ok)return unauthorised();
   const permissions=await auth.json();
   let r;try{r=await parse(req)}catch{return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}},400)}
   const id=r?.id,validId=typeof id==='string'||Number.isSafeInteger(id);
   const result=v=>json({jsonrpc:'2.0',id,result:v});
   const err=(code,message)=>json({jsonrpc:'2.0',id:validId?id:null,error:{code,message}});
   if(!object(r)||r.jsonrpc!=='2.0'||typeof r.method!=='string'||(Object.hasOwn(r,'id')&&!validId))return err(-32600,'Invalid request');
   // Never execute tool dispatch on a notification or lack of a correlation ID.
   if(!Object.hasOwn(r,'id'))return new Response(null,{status:202,headers});
   if(r.method==='initialize'){
    if(!object(r.params)||typeof r.params.protocolVersion!=='string'||!object(r.params.capabilities)||!object(r.params.clientInfo)||typeof r.params.clientInfo.name!=='string'||typeof r.params.clientInfo.version!=='string')return err(-32602,'Invalid initialize parameters');
    return result({protocolVersion:supportedProtocols.includes(r.params.protocolVersion)?r.params.protocolVersion:supportedProtocols[0],capabilities:{tools:{}},serverInfo:{name:'ugt-ai-operations',version:'0.4.2'}});
   }
   const version=req.headers.get('MCP-Protocol-Version');
   if(version&&!supportedProtocols.includes(version))return json({jsonrpc:'2.0',id,error:{code:-32600,message:'Unsupported MCP protocol version'}},400);
   if(r.method==='ping')return result({});
   if(r.method==='tools/list')return result({tools:definitions.filter(t=>(!permissions.cloudRelay||cloudRelayTools.has(t.name))&&(!isFinanceTool(t.name)||permissions.financeLedger===true)&&(t.name!=='outreach_send_approved'||permissions.outreach===true)&&(t.name!=='outreach_prepare_batch'||permissions.cloudRelay===true)&&(t.name!=='outreach_prepare_standing'||permissions.standingOutreachVersion==='verified-first-party-v1')&&(t.name!=='outreach_prepare_attested'||permissions.standingOutreachVersion==='operator-attested-public-v1')&&(t.name!=='outreach_send_standing'||permissions.standingOutreach===true))});
   if(r.method!=='tools/call')return err(-32601,'Method not found');
   const schema=object(r.params)&&definitions.find(t=>t.name===r.params.name)?.inputSchema;
   if(!schema||(permissions.cloudRelay&&!cloudRelayTools.has(r.params.name))||(isFinanceTool(r.params.name)&&permissions.financeLedger!==true)||(r.params.name==='outreach_send_approved'&&permissions.outreach!==true)||(r.params.name==='outreach_prepare_batch'&&permissions.cloudRelay!==true)||(r.params.name==='outreach_prepare_standing'&&permissions.standingOutreachVersion!=='verified-first-party-v1')||(r.params.name==='outreach_prepare_attested'&&permissions.standingOutreachVersion!=='operator-attested-public-v1')||(r.params.name==='outreach_send_standing'&&permissions.standingOutreach!==true))return err(-32602,'Unknown tool or invalid parameters');
   const args=r.params.arguments===undefined?{}:r.params.arguments;
   if(!object(args)||schema.required.some(k=>!Object.hasOwn(args,k))||Object.keys(args).some(k=>!Object.hasOwn(schema.properties,k)||!validArgument(args[k],schema.properties[k])))return err(-32602,'Invalid tool arguments');
   const response=await call({token,tool:r.params.name,args});
   if(response.status===401)return json({error:'Operator revoked'},401);
   const data=await response.json();
   return result({isError:!response.ok,content:[{type:'text',text:JSON.stringify(data)}]});
  }
  if(!current&&path==='/api/ai-ops/oauth/authorize'&&req.method==='GET')return consentPage(url,false,null);
  if(!current)return req.method==='GET'?new Response(null,{status:303,headers:{...headers,Location:'/admin?signin=1'}}):json({error:'Sign in again'},401);
  const me=await live.fetch(new Request(origin+'/api/admin/me',{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!me.ok)return json({error:'Owner verification unavailable'},me.status===401?401:503);
  const identity=await me.json(),owner=env.CONTROL_ROOM_APPROVER.trim().toLowerCase();
  if(identity.ok!==true||identity.scope!=='super_admin'||identity.email?.toLowerCase()!==owner||current.email!==owner)return json({error:'Owner access required'},403);
  const session=mac(env.SESSION_SECRET,'ai-ops-session:'+current.id);
  if(path==='/api/ai-ops/oauth/authorize'){
   if(req.method==='GET'){const r=await call({owner:true,action:'state',session});const data=await r.json();return consentPage(url,true,data.config?{...data.config,accessRevision:data.accessRevision,cloudDelegation:data.cloudDelegation,standingConsentRevision:data.standingConsentRevision}:null)}
   if(req.method!=='POST'||req.headers.get('Origin')!==origin||req.headers.get('X-UGT-AI-Ops')!=='1')return json({error:'Invalid origin'},403);
   const data=await parse(req);
   const r=await call({owner:true,action:'oauth_grant',session,...Object.fromEntries(argNames.map(k=>[k,data[k]])),...(Object.hasOwn(data,'delegate_cloud')?{delegate_cloud:data.delegate_cloud,expected_revision:data.expected_revision}:{}),...(Object.hasOwn(data,'delegate_outreach')?{delegate_outreach:data.delegate_outreach,expected_delegation_id:data.expected_delegation_id,expected_delegation_expiry:data.expected_delegation_expiry,expected_standing_revision:data.expected_standing_revision}:{}),...(Object.hasOwn(data,'delegate_outreach_attested')?{delegate_outreach_attested:data.delegate_outreach_attested,standing_policy:data.standing_policy,expected_delegation_id:data.expected_delegation_id,expected_delegation_expiry:data.expected_delegation_expiry,expected_standing_revision:data.expected_standing_revision}:{})});
   const result=await r.json();if(!r.ok)return json({error:result.error||'Invalid authorization'},400);
   const target=new URL(result.redirect);target.searchParams.set('code',result.code);target.searchParams.set('state',result.state);target.searchParams.set('iss',issuer);
   return json({redirect:target.href});
  }
  if(req.method==='GET'&&path==='/admin/ai-ops')return opsScreen();
  if(req.method!=='POST'||path!=='/admin/ai-ops/action')return json({error:'Method not allowed'},405);
  if(req.headers.get('origin')!==origin||req.headers.get('X-UGT-AI-Ops')!=='1')return json({error:'Invalid origin'},403);
  const input=await parse(req);
  if(input.action==='snapshot'){
   const figures=await companyTotals(view=>live.fetch(new Request(origin+'/api/admin/data?view='+view,{headers:{Cookie:'ugt_admin='+current.token}}),env,ctx));
   return call({action:'snapshot',owner:true,figures});
  }
  if(!['workflow','state','configure_access','activate','revoke','review','approve','send_next','dismiss','finance_grant','social_review_publication','social_approve_publication','outreach_grant','outreach_revoke','cloud_delegate_revoke','outreach_proposal_review','outreach_proposal_approve','outreach_proposal_dismiss','outreach_standing_revoke'].includes(input.action))return json({error:'Unknown action'},400);
  return call({...input,owner:true,session:mac(env.SESSION_SECRET,'ai-ops-session:'+current.id)});
 }catch{return json({error:'AI Operations unavailable. Check connection.'},503)}
}

