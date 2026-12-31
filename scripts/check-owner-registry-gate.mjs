import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const names=['control-room.mjs','control-owner-session.mjs','control-owner-registry-candidate.mjs','control-owner-registry-gateway.mjs','control-approval.mjs'];
const files=Object.fromEntries(await Promise.all(names.map(async n=>[n,await readFile(n,'utf8')])));
const compiledPath=process.env.UGT_OWNER_REGISTRY_COMPILED;
const compiledName='ugt-owner-session-runtime.mjs';
if(compiledPath){files[compiledName]=await readFile(compiledPath,'utf8');names.push(compiledName)}
const withRuntime=s=>compiledPath?s.replaceAll("'./control-owner-session.mjs'","'./"+compiledName+"'").replaceAll("'./control-owner-registry-gateway.mjs'","'./"+compiledName+"'").replaceAll("'./control-owner-registry-candidate.mjs'","'./"+compiledName+"'"):s;
const origin='https://urbangangtour.co.ke';
const owner='fixture@example.invalid';
const cutover=Date.now()+750;
const room=withRuntime(files['control-room.mjs']);
const modulePaths=new Set(names);
const stubs=new Map();
let workerRoom=room.replace(/^import \{([^}]+)\} from '(\.[^']+)';$/gm,(line,exports,path)=>{
 const name=path.slice(2);if(modulePaths.has(name))return line;
 const stub=exports.split(',').map(x=>x.trim()).map(n=>{
  if(n==='normalizeAdminResponse'||n==='normalizeTodaySalesResponse'||n==='decorateWorkspace')return 'export const '+n+'=x=>x;';
  if(n==='loginPage')return 'export const loginPage=()=>new Response("SIGN IN");';
  if(n.endsWith('Script'))return 'export const '+n+'=()=>"";';
  if(/^(photoBundle|mailLink|opsLink|socialLink|whatsappLink|youtubeLink|mediaLink|feedback|pageFeedback|interactions)$/.test(n))return 'export const '+n+'=null;';
  return 'export const '+n+'=()=>null;';
 }).join('\n');
 stubs.set(name,stub);return line;
});
workerRoom=workerRoom.replace("import QR from 'qrcode/lib/core/qrcode.js';","import QR from './fixture-qr.mjs';");
stubs.set('fixture-qr.mjs','export default {};');
let main=`
import {protectControlRoom,withApprovals} from './control-room.mjs';
import {ownerSessionRequestDetailed} from './control-owner-session.mjs';
import {ownerRegistryCreate} from './control-owner-registry-gateway.mjs';
import {mac,seal} from './control-approval.mjs';
export class FixtureDO extends withApprovals(class {constructor(){} async fetch(){return new Response('not found',{status:404})}async alarm(){}}){}
const downstream={async fetch(req){return Response.json({ok:(req.headers.get('cookie')||'').includes('ugt_admin=')},{status:(req.headers.get('cookie')||'').includes('ugt_admin=')?200:401})}};
const app=protectControlRoom(downstream);
const email='fixture@example.invalid';
export default {async fetch(req,env,ctx){
 const u=new URL(req.url);
 if(u.pathname==='/fixture/seed'){
  const id=u.searchParams.get('id').repeat(48),old=u.searchParams.get('type')==='legacy';
  const d=old?await ownerSessionRequestDetailed(env,'create',id,email):await ownerRegistryCreate(env,id,email);
  if(!d.ok)return Response.json({error:d.error},{status:503});
  const cookie=seal(env.SESSION_SECRET,{kind:'__Host-tour-staff',id,email,started:d.started,exp:d.expires,owner:mac(env.SESSION_SECRET,'owner:'+email),version:2,...(old?{}:{registryVersion:3})});
  return Response.json({cookie:'__Host-tour-staff='+cookie});
 }
 if(u.pathname==='/fixture/forged'){
  const id='f'.repeat(48),now=Date.now();
  return Response.json({cookie:'__Host-tour-staff='+seal(env.SESSION_SECRET,{kind:'__Host-tour-staff',id,email,started:now,exp:now+86400000,owner:mac(env.SESSION_SECRET,'owner:'+email),version:2,registryVersion:3})});
 }
 if(u.searchParams.get('fault')==='registry'){
  const ns=env.UGT_RATE_LIMITER;
  env={...env,UGT_RATE_LIMITER:{idFromName:n=>ns.idFromName(n),get:id=>{throw Error('fixture outage')}}};
 }
 return app.fetch(req,env,ctx);
}};
`;
main=withRuntime(main);
const urls=new Map();
function compile(name,src){
 const resolved=src.replace(/from '(\.[^']+)'/g,(a,path)=>{const file=path.slice(2);if(urls.has(file))return 'from '+JSON.stringify(urls.get(file));throw Error('missing import '+file)});
 const url='data:text/javascript,'+encodeURIComponent(resolved);urls.set(name,url);return url;
}
for(const [name,src] of stubs)compile(name,src);
for(const name of ['control-approval.mjs','control-owner-session.mjs','control-owner-registry-candidate.mjs','control-owner-registry-gateway.mjs'])compile(name,files[name]);
if(compiledPath)compile(compiledName,files[compiledName]);
compile('control-room.mjs',workerRoom);
const {default:app,FixtureDO}=await import(compile('fixture-main.mjs',main));
function storage(){let tail=Promise.resolve();const rows=new Map();const s={get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>{rows.set(k,structuredClone(v))},delete:async k=>rows.delete(k),setAlarm:async()=>{},transaction(fn){const run=tail.then(()=>fn(s));tail=run.catch(()=>{});return run}};return s}
const instances=new Map();const env={SESSION_SECRET:'synthetic-key-not-real',ADMIN_ACCESS_CODE:'synthetic-code',CONTROL_ROOM_APPROVER:owner,UGT_OWNER_REGISTRY_CUTOVER_MS:String(cutover)};
env.UGT_RATE_LIMITER={idFromName:n=>n,get(id){if(!instances.has(id))instances.set(id,new FixtureDO({storage:storage()},env));const instance=instances.get(id);return {fetch:(url,init)=>instance.fetch(new Request(url,init))}}};
const mf={dispatchFetch:(url,opts)=>app.fetch(new Request(url,opts),env,{}),dispose:async()=>{}};
const get=(path,cookie,options={})=>mf.dispatchFetch(origin+path,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});
const seed=async(id,type)=>{const r=await get('/fixture/seed?id='+id+'&type='+type);assert.equal(r.status,200);return(await r.json()).cookie};
 async function assertRoutes(cookie){for(const [path,expected] of [
  ['/admin?tab=Newsroom&legacy=1','/admin?workspace=social'],
  ['/admin?tab=Urban_News&renderer=next','/admin?workspace=social'],
  ['/admin?tab=Orders&tab=Content','/admin?workspace=social'],
  ['/admin?tab=Inbox','/admin/mail'],
  ['/admin?tab=Dashboard&legacy=1&renderer=next','/admin'],
  ['/admin?tab=Sessions&renderer=next','/admin?tab=Sessions&renderer=direct'],
  ['/admin?tab=Documents&renderer=next','/admin?tab=Documents&renderer=direct'],
  ['/admin?return=https%3A%2F%2Fevil.example%2F','/admin'],
  ['/admin?return=%2Fadmin%3Ftab%3DNewsroom','/admin?workspace=social'],
  ['/admin?tab=orders','/admin?tab=Orders']]){
   const r=await get(path,cookie,{redirect:'manual'});assert.equal(r.status,302,path);assert.equal(r.headers.get('location'),expected,path);
  }
  const operational=await get('/admin?tab=Orders',cookie);assert.equal(operational.status,200);
  const signin=await get('/admin?tab=Newsroom&signin=1',cookie,{redirect:'manual'});assert.equal(signin.status,200);assert.equal(await signin.text(),'SIGN IN');
 }
