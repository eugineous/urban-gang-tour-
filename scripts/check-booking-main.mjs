// Run the staged main in Workerd with isolated persistence and notification edges.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {homePrefix} from '../home-renderer-routing.mjs';
const root=process.argv[2],origin='https://urbangangtour.co.ke';
const files=(await readdir(root,{recursive:true})).filter(x=>/\.m?js$/.test(x)&&x!=='worker.js');
const modules=await Promise.all(['worker.js',...files].map(async path=>({path,type:'ESModule',contents:await readFile(join(root,path),'utf8')})));
// Test-only substitutions in memory. Never write this instrumented build to disk.
let js=modules[0].contents;
function patch(id,from,to){
 const start=js.indexOf('}, '+id+': (a2, b2, c2) => {'),index=js.indexOf(from,start);
 assert(start>0&&index>start&&index<start+12000,from);
 js=js.slice(0,index)+to+js.slice(index+from.length);
}
patch(66921,'await Promise.resolve().then(c2.bind(c2, 54306))','fixtureDB');
patch(66921,'await (0, j.W)()','void 0');
patch(66921,'(0, h.n1)','fixtureNotice');
patch(51802,'f = c2(54306)','f = fixtureDB');
modules[0].contents=`
const fixtureRows=new Map();
let fixtureNotifications=0;
function fixtureNotice(){fixtureNotifications++}
const fixtureDB={hasDb:()=>true,async q(sql,args){
 if(sql.startsWith('INSERT')){
  if(args.length!==13)throw Error('bind count');
  if(args[6]==='fixture failure')throw Error('offline');
  if(fixtureRows.has(args[0]))return [];
  fixtureRows.set(args[0],args);return [{id:args[0]}];
 }
 const row=fixtureRows.get(args[0]);
 if(!row)return [];
 if(sql.startsWith('SELECT id FROM'))return sql.includes('$13')&&JSON.stringify(args)===JSON.stringify(row)?[{id:row[0]}]:[];
 if(sql.startsWith('SELECT id,type,status'))return [{id:row[0],type:row[5],status:'new'}];
 throw Error('unexpected query');
}};
`+js.replace('tourProtected as default','fixtureWrapper as default')+`
const fixtureWrapper={fetch(req,env,ctx){
 if(new URL(req.url).pathname==='/metrics')return Response.json([fixtureRows.size,fixtureNotifications]);
 return tourProtected.fetch(req,env,ctx);
}};
`;
const release=process.env.NEXT_PUBLIC_UGT_BOOKING_RENDERER_RELEASE;
const renderer=release&&new Miniflare(convertV4MiniflareOptions({
 name:'booking-renderer',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 modules:true,scriptPath:join(process.cwd(),'.open-next/booking-output/booking-renderer.js'),
 bindings:{UGT_BOOKING_RENDERER_RELEASE:release},
 assets:{directory:join(process.cwd(),'.open-next/booking-assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},
 outboundService:async()=>{throw Error('Unexpected renderer network call')}
}));
const main=new Miniflare(convertV4MiniflareOptions({
 name:'booking-main',modules,compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},
 serviceBindings:release?{BOOKING_RENDERER:async req=>{
  assert.equal(new URL(req.url).search,'');
  for(const name of ['cookie','authorization','rsc'])assert(!req.headers.has(name));
  return renderer.dispatchFetch(req.url,{headers:req.headers,method:req.method});
 }}:{},
 bindings:{UGT_BOOKING_RENDERER_RELEASE:release||'',UGT_BOOKING_RENDERER_ENABLED:'true',SESSION_SECRET:crypto.randomUUID(),UGT_PRIVATE_BOOKING_V2:'true',SITE_URL:origin},
 outboundService:async()=>{throw Error('Unexpected network call')}
}));
let ip=0;
const get=(path,headers={})=>main.dispatchFetch(origin+path,{headers});
const body={requestId:crypto.randomUUID(),type:'School Booking',name:'Fixture Person',org:'Test School',email:'fixture@example.invalid',message:'Synthetic school request',privacyAccepted:true,schoolContactConfirmed:true};
const post=(data,mode='private',host=origin,addr=++ip)=>main.dispatchFetch(origin+'/api/bookings',{method:'POST',headers:{origin:host,'content-type':'application/json','cf-connecting-ip':'192.0.2.'+addr,...mode?{'X-Booking-Receipt':mode}:{}},body:JSON.stringify(data)});
try{
 assert.deepEqual(await (await get('/api/bookings/capabilities')).json(),{ok:true,privateReceipt:true,contract:'booking-privacy-v2'});
 const saved=await post(body);
 console.log('POST',saved.status);
 if(saved.status!==200)console.log((await saved.clone().text()).slice(0,150));
 assert.equal(saved.status,200);
 const id='B-'+body.requestId.replaceAll('-','').toUpperCase();
 assert.deepEqual(await saved.json(),{ok:true,id,privateStatus:true});
 const cookie=saved.headers.get('set-cookie');
 for(const part of ['HttpOnly','Secure','SameSite=Strict','Max-Age=1800','Path=/book/status'])assert(cookie.toLowerCase().includes(part.toLowerCase()),part);
 assert.match(saved.headers.get('cache-control'),/no-store/);
 const key=cookie.split(';')[0],url='/book/status?ref='+id;
 const view=await get(url,{cookie:key});
 assert.equal(view.status,200);
 const html=await view.text();
 assert(html.includes(id)&&!html.includes(key.split('=')[1])&&!html.includes(body.email));
 for(const [path,value] of [[url,''],[url,key+'x'],[url,key+'; '+key],[url+'&token=x',key],[url+'&ref='+id,key],[url.slice(0,-1)+'ZZ',key]])assert.equal((await get(path,{cookie:value})).status,401);
 assert.equal((await (await post(body)).json()).duplicate,true);
 assert.equal((await post({...body,message:'Another test brief'})).status,409);
 for(const bad of [{requestId:'wrong'},{privacyAccepted:false},{schoolContactConfirmed:false},{county:'nairobi'},{type:'DJ Booking'}])assert.equal((await post({...body,...bad})).status,400);
 assert.equal((await post(body,'private','https://example.invalid')).status,403);
 assert.equal((await post({...body,message:'fixture failure'})).status,503);
 assert.deepEqual(await (await get('/metrics')).json(),[1,1]);
 const legacy={...body,privacyAccepted:undefined,requestId:crypto.randomUUID(),type:'Host Booking',venue:'Fixture',county:'nairobi',budget:'unsure'};
 const receipt=await (await post(legacy,'')).json();
 assert(receipt.statusToken);
 assert.equal((await get('/api/bookings/status?token='+encodeURIComponent(receipt.statusToken))).status,200);
 for(let i=0;i<6;i++)assert.equal((await post(body,'private',origin,180)).status,i===5?429:200);
 assert.deepEqual(await (await get('/metrics')).json(),[2,2]);
 console.log('PASS retained booking routes',modules.length);
 if(renderer){
  for(const [path,headers] of [['/book/status',{}],['/book?type=school',{}],['/book',{cookie:'private=1'}],['/api/bookings',{}]])
   assert.equal((await renderer.dispatchFetch(origin+path,{headers})).status,404);
  assert.equal((await renderer.dispatchFetch(origin+'/book',{method:'POST'})).status,404);
  await (await import('./check-booking-browser.mjs')).journeys(main,origin,release);
 }
}finally{await main.dispose();if(renderer)await renderer.dispose()}
