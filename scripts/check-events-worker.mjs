import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {EVENTS_RELEASE,EVENTS_PREFIX,withEventsRenderer} from '../events-renderer-routing.mjs';
const origin='https://urbangangtour.co.ke',doc=JSON.parse(await readFile(process.argv[2],'utf8'));
let scenario='healthy';
const mf=new Miniflare(convertV4MiniflareOptions({
 name:'events-check',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],
 modules:true,scriptPath:resolve('.open-next/events-output/events-renderer.js'),
 assets:{directory:resolve('.open-next/events-assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},
 serviceBindings:{LIVE_CATALOGUE:async req=>{
  assert.equal(req.method,'GET');
  for(const name of ['cookie','authorization','rsc'])assert(!req.headers.has(name));
  if(req.url===origin+'/api/campaigns')return scenario==='sponsor'?Response.json({campaigns:[{id:'fixture-sponsor',headline:'Synthetic sponsor',description:'Fixture',image:'',href:'/shop',ctaLabel:'Explore',status:'live',targets:['/events'],startsAt:null,endsAt:null,priority:1,sponsored:true}],validForMs:15000,serverTime:Date.now()}):new Response(null,{status:503});
  assert.equal(req.url,origin+'/api/site-data/events');
  if(scenario==='offline')return new Response(null,{status:503});
  if(scenario==='empty')return Response.json({ok:true,events:[]});
  if(scenario==='upcoming')return Response.json({ok:true,events:[{...doc.events[0],status:'announced',eventDate:'2099-01-01',sellable:false,onlineCheckoutAvailable:false}]});
  return Response.json(doc);
 }},
 outboundService:async()=>{throw Error('No external network allowed')}
}));
try{
 const live={fetch:async()=>new Response('retained')},main=withEventsRenderer(live),env={EVENTS_RENDERER:{fetch:r=>mf.dispatchFetch(r.url,{method:r.method,headers:r.headers})}};
 for(scenario of ['healthy','empty','upcoming','sponsor','offline']){
  const r=await main.fetch(new Request(origin+'/events?period=all&_rsc=test',{headers:{cookie:'fixture=private',authorization:'Bearer test',rsc:'1'}}),env,{});
  const body=await r.text();
  if(scenario==='offline'){assert.equal(body,'retained');continue;}
  assert.equal(r.status,200,scenario);assert.equal(r.headers.get('x-ugt-events-renderer'),EVENTS_RELEASE);assert(body.includes('data-events-release="'+EVENTS_RELEASE+'"'));assert(!body.includes('fixture=private'));assert(body.includes('Events &amp; tickets.'));
  if(scenario==='empty')assert(body.includes('No upcoming events listed.'));
  if(scenario==='sponsor')assert(body.includes('Synthetic sponsor'));
  const assets=new Set([...body.matchAll(/(?:src|href)="([^"?]*?_next\/static\/[^"?]+)"/g)].map(m=>m[1]));assert(assets.size>5);
  for(const path of assets){assert(path.startsWith(EVENTS_PREFIX+'/'));const res=await main.fetch(new Request(origin+path),env,{});assert.equal(res.status,200,path);assert.deepEqual(Buffer.from(await res.arrayBuffer()),await readFile('.open-next/events-assets'+path.slice(EVENTS_PREFIX.length)));}
  console.log(scenario,assets.size,'assets verified');
 }
 for(const path of ['/','/events/some-event','/events?event=some-event','/checkout','/admin','/api/site-data/events','/_next/static/old.js'])assert.equal(await (await main.fetch(new Request(origin+path),env,{})).text(),'retained');
 assert.equal((await mf.dispatchFetch(origin+'/events?event=x')).status,404);
 assert.equal((await mf.dispatchFetch(origin+'/events',{method:'POST'})).status,404);
 assert.equal((await mf.dispatchFetch(origin+'/events',{headers:{cookie:'private=1'}})).status,404);
}finally{await mf.dispose()}
