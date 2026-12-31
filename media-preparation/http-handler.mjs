// Local/native Node service adapter. Not a Cloudflare Worker entry point.
import {timingSafeEqual} from 'node:crypto';
import {zipSync,strToU8} from 'fflate';
import {prepareBatch} from './node-runner.mjs';
import {validateJob} from './plan.mjs';
const limit=81*1024*1024;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const json=(d,status=200)=>Response.json(d,{status,headers});
export function createMediaPreparationHandler({token}){
 if(typeof token!=='string'||token.length<32)throw Error('A strong private runner token is required.');
 let busy=false;
 return async request=>{
  const u=new URL(request.url),actual=request.headers.get('Authorization')||'',expected='Bearer '+token;
  if(Buffer.byteLength(actual)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(actual),Buffer.from(expected)))return json({error:'Unauthorized'},401);
  if(u.pathname!=='/v1/prepare'||request.method!=='POST')return json({error:'Unavailable'},404);
  if(busy)return json({error:'Runner busy; submit one batch at a time.'},429);
  if(!request.body||!request.headers.get('Content-Type')?.startsWith('multipart/form-data;')||Number(request.headers.get('Content-Length'))>limit)return json({error:'Bounded multipart required'},400);
  busy=true;
  try{
   const chunks=[];let n=0;const reader=request.body.getReader();for(;;){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>limit){await reader.cancel();return json({error:'Upload too large'},413)}chunks.push(x.value)}
   const form=await new Response(Buffer.concat(chunks),{headers:{'Content-Type':request.headers.get('Content-Type')}}).formData(),job=form.get('job');
   if(typeof job!=='string'||job.length>20000||form.getAll('job').length!==1)return json({error:'Invalid job'},400);
   const spec=validateJob(JSON.parse(job)),files=form.getAll('files'),input=new Map();
   if(files.length!==spec.files.length||files.some(f=>typeof f==='string'||!f.size||f.size>12*1024*1024))return json({error:'Input files do not match job'},400);
   for(const f of files){if(input.has(f.name))return json({error:'Duplicate file name'},400);input.set(f.name,Buffer.from(await f.arrayBuffer()))}
   const result=await prepareBatch(spec,input),archive={};
   for(const [name,bytes] of result.assets)archive[name]=bytes;
   archive['manifest.json']=strToU8(JSON.stringify(result.manifest,null,2));
   const zip=zipSync(archive,{level:0});
   return new Response(zip,{headers:{...headers,'Content-Type':'application/zip','Content-Disposition':'attachment; filename="ugt-prepared-media.zip"'}});
  }catch{return json({error:'Preparation failed. Check file names, formats and job settings.'},400)}
  finally{busy=false}
 };
}
