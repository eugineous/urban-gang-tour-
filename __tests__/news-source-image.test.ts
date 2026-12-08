import {expect,it,vi} from 'vitest';
import {findSourceImage,shareImageFromHtml} from '@/lib/server/news-engine/source-image';
import {validSourceImage,type NewsEvidence} from '@/lib/shared/urban-news';

const page=(tags:string)=>`<!doctype html><html><head><title>x</title>${tags}</head><body>story</body></html>`;
const evidence=(n:number,role:'primary'|'report'='report'):NewsEvidence=>({id:'e'+n,url:`https://outlet${n}.example/story-${n}`,publisher:'Outlet '+n,title:'t',observedAt:'2026-12-03T10:00:00Z',publishedAt:null,excerpt:'',rights:'link_only',role,independenceKey:'o'+n,checked:true});
const html=(body:string)=>new Response(body,{headers:{'content-type':'text/html; charset=utf-8'}});

it('reads the declared share image and resolves it against the page',()=>{
 expect(shareImageFromHtml(page('<meta property="og:image" content="https://cdn.outlet.example/photos/star-1600.jpg?w=1600&amp;q=80"><meta property="og:image:width" content="1600">'),'https://outlet.example/a')).toEqual({url:'https://cdn.outlet.example/photos/star-1600.jpg?w=1600&q=80',width:1600});
 expect(shareImageFromHtml(page("<meta name='twitter:image' content='/media/star.jpg'>"),'https://outlet.example/a')).toEqual({url:'https://outlet.example/media/star.jpg',width:null});
});
it('skips logos, placeholders, small or insecure images and pages without one',()=>{
 for(const tags of ['<meta property="og:image" content="https://outlet.example/assets/logo.png">','<meta property="og:image" content="https://outlet.example/img/default-share.jpg">','<meta property="og:image" content="https://outlet.example/a.svg">',
  '<meta property="og:image" content="http://outlet.example/photo.jpg">','<meta property="og:image" content="https://outlet.example/photo.jpg"><meta property="og:image:width" content="600">',''])
  expect(shareImageFromHtml(page(tags),'https://outlet.example/a'),tags).toBeNull();
});
it('credits the report whose photo is used, tries primary sources first and falls through misses',async()=>{
 const fetcher=vi.fn(async(url:RequestInfo|URL)=>String(url).includes('outlet2')?html(page('<meta property="og:image" content="https://outlet2.example/logo.png">')):html(page('<meta property="og:image" content="https://img.outlet1.example/hd/star.jpg">')));
 const image=await findSourceImage([evidence(1),evidence(2,'primary')],fetcher as never);
 expect(fetcher.mock.calls.map(call=>String(call[0]))).toEqual(['https://outlet2.example/story-2','https://outlet1.example/story-1']);
 expect(image).toEqual({url:'https://img.outlet1.example/hd/star.jpg',credit:'Outlet 1',sourceUrl:'https://outlet1.example/story-1'});
 expect(validSourceImage(image)).toBe(true);
});
it('returns null instead of throwing when every report fails',async()=>{
 expect(await findSourceImage([evidence(1)],(async()=>{throw Error('offline')}) as never)).toBeNull();
 expect(await findSourceImage([evidence(1)],(async()=>new Response('{}',{headers:{'content-type':'application/json'}})) as never)).toBeNull();
 expect(await findSourceImage([],fetch)).toBeNull();
});
it('accepts only https image and report URLs with a plain credit',()=>{
 expect(validSourceImage({url:'https://a.example/x.jpg',credit:'Outlet',sourceUrl:'https://a.example/s'})).toBe(true);
 for(const bad of [{url:'http://a.example/x.jpg',credit:'Outlet',sourceUrl:'https://a.example/s'},{url:'https://a.example/x.jpg',credit:'<b>x</b>',sourceUrl:'https://a.example/s'},{url:'https://a.example/x.jpg',credit:'',sourceUrl:'https://a.example/s'},{url:'https://a.example/x.jpg',credit:'Outlet',sourceUrl:'javascript:alert(1)'},{url:'https://a.example/x.jpg',credit:'Outlet',sourceUrl:'https://a.example/s',extra:1},null])expect(validSourceImage(bad)).toBe(false);
});

it('gives the writer the report summary and opening paragraphs as plain text',async()=>{
 const {articleFactsFromHtml,enrichEvidence}=await import('@/lib/server/news-engine/source-image');
 const article=`<html><head><meta property="og:description" content="Bien &amp; Alikiba drop a joint single ahead of their Nairobi show."></head><body>
 <nav><p>Home News Entertainment Sports and more navigation links here</p></nav><script>var x='<p>not this one, it is code inside a script tag</p>';</script>
 <p>Read also: some other story that the page links to from the middle</p>
 <p>The two artists announced the song on Wednesday, saying it was recorded in Dar es Salaam over three days in November.</p>
 <p>Short.</p><p>Tickets for the 20 December concert at the KICC grounds go on sale on Friday, the organisers said in a statement.</p></body></html>`;
 const facts=articleFactsFromHtml(article);
 expect(facts).toBe('Bien & Alikiba drop a joint single ahead of their Nairobi show. The two artists announced the song on Wednesday, saying it was recorded in Dar es Salaam over three days in November. Tickets for the 20 December concert at the KICC grounds go on sale on Friday, the organisers said in a statement.');
 const fetcher=vi.fn(async()=>html(article));
 const [first,second]=await enrichEvidence([evidence(1),{...evidence(2),url:'http://insecure.example/x'}],fetcher as never);
 expect(first.excerpt).toContain('What the report says: Bien & Alikiba drop a joint single');
 expect(second).toEqual({...evidence(2),url:'http://insecure.example/x'});
 expect(fetcher).toHaveBeenCalledTimes(1);
 expect(await enrichEvidence([evidence(3)],(async()=>{throw Error('down')}) as never)).toEqual([evidence(3)]);
});
