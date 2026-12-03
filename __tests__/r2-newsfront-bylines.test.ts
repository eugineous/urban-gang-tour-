import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {BlogPost} from '@/app/_lib/blog';
import {COMPILED_LINE,compiledDisclosure,newsAuthorSlug,newsByline} from '@/lib/shared/urban-news-editing';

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
import {articleJsonLd} from '@/app/_lib/blog';
import StoryPage from '@/app/news/[slug]/page';
import AuthorStories from '@/app/author/_stories/AuthorStories';

const post=(slug:string,extra:Partial<BlogPost>={}):BlogPost=>({slug,headline:'Fictional '+slug,description:'Fixture standfirst',body:['First paragraph.'],datePublished:'2026-12-01T09:00:00Z',dateModified:'2026-12-01T09:00:00Z',section:'music',image:'/news/photos/'+slug+'.webp',newsCountry:'KE',schemaType:'NewsArticle',...extra});
const sources=[{id:'s1',url:'https://example.org/a',publisher:'Example One',title:'A'},{id:'s2',url:'https://example.net/b',publisher:'Example Two',title:'B'}] as unknown as BlogPost['newsSources'];
beforeEach(()=>{vi.stubEnv('URBAN_NEWS_ENABLED','true');state.posts=[]});
afterEach(()=>vi.unstubAllEnvs());

describe('host bylines',()=>{
 it('assigns compiled stories deterministically to one of the two hosts',()=>{
  expect(newsByline({section:'music',newsCountry:'UG'})).toMatchObject({slug:'eugine-micah',compiled:true});
  expect(newsByline({section:'Sport',newsCountry:'US'}).slug).toBe('eugine-micah');
  expect(newsByline({section:'screen',newsCountry:'KE'}).slug).toBe('lucy-ogunde');
  expect(newsByline({section:'style'}).slug).toBe('lucy-ogunde');
  expect(newsByline({section:'culture',newsCountry:'KE'}).slug).toBe('lucy-ogunde');
  expect(newsByline({section:'celebrity',newsCountry:'KE'}).slug).toBe('eugine-micah');
  expect(newsByline({section:'celebrity',newsCountry:'TZ'}).slug).toBe('lucy-ogunde');
  expect(newsByline({section:'creators',newsCountry:'GB'}).slug).toBe('lucy-ogunde');
  expect(newsByline({section:'creators',newsCountry:'GB'})).toEqual(newsByline({section:'creators',newsCountry:'GB'}));
 });
 it('keeps a saved host author and never accepts anyone else',()=>{
  expect(newsByline({author:'Lucy Ogunde',section:'music',newsCountry:'KE'})).toEqual({slug:'lucy-ogunde',name:'Lucy Ogunde',href:'/author/lucy-ogunde',compiled:false});
  expect(newsAuthorSlug('Urban Gang Tour Newsroom')).toBeUndefined();
  expect(newsByline({author:'Urban News',section:'music'}).name).toBe('Eugine Micah');
 });
 it('emits a Person author linking to the author page, never the newsroom',()=>{
  const schema=articleJsonLd(post('studio',{author:'Urban News'}));
  expect(schema.author).toEqual([{'@type':'Person',name:'Eugine Micah',url:'https://urbangangtour.co.ke/author/eugine-micah'}]);
  expect(JSON.stringify(schema)).not.toContain('Newsroom');
 });
 it('shows the byline and the compiled-from-sources line on a compiled story',async()=>{
  state.posts=[post('compiled-story',{section:'screen',newsSources:sources,newsVerification:'confirmed',author:'Urban Gang Tour Newsroom'})];
  const html=renderToStaticMarkup(await StoryPage({params:Promise.resolve({slug:'compiled-story'})}));
  expect(html).toContain('href="/author/lucy-ogunde" rel="author">Lucy Ogunde</a>');
  expect(html).toContain(COMPILED_LINE);
  expect(html).not.toContain('Newsroom');
  expect(html).toContain('"@type":"Person","name":"Lucy Ogunde"');
 });
 it('treats an engine story saved under a host as compiled and shows the line exactly once',async()=>{
  const engine=COMPILED_LINE+' Written with AI assistance from the facts in these reports.';
  expect(newsByline({author:'Lucy Ogunde',section:'screen',disclosure:engine})).toMatchObject({slug:'lucy-ogunde',compiled:true});
  expect(compiledDisclosure(engine)).toEqual({compiled:true,rest:'Written with AI assistance from the facts in these reports.'});
  expect(compiledDisclosure(COMPILED_LINE)).toEqual({compiled:true});
  expect(compiledDisclosure('Corrected on 2 December.')).toEqual({compiled:false,rest:'Corrected on 2 December.'});
  state.posts=[post('engine-story',{author:'Eugine Micah',newsSources:sources,disclosure:engine})];
  let html=renderToStaticMarkup(await StoryPage({params:Promise.resolve({slug:'engine-story'})}));
  expect(html).toContain('rel="author">Eugine Micah</a>');
  expect(html.split(COMPILED_LINE)).toHaveLength(2);
  expect(html).toContain('data-compiled-story');
  expect(html).toContain('Written with AI assistance from the facts in these reports.');
  state.posts=[post('no-host-story',{author:'Urban News',newsSources:sources,disclosure:COMPILED_LINE})];
  html=renderToStaticMarkup(await StoryPage({params:Promise.resolve({slug:'no-host-story'})}));
  expect(html.split(COMPILED_LINE)).toHaveLength(2);
 });
 it('shows a host-written story without the compiled line',async()=>{
  state.posts=[post('host-story',{author:'Eugine Micah',newsSources:sources})];
  const html=renderToStaticMarkup(await StoryPage({params:Promise.resolve({slug:'host-story'})}));
  expect(html).toContain('rel="author">Eugine Micah</a>');
  expect(html).not.toContain(COMPILED_LINE);
 });
 it('lists each host’s stories on their author page, newest first',async()=>{
  state.posts=[post('older-music',{datePublished:'2026-11-01T09:00:00Z'}),post('newer-music',{datePublished:'2026-12-02T09:00:00Z'}),post('screen-story',{section:'screen'})];
  const eugine=renderToStaticMarkup(await AuthorStories({author:'eugine-micah'}));
  expect([...eugine.matchAll(/<a href="(\/news\/[^"]+)"/g)].map(match=>match[1])).toEqual(['/news/newer-music','/news/older-music']);
  expect(eugine).toContain('Stories by Eugine Micah');
  const lucy=renderToStaticMarkup(await AuthorStories({author:'lucy-ogunde'}));
  expect(lucy).toContain('href="/news/screen-story"');expect(lucy).not.toContain('older-music');
 });
});
