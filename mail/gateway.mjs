import {mac} from '../control-approval.mjs';
import {mailHeaders,mailAction,response,optOutEmail} from './service.mjs';
import {MailError,site} from './letter.mjs';
import {mailScreen} from './screen.mjs';

export const mailLink=`
function mailShortcut(){
 const nav=document.querySelector('#control-room-nav nav, .cr-sidebar nav');
 // Old mounted admin builds still carry a hidden owner-only marker. New
 // builds use the explicit Social Operator marker instead of Trivia.
 const owner=nav?.querySelector('a[data-ugt-owner-shortcut="true"],a[href="/admin/trivia"]');
 if(!owner||nav.querySelector('a[href="/admin/mail"]'))return;
 const link=document.createElement('a');link.href='/admin/mail';link.className='cr-nav-item';
 link.textContent='✉  Mail Studio';link.setAttribute('aria-label','Mail Studio');owner.after(link);
}
mailShortcut();`;
export async function mailStorage(storage,request,env){
 try{
  const input=await request.json();
  if(input.action==='publicArt'){
   const art=await storage.get('art:'+input.id);
   if(!art)return new Response(null,{status:404});
   return new Response(art.bytes,{headers:{'Content-Type':art.type,'Cache-Control':'public,max-age=31536000,immutable','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  if(!await storage.get('mail-clock'))await storage.put('mail-clock',true);
  return response(await mailAction(storage,env,input));
 }catch(e){
  return response({error:e instanceof MailError?e.message:'Mail unavailable. Check activity before retrying.'},e instanceof MailError?400:503);
 }
}
function redirect(path){return new Response(null,{status:303,headers:{...mailHeaders,Location:path}})}
async function parse(req){
 if(!req.headers.get('content-type')?.startsWith('application/json')||!req.body)throw Error();
 const reader=req.body.getReader(),chunks=[];
 let bytes=0;
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  bytes+=value.length;
  if(bytes>110000){await reader.cancel();throw Error()}
  chunks.push(value);
 }
 return JSON.parse(Buffer.concat(chunks).toString());
}
export async function handleMail(req,current,live,env,ctx){
 const url=new URL(req.url),origin=url.origin,path=url.pathname.replace(/\/+$/,'');
 const failure=response({error:'Mail unavailable. Check the connection and activity log.'},503);
 if(![site,'https://www.urbangangtour.co.ke'].includes(origin))return response({error:'Use the official website.'},403);
 if(!env.UGT_RATE_LIMITER||!env.SESSION_SECRET||!env.CONTROL_ROOM_APPROVER)return failure;
 const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-mail-v1'));
 const call=payload=>stub.fetch('https://mail.internal/action',{method:'POST',body:JSON.stringify(payload)});
 if(path.startsWith('/mail/unsubscribe/')){
  const token=path.slice('/mail/unsubscribe/'.length);
  if(token.length>800||!optOutEmail(env.SESSION_SECRET,token))return response({error:'Invalid link.'},400);
  const html=text=>new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Urban Gang Tour</title><h1>Urban Gang Tour</h1>'+text,
   {headers:{...mailHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"}});
  if(req.method==='GET')return html('<form method="post"><button>Unsubscribe from group emails</button></form>');
  if(req.method!=='POST')return response({error:'Method unavailable'},405);
  const result=await call({action:'unsubscribe',token});
  return result.ok?html('<p>You have unsubscribed from Urban Gang Tour group emails.</p>'):failure;
 }
 const match=/^\/admin\/mail\/banner\/([a-f0-9-]{36})$/.exec(path);
 if(match&&req.method==='GET')return call({action:'publicArt',id:match[1]});
 if(!current)return req.method==='GET'?redirect('/admin?tab=Inbox&return=mail'):response({error:'Sign in again.'},401);
 if(req.method==='POST'&&(req.headers.get('Origin')!==origin||req.headers.get('X-Tour-Mail')!=='1'))return response({error:'Invalid origin.'},403);
 try{
  const me=await live.fetch(new Request(origin+'/api/admin/me',{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!me.ok)return me.status===401?response({error:'Sign in again.'},401):failure;
  const identity=await me.json();
  if(identity.ok!==true||identity.scope!=='super_admin'||identity.email?.toLowerCase()!==env.CONTROL_ROOM_APPROVER.trim().toLowerCase()||current.email!==identity.email.toLowerCase())return response({error:'Owner access required.'},403);
  const session=mac(env.SESSION_SECRET,'mail-session:'+current.id);
  if(req.method==='GET'&&path==='/admin/mail/callback'){
   const result=await call({action:'callback',state:url.searchParams.get('state'),code:url.searchParams.get('code'),session,origin});
   const status=result.ok?((await result.json()).alias?'alias':'linked'):'failed';
   return redirect('/admin/mail?connection='+status);
  }
  if(req.method==='GET'&&path==='/admin/mail')return mailScreen(env,current.exp,url.searchParams.get('connect')==='gmail');
  if(req.method!=='POST'||path!=='/admin/mail/action')return response({error:'Method unavailable.'},405);
  const payload=await parse(req);
  if(!['banner','state','style','provider','sync','sample','connect','disconnect','inbox','history','read','thread','review','approve','next','cancel','job_detail','newsletter_list','newsletter_import','newsletter_remove','newsletter_prepare','prospect_list','prospect_import','prospect_save'].includes(payload?.action))return response({error:'Unknown action.'},400);
  return await call({...payload,session,origin});
 }catch{return failure}
}
