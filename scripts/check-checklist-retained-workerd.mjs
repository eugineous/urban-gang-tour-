import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const artifact=await readFile(process.argv[2], 'utf8');
const origin='https://urbangangtour.co.ke';
const entry=`
 import {retainedChecklist} from './ugt-checklist-retained-runtime.mjs';
 export default {async fetch(req,env,ctx){
  const mode=req.headers.get('X-Fixture-Role');
  const current=mode==='none'?null:{email:'fixture@example.invalid',token:'fixture-token'};
  const live={fetch:async r=>{if(new URL(r.url).pathname!=='/api/admin/me'||r.headers.get('Cookie')!=='ugt_admin=fixture-token')throw Error('bad provenance');return Response.json({ok:true,email:'fixture@example.invalid',scope:'staff',perms:mode==='denied'?[]:['ops_checklists']})}};
  const deps={openPool:()=>({connect:async()=>({query:async(sql,args)=>{if(sql.startsWith('SELECT * FROM ops_checklist_templates'))return {rows:[]};if(sql==='BEGIN'||sql==='ROLLBACK'||sql.startsWith('SELECT pg_advisory'))return{rows:[]};throw Error('Unexpected fixture SQL')},release(){}}),end:async()=>{}})};
  const result=await retainedChecklist(req,current,live,env,ctx,deps);
  if(result instanceof Response)return result;
  if(result?.forward){const body=await result.forward.text();return Response.json({forward:body,contentType:result.forward.headers.get('content-type'),url:result.forward.url,method:result.forward.method,role:result.forward.headers.get('X-Fixture-Role')});}
  return new Response('unrelated request');
 }};
`;
const mf=new Miniflare(convertV4MiniflareOptions({name:'checklist-module-fixture',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'entry.mjs',contents:entry},{type:'ESModule',path:'ugt-checklist-retained-runtime.mjs',contents:artifact}],outboundService:async()=>{throw Error('No external network allowed in fixture')}}));
const get=(role)=>mf.dispatchFetch(origin+'/api/admin/ops?view=checklist_templates',{headers:{'X-Fixture-Role':role}});
const post=(body,role='allowed',from=origin)=>mf.dispatchFetch(origin+'/api/admin/ops',{method:'POST',headers:{Origin:from,'Content-Type':'application/json','X-Fixture-Role':role},body});
try{
 assert.equal((await get('none')).status,401);assert.equal((await get('denied')).status,403);
 assert.deepEqual(await (await get('allowed')).json(),{ok:true,rows:[]});
 const old=JSON.stringify({kind:'checklist.item.toggle',data:{id:1}});assert.equal((await post(old)).status,400);
 for(const path of ['/api/admin/ops/','/api/admin/ops//','/api/admin/%6fps','/api/admin/ops%2f','/api//admin/ops','/api/admin/%256fps'])assert.equal((await mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Fixture-Role':'allowed'},body:old})).status,400,path);
 assert.deepEqual(await (await mf.dispatchFetch(origin+'/api/admin/ops/?view=checklist_templates',{headers:{'X-Fixture-Role':'allowed'}})).json(),{ok:true,rows:[]});
 assert.equal((await mf.dispatchFetch(origin+'/api/admin/ops/?view=checklist_templates',{method:'HEAD'})).status,405);assert.equal((await post(old,'allowed','https://example.invalid')).status,403);
 const other=' { "kind":"tourEvent.save", "data": {"label":"Nairobi 😎", "note":"'+ 'x'.repeat(1024*900)+'" } } ';
 const forwarded=await (await post(other)).json();assert.equal(forwarded.forward,other);assert.equal(forwarded.contentType,'application/json');assert.equal(forwarded.url,origin+'/api/admin/ops');assert.equal(forwarded.method,'POST');assert.equal(forwarded.role,'allowed');
 const deniedForward=await (await post(other,'denied')).json();assert.equal(deniedForward.role,'denied');assert.equal(deniedForward.forward,other);
 assert.equal(await (await mf.dispatchFetch(origin+'/api/admin/ops?view=events')).text(),'unrelated request');
 assert.equal((await post('{"kind":"other.kind","data":"'+ 'x'.repeat(1024*1024)+'"}')).status,413);
 assert.equal((await post('{"kind":"other.kind","kind":"checklist.item.toggle","data":{"id":1}}')).status,400);
 assert.equal((await post('{"kind":"checklist.unknown","data":{}}')).status,400);
 assert.equal((await post('{invalid')).status,400);
 assert.equal((await post(JSON.stringify({kind:['checklist.item.toggle'],data:{id:1}}))).status,400);
 for(const kind of [' checklist.item.toggle','checklist.item.toggle ','checklist.item.toggle'+'x'.repeat(80),' '.repeat(80)+'checklist.item.toggle'])assert.equal((await post(JSON.stringify({kind,data:{}}))).status,400);
 assert.equal((await mf.dispatchFetch(origin+'/api/admin/ops?view=%20checklist_templates%20',{headers:{'X-Fixture-Role':'allowed'}})).status,400);
 assert.deepEqual(await (await mf.dispatchFetch(origin+'/api/admin/ops?view=%63hecklist_templates',{headers:{'X-Fixture-Role':'allowed'}})).json(),{ok:true,rows:[]});
 console.log('Exact wrangler compiled module Workerd fixture passed, SHA '+createHash('sha256').update(artifact).digest('hex'));
}finally{await mf.dispose()}
