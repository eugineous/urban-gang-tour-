import {seal,unseal,mac} from '../control-approval.mjs';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
const day=86400000,graph='https://graph.facebook.com/v27.0/';
export const headers={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
export const json=(d,status=200)=>Response.json(d,{status,headers});
export class WhatsAppError extends Error{}
const check=(ok,message)=>{if(!ok)throw new WhatsAppError(message)};
const digits=x=>typeof x==='string'&&/^\d{5,30}$/.test(x),eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const keyOf=e=>mac(e.SESSION_SECRET,'whatsapp-storage:v1');
const get=async(t,key,k)=>{const v=await t.get(k);return v&&(!v.until||v.until>Date.now())?unseal(key,v.data):null};
const put=(t,key,k,v,until)=>t.put(k,{data:seal(key,v),...(until?{until}:{})});
const hash=(key,kind,v)=>mac(key,kind+':'+v);
const open=m=>m?.at>0&&m.at<=Date.now()+60000&&Date.now()-m.at<day-60000;
const view=c=>c&&({mode:c.mode,name:c.name,number:c.number,phone:c.phone,waba:c.waba,verifiedAt:c.verifiedAt,expires:c.expires,verifyToken:c.verifyToken});
async function request(path,token,params={},body){
 let r;try{r=await fetch(graph+path+'?'+new URLSearchParams(params),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)})}catch{throw Error('uncertain')}
 if(!r.ok){if(body&&(r.status>=500||r.status===408||r.status===429))throw Error('uncertain');throw new WhatsAppError('Meta declined the request. Check token, permissions and account status.')}
 let d;try{d=await r.json()}catch{throw Error('uncertain')}if(d?.error)throw Error('uncertain');return d;
}
async function configure(d,old){
 check(['test','business'].includes(d.mode)&&digits(d.expectedNumber)&&digits(d.appId)&&digits(d.phone)&&digits(d.waba),'Enter the numeric identifiers and intended international number.');
 check(typeof d.secret==='string'&&/^[a-f0-9]{32,64}$/i.test(d.secret)&&typeof d.token==='string'&&d.token.length>=16&&d.token.length<=4096,'Enter a valid app secret and access token.');
 check(d.businessConsent===true,'Confirm UGT authorization, not a personal account.');
 check(d.mode==='test'||d.noPayment===true,'Confirm no active payment method or line of credit, and no other integration using this number.');
 const debug=await request('debug_token',d.appId+'|'+d.secret,{input_token:d.token}),q=debug.data;
 check(q?.is_valid===true&&String(q.app_id)===d.appId&&['whatsapp_business_management','whatsapp_business_messaging'].every(s=>q.scopes?.includes(s)),'Meta could not verify app authority and permissions.');
 const proof=mac(d.secret,d.token),phones=await request(d.waba+'/phone_numbers',d.token,{fields:'id,display_phone_number,verified_name',limit:'100',appsecret_proof:proof}),p=phones.data?.find(p=>String(p.id)===d.phone);
 check(p&&String(p.display_phone_number).replace(/\D/g,'')===d.expectedNumber&&String(p.verified_name||'').trim(),'Exact phone identity was not verified on the supplied WABA.');
 const expires=Math.min(Date.now()+60*day,...[q.expires_at,q.data_access_expires_at].filter(x=>Number(x)>0).map(x=>Number(x)*1000));
 check(expires>Date.now(),'Access token expired.');
 if(old)check(old.phone===d.phone&&old.waba===d.waba&&old.mode===d.mode,'Disconnect before changing number/mode.');
 return {id:old?.id||randomUUID(),mode:d.mode,noPayment:d.noPayment===true,name:String(p.verified_name).slice(0,120),number:d.expectedNumber,phone:d.phone,waba:d.waba,appId:d.appId,secret:d.secret,token:d.token,proof,expires,verifiedAt:Date.now(),verifyToken:old?.verifyToken||randomBytes(32).toString('hex')};
}
async function rows(t,key,prefix){const out=[];for(const [k,v] of await t.list({prefix})){if(v.until&&v.until<=Date.now()){await t.delete(k);continue}out.push([k,unseal(key,v.data)])}return out}
async function arm(s){await s.put('whatsapp-clock',true);const a=await s.getAlarm();if(!a||a>Date.now()+3600000)await s.setAlarm(Date.now()+3600000)}
export async function whatsappAlarm(s){const now=Date.now();let next=Infinity;for(const [k,v] of await s.list()){if(v?.until&&v.until<=now)await s.delete(k);else if(v?.until)next=Math.min(next,v.until)}if(Number.isFinite(next))await s.setAlarm(Math.min(next,now+3600000))}
export async function webhook(s,e,req){
 const key=keyOf(e),c=await get(s,key,'config');if(!c)return json({error:'Unavailable'},503);
 if(req.method==='GET'){const u=new URL(req.url),v=u.searchParams.get('hub.challenge');return u.searchParams.get('hub.mode')==='subscribe'&&eq(u.searchParams.get('hub.verify_token'),c.verifyToken)&&/^\d{1,30}$/.test(v||'')?new Response(v,{headers:{...headers,'Content-Type':'text/plain'}}):json({error:'Invalid verification'},403)}
 if(req.method!=='POST'||!req.body)return json({error:'Method/body unavailable'},405);
 let size=0,chunks=[];const reader=req.body.getReader();for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>131072){await reader.cancel();return json({error:'Too large'},413)}chunks.push(x.value)}
 const raw=Buffer.concat(chunks);if(!eq(req.headers.get('X-Hub-Signature-256'),'sha256='+mac(c.secret,raw)))return json({error:'Invalid signature'},403);
 let d;try{d=JSON.parse(raw.toString())}catch{return json({error:'Invalid payload'},400)}
 if(d.object!=='whatsapp_business_account')return json({ok:true});const incoming=[];
 for(const entry of Array.isArray(d.entry)?d.entry:[]){if(String(entry.id)!==c.waba)continue;for(const change of Array.isArray(entry.changes)?entry.changes:[]){const v=change.value;if(change.field!=='messages'||v?.messaging_product!=='whatsapp'||String(v?.metadata?.phone_number_id)!==c.phone)continue;
 for(const m of Array.isArray(v.messages)?v.messages:[]){if(m.group_id||m.context?.group_id||!digits(m.from)||typeof m.id!=='string'||!/^wamid\.[A-Za-z0-9+/=_.-]{1,510}$/.test(m.id))continue;const replyable=m.type==='text'&&typeof m.text?.body==='string'&&!!m.text.body;const at=Number(m.timestamp)*1000;if(!Number.isFinite(at)||at>Date.now()+60000||Date.now()-at>=30*day)continue;incoming.push({id:m.id,from:m.from,at,text:replyable?m.text.body.slice(0,4096):'[Non-text message — open WhatsApp to review.]',replyable,account:c.id})}}}
 if(incoming.length>50)return json({error:'Too many messages'},413);
 if(incoming.length){await s.transaction(async t=>{const cur=await get(t,key,'config');if(cur?.id!==c.id||cur.secret!==c.secret)return;const all=await rows(t,key,'msg:');const keys=new Set(all.map(([k])=>k));for(const m of incoming){const k='msg:'+hash(key,'message',m.id);if(keys.has(k))continue;await put(t,key,k,m,m.at+30*day);keys.add(k);all.push([k,m])}all.sort((a,b)=>b[1].at-a[1].at);for(const [k]of all.slice(200))await t.delete(k)});await arm(s)}
 return json({ok:true});
}
function latest(ms){const map=new Map();for(const m of ms){const l=map.get(m.from);if(!l||m.at>l.at||(m.at===l.at&&m.id>l.id))map.set(m.from,m)}return map}
export async function whatsappAction(s,e,d){
 const key=keyOf(e);await arm(s);const c=await get(s,key,'config');
 if(d.action==='state')return {account:view(c)};
 if(d.action==='configure'){const candidate=await configure(d,c);await s.transaction(async t=>{const old=await get(t,key,'config');check((old?.id||null)===(c?.id||null)&&old?.token===c?.token,'Account changed. Refresh.');await put(t,key,'config',candidate)});return {account:view(candidate)}}
 if(d.action==='disconnect'){check(d.confirm===true,'Confirm disconnect.');await s.delete('config');return {ok:true}}
 check(c&&c.expires>Date.now(),'Connect or renew the WhatsApp account first.');
 const inbox=async t=>(await rows(t,key,'msg:')).map(([,m])=>m).filter(m=>m.account===c.id);
 if(d.action==='inbox'){const ms=Array.from(latest(await inbox(s)).values()).sort((a,b)=>b.at-a.at);return {messages:await Promise.all(ms.map(async m=>({...m,key:hash(key,'message',m.id),open:m.replyable===true&&open(m),status:(await get(s,key,'sent:'+hash(key,'message',m.id)))?.status||null})))}}
 if(d.action==='review'){
 check(c.mode==='business'&&c.noPayment,'Test number is receive-only or payment attestation missing.');
 check(typeof d.text==='string'&&d.text.trim().length&&d.text.length<=1000&&/^[a-f0-9]{64}$/.test(d.key||''),'Enter an exact text-only reply.');
 return s.transaction(async t=>{const m=await get(t,key,'msg:'+d.key);check(m&&m.replyable===true&&m.account===c.id&&latest(await inbox(t)).get(m.from)?.id===m.id&&open(m),'Customer window closed or latest message changed.');check(!await get(t,key,'sent:'+d.key),'A reply has already been attempted.');check((await rows(t,key,'review:')).length<20,'Too many outstanding reviews. Wait five minutes.');const nonce=randomUUID();await put(t,key,'review:'+nonce,{session:d.session,key:d.key,text:d.text.trim(),account:c.id,to:m.from},Date.now()+300000);return {nonce,to:m.from,text:d.text.trim(),expires:Date.now()+300000}})}
 if(d.action==='approve'){
 check(c.mode==='business'&&c.noPayment&&d.confirm===true&&d.noPayment===true&&/^[a-f0-9-]{36}$/.test(d.nonce||''),'Approve the exact reply and confirm no payment method.');
 const claim=await s.transaction(async t=>{const cur=await get(t,key,'config'),r=await get(t,key,'review:'+d.nonce);check(cur?.id===c.id&&cur.token===c.token&&r&&r.session===d.session&&r.account===c.id,'Review expired or account changed.');const m=await get(t,key,'msg:'+r.key);check(m&&m.replyable===true&&m.account===c.id&&m.from===r.to&&latest(await inbox(t)).get(m.from)?.id===m.id&&open(m),'Customer window closed or new message arrived.');
 const slot='sent:'+r.key;check(!await get(t,key,slot),'Reply already attempted. Do not resend.');
 const now=Date.now(),bkey='budget:'+hash(key,'phone',c.phone),b=(await get(t,key,bkey))||{times:[],next:0};b.times=b.times.filter(x=>x>now-31*day);check(b.times.length<900&&b.times.filter(x=>x>now-day).length<20&&b.next<=now,'Send attempt limit reached.');b.times.push(now);b.next=now+10000;await put(t,key,bkey,b,now+31*day);
 await put(t,key,slot,{status:'attempting'},now+30*day);await t.delete('review:'+d.nonce);return {...r,slot}});
 let status='uncertain',providerId;try{const cur=await get(s,key,'config');if(cur?.id!==c.id||cur.token!==c.token)throw new WhatsAppError('Account changed.');const data=await request(c.phone+'/messages',c.token,{appsecret_proof:c.proof},{messaging_product:'whatsapp',recipient_type:'individual',to:claim.to,type:'text',text:{body:claim.text,preview_url:false}});if(typeof data.messages?.[0]?.id==='string'){status='accepted';providerId=data.messages[0].id}}catch(x){if(x instanceof WhatsAppError)status='declined'}
 await put(s,key,claim.slot,{status,...(providerId?{providerId}:{})},Date.now()+30*day);await arm(s);return {status,message:status==='accepted'?'Meta accepted reply, delivery not confirmed.':'Reply not confirmed. Check WhatsApp; this inbound message cannot be replayed.'}}
 throw new WhatsAppError('Unknown action.');
}
