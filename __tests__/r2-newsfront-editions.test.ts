import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {BlogPost} from '@/app/_lib/blog';
import {EAST_AFRICA_COUNTRIES,NEWS_EDITIONS,editionFor,parseNewsEdition} from '@/lib/shared/news-preferences';
import {legacyCountryEdition,newsArchive,newsArchiveHref,newsArchiveQuery} from '@/lib/shared/news-archive';

const state=vi.hoisted(()=>({posts:[] as BlogPost[]}));
vi.mock('@/app/_lib/blog',async original=>({...await original<typeof import('@/app/_lib/blog')>(),getBlogPosts:async()=>state.posts}));
vi.mock('@/lib/server/urban-news-briefs',()=>({getBriefArchive:async()=>[],getKenyaXLinks:async()=>[],briefPhoto:()=>null,publisherBriefHref:()=>''}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:async()=>[]}));
vi.mock('next/navigation',()=>({notFound:()=>{throw Error('NEXT_NOT_FOUND')},permanentRedirect:(to:string)=>{throw Error('NEXT_REDIRECT 308 '+to)},useRouter:()=>({refresh:vi.fn()}),usePathname:()=>'/news',useSearchParams:()=>new URLSearchParams()}));
import KenyaPage,{generateMetadata as kenyaMeta} from '@/app/news/page';
import EastAfricaPage,{generateMetadata as eastAfricaMeta} from '@/app/news/east-africa/page';
import GlobalPage,{generateMetadata as globalMeta} from '@/app/news/global/page';

const story=(slug:string,country:string):BlogPost=>({slug,headline:'Fictional '+slug+' report',description:'Fixture',body:[],datePublished:new Date().toISOString(),dateModified:new Date().toISOString(),section:'music',image:'/news/photos/'+slug+'.webp',newsCountry:country,newsVerification:'attributed',schemaType:'NewsArticle'});
const props=(searchParams:Record<string,string>={})=>({searchParams:Promise.resolve(searchParams)});
const ids=(html:string)=>[...html.matchAll(/data-news-story="\/news\/([^"]+)"/g)].map(match=>match[1]);
beforeEach(()=>{vi.stubEnv('URBAN_NEWS_ENABLED','true');state.posts=[story('nairobi','KE'),story('kampala','UG'),story('addis','ET'),story('juba','SS'),story('lagos','NG'),story('london','GB'),story('world','Global')]});
afterEach(()=>vi.unstubAllEnvs());

describe('three Urban News editions',()=>{
 it('maps every country to exactly one of Kenya, East Africa and Global',()=>{
  expect(NEWS_EDITIONS.map(edition=>edition.path)).toEqual(['/news','/news/east-africa','/news/global']);
  expect(editionFor('KE')).toBe('ke');
  for(const code of EAST_AFRICA_COUNTRIES)expect(editionFor(code)).toBe('ea');
  expect(editionFor('ug')).toBe('ea');
  for(const code of ['US','GB','NG','ZA','IN','Global',undefined,''])expect(editionFor(code)).toBe('global');
  expect(parseNewsEdition('east-africa')).toBe('ea');expect(parseNewsEdition('nowhere')).toBeUndefined();
  expect(legacyCountryEdition('TZ')).toBe('ea');expect(legacyCountryEdition('global')).toBe('global');expect(legacyCountryEdition('not-a-code')).toBeUndefined();
 });
 it('builds one path per edition and filters stories by edition',()=>{
  const ea=newsArchiveQuery({page:'2',category:'music'},{newsMode:true,edition:'ea'});
  expect(newsArchiveHref(ea)).toBe('/news/east-africa?category=music&page=2');
  expect(newsArchiveHref({...ea,edition:'global',category:'all',page:1})).toBe('/news/global');
  expect(newsArchiveHref({...ea,edition:'ke',category:'all',page:1})).toBe('/news');
  expect(newsArchive(state.posts,{...ea,category:'all',page:1},{newsMode:true}).matches.map(row=>row.slug).sort()).toEqual(['addis','juba','kampala']);
 });
 it('renders each edition with only its stories and a segmented switcher of real links',async()=>{
  const kenya=renderToStaticMarkup(await KenyaPage(props())),eastAfrica=renderToStaticMarkup(await EastAfricaPage(props())),global=renderToStaticMarkup(await GlobalPage(props()));
  expect(ids(kenya)).toEqual(['nairobi']);
  expect(ids(eastAfrica).sort()).toEqual(['addis','juba','kampala']);
  expect(ids(global).sort()).toEqual(['lagos','london','world']);
  const switcher=(html:string)=>[...html.matchAll(/<a href="([^"]+)"( aria-current="page")? data-edition="([a-z]+)"/g)].map(match=>[match[1],!!match[2]]);
  expect(switcher(eastAfrica)).toEqual([['/news',false],['/news/east-africa',true],['/news/global',false]]);
  expect(switcher(kenya)[0]).toEqual(['/news',true]);
  expect(eastAfrica).toContain('action="/news/east-africa"');
  expect(eastAfrica).not.toContain('name="country"');
  expect(eastAfrica).toContain('Switch edition to');
 });
 it('gives every edition a unique title and self-canonical',async()=>{
  const [ke,ea,gl]=await Promise.all([kenyaMeta(props()),eastAfricaMeta(props()),globalMeta(props())]);
  expect(ke.title).toBe('Urban News | Kenya entertainment, sport and culture');
  expect(ea.title).toBe('Urban News | East Africa entertainment, sport and culture');
  expect(gl.title).toBe('Urban News | Global entertainment, sport and culture');
  expect([ke,ea,gl].map(meta=>meta.alternates?.canonical)).toEqual(['https://urbangangtour.co.ke/news','https://urbangangtour.co.ke/news/east-africa','https://urbangangtour.co.ke/news/global']);
  expect((await eastAfricaMeta(props({page:'2'}))).alternates?.canonical).toBe('https://urbangangtour.co.ke/news/east-africa?page=2');
  expect(ea.robots).toBeUndefined();
  state.posts=state.posts.filter(post=>editionFor(post.newsCountry)!=='ea');
  expect((await eastAfricaMeta(props())).robots).toEqual({index:false,follow:true});
 });
 it('308-redirects old ?country links to the right edition and keeps other parameters',async()=>{
  await expect(KenyaPage(props({country:'TZ'}))).rejects.toThrow('NEXT_REDIRECT 308 /news/east-africa');
  await expect(KenyaPage(props({country:'US',category:'music'}))).rejects.toThrow('NEXT_REDIRECT 308 /news/global?category=music');
  await expect(KenyaPage(props({country:'Global'}))).rejects.toThrow('NEXT_REDIRECT 308 /news/global');
  await expect(KenyaPage(props({country:'KE',page:'2'}))).rejects.toThrow('NEXT_REDIRECT 308 /news?page=2');
  await expect(GlobalPage(props({country:'RW'}))).rejects.toThrow('NEXT_REDIRECT 308 /news/east-africa');
 });
 it('keeps the old feed when the news cutover is off',async()=>{
  vi.stubEnv('URBAN_NEWS_ENABLED','false');
  await expect(EastAfricaPage(props())).rejects.toThrow('NEXT_NOT_FOUND');
 });
});
