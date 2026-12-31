import {mac} from '../control-approval.mjs';
import {origin,headers,json,YouTubeError,youtubeAction,youtubeAlarm} from './service.mjs';
import {youtubeScreen} from './screen.mjs';
export {youtubeAlarm};
const redirect=path=>new Response(null,{status:303,headers:{...headers,Location:path}});
const stub=e=>e.UGT_RATE_LIMITER.get(e.UGT_RATE_LIMITER.idFromName('control-youtube-v1'));
export const youtubeLink=`function youtubeShortcut(){const nav=document.querySelector('#control-room-nav nav,.cr-sidebar nav');const owner=nav?.querySelector('a[href="/admin/mail"],a[href="/admin/trivia"]');if(!owner||nav.querySelector('a[href="/admin/youtube"]'))return;const a=document.createElement('a');a.href='/admin/youtube';a.className='cr-nav-item';a.textContent='▶ YouTube Operator';owner.after(a)}youtubeShortcut();`;
export async function youtubeStorage(s,req,e){try{return json(await youtubeAction(s,e,await req.json()))}catch(x){return json({error:x instanceof YouTubeError?x.message:'YouTube unavailable. Check settings.'},x instanceof YouTubeError?400:503)}}
export async function handleYouTube(req,current,live,e,ctx){
 const u=new URL(req.url),path=u.pathname.replace(/\/+$/,'');
 if(u.origin!==origin)return json({error:'Open official Urban Gang Tour site.'},403);
 if(!current)return req.method==='GET'?redirect('/admin'):json({error:'Sign in again.'},401);
 if(!e.UGT_RATE_LIMITER||!e.SESSION_SECRET||!e.CONTROL_ROOM_APPROVER)return json({error:'Unavailable'},503);
 if(req.method==='POST'&&(req.headers.get('Origin')!==origin||req.headers.get('X-Tour-YouTube')!=='1'))return json({error:'Invalid origin'},403);
 try{
  const r=await live.fetch(new Request(origin+'/api/admin/me',{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),e,ctx);
  if(!r.ok)return json({error:'Owner verification unavailable.'},r.status===401?401:503);
  const identity=await r.json(),owner=e.CONTROL_ROOM_APPROVER.trim().toLowerCase();
  if(identity.ok!==true||identity.scope!=='super_admin'||identity.email?.toLowerCase()!==owner||current.email!==owner)return json({error:'Owner access required.'},403);
  const call=p=>stub(e).fetch('https://youtube.internal/action',{method:'POST',body:JSON.stringify({...p,session:mac(e.SESSION_SECRET,'youtube-session:'+current.id)})});
  if(req.method==='GET'&&path==='/admin/youtube')return youtubeScreen();
  if(req.method==='GET'&&path==='/admin/youtube/callback'){
   if(u.searchParams.has('error'))return redirect('/admin/youtube?connection=denied');
   const result=await call({action:'callback',state:u.searchParams.get('state'),code:u.searchParams.get('code')});
   return redirect('/admin/youtube?connection='+(result.ok?'select':'failed'));
  }
  if(req.method!=='POST'||path!=='/admin/youtube/action')return json({error:'Method unavailable'},405);
  if(!req.body||!req.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'JSON required'},400);
  const reader=req.body.getReader(),chunks=[];let size=0;for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>8000){await reader.cancel();return json({error:'Too large'},413)}chunks.push(x.value)}
  const d=JSON.parse(Buffer.concat(chunks).toString());if(!['state','configure','connect','select','disconnect','diagnostic','comments'].includes(d?.action))return json({error:'Unsupported action'},400);
  return call(d);
 }catch{return json({error:'YouTube unavailable.'},503)}
}
