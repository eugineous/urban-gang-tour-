import {mac} from '../control-approval.mjs';
import {financeStorage,origin,prefix,headers,json,readBody,sanitizedError} from './service.mjs';
import {financeScreen} from './screen.mjs';
export {financeStorage};
export async function handleFinance(req,current,env){
 const u=new URL(req.url),path=u.pathname.replace(/\/+$/,'');
 if(u.origin!==origin)return json({error:'Open the official Urban Gang Tour website.'},403);
 // protectControlRoom has already resolved the encrypted v2 cookie AND checked
 // its durable session. Old/password-only or staff scopes are not sufficient.
 if(!current)return req.method==='GET'?new Response(null,{status:303,headers:{...headers,Location:'/admin'}}):json({error:'Sign in again.'},401);
 const owner=env.CONTROL_ROOM_APPROVER?.trim().toLowerCase();
 if(!owner||current.version!==2||current.email!==owner||!current.token)return json({error:'Owner access required.'},403);
 if(!env.UGT_RATE_LIMITER||!env.SESSION_SECRET)return json({error:'Private ledger storage is currently unavailable.'},503);
 if(req.method==='GET'&&path===prefix)return financeScreen();
 if(req.method!=='POST'||path!==prefix+'/action')return json({error:'This action is not available.'},405);
 if(req.headers.get('Origin')!==origin||req.headers.get('X-UGT-Finance')!=='1')return json({error:'Invalid request origin.'},403);
 try{
  const raw=await readBody(req);let p;
  try{p=JSON.parse(raw)}catch{return json({error:'Invalid JSON.'},400)}
  if(!['state','preview','import','correct','archive','history','enrich-preview','enrich','history-detail'].includes(p?.action))return json({error:'Unknown ledger action.'},400);
  const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-finance-ledger-v1'));
  // The signature covers the exact body. No credentials are returned to the browser.
  return await stub.fetch('https://finance-ledger.internal/action',{method:'POST',headers:{'Content-Type':'application/json','X-UGT-Ledger-Internal':mac(env.SESSION_SECRET,'finance-ledger-request:'+raw)},body:raw});
 }catch(e){return sanitizedError(e)}
}
