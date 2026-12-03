// Release 6 (Google News, Top Stories, Discover): story-page structured data,
// og:image, the preferred-source footer link and in-article ad placement.
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {BlogPost} from '@/app/_lib/blog';

const state=vi.hoisted(()=>({posts:[] as BlogPost[]}));
vi.mock('@/app/_lib/blog',async original=>{
 const actual=await original<typeof import('@/app/_lib/blog')>();
 return {...actual,getBlogPosts:async()=>state.posts,getBlogPost:async(slug:string)=>state.posts.find(post=>post.slug===slug)};
});
vi.mock('@/lib/server/urban-news-briefs',()=>({getBriefArchive:async()=>[],briefPhoto:()=>null,publisherBriefHref:()=>''}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:async()=>[]}));
vi.mock('next/navigation',()=>({notFound:()=>{throw Error('NEXT_NOT_FOUND')},usePathname:()=>'/news/x',useRouter:()=>({refresh:vi.fn()}),useSearchParams:()=>new URLSearchParams()}));
vi.mock('@/app/_components/PartnerEventPortfolio',()=>({default:()=>null}));
vi.mock('@/app/_components/ReadNextStories',()=>({default:()=>null}));
vi.mock('@/app/_components/PushPrompt',()=>({PushOptInCard:()=>null}));
// A visible marker per slot, so placement is asserted on the server HTML.
vi.mock('@/app/_components/Ads',async()=>{const {createElement}=await import('react');return {InArticleAd:({slotIndex}:{slotIndex:number})=>createElement('aside',{'data-test-ad':slotIndex}),AdInventoryProvider:({inventory,children}:{inventory:unknown;children:unknown})=>createElement('div',{'data-test-inventory':JSON.stringify(inventory)},children as never)};});

import StoryPage,{generateMetadata} from '@/app/news/[slug]/page';
import {articleJsonLd} from '@/app/_lib/blog';
import {NEWS_PUBLISHER_ID,NEWSORG} from '@/app/_lib/jsonld';
import {nairobiIso,newsImageCrops,storyOgImage} from '@/app/_lib/seo';

const crop=(w:number,h:number,path='news/photos/story.webp')=>`https://urbangangtour.co.ke/cdn-cgi/image/width=${w},height=${h},fit=cover,gravity=auto,quality=82,format=jpeg/${path}`;
const words=(n:number,tag='w')=>Array.from({length:n},(_,i)=>tag+i).join(' ');
const post=(extra:Partial<BlogPost>={}):BlogPost=>({slug:'fixture-story',headline:'Fictional artist confirms Nairobi show',description:'Fixture standfirst',body:['One.','Two.','Three.','Four.'],datePublished:'2026-12-01T06:30:00.000Z',dateModified:'2026-12-01T09:15:00.000Z',section:'music',image:'/news/photos/story.webp',newsCountry:'KE',schemaType:'NewsArticle',...extra});
const render=async(slug='fixture-story')=>renderToStaticMarkup(await StoryPage({params:Promise.resolve({slug})}));
const ldBlocks=(html:string)=>[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match=>JSON.parse(match[1]));
beforeEach(()=>{vi.stubEnv('URBAN_NEWS_ENABLED','true');state.posts=[post()]});
afterEach(()=>vi.unstubAllEnvs());

describe('Nairobi +03:00 timestamps',()=>{
 it.each([
  ['2026-12-01T06:30:00.000Z','2026-12-01T09:30:00+03:00'],
  ['2026-12-01T21:30:00Z','2026-12-02T00:30:00+03:00'],
  ['2026-12-01T09:30:00+03:00','2026-12-01T09:30:00+03:00'],
  ['2026-10-20','2026-10-20T00:00:00+03:00'],
 ])('%s -> %s',(input,expected)=>expect(nairobiIso(input)).toBe(expected));
 it('returns an unparseable value unchanged instead of inventing a time',()=>{
  expect(nairobiIso('not a date')).toBe('not a date');
  expect(nairobiIso('')).toBe('');
 });
});

