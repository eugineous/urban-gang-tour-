import {schoolPhotoMainBoundary} from './school-photos/main-boundary.mjs';
import {legacyAdminAsset,legacyAdminPage} from './admin-client/runtime.mjs';
import {handleFinanceWorkspaceSummary} from './control-workspaces/finance-summary.mjs';
import {salesSummaryRequest,salesSummary} from './commerce-workspaces/dashboard.mjs';
import {handleWorkspaceTimeline} from './activity-timeline/service.mjs';
import {paystackSummaryRequest,paystackSummary,paystackReportRequest,paystackReportPage} from './paystack-report/summary.mjs';
import {ticketingDeskRequest,ticketingSnapshotRequest,ticketingDeskScreen,ticketingSnapshot} from './event-desk/gateway.mjs';
import {handleFinance,financeStorage} from './finance-ledger/gateway.mjs';
import {handleDocumentVault} from './document-vault/vault.mjs';
import {handleSchoolDocuments} from './school-documents/hub.mjs';
import {OWNER_MAX_MS,ownerSessionRequest,ownerSessionStorage,ownerSessionAlarm,activityScript,ownerSessionManagement} from './control-owner-session.mjs';
import {handleOps,opsLink} from './ai-ops/gateway.mjs';
import {opsStorage,opsAlarm} from './ai-ops/service.mjs';
import {mailAsset} from './mail/assets.mjs';
import {handleMail,mailLink,mailStorage} from './mail/gateway.mjs';
import {handleSocial,socialStorage,socialLink} from './social/gateway.mjs';
import {socialAlarm} from './social/service.mjs';
import {handleYouTube,youtubeStorage,youtubeAlarm,youtubeLink} from './youtube/gateway.mjs';
import {workspaceRequest,workspaceScreen,workspaceStatus,decorateWorkspace,workspaceNavigationScript,normalizeAdminResponse} from './control-workspaces/console.mjs';
import {retainedChecklist} from './checklist-ops/retained.mjs';
import {retainedPayment} from './payment-ops/retained.mjs';
import {retainedPipelinePromo} from './pipeline-promo-ops/retained.mjs';
import {retainedEventDelete} from './event-delete-ops/retained.mjs';
import {retainedPayout} from './payout-ops/retained.mjs';
import {retainedExpense} from './expense-ops/retained.mjs';
import {retainedSupplier} from './supplier-ops/retained.mjs';
import {retainedStock} from './merch-stock-ops/retained.mjs';
import {retainedFulfillment} from './merch-fulfillment-ops/retained.mjs';
import {retainedVariant} from './merch-variant-ops/retained.mjs';
import {retainedProcurement} from './merch-procurement-ops/retained.mjs';
import {retainedMarketplaceApproval} from './marketplace-approval-ops/retained.mjs';
import {normalizeTodaySalesResponse} from './control-workspaces/today-sales-compat.mjs';
import {handleWhatsApp,handleWhatsAppWebhook,whatsappStorage,whatsappAlarm,whatsappLink} from './whatsapp/gateway.mjs';
import {mailAlarm} from './mail/service.mjs';
import {photoBundle,photoPage,mediaLink} from './control-photos.mjs';
import QR from 'qrcode/lib/core/qrcode.js';
import {feedback,pageFeedback,interactions} from './control-feedback.mjs';
import {randomBytes,randomInt,createHmac} from 'node:crypto';
import {mac,seal,unseal} from './control-approval.mjs';
import {loginPage} from './control-signin.mjs';
import {authoritativeGoogleIdentity} from './lib/server/google-identity.ts';

