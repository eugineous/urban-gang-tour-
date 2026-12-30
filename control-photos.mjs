// Only the retained renderer needs this adapter. Current MediaDesk imports
// ImageCleaner directly. The staging build embeds the same component here.
import {randomBytes} from 'node:crypto';
import {feedback} from './control-feedback.mjs';

export const photoBundle=typeof TOUR_PHOTO_BUNDLE==='undefined'?null:TOUR_PHOTO_BUNDLE;
export const mediaLink=String.raw`
function offerPhotoTools(){
 const panel=document.querySelector('.cr-media-desk');
 if(!panel||panel.querySelector('[data-photo-tools]')||
   Array.from(panel.querySelectorAll('summary')).some(node=>node.textContent.includes('Image metadata cleaner')))return;
 const a=document.createElement('a');
 a.href='/admin/photo-tools';
 a.className='cr-panel';
 a.dataset.photoTools='';
 a.textContent='Image metadata cleaner · up to 50 photos →';
 panel.prepend(a);
}
offerPhotoTools();
`;

const headers={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
export async function photoPage(req,current,live,env,ctx){
 if(req.method!=='GET')return new Response(null,{status:405,headers:{...headers,Allow:'GET'}});
 if(!current)return new Response(null,{status:302,headers:{...headers,Location:'/admin?tab=Gallery'}});
 const blocked=status=>new Response('Open Media in the Control Room to check your access.',{headers,status});
 try{
  const me=await live.fetch(new Request(new URL('/api/admin/me',req.url),{headers:{
   Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''
  }}),env,ctx);
  if(!me.ok)return blocked(me.status===401?401:me.status===403?403:503);
  const user=await me.json();
  if(!user.ok||!(user.scope==='super_admin'||(user.scope==='crew_admin'&&Array.isArray(user.perms)&&user.perms.includes('gallery'))))return blocked(403);
 }catch{return blocked(503)}
 const nonce=randomBytes(18).toString('base64');
 const policy="default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'none'; img-src data: blob:; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'";
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Photo privacy | Urban Gang Tour</title><link rel="icon" href="data:,">
 <style nonce="${nonce}">${feedback}
 *{box-sizing:border-box}body{margin:0;background:linear-gradient(135deg,#fff1f8,transparent 60%),#f5f4fb;min-height:100vh;font:16px/1.45 system-ui;color:#21141e}
 main{max-width:780px;margin:auto;padding:clamp(14px,4vw,40px)}
 nav{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:14px;font-weight:650}
 a{color:#95054c}nav a{padding-block:12px}section{margin-top:18px;padding:clamp(16px,4vw,32px);background:#fff;border-radius:24px;box-shadow:0 18px 60px #41122d0d}
 h1{margin:6px 0;font-size:clamp(26px,5vw,40px);line-height:1.1;letter-spacing:-.045em}
 strong{color:#ac005b;font-size:13px}button,.cr-primary{border:0;border-radius:32px;padding:10px 18px;font:inherit;font-weight:650;cursor:pointer}
 .cr-primary{background:#bb005c;color:white;text-decoration:none}button:disabled{opacity:.6;cursor:wait}
 ${photoBundle.css}</style></head><body><main><nav><a href="/admin?tab=Gallery">← Back to Media</a>Urban Gang Tour</nav>
 <section><strong>PRIVATE · ON THIS DEVICE</strong><h1>Photo metadata cleaner</h1><div id="photos"></div></section></main>
 <script nonce="${nonce}">${photoBundle.js}</script></body></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':policy}});
}