describe('story image crops',()=>{
 it('requests 16:9, 4:3 and 1:1 crops, each 1200px wide, of an uploaded photo',()=>{
  expect(newsImageCrops('/news/photos/story.webp')).toEqual([
   {url:crop(1200,675),ratio:'16:9',width:1200,height:675},
   {url:crop(1200,900),ratio:'4:3',width:1200,height:900},
   {url:crop(1200,1200),ratio:'1:1',width:1200,height:1200},
  ]);
  expect(newsImageCrops('/media/admin-stories/abc/hero.jpg')[2].url).toBe(crop(1200,1200,'media/admin-stories/abc/hero.jpg'));
 });
 it('falls back to the one real image when the resizer cannot crop it, and never to the site card',()=>{
  expect(newsImageCrops('/news/brief/2026-12-01/0123456789abcdef01234567/photo/960')).toEqual([{url:'https://urbangangtour.co.ke/news/brief/2026-12-01/0123456789abcdef01234567/photo/960'}]);
  expect(newsImageCrops('/assets/photo.jpg')).toEqual([{url:'https://urbangangtour.co.ke/assets/photo.jpg'}]);
  expect(newsImageCrops('')).toEqual([]);
  expect(newsImageCrops(undefined)).toEqual([]);
  expect(newsImageCrops('javascript:alert(1)')).toEqual([]);
 });
 it('uses the 16:9 crop as og:image, else the stored card',()=>{
  expect(storyOgImage({image:'/news/photos/story.webp',ogImage:'/media/admin-stories/abc/og.png'})).toEqual({url:crop(1200,675),width:1200,height:675});
  expect(storyOgImage({image:'',ogImage:'/media/admin-stories/abc/og.png'})).toEqual({url:'https://urbangangtour.co.ke/media/admin-stories/abc/og.png'});
 });
});