const session='__Host-tour-staff',pending='__Host-tour-pending';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const reply=(body,status=200)=>Response.json(body,{status,headers});
const cookie=(name,value,seconds)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds;
const nonce=()=>randomBytes(24).toString('hex');
function read(req,key,name){
 const value=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='));
 if(!value||!key)return null;
 try{
  const data=unseal(key,value.slice(name.length+1));
  return data.kind===name&&data.exp>Date.now()?data:null;
 }catch{return null}
}
function ownerToken(env,email){
 const now=Date.now(),key=env.SESSION_SECRET;
 if(!env.ADMIN_ACCESS_CODE)throw Error('unavailable');
 const payload=Buffer.from(JSON.stringify({role:'admin',scope:'super_admin',email,authSource:'access_code',
  recovery:true,recoveryStamp:mac(key,'ugt-recovery:'+env.ADMIN_ACCESS_CODE),iat:now,exp:now+840000})).toString('base64url');
 return payload+'.'+createHmac('sha256',key).update(payload).digest('base64url');
}
async function bodyOf(req){
 if(!req.body||!req.headers.get('content-type')?.startsWith('application/json'))return null;
 const reader=req.body.getReader(),buffer=new Uint8Array(5200);
 let length=0;
 for(;;){
  const {value,done}=await reader.read();
  if(done)break;
  if(length+value.length>buffer.length){void reader.cancel();return null}
  buffer.set(value,length);length+=value.length;
 }
 try{return JSON.parse(new TextDecoder().decode(buffer.subarray(0,length)))}catch{return null}
}
function approvalMail(email,reference,code,expires){
 const safe=email.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const until=new Date(expires+10800000).toISOString().slice(11,19);
 return `<div style="max-width:420px;margin:auto;padding:24px;font:16px/1.5 Arial,sans-serif;color:#241326">
 <strong style="color:#ac0057">Urban Gang Tour</strong><h1 style="font-size:24px">Control Room approval</h1>
 <p>${safe} requested access. Match request <b>${reference}</b> before sharing this code.</p>
 <div dir="ltr" style="background:#fff0f7;padding:16px;text-align:center;border-radius:14px"><span style="font:bold 30px monospace;letter-spacing:3px;user-select:all">${code}</span></div>
 <p>Expires at ${until} EAT. Use once only.</p><p style="color:#645760">Ignore this request if you haven’t confirmed who is signing in.</p></div>`;
}
async function signIn(req,env,live,ctx,action,current){
 const origin=new URL(req.url).origin;
 if(req.method!=='POST'||req.headers.get('origin')!==origin||!['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke'].includes(origin))return reply({error:'origin'},403);
 const body=await bodyOf(req);
 if(!body)return reply({error:'invalid'},400);
 const key=env.SESSION_SECRET,owner=env.CONTROL_ROOM_APPROVER?.trim().toLowerCase();
 const client=env.GOOGLE_OAUTH_CLIENT_ID||env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
 if(!key||!owner||!client||!env.UGT_RATE_LIMITER)return reply({error:'unavailable'},503);
 const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-approval-v1'));
 async function storage(input){
  const r=await stub.fetch('https://approval.internal/check',{method:'POST',body:JSON.stringify({...input,owner:mac(key,'owner:'+owner)})});
  if(!r.ok)throw Error('unavailable');
  return r.json();
 }
 if(action==='begin'){
  const credential=body.credential;
  if(typeof credential!=='string'||credential.length<20||credential.length>4096)return reply({error:'invalid'},400);
  const limit=ns.get(ns.idFromName(mac(key,'start:'+req.headers.get('cf-connecting-ip'))));
  const rate=await limit.fetch('https://limiter.internal/take',{method:'POST',body:JSON.stringify({scope:'admin-google'})});
  if(!rate.ok||!(await rate.json()).allowed)return reply({error:'wait'},429);
  const check=await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(credential),{cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!check.ok)return reply({error:'google'},401);
  const identity=await check.json();
  const email=authoritativeGoogleIdentity(identity,client);
  if(!email||!Number.isSafeInteger(Number(identity.exp)))return reply({error:'google'},401);
  let token='';
  if(email!==owner){
   // Resolve staff through the existing directory and session registry.
   // Keep its cookie inside the encrypted pending challenge until approved.
   const response=await live.fetch(new Request(new URL('/api/admin/google',origin),{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''},
    body:JSON.stringify({credential})}),env,ctx);
   if(!response.ok)return reply({error:response.status===503?'directory':'denied'},response.status);
   token=response.headers.get('set-cookie')?.match(/(?:^|,\s*)ugt_admin=([\w.-]+)/)?.[1];
   if(!token)return reply({error:'directory'},503);
  }
  const id=nonce(),subject=mac(key,'subject:'+email),code=String(randomInt(10000000,100000000));
  const result=await storage({action,id,subject,hash:mac(key,'mail:'+id+':'+code)});
  if(result.error)return reply(result,429);
  let mail=false;
  if(env.RESEND_API_KEY){
   try{
    const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
     body:JSON.stringify({from:env.BOOKINGS_FROM||'Urban Gang Tour <admin@urbangangtour.co.ke>',to:[owner],
      subject:'Control Room approval · '+id.slice(0,6),
      html:approvalMail(email,id.slice(0,6),code,result.expires),
      text:'Sign-in request from '+email+'\nRequest '+id.slice(0,6)+'\n\nApproval code: '+code+'\nExpires in five minutes. Only share this code after independently confirming the person and matching the request number. Ignore unrecognised requests.'}),
     signal:AbortSignal.timeout(7000)});
    mail=sent.ok;
   }catch{}
  }
  if(!mail&&!result.paired)return reply({error:'delivery'},503);
  const r=reply({mail,isOwner:email===owner,paired:result.paired,reference:id.slice(0,6),canPair:email===owner&&!result.paired&&mail,
   expires:result.expires,now:Date.now()});
  r.headers.append('Set-Cookie',cookie(pending,seal(key,{kind:pending,id,subject,email,token,exp:result.expires}),Math.max(1,Math.ceil((result.expires-Date.now())/1000))));
  return r;
 }
 if(action==='pair'||action==='confirm'){
  if(!current||current.email!==owner||!current.canPair||current.started+300000<Date.now())return reply({error:'denied'},403);
  const result=await storage({action,id:current.id,code:body.code});
  if(result.setup){
   const uri='otpauth://totp/Urban%20Gang%20Tour:Control%20Room?secret='+result.setup+'&issuer=Urban%20Gang%20Tour&digits=6&period=30';
   const {size,data}=QR.create(uri,{errorCorrectionLevel:'M'}).modules;
   result.qr={size,bits:data.join('')};
   result.expires=Math.min(result.expires,current.started+300000);
   result.now=Date.now();
  }
  return reply(result,result.error?400:200);
 }
 if(action!=='verify')return reply({error:'invalid'},400);
 const challenge=read(req,key,pending);
 if(!challenge)return reply({error:'expired'},401);
 if(!['mail','app'].includes(body.method)||typeof body.code!=='string'||!/^\d{6,8}$/.test(body.code))return reply({error:'invalid'},400);
 const {id,subject,email,token}=challenge;
 const outcome=await storage({action,id,subject,method:body.method,code:body.code});
 if(!outcome.ok){
  const r=reply({error:outcome.error||'invalid'},401);
  if(outcome.error==='expired')r.headers.append('Set-Cookie',cookie(pending,'',0));
  return r;
 }
 const isOwner=email===owner;
 if(!isOwner&&!token)return reply({error:'expired'},401);
 const started=Date.now(),sessionId=nonce(),seconds=isOwner?OWNER_MAX_MS/1000:82800;
 const durable=isOwner?await ownerSessionRequest(env,'create',sessionId,email):null;
 if(isOwner&&!durable?.ok)return reply({error:'session_unavailable'},503);
 const data={kind:session,id:sessionId,email,started:durable?.started||started,canPair:isOwner&&body.method==='mail',
  owner:mac(key,'owner:'+owner),...(isOwner?{version:2}:{token}),exp:durable?.expires||started+seconds*1000};
 const r=reply({ok:true,canPair:data.canPair});
 r.headers.append('Set-Cookie',cookie(session,seal(key,data),seconds));
 r.headers.append('Set-Cookie',cookie(pending,'',0));
 return r;
}
// Private admin responses bypass all shared storage and receive the missing
// response protections even when an earlier login/operator branch returns.
// Do not rewrite provider callback Location/cookies, CSP, COOP, or an existing
// camera policy; same-origin document preview and gate camera remain usable.
export function hardenPrivateAdminResponse(request,result){
 const url=new URL(request.url);
 if(url.protocol!=='https:'||!['urbangangtour.co.ke','www.urbangangtour.co.ke'].includes(url.hostname)||!/^\/(?:admin|api\/(?:admin|control-approval|control-room))(?:\/|$)/.test(url.pathname)||result.status===101||result.webSocket)return result;
 const headers=new Headers(result.headers);
 headers.set('Cache-Control','private, no-store, no-transform');
 headers.set('Cloudflare-CDN-Cache-Control','no-store');
 headers.set('X-Robots-Tag','noindex, nofollow');
 if(!headers.has('Strict-Transport-Security'))headers.set('Strict-Transport-Security','max-age=86400');
 if(!headers.has('X-Content-Type-Options'))headers.set('X-Content-Type-Options','nosniff');
 if(!headers.has('Referrer-Policy'))headers.set('Referrer-Policy','no-referrer');
 if(!headers.has('X-Frame-Options'))headers.set('X-Frame-Options',/frame-ancestors\s+'none'/.test(headers.get('Content-Security-Policy')||'')?'DENY':'SAMEORIGIN');
 if(!headers.has('Permissions-Policy'))headers.set('Permissions-Policy','camera=(self), microphone=(), geolocation=()');
 return new Response(result.body,{status:result.status,statusText:result.statusText,headers});
}
export function protectControlRoom(live){
 const control={...live,async fetch(req,env,ctx){
  const url=new URL(req.url),path=url.pathname.replace(/\/+$/,'');
  const adminAsset=legacyAdminAsset(req);if(adminAsset)return adminAsset;
  if(path==='/api/social/webhook/instagram'||path==='/api/social/webhook/facebook')return handleSocial(req,null,live,env,ctx);
  if(path==='/api/social/webhook/whatsapp')return handleWhatsAppWebhook(req,env);
  if(path.startsWith('/mail-media/')){const asset=mailAsset(req,path);if(asset)return asset}
  const key=env.SESSION_SECRET;
  const candidate=read(req,key,session),owner=(env.CONTROL_ROOM_APPROVER||'').trim().toLowerCase();
  let current=candidate&&key&&candidate.owner===mac(key,'owner:'+owner)?candidate:null;
  const activity=path==='/api/control-approval/activity'&&req.method==='POST';
  const validActivity=activity&&req.headers.get('Origin')===url.origin&&req.headers.get('X-UGT-Activity')==='1';
  const navigation=req.method==='GET'&&(path==='/admin'||path.startsWith('/admin/'))&&(req.headers.get('Sec-Fetch-Mode')==='navigate'||req.headers.get('Accept')?.includes('text/html'));
  if(current?.version===2){
   // Never let static assets or background polling refresh idle time.
   const staticAsset=path.startsWith('/_next/')||path.startsWith('/assets/')||path.startsWith('/mail-media/')||path.endsWith('.css')||path.endsWith('.js');
   if(staticAsset)current=null;
   else{
    const durable=current.email===owner&&await ownerSessionRequest(env,'check',current.id,current.email,navigation||validActivity);
    if(!durable?.ok)current=null;
    else current={...current,token:ownerToken(env,current.email),exp:durable.expires};
   }
  }
  const schoolPhotoResult=await schoolPhotoMainBoundary(req,current,owner,live,env,ctx);if(schoolPhotoResult)return schoolPhotoResult;
  const sessionsResult=ownerSessionManagement(req,current,owner);if(sessionsResult)return sessionsResult;
  if(path==='/api/control-room/workspace-nav.js'&&req.method==='GET')return new Response(workspaceNavigationScript(),{headers:{...headers,'Content-Type':'application/javascript'}});
  if(path==='/api/control-approval/activity.js'&&req.method==='GET')return new Response(activityScript,{headers:{...headers,'Content-Type':'application/javascript'}});
  if(activity)return !validActivity?reply({error:'origin'},403):current?reply({ok:true}):reply({error:'expired'},401);
  const addActivity=result=>{
   if(!current||current.version!==2||req.method!=='GET'||result.status!==200||!result.headers.get('content-type')?.includes('text/html')||typeof HTMLRewriter==='undefined')return result;
   const nonce=result.headers.get('Content-Security-Policy')?.match(/'nonce-([a-zA-Z0-9+/=_-]+)'/)?.[1];
   const source=nonce?' nonce="'+nonce+'"':'';
   const transformed=new HTMLRewriter().on('body',{element(el){el.prepend('<script defer src="/api/control-approval/activity.js"'+source+'></script>',{html:true})}}).transform(result);
   return decorateWorkspace(transformed,req,current,owner);
  };
  const schoolDocuments=handleSchoolDocuments(req,current,owner);if(schoolDocuments)return addActivity(schoolDocuments);
  if(path==='/admin/document-vault'||path.startsWith('/admin/document-vault/'))return addActivity(await handleDocumentVault(req,current,owner,env));
  if(path==='/admin/finance-ledger'||path.startsWith('/admin/finance-ledger/'))return addActivity(await handleFinance(req,current,env));
  if(ticketingSnapshotRequest(req))return ticketingSnapshot(req,current,owner,live,env,ctx);
  if(ticketingDeskRequest(req,current,owner))return addActivity(ticketingDeskScreen());
  if(paystackSummaryRequest(req))return paystackSummary(req,current,owner,env);
  if(paystackReportRequest(req))return addActivity(paystackReportPage(req,current,owner));
  // The Executive Control Room is authoritative for verified owners.
  // Operational tabs stay available; retired editorial records are retained
  // privately, not exposed through an old page or renderer override.
  if(path==='/admin'&&['GET','HEAD'].includes(req.method)&&url.origin==='https://urbangangtour.co.ke'&&current?.version===2&&owner&&current.email===owner&&url.searchParams.get('signin')!=='1'){
   const retiredTab=value=>['content','urban news','newsroom'].includes(String(value||'').trim().toLowerCase().replace(/[\s_-]+/g,' '));
   const redirectAdmin=location=>new Response(null,{status:302,headers:{...headers,Location:location}});
   if(url.searchParams.getAll('tab').some(retiredTab))return redirectAdmin('/admin?workspace=social');
   if(url.searchParams.getAll('tab').some(value=>value.trim().toLowerCase()==='inbox'))return redirectAdmin('/admin/mail');
   // Keep exactly the operational registry; unknown, blank, Dashboard
   // aliases and conflicting tabs must not reach the older default dashboard.
   const operationalTabs=["Bookings","Orders","Magazine","Website","Comms","Site & SEO","People","Traffic","Admins","Security","Connected Tools","System","Sessions","Events","Event Operations","Products","Merch Desk","Gallery","Marketplace","Budgeter","Invoices","Documents","Payments","Contacts","Suppliers","Payouts","Expenses","Pipeline","Promos","Campaigns","Checklists","Reviews"];
   const canonicalTab=values=>{
    const matches=values.map(value=>operationalTabs.find(tab=>tab.toLowerCase()===value.trim().toLowerCase())||null);
    return matches.length&&matches[0]&&matches.every(tab=>tab===matches[0])?matches[0]:null;
   };
   const tabValues=url.searchParams.getAll('tab'),tab=canonicalTab(tabValues),dashboard=!tab;
   const tabNeedsCanonical=tabValues.length>0&&(tabValues.length!==1||tab!==tabValues[0]);
   const rendererValues=url.searchParams.getAll('renderer');
   const override=url.searchParams.has('legacy')||rendererValues.some(value=>value!=='direct')||rendererValues.length>1||(dashboard&&rendererValues.length>0);
   if(override||tabNeedsCanonical||(dashboard&&url.searchParams.has('return'))){
    let target=new URL(url.href);
    // Honor legitimate local admin return destinations without forwarding
    // an external URL or leaving a return parameter that bypasses the new UI.
    if(dashboard&&url.searchParams.has('return')){
     const raw=url.searchParams.get('return')||'';
     if(raw.length<=2048&&/^\/admin(?:[/?#]|$)/.test(raw)&&!/[\\\u0000-\u001f\u007f]/.test(raw)){
      const next=new URL(raw,url.origin);
      if(next.origin===url.origin&&/^\/admin(?:\/|$)/.test(next.pathname))target=next;
     }
    }
    target.searchParams.delete('legacy');
    target.searchParams.delete('renderer');
    target.searchParams.delete('return');
    if(target.pathname.replace(/\/+$/,'')==='/admin'){
     if(target.searchParams.getAll('tab').some(retiredTab))return redirectAdmin('/admin?workspace=social');
     if(target.searchParams.getAll('tab').some(value=>value.trim().toLowerCase()==='inbox'))return redirectAdmin('/admin/mail');
     const desired=canonicalTab(target.searchParams.getAll('tab'));
     target.pathname='/admin';
     // The verified direct renderer is preferred on supported operational tabs.
     // Other real tabs retain their existing authenticated operational renderer.
     if(!desired)target.searchParams.delete('tab');
     else if(['Invoices','Event Operations','Budgeter','Merch Desk','Marketplace','Reviews','People','Traffic','Site & SEO','Connected Tools','Sessions','Documents','Magazine'].includes(desired)){
      target.searchParams.set('tab',desired);target.searchParams.set('renderer','direct');
     }else target.searchParams.set('tab',desired);
    }
    return redirectAdmin(target.pathname+target.search+target.hash);
   }
  }
  if(workspaceRequest(req,current,owner))return addActivity(workspaceScreen(url.searchParams.get('workspace')||'overview'));
  if(salesSummaryRequest(req))return salesSummary(req,current,owner,live,env,ctx);
  if(path==='/api/control-room/workspace/activity')return handleWorkspaceTimeline(req,current,owner,env);
  if(path==='/api/control-room/finance-summary')return handleFinanceWorkspaceSummary(req,current,env,()=>handleFinance(new Request(url.origin+'/admin/finance-ledger/action',{method:'POST',headers:{Origin:url.origin,'X-UGT-Finance':'1','Content-Type':'application/json'},body:'{"action":"state"}'}),current,env));
  if(path==='/api/control-room/workspace/status'){
   const op=(route,header,handler)=>()=>handler(new Request(url.origin+route,{method:'POST',headers:{Origin:url.origin,[header]:'1','Content-Type':'application/json','CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''},body:JSON.stringify({action:'state'})}),current,live,env,ctx);
   const ledger=view=>()=>live.fetch(new Request(url.origin+'/api/admin/data?view='+view,{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
   return workspaceStatus(req,current,owner,{
    mail:op('/admin/mail/action','X-Tour-Mail',handleMail),social:op('/admin/social/action','X-Tour-Social',handleSocial),youtube:op('/admin/youtube/action','X-Tour-YouTube',handleYouTube),ops:op('/admin/ai-ops/action','X-UGT-AI-Ops',handleOps),
    today:ledger('today'),worklist:ledger('worklist')
   });
  }
  if(path==='/admin/ai-ops'||path.startsWith('/admin/ai-ops/')||path.startsWith('/api/ai-ops/')||path==='/.well-known/oauth-protected-resource'||path==='/.well-known/oauth-protected-resource/api/ai-ops/mcp'||path==='/.well-known/oauth-authorization-server')return addActivity(await handleOps(req,current,live,env,ctx));
  if(path==='/admin/social'||path.startsWith('/admin/social/'))return addActivity(await handleSocial(req,current,live,env,ctx));
  if(path==='/admin/youtube'||path.startsWith('/admin/youtube/'))return addActivity(await handleYouTube(req,current,live,env,ctx));
  if(path==='/admin/whatsapp'||path.startsWith('/admin/whatsapp/'))return addActivity(await handleWhatsApp(req,current,live,env,ctx));
  if(path==='/admin/mail'||path.startsWith('/admin/mail/')||path.startsWith('/mail/unsubscribe/'))return addActivity(await handleMail(req,current,live,env,ctx));
  if(photoBundle&&path==='/admin/photo-tools')return addActivity(await photoPage(req,current,live,env,ctx));
  if(path==='/tour-feedback-v2.css'||path==='/tour-feedback-v2.js'){
   const css=path.endsWith('.css');
   return new Response(css?pageFeedback:interactions,{headers:{
    'Content-Type':css?'text/css':'application/javascript','Cache-Control':'public,max-age=86400','X-Content-Type-Options':'nosniff'
   }});
  }
  if(path==='/control-feedback-v1.css')return new Response(feedback,{headers:{'Content-Type':'text/css','Cache-Control':'public,max-age=86400'}});
  if(path==='/api/control-approval/refresh.js'&&req.method==='GET'){
   return new Response(`${workspaceNavigationScript()}
    ${mailLink}
    ${opsLink}
    ${socialLink}
    ${whatsappLink}
    ${youtubeLink}
    ${photoBundle?mediaLink:''}
    const observer=new MutationObserver(()=>{
     mailShortcut();
     opsShortcut();
     socialShortcut();
     whatsappShortcut();
     youtubeShortcut();
     ${photoBundle?'offerPhotoTools();':''}
     if(document.getElementById('control-room-password')){
       observer.disconnect();location.replace('/admin?signin=1');
     }
   });observer.observe(document.documentElement,{childList:true,subtree:true});`,
    {headers:{...headers,'Content-Type':'application/javascript'}});
  }
  if(path.startsWith('/api/control-approval/')){
   try{return await signIn(req,env,live,ctx,path.split('/').pop(),current)}
   catch{return reply({error:'unavailable'},503)}
  }
  if(path==='/admin'&&req.method==='GET'&&(!current||url.searchParams.get('signin')==='1'))return loginPage(env);
  if(['/api/admin/google','/api/admin/login'].includes(path)&&req.method!=='DELETE')return reply({error:'approval_required'},403);
  const checklistResult=await retainedChecklist(req,current,live,env,ctx);
  if(checklistResult instanceof Response)return checklistResult;
  if(checklistResult?.forward)req=checklistResult.forward;
  const paymentResult=await retainedPayment(req,current,live,env,ctx);
  if(paymentResult instanceof Response)return paymentResult;
  if(paymentResult?.forward)req=paymentResult.forward;
  const pipelinePromoResult=await retainedPipelinePromo(req,current,live,env,ctx);
  if(pipelinePromoResult instanceof Response)return pipelinePromoResult;
  if(pipelinePromoResult?.forward)req=pipelinePromoResult.forward;
  const eventDeleteResult=await retainedEventDelete(req,current,live,env,ctx);
  if(eventDeleteResult instanceof Response)return eventDeleteResult;
  if(eventDeleteResult?.forward)req=eventDeleteResult.forward;
  const payoutResult=await retainedPayout(req,current,live,env,ctx);
  if(payoutResult instanceof Response)return payoutResult;
  if(payoutResult?.forward)req=payoutResult.forward;
  const expenseResult=await retainedExpense(req,current,live,env,ctx);
  if(expenseResult instanceof Response)return expenseResult;
  if(expenseResult?.forward)req=expenseResult.forward;
  const supplierResult=await retainedSupplier(req,current,live,env,ctx);
  if(supplierResult instanceof Response)return supplierResult;
  if(supplierResult?.forward)req=supplierResult.forward;
  const stockResult=await retainedStock(req,current,live,env,ctx);
  if(stockResult instanceof Response)return stockResult;
  if(stockResult?.forward)req=stockResult.forward;
  const marketplaceApprovalResult=await retainedMarketplaceApproval(req,current,live,env,ctx);
  if(marketplaceApprovalResult instanceof Response)return marketplaceApprovalResult;
  if(marketplaceApprovalResult?.forward)req=marketplaceApprovalResult.forward;
  const procurementResult=await retainedProcurement(req,current,live,env,ctx);
  if(procurementResult instanceof Response)return procurementResult;
  if(procurementResult?.forward)req=procurementResult.forward;
  const fulfillmentResult=await retainedFulfillment(req,current,live,env,ctx);
  if(fulfillmentResult instanceof Response)return fulfillmentResult;
  if(fulfillmentResult?.forward)req=fulfillmentResult.forward;
  const variantResult=await retainedVariant(req,current,live,env,ctx);
  if(variantResult instanceof Response)return variantResult;
  if(variantResult?.forward)req=variantResult.forward;
  // Raw admin cookies from legacy clients must never reach the application.
  const raw=req.headers.get('cookie')||'';
  if(current||/(?:^|;)\s*(?:ugt_admin|__Host-tour-staff|__Host-tour-pending)\s*=/i.test(raw)){
   const clean=raw.split(';').map(s=>s.trim()).filter(s=>s&&!/^(ugt_admin|__Host-tour-staff|__Host-tour-pending)\s*=/i.test(s));
   if(current)clean.push('ugt_admin='+current.token);
   const h=new Headers(req.headers);
   if(clean.length)h.set('cookie',clean.join('; '));else h.delete('cookie');
   req=new Request(req,{headers:h});
  }
  if(path==='/api/admin/login'&&req.method==='DELETE'&&current?.version===2){
   const revoked=await ownerSessionRequest(env,'revoke',current.id,current.email);
   if(!revoked?.ok)return reply({error:'session_unavailable'},503);
   const r=reply({ok:true});
   for(const name of [session,pending,'ugt_admin'])r.headers.append('Set-Cookie',cookie(name,'',0));
   return r;
  }
  const adminPage=legacyAdminPage(req,current,owner,env);
  const result=await normalizeTodaySalesResponse(await normalizeAdminResponse(adminPage||await live.fetch(req,env,ctx),req,current,owner),req);
  if(path==='/api/admin/login'&&req.method==='DELETE'&&result.ok){
   const r=new Response(result.body,result);
   for(const name of [session,pending])r.headers.append('Set-Cookie',cookie(name,'',0));
   return r;
  }
  if(req.method==='GET'&&result.status===200&&result.headers.get('content-type')?.includes('text/html')&&typeof HTMLRewriter!=='undefined'){
   const decorated=new HTMLRewriter().on('head',{element(el){
    const csp=result.headers.get('Content-Security-Policy');
    const inline=!csp||/style-src[^;]*'unsafe-inline'/.test(csp);
    el.append(inline?'<style data-tour-feedback>'+pageFeedback+'</style>':'<link rel="stylesheet" href="/tour-feedback-v2.css">',{html:true});
    const scripts=['script-src-elem','script-src','default-src'].map(name=>csp?.split(';').find(rule=>rule.trim().startsWith(name+' '))).find(Boolean);
    if(!scripts||scripts.includes("'self'"))el.append('<script defer src="/tour-feedback-v2.js"></script>',{html:true});
    if(current&&path==='/admin')el.append('<script src="/api/control-approval/refresh.js"></script>',{html:true});
    if(current?.version===2&&(path==='/admin'||path.startsWith('/admin/'))){const n=csp?.match(/'nonce-([a-zA-Z0-9+/=_-]+)'/)?.[1];el.append('<script defer src="/api/control-approval/activity.js"'+(n?' nonce="'+n+'"':'')+'></script>',{html:true})}
   }}).transform(result);
   return decorateWorkspace(decorated,req,current,owner);
  }
  return result;
 }};
 return {...control,async fetch(req,env,ctx){return hardenPrivateAdminResponse(req,await control.fetch(req,env,ctx))}};
}

import {approvalStorage} from './control-approval.mjs';
export const withApprovals=Base=>class extends Base {
 constructor(state,env){super(state,env);this.approvalState=state;this.approvalKey=env.SESSION_SECRET;this.mailEnv=env}
 async alarm(){
  const storage=this.approvalState.storage;
  if(await storage.get('owner-session-v2'))return ownerSessionAlarm(storage);
  if(await storage.get('ops-clock'))return opsAlarm(storage,this.mailEnv);
  if(await storage.get('social-clock'))return socialAlarm(storage,this.mailEnv);
  if(await storage.get('youtube-clock'))return youtubeAlarm(storage);
  if(await storage.get('whatsapp-clock'))return whatsappAlarm(storage);
  if(await storage.get('mail-clock'))return mailAlarm(storage);
  if(!await storage.get('approval-clock'))return super.alarm();
  await storage.transaction(async tx=>{
   const now=Date.now();
   let next=Infinity;
   for(const [k,v] of await tx.list()){
    if(!Number.isFinite(v.reset))continue;
    if(v.reset<=now)await tx.delete(k);
    else next=Math.min(next,v.reset);
   }
   if(Number.isFinite(next))await tx.setAlarm(next);
  });
 }
 async fetch(request){
  if(new URL(request.url).hostname==='finance-ledger.internal')return financeStorage(this.approvalState.storage,request,this.mailEnv);
  if(new URL(request.url).hostname==='owner-session.internal')return ownerSessionStorage(this.approvalState.storage,request);
  if(new URL(request.url).hostname==='ai-ops.internal')return opsStorage(this.approvalState.storage,request,this.mailEnv);
  if(new URL(request.url).hostname==='social.internal')return socialStorage(this.approvalState.storage,request,this.mailEnv);
  if(new URL(request.url).hostname==='youtube.internal')return youtubeStorage(this.approvalState.storage,request,this.mailEnv);
  if(new URL(request.url).hostname==='whatsapp.internal')return whatsappStorage(this.approvalState.storage,request,this.mailEnv);
  if(new URL(request.url).hostname==='mail.internal')return mailStorage(this.approvalState.storage,request,this.mailEnv);
  if(new URL(request.url).hostname==='approval.internal')return approvalStorage(this.approvalState,request,this.approvalKey);
  return super.fetch(request);
 }
};
