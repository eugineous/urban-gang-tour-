// Main Worker only. The renderer never receives a cookie, status query or brief.
const privacy={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const reference=/^B-[A-F0-9]{12}4[A-F0-9]{3}[89AB][A-F0-9]{15}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function bookingError(req,body,configured){
 const mode=req.headers.get('X-Booking-Receipt');
 if(mode!==null&&mode!=='private')return 'invalid_receipt_mode';
 if(mode==='private'){
  if(!configured)return 'booking_unavailable';
  if(typeof body.requestId!=='string'||!uuid.test(body.requestId))return 'invalid_request_id';
  for(const field of ['venue','county','budget'])if(Object.hasOwn(body,field))return 'unexpected_field:'+field;
  if(typeof body.type!=='string'||['Host Booking','DJ Booking'].includes(body.type.trim()))return 'invalid_type';
 }
 if((mode||Object.hasOwn(body,'privacyAccepted'))&&body.privacyAccepted!==true)return 'privacy_confirmation_required';
}
export function bookingReceipt(ResponseClass,sign,id,duplicate){
 const result=ResponseClass.json({ok:true,id,privateStatus:true,...duplicate?{duplicate:true}:{}});
 result.cookies.set('tour_booking_'+id,sign({scope:'booking_status',bookingId:id},1/48),{
  httpOnly:true,secure:true,sameSite:'strict',path:'/book/status',maxAge:1800
 });
 return result;
}
function singleCookie(req,ref){
 const key='tour_booking_'+ref+'=';
 const matches=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(key));
 return matches.length===1&&matches[0].length<1024?matches[0]:null;
}
export function bookingClaim(req,verify){
 const params=new URL(req.url).searchParams;
 if(!params.has('ref'))return params.getAll('token').length===1?verify(params.get('token')):null;
 const ref=params.get('ref');
 if(params.has('token')||params.getAll('ref').length!==1||!reference.test(ref))return null;
 const cookie=singleCookie(req,ref);
 if(!cookie)return null;
 const claim=verify(cookie.slice(cookie.indexOf('=')+1));
 return claim?.bookingId===ref&&claim.scope==='booking_status'?claim:null;
}
function statusPage(code,ref,heading){
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your enquiry | Urban Gang Tour</title><style>body{margin:0;background:#faf6f8;color:#22121c;font:17px/1.5 system-ui}main{margin:9vh auto;max-width:32rem;padding:24px;background:white;border-top:6px solid #b00062}h1{line-height:1.1}a,strong{color:#980053}code{overflow-wrap:anywhere}</style><main><strong>Urban Gang Tour</strong><h1>'+heading+'</h1>'+(ref?'<p>Reference<br><code>'+ref+'</code></p><p>Your enquiry is separate from a confirmed reservation.</p>':'<p>Keep your original reference. Please contact us before submitting again.</p>')+'<a href="/contact-us">Contact the team</a></main></html>';
 return new Response(html,{status:code,headers:{...privacy,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
}
async function status(req,url,live,env,ctx){
 const params=url.searchParams,ref=params.get('ref');
 const cookie=reference.test(ref)&&params.getAll('ref').length===1&&!params.has('token')&&singleCookie(req,ref);
 const expired=()=>statusPage(401,null,'This link has expired or is unavailable');
 if(!cookie)return expired();
 const headers=new Headers({cookie});
 if(req.headers.has('cf-connecting-ip'))headers.set('cf-connecting-ip',req.headers.get('cf-connecting-ip'));
 try{
  const response=await live.fetch(new Request(url.origin+'/api/bookings/status?ref='+ref,{headers,redirect:'manual'}),env,ctx);
  if(response.status===401||response.status===404)return expired();
  if(response.status===429)return statusPage(429,null,'Please wait a minute');
  if(response.status===200){
   const {booking}=await response.json();
   if(booking?.id===ref&&typeof booking.status==='string'&&/^[a-zA-Z _-]{1,40}$/.test(booking.status))
    return statusPage(200,ref,booking.status==='new'?'Your brief is with the team':'Enquiry status · '+booking.status.replaceAll('_',' '));
  }
 }catch{}
 return statusPage(503,null,'Status is temporarily unavailable');
}
export async function mainBooking(req,live,env,ctx){
 const url=new URL(req.url),path=url.pathname.replace(/\/$/,'');
 const head=req.method==='HEAD';
 if(path==='/api/bookings/capabilities'){
  if(!head&&req.method!=='GET')return new Response(null,{status:405,headers:privacy});
  const ready=env.UGT_PRIVATE_BOOKING_V2==='true'&&!!env.SESSION_SECRET&&url.protocol==='https:';
  return new Response(head?null:JSON.stringify({ok:ready,contract:'booking-privacy-v2',privateReceipt:ready}),{status:ready?200:503,headers:{...privacy,'Content-Type':'application/json'}});
 }
 if(path==='/api/bookings'&&req.method==='POST'){
  if(req.headers.has('X-Booking-Receipt')&&(env.UGT_PRIVATE_BOOKING_V2!=='true'||!env.SESSION_SECRET||url.protocol!=='https:'))
   return Response.json({error:'booking_unavailable'},{status:503,headers:privacy});
  const response=await live.fetch(req,env,ctx);
  const headers=new Headers(response.headers);
  for(const [name,value] of Object.entries(privacy))headers.set(name,value);
  return new Response(response.body,{status:response.status,headers});
 }
 if(path==='/book/status'&&url.searchParams.has('ref')&&(head||req.method==='GET')){
  const result=await status(req,url,live,env,ctx);
  return head?new Response(null,result):result;
 }
}
