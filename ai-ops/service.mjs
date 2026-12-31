import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {mac,seal,unseal} from '../control-approval.mjs';
const origin='https://urbangangtour.co.ke';
export const departments=['Communications','Editorial','Bookings','Events','Finance','Commerce','Website operations'];
const DAY=86400000;
const fail=(s)=>{throw Error(s)};
const clean=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n?v.trim():fail('Invalid or missing input');
const email=v=>{const a=clean(v,254).toLowerCase();return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(a)?a:fail('Use one valid email address')};
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export const definitions=[
 ['departments','List supported operations and their real status',{},[]],
 ['mailbox','Identify the authorised business mailbox',{},[]],
 ['inbox','Read recent messages in the owner-authorised business mailbox only',{cursor:{type:'string',maxLength:3000}},[]],
 ['read_email','Read an email using a reference from inbox',{ref:{type:'string',maxLength:6000}},['ref']],
 ['queue_email','Queue a single business email for human review in Mail Studio; never sends it',{to:{type:'string'},subject:{type:'string'},body:{type:'string'},ref:{type:'string'}},['to','subject','body']],
 ['list_work','List recent work items, including email draft status',{},[]],
 ['create_work','Create a private internal work item, not a booking, publication or payment',{department:{type:'string',enum:departments},title:{type:'string'},details:{type:'string'}},['department','title','details']]
].map(([name,description,properties,required])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}));
export async function opsAction(storage,env,data,mailCall){
 const key=mac(env.SESSION_SECRET,'ugt-ai-ops:v1');
 const get=async (tx,k)=>{const v=await tx.get(k);return v?unseal(key,v):null};
 const put=(tx,k,v)=>tx.put(k,seal(key,v));
 const mail=async p=>{const r=await mailCall({...p,origin});if(!r.ok)fail('Mail Studio could not complete the request. Check its account connection.');return r.json()};
 const audit=async(action,id)=>{await put(storage,'audit:'+Date.now()+':'+randomUUID(),{action,id,at:Date.now()})};
 const list=async(prefix)=>Promise.all([...await storage.list({prefix,limit:50,reverse:true}).then(m=>m.values())].map(x=>unseal(key,x)));
 const config=await get(storage,'config');
 if(data.owner===true){
  if(data.action==='state'){
   const m=await mail({action:'state'}).catch(()=>({accounts:[]}));
   return {config:config?{mailbox:config.mailbox,expires:config.expires,canRead:config.canRead}:null,accounts:m.accounts||[],work:await list('work:'),audit:await list('audit:')};
  }
  if(data.action==='issue'){
   const m=await mail({action:'state'});
   const box=m.accounts.find(a=>a.id===data.mailbox&&a.provider!=='resend'&&a.addresses.includes(data.from));
   if(!box)fail('Select a connected mailbox and verified sender in Mail Studio');
   const token=randomBytes(32).toString('base64url');
   await put(storage,'config',{hash:mac(key,token),mailbox:box.id,from:data.from,canRead:data.canRead===true,expires:Date.now()+30*DAY});
   await audit('operator credential issued',box.id);
   return {token,expires:Date.now()+30*DAY};
  }
  if(data.action==='revoke'){await storage.delete('config');await audit('operator revoked','');return {ok:true}}
  if(data.action==='review'){
   const item=await get(storage,'work:'+clean(data.id,100));
   if(!item||item.type!=='email'||item.status!=='pending')fail('Draft not pending');
   const r=await mail({action:'review',id:item.mailbox,from:item.from,to:item.to,subject:item.subject,body:item.body,ref:item.ref,session:data.session});
   await put(storage,'review:'+item.id,{ticket:r.ticket,session:data.session,expires:Date.now()+900000});
   return {job:r.job,html:r.html,item};
  }
  if(data.action==='approve'){
   const id=clean(data.id,100),item=await get(storage,'work:'+id),review=await get(storage,'review:'+id);
   if(!item||item.type!=='email'||item.status!=='pending'||!review||review.session!==data.session||review.expires<=Date.now())fail('Review the exact draft again before approval');
   const r=await mail({action:'approve',ticket:review.ticket,session:data.session});
   await storage.transaction(async tx=>{await put(tx,'work:'+id,{...item,status:'approved',job:r.job.id});await tx.delete('review:'+id)});
   await audit('email approved',id);return {job:r.job};
  }
  if(data.action==='send_next'){
   const id=clean(data.id,100),item=await get(storage,'work:'+id);
   if(!item||item.type!=='email'||item.status!=='approved'||!item.job)fail('Approve a pending draft first');
   const r=await mail({action:'next',id:item.job,session:data.session});
   const entry=r.job.entries[0];
   if(entry&&!['ready','sending'].includes(entry.status)){
    await put(storage,'work:'+id,{...item,status:entry.status});
    await audit('email '+entry.status,id);
   }
   return {job:r.job};
  }
  if(data.action==='dismiss'){
   const id=clean(data.id,100),item=await get(storage,'work:'+id);
   if(!item||item.status!=='pending')fail('Item is not pending');
   await put(storage,'work:'+id,{...item,status:'dismissed'});await audit('work dismissed',id);return {ok:true};
  }
  fail('Unknown owner action');
 }
 if(!config||config.expires<=Date.now()||!equal(config.hash,mac(key,data.token||'')))return {denied:true};
 if(data.action==='authenticate')return {ok:true};
 const a=data.args||{}, tool=data.tool;
 if(!definitions.some(t=>t.name===tool))fail('Unknown tool');
 if(tool==='departments')return {departments:departments.map(name=>({name,status:name==='Communications'?'Mailbox and review queue':'Internal work queue only'}))};
 if(tool==='mailbox')return {id:config.mailbox,from:config.from,readEnabled:config.canRead};
 if(tool==='inbox'||tool==='read_email'){
  if(!config.canRead)fail('Owner has not approved reading this mailbox');
  const result=await mail(tool==='inbox'?{action:'inbox',id:config.mailbox,cursor:a.cursor}:{action:'read',id:config.mailbox,ref:clean(a.ref,6000)});
  await audit(tool,config.mailbox);return result;
 }
 if(tool==='list_work')return {work:(await list('work:')).filter(x=>x.type!=='email'||x.mailbox===config.mailbox)};
 if(tool==='create_work'||tool==='queue_email'){
  const id=Date.now()+'-'+randomUUID(),created=Date.now();
  const item=tool==='queue_email'?{id,created,department:'Communications',type:'email',status:'pending',mailbox:config.mailbox,from:config.from,to:email(a.to),subject:clean(a.subject,170),body:clean(a.body,10000),ref:a.ref?clean(a.ref,6000):undefined}
  :{id,created,department:departments.includes(a.department)?a.department:fail('Unknown department'),type:'work',status:'pending',title:clean(a.title,160),details:clean(a.details,5000)};
  if(item.type==='email'&&/[\r\n]/.test(item.subject))fail('Subject must be one line');
  const signature=mac(key,JSON.stringify(item.type==='email'?[item.mailbox,item.to,item.subject,item.body,item.ref]:[item.department,item.title,item.details]));
  const result=await storage.transaction(async tx=>{
   const prior=await get(tx,'dedupe:'+signature);
   if(prior){const existing=await get(tx,'work:'+prior);if(existing)return existing}
   const stamp=new Date().toISOString().slice(0,10),countKey='count:'+stamp;
   const count=await get(tx,countKey)||0;
   if(count>=50)fail('Daily operation queue limit reached');
   await put(tx,countKey,count+1);await put(tx,'work:'+id,item);await put(tx,'dedupe:'+signature,id);return item;
  });
  await audit(tool,result.id);return {id:result.id,status:result.status};
 }
 fail('Unknown tool');
}
export async function opsStorage(storage,request,env){
 try{
  const data=await request.json(), ns=env.UGT_RATE_LIMITER, stub=ns.get(ns.idFromName('control-mail-v1'));
  const result=await opsAction(storage,env,data,p=>stub.fetch('https://mail.internal/action',{method:'POST',body:JSON.stringify(p)}));
  return Response.json(result,{status:result.denied?401:200,headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:e instanceof Error?String(e.message).slice(0,220):'Operation unavailable'},{status:400,headers:{'Cache-Control':'no-store'}})}
}