describe('NewsArticle JSON-LD',()=>{
 it('carries three crops, +03:00 dates, a host Person author and the publisher with its logo',()=>{
  const schema=articleJsonLd(post());
  expect(schema['@type']).toBe('NewsArticle');
  expect(schema.image).toEqual([crop(1200,675),crop(1200,900),crop(1200,1200)]);
  expect(schema.datePublished).toBe('2026-12-01T09:30:00+03:00');
  expect(schema.dateModified).toBe('2026-12-01T12:15:00+03:00');
  expect(schema.author).toEqual([{'@type':'Person',name:'Eugine Micah',url:'https://urbangangtour.co.ke/author/eugine-micah'}]);
  expect(schema.publisher).toMatchObject({'@id':NEWS_PUBLISHER_ID,'@type':'NewsMediaOrganization',name:'Urban News',logo:{'@type':'ImageObject',url:expect.stringMatching(/^https:\/\/urbangangtour\.co\.ke\//)}});
  expect(schema.mainEntityOfPage).toEqual({'@type':'WebPage','@id':'https://urbangangtour.co.ke/news/fixture-story'});
 });
 it('only ever names Eugine Micah or Lucy Ogunde as author',()=>{
  for(const author of [undefined,'Urban News','Some Wire Service','Lucy Ogunde']){
   const names=(articleJsonLd(post({author})).author as {name:string}[]).map(person=>person.name);
   expect(names.every(name=>['Eugine Micah','Lucy Ogunde'].includes(name))).toBe(true);
  }
 });
 it('links the publisher to the ownership, editorial and corrections pages',()=>{
  expect(NEWSORG).toMatchObject({publishingPrinciples:'https://urbangangtour.co.ke/editorial-policy',correctionsPolicy:'https://urbangangtour.co.ke/corrections',masthead:'https://urbangangtour.co.ke/ownership'});
  // Not an ownership/funding disclosure until the owner confirms the legal owners and entity.
  expect(NEWSORG).not.toHaveProperty('ownershipFundingInfo');
 });
 it('omits image metadata for a story without its own photo',()=>{
  expect(articleJsonLd(post({image:''}))).not.toHaveProperty('image');
 });
 it('server-renders the JSON-LD headline equal to the H1, with no LiveBlogPosting',async()=>{
  const html=await render();
  const h1=html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1];
  expect(h1).toBe('Fictional artist confirms Nairobi show');
  const article=ldBlocks(html).find(block=>block['@type']==='NewsArticle');
  expect(article.headline).toBe(h1);
  expect(html).not.toContain('LiveBlogPosting');
 });
 it('escapes a hostile headline so it cannot close the JSON-LD script',async()=>{
  state.posts=[post({headline:'Bad </script><script>alert(1)</script> headline'})];
  const html=await render();
  const scripts=html.slice(html.indexOf('application/ld+json'));
  expect(html).not.toContain('</script><script>alert(1)');
  expect(scripts).toContain('\\u003c/script\\u003e');
  const article=ldBlocks(html).find(block=>block['@type']==='NewsArticle');
  expect(article.headline).toBe('Bad </script><script>alert(1)</script> headline');
 });
});

describe('story metadata',()=>{
 it('keeps a unique title and canonical, with og:image as the 16:9 crop',async()=>{
  const meta=await generateMetadata({params:Promise.resolve({slug:'fixture-story'})});
  expect(meta.title).toBe('Fictional artist confirms Nairobi show — Urban News');
  expect(meta.alternates?.canonical).toBe('https://urbangangtour.co.ke/news/fixture-story');
  expect(meta.openGraph).toMatchObject({images:[{url:crop(1200,675),width:1200,height:675}]});
  expect(meta.twitter).toMatchObject({images:[crop(1200,675)]});
 });
});

describe('story footer',()=>{
 it('invites readers to add Urban News as a preferred source on Google',async()=>{
  const html=await render();
  expect(html).toContain('href="https://www.google.com/preferences/source?q=urbangangtour.co.ke"');
  expect(html).toContain('>Add Urban News as a preferred source on Google</a>');
  expect(html).toMatch(/href="https:\/\/www\.google\.com\/preferences\/source\?q=urbangangtour\.co\.ke" target="_blank" rel="noopener noreferrer"/);
  // In the story footer: after the body, inside the article.
  expect(html.indexOf('data-preferred-source')).toBeGreaterThan(html.indexOf('class="article-body"'));
  expect(html.indexOf('data-preferred-source')).toBeLessThan(html.indexOf('</article>'));
 });
});

describe('in-article ads',()=>{
 const slots=(html:string)=>[...html.matchAll(/data-test-ad="(\d+)"/g)].map(match=>Number(match[1]));
 it('places the first slot after paragraph 3 and none above the H1',async()=>{
  state.posts=[post({body:Array.from({length:6},(_,i)=>words(80,'p'+i))})];
  const html=await render();
  expect(slots(html)).toEqual([0]);
  // The slots sit inside the server-loaded inventory (empty here: no database).
  expect(html).toContain('data-test-inventory="{&quot;sponsored&quot;:[],&quot;events&quot;:[]}"');
  const body=html.slice(html.indexOf('class="article-body"'));
  const paragraphs=[...body.matchAll(/<p lang="en-KE">/g)].map(match=>match.index!);
  const ad=body.indexOf('data-test-ad="0"');
  expect(ad).toBeGreaterThan(paragraphs[2]);
  expect(ad).toBeLessThan(paragraphs[3]);
  expect(html.indexOf('data-test-ad')).toBeGreaterThan(html.indexOf('</h1>'));
 });
 it('carries at most 4 slots on a 1,600-word story and never after the last paragraph',async()=>{
  state.posts=[post({body:Array.from({length:20},(_,i)=>words(80,'p'+i))})];
  const html=await render();
  const placed=slots(html);
  expect(placed.length).toBeGreaterThan(0);
  expect(placed.length).toBeLessThanOrEqual(4);
  expect(placed).toEqual(placed.map((_,i)=>i));
  const tail=html.slice(html.lastIndexOf('<p lang="en-KE">p19w0'));
  expect(tail.slice(0,tail.indexOf('</div>'))).not.toContain('data-test-ad');
 });
 it('renders no slot on a short story',async()=>{
  state.posts=[post({body:['One.','Two.','Three.']})];
  expect(slots(await render())).toEqual([]);
  // Four paragraphs but under 400 words: still no slot.
  state.posts=[post({body:Array.from({length:6},(_,i)=>words(30,'p'+i))})];
  expect(slots(await render())).toEqual([]);
 });
 it('never cuts a subheading off from its section',async()=>{
  state.posts=[post({body:[words(100,'a'),words(100,'b'),'## What happened next',words(100,'c'),words(100,'d'),words(100,'e')]})];
  const html=await render();
  expect(slots(html)).toEqual([0]);
  const body=html.slice(html.indexOf('class="article-body"'));
  const ad=body.indexOf('data-test-ad="0"');
  expect(ad).toBeGreaterThan(body.indexOf('What happened next'));
  expect(ad).toBeGreaterThan(body.indexOf('c0 c1 c2'));
  expect(ad).toBeLessThan(body.indexOf('d0 d1 d2'));
 });
});
