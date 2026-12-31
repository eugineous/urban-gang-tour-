import {mac} from '../control-approval.mjs';
import {definitions} from './service.mjs';
import {opsScreen} from './screen.mjs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const json=(body,status=200)=>Response.json(body,{status,headers});
async function parse(req){
 if(!req.headers.get('content-type')?.startsWith('application/json'))throw Error('JSON required');
 const reader=req.body?.getReader();if(!reader)throw Error('Body required');
 let size=0;const chunks=[];
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>30000){await reader.cancel();throw Error('Body too large')}chunks.push(value)}
 return JSON.parse(Buffer.concat(chunks).toString());
}
export const opsLink=`function opsShortcut(){const nav=document.querySelector('.cr-sidebar nav');const owner=nav?.querySelector('a[href="/admin/trivia"],a[href*="tab=Inbox"]');if(!owner||nav.querySelector('a[href="/admin/ai-ops"]'))return;const link=document.createElement('a');link.href='/admin/ai-ops';link.className='cr-nav-item';link.textContent='AI Operations';owner.after(link)}opsShortcut();`;
export async function handleOps(req,current,live,env,ctx){
 const url=new URL(req.url),path=url.pathname.replace(/\/+$/,''),origin=url.origin;
 if(!['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke'].includes(origin))return json({error:'Official website required'},403);
 if(!env.SESSION_SECRET||!env.UGT_RATE_LIMITER||!env.CONTROL_ROOM_APPROVER)return json({error:'AI Operations unavailable'},503);
 const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-ai-ops-v1'));
 const call=p=>stub.fetch('https://ai-ops.internal/action',{method:'POST',body:JSON.stringify(p)});
 try{
  if(path==='/api/ai-ops/mcp'){
   if(req.method!=='POST')return json({error:'Method not allowed'},405);
   if(req.headers.get('Origin')&&!['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke','https://chatgpt.com'].includes(req.headers.get('Origin')))return json({error:'Invalid origin'},403);
   const token=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
   if(!token||!(await call({action:'authenticate',token})).ok)return new Response(null,{status:401,headers:{...headers,'WWW-Authenticate':'Bearer'}});
   const r=await parse(req),id=r.id;
   const result=v=>json({jsonrpc:'2.0',id,result:v});
   const err=(code,message)=>json({jsonrpc:'2.0',id:id??null,error:{code,message}});
   if(r.jsonrpc!=='2.0'||typeof r.method!=='string')return err(-32600,'Invalid request');
   if(r.method==='initialize')return result({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'ugt-ai-operations',version:'0.1.0'}});
   if(r.method==='notifications/initialized')return new Response(null,{status:202,headers});
   if(r.method==='ping')return result({});
   if(r.method==='tools/list')return result({tools:definitions});
   if(r.method!=='tools/call')return err(-32601,'Method not found');
   const response=await call({token,tool:r.params?.name,args:r.params?.arguments});
   if(response.status===401)return json({error:'Operator revoked'},401);
   const data=await response.json();
   return result({isError:!response.ok,content:[{type:'text',text:JSON.stringify(data)}]});
  }
  if(!current)return req.method==='GET'?new Response(null,{status:303,headers:{...headers,Location:'/admin?signin=1'}}):json({error:'Sign in again'},401);
  const me=await live.fetch(new Request(origin+'/api/admin/me',{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!me.ok)return json({error:'Owner verification unavailable'},me.status===401?401:503);
  const identity=await me.json(),owner=env.CONTROL_ROOM_APPROVER.trim().toLowerCase();
  if(identity.ok!==true||identity.scope!=='super_admin'||identity.email?.toLowerCase()!==owner||current.email!==owner)return json({error:'Owner access required'},403);
  if(req.method==='GET'&&path==='/admin/ai-ops')return opsScreen();
  if(req.method!=='POST'||path!=='/admin/ai-ops/action')return json({error:'Method not allowed'},405);
  if(req.headers.get('origin')!==origin||req.headers.get('X-UGT-AI-Ops')!=='1')return json({error:'Invalid origin'},403);
  const input=await parse(req);
  if(!['state','issue','revoke','review','approve','send_next','dismiss'].includes(input.action))return json({error:'Unknown action'},400);
  return call({...input,owner:true,session:mac(env.SESSION_SECRET,'ai-ops-session:'+current.id)});
 }catch{return json({error:'AI Operations unavailable. Check connection.'},503)}
}
