import {mac} from '../control-approval.mjs';
import {socialAction,socialWebhook,SocialError,socialHeaders,json} from './service.mjs';
import {socialScreen} from './screen.mjs';
import {shoutScreen} from './shout-outs-screen.mjs';
export const socialLink=`function socialShortcut(){
 const nav=document.querySelector('#control-room-nav nav, .cr-sidebar nav');
 const owner=nav?.querySelector('a[href="/admin/mail"],a[href="/admin/trivia"]');
 if(!owner)return;
 let link=nav.querySelector('a[href="/admin/social"]');if(!link){link=document.createElement('a');link.href='/admin/social';link.className='cr-nav-item';
 link.textContent='◎  Social Operator';link.setAttribute('aria-label','Social Operator');owner.after(link);}if(!nav.querySelector('a[href="/admin/social/shout-outs"]')){const shout=document.createElement('a');shout.href='/admin/social/shout-outs';shout.className='cr-nav-item';shout.textContent='◉  Shout-outs';shout.setAttribute('aria-label','Shout-outs');link.after(shout);}
}
socialShortcut();`;
const origin='https://urbangangtour.co.ke';
const redirect=path=>new Response(null,{status:303,headers:{...socialHeaders,Location:path}});
export async function socialStorage(storage,request,env){
 try{
  if(!await storage.get('social-clock'))await storage.put('social-clock',true);
  if(['/webhook/instagram','/webhook/facebook'].includes(new URL(request.url).pathname))return await socialWebhook(storage,request,env);
  return json(await socialAction(storage,env,await request.json()));
 }catch(e){return json({error:e instanceof SocialError?e.message:'Social Operator unavailable. Check the connection before retrying.',...(['code-exchange','long-token','permissions','pages'].includes(e?.connectionStage)?{connectionStage:e.connectionStage}:{}) ,...(Number.isSafeInteger(e?.providerCode)?{providerCode:e.providerCode}:{})},e instanceof SocialError?400:503)}
}
export async function handleSocial(req,current,live,env,ctx){
 const url=new URL(req.url),path=url.pathname.replace(/\/+$/,'');
 if(url.origin!==origin)return json({error:'Open the official canonical Urban Gang Tour website.'},403);
 if(['/api/social/webhook/instagram','/api/social/webhook/facebook'].includes(path)){
  if(!env.UGT_RATE_LIMITER||!env.SESSION_SECRET||!env.CONTROL_ROOM_APPROVER)return json({error:'Unavailable'},503);
  try{
   const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-social-v1')),target='https://social.internal/webhook/'+path.split('/').at(-1);
   if(req.method==='GET'){if(url.search.length>1024)return json({error:'Invalid query'},400);return await stub.fetch(target+url.search,{method:'GET'})}
   if(req.method!=='POST')return json({error:'Method unavailable'},405);
   const signature=req.headers.get('X-Hub-Signature-256');
   if(!/^sha256=[a-f0-9]{64}$/.test(signature||'')||!req.headers.get('Content-Type')?.startsWith('application/json')||!req.body)return json({error:'Forbidden'},403);
   let size=0;const chunks=[],reader=req.body.getReader();
   for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>131072){await reader.cancel();return json({error:'Too large'},413)}chunks.push(x.value)}
   return await stub.fetch(target,{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':signature},body:Buffer.concat(chunks)});
  }catch{return json({error:'Unavailable'},503)}
 }
 if(!current)return req.method==='GET'?redirect('/admin'):json({error:'Sign in again.'},401);
 if(!env.UGT_RATE_LIMITER||!env.SESSION_SECRET||!env.CONTROL_ROOM_APPROVER)return json({error:'Social Operator unavailable.'},503);
 if(req.method==='POST'&&(req.headers.get('Origin')!==origin||req.headers.get('X-Tour-Social')!=='1'))return json({error:'Invalid origin.'},403);
 try{
  const response=await live.fetch(new Request(origin+'/api/admin/me',{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!response.ok)return json({error:'Owner verification unavailable.'},response.status===401?401:503);
  const identity=await response.json(),owner=env.CONTROL_ROOM_APPROVER.trim().toLowerCase();
  if(identity.ok!==true||identity.scope!=='super_admin'||identity.email?.toLowerCase()!==owner||current.email!==owner)return json({error:'Owner access required.'},403);
  const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-social-v1'));
  const session=mac(env.SESSION_SECRET,'social-session:'+current.id);
  const call=payload=>stub.fetch('https://social.internal/action',{method:'POST',body:JSON.stringify({...payload,session})});
  if(req.method==='GET'&&path==='/admin/social')return socialScreen(current.exp);
  if(req.method==='GET'&&path==='/admin/social/shout-outs')return shoutScreen(current.exp);
  if(req.method==='GET'&&['/admin/social/callback/instagram','/admin/social/callback/facebook'].includes(path)){
   const provider=path.endsWith('/facebook')?'facebook':'instagram';
   const result=await call({action:'callback',provider,state:url.searchParams.get('state'),code:url.searchParams.get('code')});
   const failure=result.ok?null:await result.json().catch(()=>null);
   const stage=['code-exchange','long-token','permissions','pages'].includes(failure?.connectionStage)?failure.connectionStage:null;
   return redirect('/admin/social?connection='+(result.ok?(provider==='facebook'?'pending-facebook':'linked'):'failed')+(stage?'&stage='+stage:'')+(stage&&Number.isSafeInteger(failure?.providerCode)?'&meta_code='+failure.providerCode:''));
  }
  if(req.method!=='POST'||path!=='/admin/social/action')return json({error:'Method unavailable.'},405);
  if(!req.headers.get('Content-Type')?.startsWith('application/json')||!req.body)return json({error:'JSON required.'},400);
  let size=0;const chunks=[],reader=req.body.getReader();
  for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>16000){await reader.cancel();return json({error:'Request too large.'},413)}chunks.push(x.value)}
  const payload=JSON.parse(Buffer.concat(chunks).toString());
  if(!['state','verify-facebook-app','update-facebook-config-id','webhook-configure','webhook-subscribe','configure','connect','select-facebook','facebook-posts','instagram-posts','instagram-comments','instagram-review','instagram-approve','facebook-comments','facebook-review','facebook-approve','schedule-review','schedule-approve','schedule-list','schedule-cancel','disconnect','inbox','thread','review','approve','desk-list','desk-thread','shout-list','shout-scan','shout-done','shout-item-done','shout-pin','shout-important','shout-history'].includes(payload?.action))return json({error:'Unknown action.'},400);
  if(payload.action==='state'){
   const result=await call(payload);if(!result.ok)return result;
   const state=await result.json();
   try{
    const wa=await ns.get(ns.idFromName('control-whatsapp-v1')).fetch('https://whatsapp.internal/action',{method:'POST',body:JSON.stringify({action:'state',session:mac(env.SESSION_SECRET,'whatsapp-session:'+current.id)})});
    if(!wa.ok)state.whatsapp={status:'unavailable'};
    else{const a=(await wa.json()).account;state.whatsapp=a?{status:a.expires>Date.now()?(a.mode==='test'?'test':'connected'):'expired',mode:a.mode,verifiedAt:a.verifiedAt||null}:{status:'not-connected'};}
   }catch{state.whatsapp={status:'unavailable'}}
   return json(state);
  }
  // The owner browser may not impersonate the separately authorised Dot connector.
  const {allowedAccount,allowedProfile,allowedProvider,allowedUsername,...ownerPayload}=payload;
  return call(ownerPayload);
 }catch{return json({error:'Social Operator unavailable.'},503)}
}
