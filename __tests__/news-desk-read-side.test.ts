import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import type {BlogPost} from '@/app/_lib/blog';

const state=vi.hoisted(()=>({posts:[] as BlogPost[],briefs:[] as Record<string,unknown>[]}));
vi.mock('@/app/_lib/blog',()=>({getBlogPosts:async()=>state.posts}));
vi.mock('@/lib/server/urban-news-briefs',()=>({
  getBriefArchive:async()=>state.briefs,
  briefPhoto:(brief:{photo?:string})=>brief.photo?{path:brief.photo,alt:'Photo alt'}:null,
  publisherBriefHref:(brief:{id:string;publishedAt:string})=>`/news/brief/${brief.publishedAt.slice(0,10)}/${brief.id}`,
}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:async()=>[]}));
import {chartArtist,readNewsDesk,readLatestNews,frontNewestPublishedAt,publicStoryIds} from '@/app/_lib/news-desk';
import {guardChartStories} from '@/lib/shared/news-archive';

const HOUR=3600_000;
const NOW=Date.parse('2026-12-03T12:00:00Z');
const at=(hoursAgo:number)=>new Date(NOW-hoursAgo*HOUR).toISOString();
let n=0;
function chart(artist:string,song:string,hoursAgo:number,track=String(9000+(++n))):BlogPost{
  return {slug:`${artist.toLowerCase().replace(/\W+/g,'-')}-${song.toLowerCase().replace(/\W+/g,'-')}-no-3-ke-apple-music-chart-${(0xa0000000+n).toString(16)}`,
    headline:`${artist}’s “${song}” ranks No. 3 on Apple Music’s Kenya songs chart`,datePublished:at(hoursAgo),dateModified:at(hoursAgo),section:'Music',image:'',description:`${song} is No. 3.`,body:[],
    newsCountry:'KE',newsVerification:'attributed',newsSources:[{id:'chart-track',url:`https://music.apple.com/ke/album/x/1?i=${track}`,title:song,publisher:'Apple Music',publishedAt:null}]};
}
function post(slug:string,headline:string,hoursAgo:number,extra:Partial<BlogPost>={}):BlogPost{
  return {slug,headline,datePublished:at(hoursAgo),dateModified:at(hoursAgo),section:'Culture',image:'/news/photos/'+slug+'.jpg',description:headline+' summary',body:[],newsCountry:'KE',newsVerification:'confirmed',
    newsSources:[{id:'a',url:`https://example.com/${slug}`,title:headline,publisher:'Example',publishedAt:null}],...extra};
}
function brief(id:string,headline:string,hoursAgo:number,url:string,references:string[]=[],photo?:string){
  return {id,country:'KE',topic:'music',publisher:'Outlet',url,headline,body:headline+' body.',sourceDate:at(hoursAgo),publishedAt:at(hoursAgo),references:references.map(item=>({url:item,publisher:'Ref',title:'Ref'})),photo,kind:'report',categories:[]};
}
const query={q:'',category:'all',page:1,edition:'ke' as const};

beforeEach(()=>{state.posts=[];state.briefs=[];n=0;vi.spyOn(Date,'now').mockReturnValue(NOW);vi.spyOn(console,'info').mockImplementation(()=>{});});

afterEach(()=>vi.restoreAllMocks());

// Historical helper behavior uses a fixed request clock; public routing still retires /news.
describe('stories without a photo are listed with the first-party story card',()=>{
  it('shows chart and engine posts that have no image',async()=>{
    state.posts=[chart('Bien','Run Like Water',1),post('engine-story','Sauti Sol announce reunion tour',2,{image:''})];
    const {visible}=await readNewsDesk(query);
    expect(visible.map(story=>story.slug)).toEqual([state.posts[0].slug,'engine-story']);
    expect(visible[0]).toMatchObject({image:'/news-cards/chart-v1-16x9-800.jpg',imageAlt:'Urban News chart graphic',imageCard:true,chart:true,artist:'bien'});
    expect(visible[1]).toMatchObject({image:'/news-cards/kenya-v1-16x9-800.jpg',imageAlt:'Urban News Kenya edition graphic'});
    expect(visible[1].imageSrcSet).toBe('/news-cards/kenya-v1-16x9-800.jpg 800w, /news-cards/kenya-v1-16x9.jpg 1200w');
  });
  it('keeps a real photo and never lists a superseded story',async()=>{
    state.posts=[post('kept','Kept story',1),post('old','Old story',2,{context:{supersededBy:'kept'}})];
    const {visible}=await readNewsDesk(query);
    expect(visible.map(story=>story.slug)).toEqual(['kept']);
    expect(visible[0].image).toBe('/news/photos/kept.jpg');
  });
});