try {
 const old=await seed('a','legacy'),unseen=await seed('b','legacy');
 const pre=await get('/api/admin/sessions',old);assert.equal(pre.status,503);
 await assertRoutes(old);
 await new Promise(r=>setTimeout(r,Math.max(0,cutover-Date.now()+100)));
 const fresh=await seed('c','new'),other=await seed('d','new');
 await assertRoutes(fresh);
 const adopted=await get('/api/admin/sessions',old);assert.equal(adopted.status,200);let list=await adopted.json();assert.equal(list.complete,false);assert.equal(list.unobservedLegacyPossible,true);assert.equal(list.sessions.length,3);assert(list.sessions.every(x=>x.id.length===64));
 assert.equal((await get('/api/admin/sessions',fresh,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"others"}'})).status,403);
 const out=await get('/api/admin/sessions',fresh,{method:'POST',headers:{'Content-Type':'application/json','Origin':origin,'X-UGT-Session-Management':'1'},body:'{"action":"others"}'});assert.equal(out.status,200);assert.equal((await out.json()).unseenLegacyBlocked,true);
 for(const c of [old,unseen,other])assert.equal((await get('/api/admin/sessions',c)).status,401);
 list=await (await get('/api/admin/sessions',fresh)).json();assert.equal(list.complete,true);assert.equal(list.sessions.length,1);assert.equal(list.sessions[0].current,true);
 const outage=await get('/api/admin/sessions?fault=registry',fresh);assert.equal(outage.status,503);assert.equal(outage.headers.get('set-cookie'),null);
 const anon=await get('/api/admin/sessions');assert.equal(anon.status,401);
 const forged=(await(await get('/fixture/forged')).json()).cookie;assert.equal((await get('/api/admin/sessions',forged)).status,401);
 const loggedOut=await get('/api/admin/login',fresh,{method:'DELETE'});assert.equal(loggedOut.status,200);assert.match(loggedOut.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await get('/api/admin/sessions',fresh)).status,401);
 console.log('PASS actual protectControlRoom + withApprovals + DO migration, revoke barrier, CSRF, outage, forged/anonymous, current logout');
}finally{await mf.dispose()}
