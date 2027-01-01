// Public company trust and legacy retirement contract.
import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:vi.fn()}));
vi.mock('@/app/_lib/blog',()=>({getBlogPosts:async()=>[]}));
import sitemap from '@/app/sitemap';
import {tourPublic} from '../tour-public.mjs';
import {withFront} from '../front-routing.mjs';

const origin='https://urbangangtour.co.ke';
const trust=['/about','/book','/privacy-policy','/cookie-policy','/terms','/refund-policy','/ticket-terms'];
const retired=['/editorial-policy','/ownership','/news','/newsroom','/urban-news','/jobs','/careers'];
const aliases=[['/experience','/experiences'],['/tour','/experiences'],['/clients','/our-work'],['/work-with-us','/partnerships'],['/apply','/book'],['/contact','/book'],['/contact-us','/book'],['/portfolio','/gallery'],['/tour-stops','/events']];
it('lists active company trust pages exactly once, never retired or redirecting aliases',async()=>{
 const urls=(await sitemap()).map(page=>page.url);
 for(const path of trust)expect(urls.filter(url=>url===origin+path)).toHaveLength(1);
 for(const path of [...retired,'/corrections','/support','/advertise','/explore','/the-gang','/gang','/shop/available',...aliases.map(([old])=>old)])expect(urls).not.toContain(origin+path);
});
it('keeps permanent redirects for the removed page files, without a chain',()=>{
 const config=readFileSync('next.config.mjs','utf8');
 expect(config).toContain("{ source: '/the-gang', destination: '/about', permanent: true }");
 expect(config).toContain("{ source: '/gang', destination: '/about', permanent: true }");
 expect(config).toContain("{ source: '/shop/available', destination: '/shop', permanent: true }");
});
it('retains correction contact without restoring the newsroom, and exposes canonical trust pages',async()=>{
 const live={fetch:vi.fn(async()=>new Response('current'))};
 const front={FRONT_RENDERER:{fetch:vi.fn(async()=>new Response('programme'))}};
 const worker=tourPublic(withFront(live),null);
 for(const path of retired){
  const r=await worker.fetch(new Request(origin+path),front,{});
  expect(r.status).toBe(410);expect(r.headers.get('X-Robots-Tag')).toBe('noindex');
  expect(await (await worker.fetch(new Request(origin+path,{method:'HEAD'}),front,{})).text()).toBe('');
 }
 const correction=await worker.fetch(new Request(origin+'/corrections'),front,{});
 expect(correction.status).toBe(302);expect(correction.headers.get('Location')).toBe('/book?type=general');
 for(const path of trust)expect((await worker.fetch(new Request(origin+path),front,{})).status).toBe(200);
 for(const [old,destination] of aliases){
  const result=await worker.fetch(new Request(origin+old),front,{});
  expect(result.status).toBe(308);expect(result.headers.get('Location')).toBe(origin+destination);
 }
 const support=await worker.fetch(new Request(origin+'/support?private=reference'),front,{});
 expect(support.headers.get('Location')).toBe(origin+'/faq#faq-quick-help');
});
it('filters retained upstream sitemap XML consistently with the actual routing boundary',async()=>{
 const paths=[...trust,...retired,'/corrections','/advertise','/explore','/support','/the-gang','/gang','/shop/available',...aliases.map(([old])=>old)];
 const xml='<urlset>'+paths.map(path=>'<url><loc>'+origin+path+'</loc></url>').join('')+'</urlset>';
 const worker=tourPublic({fetch:async()=>new Response(xml,{headers:{'Content-Type':'application/xml'}})},null);
 const body=await (await worker.fetch(new Request(origin+'/sitemap.xml'),{},{})).text();
 for(const path of trust)expect(body).toContain('<loc>'+origin+path+'</loc>');
 for(const path of paths.filter(path=>!trust.includes(path)))expect(body).not.toContain('<loc>'+origin+path+'</loc>');
});
