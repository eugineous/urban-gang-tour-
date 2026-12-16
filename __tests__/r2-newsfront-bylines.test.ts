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
 it('never infers authorship from section, country or a partial name',()=>{
  for(const author of [undefined,'Lucy M.', 'Urban News','Eugine Micah and Lucy Ogunde']){
    expect(newsByline({section:'music',newsCountry:'KE',author})).toMatchObject({name:'Urban News Desk',compiled:true});
  }
 });
 it('keeps a saved host author and never accepts anyone else',()=>{
  expect(newsByline({author:'Lucy Ogunde',section:'music',newsCountry:'KE'})).toEqual({slug:'lucy-ogunde',name:'Lucy Ogunde',href:'/author/lucy-ogunde',compiled:false});
  expect(newsAuthorSlug('Urban Gang Tour Newsroom')).toBeUndefined();
  expect(newsByline({author:'Urban News',section:'music'}).name).toBe('Urban News Desk');
 });
 it('credits the desk as an Organization',()=>{
  const schema=articleJsonLd(post('studio',{author:'Urban News'}));
  expect(schema.author).toEqual([{'@type':'Organization',name:'Urban News Desk',url:'https://urbangangtour.co.ke/editorial-policy'}]);
  expect(JSON.stringify(schema)).not.toContain('Newsroom');
 });
 it('shows the byline and the compiled-from-sources line on a compiled story',async()=>{
  state.posts=[post('compiled-story',{section:'screen',newsSources:sources,newsVerification:'confirmed',author:'Urban Gang Tour Newsroom'})];
  const html=renderToStaticMarkup(await StoryPage({params:Promise.resolve({slug:'compiled-story'})}));
  expect(html).toContain('href="/editorial-policy" rel="author">Urban News Desk</a>');
  expect(html).toContain(COMPILED_LINE);
  expect(html).not.toContain('Newsroom');
  expect(html).toContain('"@type":"Organization","name":"Urban News Desk"');
 });
 it('treats an engine story saved under a host as compiled and shows the line exactly once',async()=>{
  const engine=COMPILED_LINE+' Written with AI assistance from the facts in these reports.';
  expect(newsByline({author:'Lucy Ogunde',section:'screen',disclosure:engine})).toMatchObject({name:'Urban News Desk',compiled:true});
  expect(compiledDisclosure(engine)).toEqual({compiled:true,rest:'Written with AI assistance from the facts in these reports.'});
  expect(compiledDisclosure(COMPILED_LINE)).toEqual({compiled:true});
  expect(compiledDisclosure('Corrected on 2 December.')).toEqual({compiled:false,rest:'Corrected on 2 December.'});
  state.posts=[post('engine-story',{author:'Eugine Micah',newsSources:sources,disclosure:engine})];
  let html=renderToStaticMarkup(await StoryPage({params:Promise.resolve({slug:'engine-story'})}));
  expect(html).not.toContain('rel="author">Eugine Micah</a>');
  expect(html).toContain('Desk brief');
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
  state.posts=[post('engine',{author:'Eugine Micah',disclosure:COMPILED_LINE}),post('ai',{author:'Lucy Ogunde',disclosure:'AI-assisted reporting.'}),post('older-music',{author:'Eugine Micah',datePublished:'2026-11-01T09:00:00Z'}),post('newer-music',{author:'Eugine Micah',datePublished:'2026-12-02T09:00:00Z'}),post('screen-story',{author:'Lucy Ogunde',section:'screen'})];
  const eugine=renderToStaticMarkup(await AuthorStories({author:'eugine-micah'}));
  expect([...eugine.matchAll(/<a href="(\/news\/[^"]+)"/g)].map(match=>match[1])).toEqual(['/news/newer-music','/news/older-music']);
  expect(eugine).toContain('Stories by Eugine Micah');
  const lucy=renderToStaticMarkup(await AuthorStories({author:'lucy-ogunde'}));
  expect(lucy).toContain('href="/news/screen-story"');expect(lucy).not.toContain('older-music');expect(lucy).not.toContain('/news/ai');
 });
});