describe('chart guard (until the chart lane publishes only on a change)',()=>{
  it('names the artist from chart headlines',()=>{
    expect(chartArtist('Bien & Alikiba’s “Finale” ranks No. 6 on Apple Music’s Kenya songs chart')).toBe('bien');
    expect(chartArtist('Diamond Platnumz, Xduppy & DJ Maphorisa’s “Tse Monate” ranks No. 2')).toBe('diamond platnumz');
    expect(chartArtist('Shakin\' Stevens’s “Merry Christmas Everyone” ranks No. 2')).toBe('shakin stevens');
  });
  it('collapses chart stories by artist within a week and caps them per page',async()=>{
    state.posts=[
      chart('Bien','Run Like Water',1),chart('Bien','Finale',3),chart('Bien','Kaumbete',30),
      chart('Zuchu','Mvua',2),chart('Wizkid','Come Closer',4),chart('Asake','Gratitude',5),
      ...['Harambee Stars name squad','Sauti Sol reunion tour dates','Nyashinski drops a new album','Kisumu festival returns','Netflix casts Lupita in drama','Kenyan marathoner breaks record',
        'Comedian opens a Nairobi theatre','Mombasa carnival line-up revealed','Bensoul signs a label deal','Eldoret school choir wins prize','Kalasha awards shortlist out','Gor Mahia sacks coach',
        'Thika film crew wraps shoot','Nyeri gallery shows young painters'].map((headline,i)=>post('story-'+i,headline,6+i,{newsSources:[{id:'a',url:`https://example.com/story-${i}`,title:headline,publisher:'Example',publishedAt:null}]})),
    ];
    const first=await readNewsDesk(query),second=await readNewsDesk({...query,page:2});
    const all=[...first.matches];
    expect(all.filter(story=>story.artist==='bien')).toHaveLength(1);
    expect(first.visible.filter(story=>story.chart)).toHaveLength(2);
    expect(second.visible.filter(story=>story.chart).length).toBeLessThanOrEqual(2);
    expect(new Set(all.map(story=>story.href)).size).toBe(all.length);
  });
  it('search shows every chart story',async()=>{
    state.posts=[chart('Bien','Run Like Water',1),chart('Bien','Finale',3)];
    expect((await readNewsDesk({...query,q:'Bien'})).matches).toHaveLength(2);
  });
  it('defers charts beyond the page cap without reordering anything else',()=>{
    const story=(id:string,hours:number,isChart=false)=>({id,slug:id,headline:id+' headline',datePublished:at(hours),chart:isChart,artist:id});
    const rows=[story('c1',1,true),story('c2',2,true),story('c3',3,true),story('a',4),story('b',5),story('c',6)];
    expect(guardChartStories(rows,3).map(row=>row.id)).toEqual(['c1','c2','a','c3','b','c']);
  });
});

describe('one story per event on the fronts',()=>{
  it('collapses a brief and a chart story about the same Apple track, keeping the newest',async()=>{
    state.posts=[chart('Ibraah','Usela',20,'6824504051')];
    state.briefs=[brief('bea1c1bd2577f0853377069a','Ibraah’s “Usela” tops Apple Music’s Tanzania chart',30,'https://music.apple.com/tz/album/usela/6824504050?i=6824504051',[],'/news/photos/usela.jpg')];
    state.briefs[0].country='KE';
    const {matches}=await readNewsDesk(query);
    expect(matches.map(story=>story.slug)).toEqual([state.posts[0].slug]);
  });
  it('collapses the two Sawe briefs that cite each other',async()=>{
    state.briefs=[
      brief('a718e86203b96bd82f16ecb4','Sabastian Sawe’s sub-two-hour marathon wins World Athletics award',25,'https://worldathletics.org/awards/news/dos-santos-russell-2026-world-athletes-of-the-year',['https://worldathletics.org/awards/news/focus-on-finalists-2026-moment-of-the-year'],'/news/photos/a.jpg'),
      brief('42074ec21db77ceab801ae31','The 59-minute second half that put Sabastian Sawe on the awards shortlist',30,'https://worldathletics.org/awards/news/focus-on-finalists-2026-moment-of-the-year',['https://worldathletics.org/awards/news/dos-santos-russell-2026-world-athletes-of-the-year'],'/news/photos/b.jpg'),
    ];
    const {matches}=await readNewsDesk(query);
    expect(matches.map(story=>story.slug)).toEqual(['a718e86203b96bd82f16ecb4']);
  });
  it('does not merge two chart songs that only share a listing page',async()=>{
    state.briefs=[
      brief('aaaaaaaaaaaaaaaaaaaaaaaa','Zuchu climbs the chart',10,'https://music.apple.com/tz/album/a/1?i=11',['https://soundcharts.com/en/charts/apple-music/tanzania'],'/news/photos/z.jpg'),
      brief('bbbbbbbbbbbbbbbbbbbbbbbb','Jose Chameleone returns with Tubonge',11,'https://music.apple.com/tz/album/b/2?i=22',['https://soundcharts.com/en/charts/apple-music/tanzania'],'/news/photos/j.jpg'),
    ];
    expect((await readNewsDesk(query)).matches).toHaveLength(2);
  });
});

describe('Latest, health and beacon helpers',()=>{
  it('does not list stale archive stories on the front, but retains matching archived stories for explicit helper searches',async()=>{
    state.posts=[post('fresh','Fresh fixture',1),post('archived','Archive fixture',49)];
    expect((await readNewsDesk(query)).matches.map(story=>story.slug)).toEqual(['fresh']);
    expect((await readNewsDesk({...query,q:'Archive fixture'})).matches.map(story=>story.slug)).toEqual(['archived']);
    expect((await publicStoryIds()).ids.has('archived')).toBe(true);
  });
  it('lists every edition from the past 48 hours, newest first',async()=>{
    state.posts=[post('ke-new','Kenya story',1),post('global-new','Global story',3,{newsCountry:'US'}),post('ke-old','Older story',60)];
    const {stories}=await readLatestNews(NOW);
    expect(stories.map(story=>story.slug)).toEqual(['ke-new','global-new']);
    expect(await frontNewestPublishedAt(NOW)).toBe(at(1));
    expect((await publicStoryIds()).ids.has('ke-old')).toBe(true);
  });
});
