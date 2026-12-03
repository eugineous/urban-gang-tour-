import UrbanNewsFrontPage,{editionFrontLayout} from '@/app/_components/UrbanNewsFrontPage';
import {trendingReads} from '@/lib/server/news-reads';
import {getKenyaXLinks} from '@/lib/server/urban-news-briefs';
import {rankTrending} from '@/lib/shared/news-ranking';
import {readNewsDesk} from '@/app/_lib/news-desk';
import type {Metadata} from 'next';
import {metadataForPathDynamic} from '@/app/_lib/seo';
import {newsIndexJsonLd,structuredDataForPath} from '@/app/_lib/jsonld';
import {JsonLd} from '@/app/_components/JsonLd';
import {notFound,permanentRedirect} from 'next/navigation';
import {legacyCountryEdition,newsArchiveHref,newsArchiveQuery,type NewsArchiveParams} from '@/lib/shared/news-archive';
import {newsEdition,type NewsEditionId} from '@/lib/shared/news-preferences';
import {requestTime} from '@/lib/server/request-time';
import {SITE} from '@/lib/site';
import {loadAdInventory} from '@/lib/server/ad-inventory';
import {EMPTY_AD_INVENTORY,pickSponsorTile} from '@/lib/shared/ad-placement';
import {AdInventoryProvider} from '@/app/_components/Ads';

export type EditionProps={searchParams?:Promise<NewsArchiveParams>};

const EDITION_COPY:Record<NewsEditionId,{title:string;region:string}>={
  ke:{title:'Kenya entertainment, sport and culture',region:'Kenya'},
  ea:{title:'East Africa entertainment, sport and culture',region:'East Africa'},
  global:{title:'Global entertainment, sport and culture',region:'Global'},
};

/**
 * Old /news?country=XX links (and a stray ?country on an edition URL) answer
 * 308 with the edition that country belongs to; every other parameter is kept.
 */
export function legacyEditionRedirect(params:NewsArchiveParams|undefined,current:NewsEditionId){
  if(!params||params.country===undefined)return;
  const raw=Array.isArray(params.country)?params.country[0]??'':params.country;
  const target=legacyCountryEdition(raw)??current;
  const rest=new URLSearchParams(Object.entries(params).flatMap(([key,value])=>key==='country'||value===undefined?[]:(Array.isArray(value)?value:[value]).map(item=>[key,item])));
  permanentRedirect(newsEdition(target).path+(rest.size?'?'+rest.toString():''));
}

export async function editionMetadata(edition:NewsEditionId,{searchParams}:EditionProps={}):Promise<Metadata>{
  const query=newsArchiveQuery(await searchParams,{newsMode:true,edition});
  const base=await metadataForPathDynamic('/news');
  const copy=EDITION_COPY[edition];
  // A non-Kenya edition with no stories yet stays out of the index until it has some.
  const emptyEdition=edition!=='ke'&&!query.q&&query.category==='all'&&await readNewsDesk(query).then(desk=>desk.current&&desk.matches.length===0,()=>false);
  const suffix=query.page>1?' | Page '+query.page:'';
  const title='Urban News | '+copy.title+suffix;
  const description='Read the latest entertainment, music, screen, sport and culture stories in the '+copy.region+' edition of Urban News.'+(suffix?' Page '+query.page+'.':'');
  const url=SITE.domain+newsArchiveHref(query);
  return {...base,title,description,alternates:{...base.alternates,canonical:url},
    openGraph:{...base.openGraph,title,description,url},twitter:{...base.twitter,title,description},
    ...(query.q||query.category!=='all'||emptyEdition?{robots:{index:false,follow:true}}:{})};
}

export async function EditionFront({edition,params}:{edition:NewsEditionId;params:NewsArchiveParams|undefined}){
  legacyEditionRedirect(params,edition);
  const query=newsArchiveQuery(params,{newsMode:true,edition});
  // Ad inventory for this edition front: the Sponsor tile shows the top paid
  // campaign targeting the path (or nothing), and the feed slot draws from the
  // same live campaigns and upcoming events. loadAdInventory never throws and
  // never invents an advertiser.
  const path=newsEdition(edition).path;
  const [{visible,pageCount,current,matches},xLinks,inventory,reads]=await Promise.all([readNewsDesk(query),edition==='ke'?getKenyaXLinks():[],loadAdInventory(path).catch(()=>EMPTY_AD_INVENTORY),trendingReads()]);
  const sponsor=pickSponsorTile(inventory,path);
  if(query.page>pageCount){
    if(current)notFound();
    return <section className="wrap"><h1>Urban News</h1><p role="status">Stories are temporarily unavailable.</p></section>;
  }
  const now=requestTime();
  // Trending never repeats Top Stories or the headline strip; anonymous reads (when enough) lead its order.
  const {shown}=editionFrontLayout(visible,query,now);
  const trending=rankTrending(matches,now,{limit:5,exclude:shown,reads});
  return <><JsonLd data={[...structuredDataForPath('/news'),newsIndexJsonLd(visible,SITE.domain+newsArchiveHref(query))]}/><AdInventoryProvider inventory={inventory}><UrbanNewsFrontPage stories={visible} trending={trending} query={query} now={now} pages={pageCount} xLinks={xLinks} sponsor={sponsor}/></AdInventoryProvider></>;
}
