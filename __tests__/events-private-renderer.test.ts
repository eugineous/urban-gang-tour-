import {expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createEventsRenderer,withEventsRenderer,EVENTS_PREFIX,EVENTS_RELEASE} from '../events-renderer-routing.mjs';
import {eventsProjection} from '../events-projection.mjs';
const origin='https://urbangangtour.co.ke';
const fixture={id:'e-1',slug:'public-event',kind:'partner',name:'Public event',status:'published',eventDate:'2099-03-05',dateLabel:'5 Mar 2099',eventTime:'',venue:'Venue',city:'Nairobi',image:'/assets/ugt-logo.png',description:'',tiers:[],sellable:false,onlineCheckoutAvailable:false,partnerDetails:{client:'private contracting party',organizer:'Organiser',role:'Host',admission:'free',ticketUrl:'',institutions:[],posters:[],newsSlug:'',posterCaption:''}};
const feed={fetch:vi.fn(async(req:Request)=>req.url.endsWith('/events')?Response.json({ok:true,events:[fixture]}):Response.json({campaigns:[],serverTime:Date.now(),validForMs:5000}))};
const rendered=()=>new Response('<html><div data-events-release="'+EVENTS_RELEASE+'"></div><script src="'+EVENTS_PREFIX+'/_next/static/a.js"></script></html>',{headers:{'content-type':'text/html'}});
it('only fetches two fixed anonymous public feeds and strips the legacy contracting party',async()=>{
 const data=await eventsProjection(feed);
 expect(data.events).toHaveLength(1);expect(JSON.stringify(data)).not.toContain('private contracting party');
 expect(feed.fetch.mock.calls.map(([r])=>r.url)).toEqual([origin+'/api/site-data/events',origin+'/api/campaigns']);
 for(const [r] of feed.fetch.mock.calls){expect(r.method).toBe('GET');expect(r.headers.get('authorization')).toBeNull();expect(r.headers.get('cookie')).toBeNull();}
});
it('rejects unavailable, malformed, duplicate and non-public event responses',async()=>{
 for (const list of [[{...fixture,status:'draft'}],[fixture,fixture],[{...fixture,onlineCheckoutAvailable:true}],null]){
  await expect(eventsProjection({fetch:async(req:Request)=>req.url.endsWith('/events')?Response.json({ok:true,events:list}):new Response(null,{status:503})})).rejects.toThrow();
 }
});
it('only serves the private events document, with normalized safe query and no private inputs',async()=>{
 const fetch=vi.fn(async()=>rendered()),renderer=createEventsRenderer({fetch});
 const env={LIVE_CATALOGUE:feed};
 const good=await renderer.fetch(new Request(origin+'/events?period=past&q=hello'),env,{});
 expect(good.status).toBe(200);expect(good.headers.get('x-ugt-events-renderer')).toBe(EVENTS_RELEASE);
 expect(fetch.mock.calls[0][0].url).toBe(origin+'/events?q=hello&period=past');
 for(const url of ['/','/events/public-event','/checkout','/admin','/events?event=public-event','/events?secret=foo']){
  expect((await renderer.fetch(new Request(origin+url),env,{})).status).toBe(404);
 }
 expect((await renderer.fetch(new Request(origin+'/events',{method:'POST'}),env,{})).status).toBe(404);
 expect((await renderer.fetch(new Request(origin+'/events',{headers:{cookie:'private=1'}}),env,{})).status).toBe(404);
});
it('main wrapper routes only a public document and its immutable assets, strips credentials and falls back',async()=>{
 const retained={fetch:vi.fn(async()=>new Response('retained'))};
 const candidate={fetch:vi.fn(async()=>new Response('candidate',{headers:{'Content-Type':'text/html','x-ugt-events-renderer':EVENTS_RELEASE}}))};
 const main=withEventsRenderer(retained),env={EVENTS_RENDERER:candidate};
 const response=await main.fetch(new Request(origin+'/events?period=all&utm_source=private',{headers:{cookie:'secret',authorization:'Bearer secret',rsc:'1'}}),env,{});
 expect(await response.text()).toBe('candidate');
 const request=candidate.fetch.mock.calls[0][0] as Request;
 expect(request.url).toBe(origin+'/events?period=all');expect(request.headers.get('cookie')).toBeNull();expect(request.headers.get('authorization')).toBeNull();expect(request.headers.get('rsc')).toBeNull();
 for (const url of ['/','/events/public-event','/events?event=public-event','/checkout','/admin','/_next/static/legacy.js','/_ugt_home_r4ed72b88912f2b37f9da/_next/static/a.js']){
  expect(await (await main.fetch(new Request(origin+url),env,{})).text()).toBe('retained');
 }
 expect(await (await main.fetch(new Request(origin+'/events'),{EVENTS_RENDERER:{fetch:async()=>new Response('unavailable',{status:503})}},{})).text()).toBe('retained');
});

it('keeps source routing integration inside the existing outer Trivia and security boundary',()=>{
 const source=readFileSync('tour-public.mjs','utf8');
 expect(source.match(/import \{withEventsRenderer\} from '\.\/events-renderer-routing\.mjs';/g)).toHaveLength(1);
 const chains=source.match(/^\s*live=.*withEventsRenderer\(withBookingRenderer\(withHomeRenderer\(.*withProgrammeRenderer\(live\).*$/gm)||[];
 expect(chains).toHaveLength(1);
 expect(source.indexOf(chains[0])).toBeLessThan(source.indexOf('return withTriviaRetirement({'));
 expect(source.indexOf(chains[0])).toBeGreaterThan(source.indexOf('export function tourPublic('));
 expect(source).toContain("if(!head&&request.method!=='GET')return live.fetch(request,env,ctx);");
});
