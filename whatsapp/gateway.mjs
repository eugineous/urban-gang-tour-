import {mac} from '../control-approval.mjs';
import {headers,json,WhatsAppError,whatsappAction,webhook,whatsappAlarm} from './service.mjs';
import {whatsappScreen} from './screen.mjs';
export {whatsappAlarm};
const origin='https://urbangangtour.co.ke';
const stub=env=>env.UGT_RATE_LIMITER.get(env.UGT_RATE_LIMITER.idFromName('control-whatsapp-v1'));
export const whatsappLink=`function whatsappShortcut(){const nav=document.querySelector('#control-room-nav nav,.cr-sidebar nav');const owner=nav?.querySelector('a[href="/admin/mail"],a[href="/admin/trivia"]');if(!owner||nav.querySelector('a[href="/admin/whatsapp"]'))return;const link=document.createElement('a');link.href='/admin/whatsapp';link.className='cr-nav-item';link.textContent='◉ WhatsApp Business';owner.after(link)}whatsappShortcut();`;
export async function whatsappStorage(s,req,env){
 try{const path=new URL(req.url).pathname;if(path==='/webhook')return await webhook(s,env,req);if(path!=='/action'||req.method!=='POST')return json({error:'Unavailable'},405);return json(await whatsappAction(s,env,await req.json()))}catch(e){return json({error:e instanceof WhatsAppError?e.message:'WhatsApp unavailable; check account settings.'},e instanceof WhatsAppError?400:503)}
}
export async function handleWhatsAppWebhook(req,env){
 if(new URL(req.url).origin!==origin||!env.UGT_RATE_LIMITER||!env.SESSION_SECRET)return json({error:'Unavailable'},503);
 if(!['GET','POST'].includes(req.method))return json({error:'Method unavailable'},405);
 const u=new URL('https://whatsapp.internal/webhook');u.search=new URL(req.url).search;
 return stub(env).fetch(new Request(u,req));
}
export async function handleWhatsApp(req,current,live,env,ctx){
 const u=new URL(req.url),path=u.pathname.replace(/\/+$/,'');
 if(u.origin!==origin)return json({error:'Open official Urban Gang Tour site.'},403);
 if(!current)return req.method==='GET'?new Response(null,{status:303,headers:{...headers,Location:'/admin'}}):json({error:'Sign in again.'},401);
 if(!env.UGT_RATE_LIMITER||!env.SESSION_SECRET||!env.CONTROL_ROOM_APPROVER)return json({error:'Unavailable'},503);
 if(req.method==='POST'&&(req.headers.get('Origin')!==origin||req.headers.get('X-Tour-WhatsApp')!=='1'))return json({error:'Invalid origin'},403);
 try{const res=await live.fetch(new Request(origin+'/api/admin/me',{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
 if(!res.ok)return json({error:'Owner verification unavailable.'},res.status===401?401:503);
 const identity=await res.json(),owner=env.CONTROL_ROOM_APPROVER.trim().toLowerCase();
 if(identity.ok!==true||identity.scope!=='super_admin'||identity.email?.toLowerCase()!==owner||current.email!==owner)return json({error:'Owner access required.'},403);
 if(req.method==='GET'&&path==='/admin/whatsapp')return whatsappScreen();
 if(req.method!=='POST'||path!=='/admin/whatsapp/action')return json({error:'Method unavailable'},405);
 if(!req.body||!req.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'JSON required'},400);
 const reader=req.body.getReader(),chunks=[];let size=0;for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>16000){await reader.cancel();return json({error:'Too large'},413)}chunks.push(x.value)}
 const p=JSON.parse(Buffer.concat(chunks).toString());if(!['state','configure','disconnect','inbox','review','approve'].includes(p?.action))return json({error:'Unknown action'},400);
 return stub(env).fetch('https://whatsapp.internal/action',{method:'POST',body:JSON.stringify({...p,session:mac(env.SESSION_SECRET,'whatsapp-session:'+current.id)})});
 }catch{return json({error:'WhatsApp unavailable'},503)}
}
