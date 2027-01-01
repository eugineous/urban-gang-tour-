// Integrate into protectControlRoom immediately after durable owner session
// validation. This never derives owner authority from browser-supplied headers.
import {schoolPhotoReadGuard} from './rate-guard.mjs';
const origins=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const privacy={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow','X-Content-Type-Options':'nosniff'};
export async function schoolPhotoMainBoundary(req,current,owner,live,env,ctx){
 const url=new URL(req.url),path=url.pathname.replace(/\/+$/,'');
 let decoded=path;try{decoded=decodeURIComponent(path);}catch{}
 if(/^\/media\/school-restricted-v1(?:\/|$)/i.test(decoded))return new Response('Not found',{status:404,headers:privacy});
 if(path.startsWith('/school-photos/'))return schoolPhotoReadGuard(req,env);
 if(path!=='/admin/school-photos'&&!path.startsWith('/admin/school-photos/'))return null;
 if(!origins.has(url.origin)||current?.version!==2||!owner||current.email!==owner||typeof current.token!=='string'||!current.token)return new Response('Verified owner access required.',{status:403,headers:privacy});
 // Only the authenticated MAIN control bridge is passed to the source route.
 // Raw admin/crew cookies and bearer credentials supplied by the caller are removed.
 const headers=new Headers(req.headers);headers.set('Cookie','ugt_admin='+current.token);headers.delete('Authorization');
 const result=await live.fetch(new Request(req,{headers}),env,ctx);
 const resultHeaders=new Headers(result.headers);for(const [key,value] of Object.entries(privacy))if(key!=='Referrer-Policy'||!resultHeaders.has(key))resultHeaders.set(key,value);
 return new Response(result.body,{status:result.status,headers:resultHeaders});
}
