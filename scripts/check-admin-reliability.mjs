import assert from 'node:assert/strict';
import {normalizeAdminResponse,workspaceStatus,workspaceScreen,workspaceNavigationScript} from '../control-workspaces/console.mjs';
const origin='https://urbangangtour.co.ke',owner='owner@example.test',current={version:2,email:owner};
const req=(path,method='GET')=>new Request(origin+path,{method});
const apply=(res,path='/api/admin/ops?view=promos',method='GET',who=current)=>normalizeAdminResponse(res,req(path,method),who,owner);
for(const [status,raw] of [[402,'HTTP status 402 quota driver detail'],[500,'Server error (HTTP status 402): project has exceeded the quota'],[500,'transfer_quota'],[503,'provider_capacity']]){
 const rawRes=Response.json({error:raw,exception:'PRIVATE'},{status,headers:{'Set-Cookie':'a=1; Secure'}});
 const result=await apply(rawRes);
 assert.equal(result.status,status);assert.equal(result.headers.get('X-UGT-Availability'),'capacity');assert.equal(result.headers.get('Cache-Control'),'private, no-store');assert.equal(result.headers.get('Set-Cookie'),'a=1; Secure');
 const body=await result.json();
 assert.equal(body.code,'provider_capacity');assert.equal(body.ok,false);assert.match(body.error,/capacity is temporarily exhausted/);assert(!JSON.stringify(body).includes('PRIVATE'));assert(!JSON.stringify(body).includes('HTTP'));
}
const mutation=Response.json({error:'write_unknown',details:'preserve outcome'},{status:500});const write=await apply(mutation,'/api/admin/ops','POST');assert.equal(write,mutation);
const generic=await apply(new Response('<html>private provider trace</html>',{status:500,headers:{'Content-Type':'text/html'}}));assert.equal(generic.status,500);assert.match(generic.headers.get('Content-Type'),/application\/json/);assert.equal(generic.headers.get('X-UGT-Availability'),'unavailable');assert(!JSON.stringify(await generic.json()).includes('trace'));
const known=await apply(Response.json({error:'accounts_unavailable',trace:'secret'},{status:503}),'/api/admin/accounts');assert.equal((await known.json()).error,'accounts_unavailable');
for(const [status,body] of [[200,{ok:true,rows:[]}],[400,{error:'invalid_record'}],[401,{error:'unauthorized'}],[403,{error:'forbidden'}],[404,{error:'not_found'}],[409,{error:'story_conflict'}],[429,{error:'rate_limit'}]]){
 const res=Response.json(body,{status});assert.equal(await apply(res),res);
}
const unsigned=Response.json({error:'private'},{status:402});assert.equal(await apply(unsigned,'/api/admin/data','GET',null),unsigned);
const nonOwner=Response.json({error:'private'},{status:402});assert.equal(await apply(nonOwner,'/api/admin/data','GET',{version:2,email:'crew@example.test'}),nonOwner);
const publicRes=Response.json({error:'quota'},{status:402});assert.equal(await apply(publicRes,'/api/orders/status'),publicRes);
const fallback=await apply(new Response('raw server error',{status:500}),'/admin?tab=Orders');assert.equal(fallback.status,500);const page=await fallback.text();assert.match(page,/This workspace tool could not open/);assert.match(page,/Return to Events/);assert(!page.includes('raw server error'));
const noRoute=Response.json({error:'not_found'},{status:404});assert.equal(await apply(noRoute,'/admin/nonexistent'),noRoute);
const request=new Request(origin+'/api/control-room/workspace/status',{method:'POST',headers:{Origin:origin,'X-UGT-Workspace':'1'}});
const status=await workspaceStatus(request,current,owner,{mail:()=>Response.json({accounts:[]}),social:()=>Response.json({accounts:[]}),youtube:()=>Response.json({accounts:[]}),ops:()=>Response.json({config:null}),today:()=>Response.json({error:'Server error (HTTP status 402): quota'},{status:500}),worklist:()=>Response.json({items:[],sources:[{state:'ready'}]})});
assert.equal((await status.json()).today.state,'quota');
const screen=await workspaceScreen().text();assert(!screen.includes(" · HTTP "));assert.match(screen,/Database provider capacity is temporarily exhausted/);
new Function(workspaceNavigationScript());
console.log('PASS admin reliability: quota wrapped in HTTP 500, raw error sanitation, no successful/authorization/conflict mutation, write uncertainty, owner-only fallback, preserved route semantics and truthful overview.');
