import {deskForNewsLead} from '@/lib/shared/urban-news-intake';
import {blockedNewsMaterial} from '@/lib/shared/urban-news-editing';
import type {DiscoveredNews} from '@/lib/shared/urban-news';
import bundledFeeds from '../../data/urban-news-feeds.json';
import kenyaSnapshot from '../../data/urban-news-kenya-chart.json';
import {cached} from './microcache';
import {canonicalNewsUrl} from './urban-news-policy';
import {cleanReaderText} from './news-engine/text';

type Publisher = {url:string; name:string; language?:string; hosts?:string[]; mixed?:boolean};
const publishers:Record<string,Publisher> = {
  KE:{url:'https://www.standardmedia.co.ke/rss/entertainment.php',name:'The Standard Entertainment',hosts:['www.standardmedia.co.ke','www.tnx.africa']},
  UG:{url:'https://www.matookerepublic.com/category/entertainment/feed/',name:'Matooke Republic'},
  TZ:{url:'https://bongo5.com/feed/',name:'Bongo5',language:'Swahili'},
  SO:{url:'https://sntv.so/feed/',name:'Somali National Television',language:'Somali',mixed:true},
  GB:{url:'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',name:'BBC News',hosts:['www.bbc.co.uk','www.bbc.com']},
  US:{url:'https://variety.com/feed/',name:'Variety'},
  SE:{url:'https://kingsizemag.se/feed/',name:'Kingsize Magazine',language:'Swedish'},
  NL:{url:'https://3voor12.vpro.nl/rss.xml',name:'VPRO 3voor12',language:'Dutch'},
  KZ:{url:'https://astanatimes.com/category/culture/feed/',name:'The Astana Times'},
  IN:{url:'https://timesofindia.indiatimes.com/rssfeeds/1081479906.cms',name:'The Times of India'},
  NG:{url:'https://notjustok.com/feed/',name:'NotJustOk'},
  ZA:{url:'https://texxandthecity.com/feed/',name:'Texx and the City'},
  GH:{url:'https://newsghana.com.gh/entertainment/feed/',name:'News Ghana'},
  RW:{url:'https://www.ktpress.rw/feed/',name:'KT Press',mixed:true},
};
// GDELT DOC uses FIPS country codes for publisher geography.
const kenyaSports:Publisher={url:'https://www.standardmedia.co.ke/rss/sports.php',name:'The Standard Sport'};
const gdeltMarkets:Record<string,[string,string]> = {
  KE:['KE','Kenya'], UG:['UG','Uganda'], TZ:['TZ','Tanzania'], SO:['SO','Somalia'],
  GB:['UK','United Kingdom'], US:['US','United States'], SE:['SW','Sweden'], NL:['NL','Netherlands'],
  KZ:['KZ','Kazakhstan'], IN:['IN','India'], NG:['NI','Nigeria'], ZA:['SF','South Africa'],
  GH:['GH','Ghana'], RW:['RW','Rwanda'],
};
const worldRotation=['BR','JP','FR','MX','PH','DE','AU','CA','KR','CO','JM','ID','IT','ES','TR','MY'];
const regionNames=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const hour=3600000;
const entertainment=/\b(?:albums?|songs?|music(?:ian)?s?|concerts?|festivals?|films?|movies?|actors?|actresses?|artists?|singers?|fashion|cinema|dancers?|comedy|entertainment|fannaan\w*|hees\w*|muusig\w*|filim\w*|fanka|theat[er]+|filmmakers?|hees(?:ta|aha)?|fannaan\w*|fanaan\w*|fanka|fankaanka|muusig\w*|bandhig(?:ga)?|filim\w*)\b/i;
const sensitive=/\b(?:politic\w*|elections?|president\w*|prime minister|parliament\w*|ministers?|senators?|government|campaign rally|police|courts?|arrest\w*|accus\w*|alleg\w*|assault\w*|abus\w*|shooting|gunman|kill\w*|murder\w*|terror\w*|kidnap\w*|suicid\w*|death|dies|died|dead|funeral|wars?|genocide|rape|rapist|fraud|charged|criminal|convicted|lawsuit|overdose|uchaguzi|siasa|rais|polisi|mauaji|ubakaji|serikali|overleden|politie|verkiezingen|regering|moord|misbruik|mord|polis|regeringen|våldtäkt|siyaasad\w*|ciidan\w*|madaxweynaha|dowlad\w*|dagaal\w*|dil\w*|boolis\w*|weerar\w*|xukuumad\w*)\b/i;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const fresh=(date:number,maxAge:number)=>Number.isFinite(date)&&date<=Date.now()+60000&&date>=Date.now()-maxAge;
const clean=(value:unknown,max:number):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=max&&!/[<>\u0000-\u001f\u007f]/u.test(value);
function attribution(value:unknown) {
  try { return new URL(canonicalNewsUrl(value)); } catch { return null; }
}

export function eligibleGlobalNewsLead(lead:DiscoveredNews):boolean {
  return typeof lead.title==='string'&&(!!deskForNewsLead(lead)||entertainment.test(lead.title))&&!sensitive.test(lead.title)&&!blockedNewsMaterial(lead.title,lead.url)&&fresh(Date.parse(lead.observedAt),72*hour);
}

export function marketChartUrl(country:string):string {
  if(!/^[A-Z]{2}$/.test(country)||!regionNames.of(country))throw Error('invalid_news_market');
  return 'https://rss.marketingtools.apple.com/api/v2/'+country.toLowerCase()+'/music/most-played/10/songs.json';
}

// Vendor order is authoritative. Preserve original array indices when an invalid row is skipped.
function chartRows(payload:unknown,country:string,leadOnly=false):DiscoveredNews[] {
  if(!object(payload)||!object(payload.feed))return [];
  const {id,country:storefront,updated,results}=payload.feed;
  const observed=typeof updated==='string'?Date.parse(updated):NaN;
  if(id!==marketChartUrl(country)||storefront!==country.toLowerCase()||!fresh(observed,48*hour)||!Array.isArray(results)||results.length>10)return [];
  return (leadOnly?results.slice(0,1):results).flatMap((row,index)=>{
    if(!object(row)||row.kind!=='songs'||!clean(row.artistName,120)||!clean(row.name,160)||typeof row.id!=='string'||!/^\d{1,24}$/.test(row.id))return [];
    const url=attribution(row.url);
    if(!url||url.hostname!=='music.apple.com'||!url.pathname.startsWith('/'+storefront+'/album/')||url.searchParams.size!==1||url.searchParams.get('i')!==row.id)return [];
    const track=row.artistName.trim()+'’s “'+row.name.trim()+'”';
    const title=leadOnly?track+' leads Apple Music’s Kenya songs chart':track+' ranks No. '+(index+1)+' on Apple Music’s '+regionNames.of(country)+' songs chart';
    return [{title,url:url.href,country,publisher:'Apple Music',language:'English',observedAt:new Date(observed).toISOString(),provider:leadOnly?'apple_chart':'market_chart'}];
  });
}

const mirror='https://raw.githubusercontent.com/eugineous/urban-gang-tour-/urban-news-feeds/feeds.json';
/** `generatedAt` (epoch ms) when the collector wrote one; absent for the bundled copy and older mirrors. */
type SourceArchive={charts:Record<string,unknown>;press:Record<string,unknown>;generatedAt?:number;bundled?:boolean};
async function feedArchive():Promise<SourceArchive>{
 return cached('urban-news:source-archive',15*60_000,async()=>{
  const data:unknown=JSON.parse(await readFeed(mirror,'json'));
  if(!object(data)||!object(data.charts)||!object(data.press))throw Error('provider_output_invalid');
  const generatedAt=typeof data.generatedAt==='string'||typeof data.generatedAt==='number'?new Date(data.generatedAt).getTime():NaN;
  return {charts:data.charts,press:data.press,...(Number.isFinite(generatedAt)?{generatedAt}:{})};
 }).catch(()=>({...bundledFeeds,bundled:true}));
}
export async function archivedChart(country:string):Promise<unknown>{
 const live=(await feedArchive()).charts[country];
 return chartRows(live,country).length?live:(bundledFeeds.charts as Record<string,unknown>)[country];
}

/** Fetch current, first-party song rankings for the unattended chart template only. */
export async function fetchAutomaticChartRows(country:string):Promise<DiscoveredNews[]> {
  const endpoint=marketChartUrl(country);
  const direct=await readFeed(endpoint,'json').then(data=>chartRows(JSON.parse(data),country)).catch(()=>[]);
  const rows=direct.length?direct:chartRows(await archivedChart(country),country);
  return rows.filter(row=>{
    const url=new URL(row.url);
    return new RegExp('^/'+country.toLowerCase()+'/album/[^/]+/[0-9]+$').test(url.pathname)
      && !sensitive.test(row.title) && !/[\p{Cf}“”]/u.test(row.title.replace('“','').replace('”',''));
  });
}

// Video records are links for editorial discovery only. The song chart evidence path
// intentionally applies only to songs.
async function musicVideoRows(country:string):Promise<DiscoveredNews[]> {
  const endpoint=marketChartUrl(country).replace('/songs.json','/music-videos.json');
  const payload:unknown=JSON.parse(await readFeed(endpoint,'json'));
  if(!object(payload)||!object(payload.feed))return [];
  const {id,country:storefront,updated,results}=payload.feed;
  const observed=typeof updated==='string'?Date.parse(updated):NaN;
  if(id!==endpoint||storefront!==country.toLowerCase()||!fresh(observed,48*hour)||!Array.isArray(results)||results.length>10)return [];
  return results.flatMap((row):DiscoveredNews[]=>{
    if(!object(row)||row.kind!=='music-videos'||!clean(row.artistName,120)||!clean(row.name,160)||typeof row.id!=='string'||!/^\d{1,24}$/.test(row.id))return [];
    const url=attribution(row.url);
    if(!url||url.hostname!=='music.apple.com'||!url.pathname.startsWith('/'+storefront+'/music-video/')||!url.pathname.endsWith('/'+row.id)||url.search)return [];
    const title=row.artistName.trim()+' — '+row.name.trim()+' (music video)';
    if(sensitive.test(title))return [];
    return [{title,url:url.href,publisher:'Apple Music',country,language:'English',observedAt:new Date(observed).toISOString(),provider:'publisher_feed'}];
  });
}

/** The bundled first-party snapshot expires 48 hours after Apple's update time. */
export async function fetchKenyaChartBackup():Promise<DiscoveredNews> {
  const lead=chartRows(kenyaSnapshot,'KE',true)[0];
  if(!lead)throw Error('provider_output_invalid');
  return lead;
}

// All callers supply fixed provider origins. Never resolve an article link or follow redirects.
export async function readFeed(url:string,format:'xml'|'json'):Promise<string> {
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),4500);
  try {
    const response=await fetch(url,{signal:abort.signal,cache:'no-store',redirect: 'manual',headers:{Accept:format==='xml'?'application/rss+xml, application/atom+xml, application/xml, text/xml':'application/json'}});
    const mime=response.headers.get('content-type')??'';
    const allowed=format==='xml'?/^(?:application\/(?:rss\+xml|atom\+xml|xml)|text\/xml)\b/i:/^application\/json\b/i;
    const limit=512*1024;
    if(!response.ok||!(allowed.test(mime)||url===mirror&&/^text\/plain\b/i.test(mime))||Number(response.headers.get('content-length')??0)>limit||!response.body)throw Error('provider_unavailable');
    const reader=response.body.getReader();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let size=0,body='';
    try {
      while(true){
        const chunk=await reader.read();
        if(chunk.done)return body+decoder.decode();
        size+=chunk.value.byteLength;
        if(size>limit)throw Error('provider_body_too_large');
        body+=decoder.decode(chunk.value,{stream:true});
      }
    } finally {reader.releaseLock();}
  } finally {clearTimeout(timer);abort.abort();}
}

function unescapeXml(text:string):string {
  const named:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
  return text.replace(/&(amp|lt|gt|quot|apos|#x[0-9a-f]{1,6}|#\d{1,7});/gi,(original,key:string)=>{
    if(key[0]!=='#')return named[key]??original;
    const cp=key[1]==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
    return cp>0&&cp<=0x10ffff?String.fromCodePoint(cp):'';
  });
}

// Extract direct RSS item fields only. Article bodies, comments, and markup inside CDATA
// never become new elements. No DTDs, external entities, media downloads or HTML rendering.
type PressHeadline=DiscoveredNews&{artwork?:{url:string;license:string}};
function rssRows(xml:string,source:Publisher,country:string,includeArtwork=false,exclude:RegExp=sensitive,maxAge=7*24*hour):PressHeadline[] {
  if(/<!DOCTYPE/i.test(xml))return [];
  const rows:PressHeadline[]=[],stack:string[]=[];
  const hosts=source.hosts??[new URL(source.url).hostname];
  let fields:Record<string,string>={};
  let mediaUrl='', license='', artwork:PressHeadline['artwork'];
  const mediaRss=includeArtwork&&/<rss\b[^>]*\sxmlns:media=["']http:\/\/search\.yahoo\.com\/mrss\/["']/i.test(xml);
  const attr=(tag:string,name:string)=>new RegExp('\\s'+name+'=["\x27]([^"\x27<>]*)["\x27]').exec(tag)?.[1]??'';

  for(const [token] of xml.matchAll(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<[^>]*>|[^<]+/g)){
    if(token.startsWith('<?')||token.startsWith('<!--'))continue;
    if(token.startsWith('<')&&!token.startsWith('<![CDATA[')){
      const name=/^<\/?([\w:.-]+)/.exec(token)?.[1];
      if(!name)return [];
      if(token.startsWith('</')){
        if(stack.pop()!==name)return [];
        if(name==='media:content'&&stack.join('/')==='rss/channel/item'){
          if(mediaUrl&&license)artwork={url:mediaUrl,license};
          mediaUrl='';license='';
        }
        if(name==='item'&&stack.join('/')==='rss/channel'){
          const {title,link,pubDate}=fields;
          const url=attribution(link?.trim());
          const headline=title?.trim().replace(/\s+/g,' ');
          if(clean(headline,300)&&!exclude.test(headline)&&!blockedNewsMaterial(headline,url?.href)&&
              (!(source.mixed||source.name==='The Standard Entertainment')||deskForNewsLead({title:headline,publisher:source.name})||entertainment.test(headline))&&url&&hosts.includes(url.hostname)&&fresh(Date.parse(pubDate),maxAge)){
            rows.push({...(artwork?{artwork}:{}),url:url.href,title:headline,publishedAt:new Date(pubDate).toISOString(),publisher:source.name,country,language:source.language??'English',observedAt:new Date().toISOString(),provider:'publisher_feed'});
          }
          fields={};artwork=undefined;
          if(rows.length>=30)break;
        }
      }else{
        if(mediaRss&&name==='media:content'&&stack.join('/')==='rss/channel/item'){
          const image=attribution(unescapeXml(attr(token,'url')));
          mediaUrl=image&&image.protocol==='https:'&&hosts.includes(image.hostname)&&/^image\/(jpeg|png|webp)$/.test(attr(token,'type'))?image.href:'';
          license='';
        }else if(mediaUrl&&name==='media:license'&&stack.join('/')==='rss/channel/item/media:content'){
          const href=attr(token,'href');
          if(/^https:\/\/creativecommons\.org\/publicdomain\/(?:zero|mark)\/1\.0\/$/.test(href))license=href;
        }
        if(token.endsWith('/>'))continue;
        stack.push(name);
        if(stack.length>40)return [];
      }
    }else if(stack.length===4&&stack[0]==='rss'&&stack[1]==='channel'&&stack[2]==='item'&&['title','link','pubDate'].includes(stack[3])){
      const key=stack[3];
      const value=token.startsWith('<![CDATA[')?token.slice(9,-3):unescapeXml(token);
      fields[key]=(fields[key]??'')+value;
    }
  }
  return rows;
}

// Read public uploads from a named music publisher. The feed supplies metadata only.
async function publicMusicVideoLeads():Promise<DiscoveredNews[]>{
  const channel='UC4eYXhJI4-7wSWc8UNRwD4A';
  const xml=await readFeed('https://www.youtube.com/feeds/videos.xml?channel_id='+channel,'xml');
  if(/<!DOCTYPE/i.test(xml))return [];
  const rows:DiscoveredNews[]=[],stack:string[]=[];
  let fields:Record<string,string>={};
  for(const [token] of xml.matchAll(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<[^>]*>|[^<]+/g)){
    if(token.startsWith('<?')||token.startsWith('<!--'))continue;
    if(token.startsWith('<')&&!token.startsWith('<![CDATA[')){
      const name=/^<\/?([\w:.-]+)/.exec(token)?.[1];if(!name)return [];
      if(token.startsWith('</')){
        if(stack.pop()!==name)return [];
        if(name==='entry'&&stack.join('/')==='feed'){
          const title=fields.title?.trim(),id=fields['yt:videoId'];
          if(fields['yt:channelId']===channel&&/^[\w-]{11}$/.test(id??'')&&clean(title,300)&&!sensitive.test(title)&&fresh(Date.parse(fields.published),7*24*hour))
            rows.push({title,url:'https://www.youtube.com/watch?v='+id,country:'US',language:'English',publisher:'NPR Music',observedAt:new Date().toISOString(),provider:'publisher_feed'});
          fields={};
        }
      }else if(!token.endsWith('/>')){stack.push(name);if(stack.length>40)return []}
    }else if(stack.length===3&&stack[0]==='feed'&&stack[1]==='entry'&&['title','yt:channelId','yt:videoId','published'].includes(stack[2])){
      const field=stack[2];fields[field]=(fields[field]??'')+(token.startsWith('<![CDATA[')?token.slice(9,-3):unescapeXml(token));
    }
  }
  return rows;
}

async function gdeltRows(country:string):Promise<DiscoveredNews[]> {
  const market=gdeltMarkets[country];
  if(!market)return [];
  const url=new URL('https://api.gdeltproject.org/api/v2/doc/doc');
  url.search=new URLSearchParams({query:'(music OR cinema OR concert OR fashion OR athletics OR rugby OR football OR festival OR exhibition) sourcecountry:'+market[0]+' -politics -election -crime',mode:'artlist',format:'json',maxrecords:'25',sort:'datedesc',timespan:'3d'}).toString();
  const payload:unknown=JSON.parse(await readFeed(url.href,'json'));
  if(!object(payload)||!Array.isArray(payload.articles))return [];
  return payload.articles.slice(0,25).flatMap((row):DiscoveredNews[]=>{
    if(!object(row)||row.sourcecountry!==market[1]||!clean(row.title,300)||(!entertainment.test(row.title)&&!deskForNewsLead({title:row.title,publisher:''}))||sensitive.test(row.title)||blockedNewsMaterial(row.title))return [];
    const link=attribution(row.url);
    const parts=typeof row.seendate==='string'&&/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(row.seendate);
    if(!parts||!link)return [];
    const seen=Date.parse(parts[1]+'-'+parts[2]+'-'+parts[3]+'T'+parts[4]+':'+parts[5]+':'+parts[6]+'Z');
    if(!fresh(seen,7*24*hour))return [];
    return [{title:row.title,url:link.href,publisher:link.hostname,country,language:clean(row.language,30)?row.language:'Unknown',observedAt:new Date(seen).toISOString(),provider:'gdelt'}];
  });
}

function unique(groups:DiscoveredNews[][],target:number):DiscoveredNews[] {
  const seen=new Set<string>(),titles=new Set<string>(),out:DiscoveredNews[]=[];
  for(const row of groups.flat()){
    const title=row.title.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
    if(seen.has(row.url)||titles.has(title))continue;
    seen.add(row.url);titles.add(title);out.push(row);
    if(out.length===target)break;
  }
  return out;
}

/** At most four allowlisted requests per call, in two waves of up to two. */
export async function discoverMarketSources(country:string,target:number):Promise<DiscoveredNews[]> {
  if(!Number.isFinite(target)||target<1)return [];
  const limit=Math.min(50,Math.floor(target));
  const day=Math.floor(Date.now()/(24*hour));
  const global=country==='Global';
  const market=global?worldRotation[day%worldRotation.length]:country;
  const feedCountry=global?(day%2?'GB':'US'):country;
  if(!/^[A-Z]{2}$/.test(market)||!regionNames.of(market))return [];
  const source=publishers[feedCountry];
  const [rss,chart]=await Promise.all([
    source?readFeed(source.url,'xml').then(xml=>rssRows(xml,source,feedCountry)).catch(()=>[]):[],
    readFeed(marketChartUrl(market),'json').then(body=>chartRows(JSON.parse(body),market)).catch(()=>[]),
  ]);
  const chartCandidates=market==='KE'&&!chart.length?chartRows(kenyaSnapshot,market):chart;
  const sports=market==='KE'&&limit>=3
    ? await readFeed(kenyaSports.url,'xml').then(xml=>rssRows(xml,kenyaSports,'KE')).catch(()=>[]) : [];
  const classified=unique([rss,sports],60);
  const byFreshness=(first:DiscoveredNews,second:DiscoveredNews)=>
    Date.parse(second.publishedAt??second.observedAt)-Date.parse(first.publishedAt??first.observedAt);
  classified.sort(byFreshness);
  const desks=new Set<string>();
  const diverse=classified.filter(row=>{
    const desk=deskForNewsLead(row);
    if(!desk||desks.has(desk))return false;
    desks.add(desk);
    return true;
  });
  const preferred=global?[chartCandidates.slice(0,1),diverse]:[diverse,chartCandidates.slice(0,1)];
  const rows=unique([...preferred,classified,chartCandidates],limit);
  const budgetForExtra=sports.length===0&&market!=='KE';
  const [videos,reports]=await Promise.all([
    global||market==='US'?publicMusicVideoLeads().catch(()=>[]):market==='SO'&&rows.length<limit?
      readFeed('https://feeds.bbci.co.uk/somali/rss.xml','xml').then(xml=>rssRows(xml,{name:'BBC Somali',url:'https://feeds.bbci.co.uk/somali/rss.xml',hosts:['www.bbc.com','www.bbc.co.uk'],language:'Somali',mixed:true},'SO')).catch(()=>[]):
      limit>=3&&budgetForExtra&&market!=='SO'?musicVideoRows(market).catch(()=>[]):[],
    rows.length<limit?gdeltRows(feedCountry).catch(()=>[]):[],
  ]);
  return unique([...preferred,videos.slice(0,1),rows,reports,videos],limit);
}

/** Read only headlines and links that a named publisher includes in its public feed. */
export async function readPublisherHeadlines(country?:string):Promise<PressHeadline[]> {
  const markets=country?[country]:['KE','UG','NG','GB'];
  const groups=await Promise.all(markets.map(async market=>{
    if(!Object.hasOwn(publishers,market))return [];
    const source=publishers[market];
    const rows=await cached('news:public-rss:'+market,30*60_000,async()=>{
      let items=await readFeed(source.url,'xml').then(xml=>rssRows(xml,source,market,true)).catch(()=>[]);
      if(!items.length){
        const xml=(await feedArchive()).press[market];
        if(typeof xml==='string')items=rssRows(xml,source,market);
        if(!items.length){
          const offline=(bundledFeeds.press as Record<string,string>)[market];
          if(offline)items=rssRows(offline,source,market);
        }
      }
      return items.sort((a,b)=>String(b.publishedAt).localeCompare(String(a.publishedAt))).slice(0,5);
    }).catch(()=>[]);
    return rows.filter(row=>fresh(Date.parse(row.publishedAt??''),72*hour));
  }));
  const balanced=Array.from({length:5},(_,index)=>groups.flatMap(group=>group[index]?[group[index]]:[]));
  return unique(balanced,6);
}

/**
 * Release 2 news-engine intake: allowlisted public RSS feeds, each verified on
 * 3 December 2026 to answer 200 with RSS at this exact URL (no redirects).
 * `owner` groups titles under one parent so corroboration counts independent
 * newsrooms only. Feeds read headline, link and date; never article bodies or photos.
 * Unavailable without a public RSS endpoint on that date: Daily Monitor, Mwananchi,
 * The Citizen (TZ), The New Times (RW), Pulse Kenya/Uganda, Mpasho, Citizen Digital,
 * The Star (KE) and AP Entertainment.
 */
export type EngineFeed={id:string;url:string;name:string;owner:string;country:string;language?:string;hosts?:string[];mixed?:boolean;desk?:'sport';
 /** 'news-sitemap': the outlet has no RSS; its Google News sitemap (titles, links, times only) is read instead. */
 format?:'news-sitemap'};
/**
 * Turns a Google News sitemap into the minimal RSS the feed parser already
 * reads: title, link and publication time per story, nothing else. The first
 * 60 entries (newest first in practice) are kept.
 */
export function newsSitemapToRss(xml:string):string{
 const items:string[]=[];
 for(const match of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)){
  const block=match[1];
  const loc=/<loc>\s*([^<\s]+)\s*<\/loc>/.exec(block)?.[1];
  const title=/<news:title>([\s\S]*?)<\/news:title>/.exec(block)?.[1]?.trim();
  const date=/<news:publication_date>\s*([^<\s]+)\s*<\/news:publication_date>/.exec(block)?.[1];
  if(!loc||!title||!date||!Number.isFinite(Date.parse(date)))continue;
  items.push('<item><title>'+title+'</title><link>'+loc+'</link><pubDate>'+new Date(date).toUTCString()+'</pubDate></item>');
  if(items.length>=60)break;
 }
 return '<?xml version="1.0"?><rss version="2.0"><channel>'+items.join('')+'</channel></rss>';
}
export const ENGINE_FEEDS:readonly EngineFeed[]=[
 {id:'standard-entertainment',url:'https://www.standardmedia.co.ke/rss/entertainment.php',name:'The Standard',owner:'standard-group',country:'KE',hosts:['www.standardmedia.co.ke','www.tnx.africa'],mixed:true},
 {id:'standard-sport',url:'https://www.standardmedia.co.ke/rss/sports.php',name:'The Standard',owner:'standard-group',country:'KE',desk:'sport'},
 {id:'nation-kenya',url:'https://nation.africa/kenya/rss.xml',name:'Nation',owner:'nation-media',country:'KE',mixed:true},
 {id:'tuko-entertainment',url:'https://www.tuko.co.ke/rss/entertainment.rss',name:'Tuko',owner:'tuko',country:'KE'},
 {id:'tuko-sport',url:'https://www.tuko.co.ke/rss/sports.rss',name:'Tuko',owner:'tuko',country:'KE',desk:'sport'},
 {id:'capitalfm-entertainment',url:'https://capitalfm.africa/lifestyle/category/entertainment/feed/',name:'Capital FM',owner:'capital-group',country:'KE'},
 {id:'kenyans-news',url:'https://www.kenyans.co.ke/feeds/news',name:'Kenyans.co.ke',owner:'kenyans',country:'KE',mixed:true},
 {id:'ghafla-kenya',url:'https://www.ghafla.co.ke/feed/',name:'Ghafla Kenya',owner:'ghafla',country:'KE'},
 {id:'matooke-entertainment',url:'https://www.matookerepublic.com/category/entertainment/feed/',name:'Matooke Republic',owner:'matooke',country:'UG'},
 {id:'nilepost',url:'https://nilepost.co.ug/feed',name:'Nile Post',owner:'nile-post',country:'UG',mixed:true},
 {id:'softpower-ug',url:'https://softpower.ug/feed/',name:'SoftPower',owner:'softpower',country:'UG',mixed:true},
 {id:'bigeye-ug',url:'https://bigeye.ug/feed/',name:'Bigeye',owner:'bigeye',country:'UG'},
 {id:'independent-ug',url:'https://www.independent.co.ug/feed/',name:'The Independent Uganda',owner:'independent-ug',country:'UG',mixed:true},
 {id:'bbc-swahili',url:'https://feeds.bbci.co.uk/swahili/rss.xml',name:'BBC News Swahili',owner:'bbc',country:'TZ',language:'Swahili',hosts:['www.bbc.com','www.bbc.co.uk'],mixed:true},
 {id:'dailynews-tz',url:'https://dailynews.co.tz/feed/',name:'Daily News Tanzania',owner:'tsn',country:'TZ',mixed:true},
 {id:'global-publishers-tz',url:'https://globalpublishers.co.tz/feed/',name:'Global Publishers',owner:'global-publishers',country:'TZ',language:'Swahili',mixed:true},
 {id:'ktpress-rw',url:'https://www.ktpress.rw/feed/',name:'KT Press',owner:'ktpress',country:'RW',mixed:true},
 {id:'iwacu-bi',url:'https://www.iwacu-burundi.org/englishnews/feed/',name:'Iwacu',owner:'iwacu',country:'BI',mixed:true},
 {id:'radio-tamazuj',url:'https://www.radiotamazuj.org/en/feed',name:'Radio Tamazuj',owner:'radio-tamazuj',country:'SS',mixed:true},
 {id:'eye-radio',url:'https://eyeradio.org/feed/',name:'Eye Radio',owner:'eye-radio',country:'SS',mixed:true},
 {id:'sntv-so',url:'https://sntv.so/feed/',name:'Somali National Television',owner:'sntv',country:'SO',language:'Somali',mixed:true},
 {id:'bbc-somali',url:'https://feeds.bbci.co.uk/somali/rss.xml',name:'BBC Somali',owner:'bbc',country:'SO',language:'Somali',hosts:['www.bbc.com','www.bbc.co.uk'],mixed:true},
 {id:'ethiopia-observer',url:'https://www.ethiopiaobserver.com/feed/',name:'Ethiopia Observer',owner:'ethiopia-observer',country:'ET',mixed:true},
 {id:'bbc-entertainment',url:'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',name:'BBC News',owner:'bbc',country:'GB',hosts:['www.bbc.co.uk','www.bbc.com']},
 {id:'bbc-sport',url:'https://feeds.bbci.co.uk/sport/rss.xml',name:'BBC Sport',owner:'bbc',country:'GB',hosts:['www.bbc.co.uk','www.bbc.com'],desk:'sport'},
 {id:'guardian-music',url:'https://www.theguardian.com/music/rss',name:'The Guardian',owner:'guardian',country:'GB'},
 {id:'guardian-film',url:'https://www.theguardian.com/uk/film/rss',name:'The Guardian',owner:'guardian',country:'GB'},
 {id:'guardian-culture',url:'https://www.theguardian.com/uk/culture/rss',name:'The Guardian',owner:'guardian',country:'GB'},
 {id:'guardian-tv',url:'https://www.theguardian.com/uk/tv-and-radio/rss',name:'The Guardian',owner:'guardian',country:'GB'},
 {id:'guardian-fashion',url:'https://www.theguardian.com/fashion/rss',name:'The Guardian',owner:'guardian',country:'GB'},
 {id:'nme',url:'https://www.nme.com/feed',name:'NME',owner:'nme',country:'GB'},
 {id:'variety',url:'https://variety.com/feed/',name:'Variety',owner:'penske',country:'US'},
 {id:'billboard',url:'https://www.billboard.com/feed/',name:'Billboard',owner:'penske',country:'US'},
 {id:'rolling-stone',url:'https://www.rollingstone.com/feed/',name:'Rolling Stone',owner:'penske',country:'US',mixed:true},
 {id:'hollywood-reporter',url:'https://www.hollywoodreporter.com/feed/',name:'The Hollywood Reporter',owner:'penske',country:'US'},
 {id:'deadline',url:'https://deadline.com/feed/',name:'Deadline',owner:'penske',country:'US'},
 {id:'vibe',url:'https://www.vibe.com/feed/',name:'Vibe',owner:'penske',country:'US'},
 {id:'pitchfork',url:'https://pitchfork.com/feed/feed-news/rss',name:'Pitchfork',owner:'conde-nast',country:'US'},
 {id:'notjustok',url:'https://notjustok.com/feed/',name:'NotJustOk',owner:'notjustok',country:'NG'},
 {id:'native-mag',url:'https://thenativemag.com/feed/',name:'The NATIVE',owner:'native',country:'NG'},
 // Wider Kenyan and East African intake (owner decision, 3 Dec 2026): gossip, lifestyle, sport and general desks. Appended so feed positions stay stable.
 {id:'nairobi-wire',url:'https://nairobiwire.com/feed',name:'Nairobi Wire',owner:'nairobi-wire',country:'KE',hosts:['nairobiwire.com','www.nairobiwire.com'],mixed:true},
 {id:'tuko-celebrities',url:'https://www.tuko.co.ke/rss/celebrities.rss',name:'Tuko',owner:'tuko',country:'KE',hosts:['www.tuko.co.ke','tuko.co.ke']},
 {id:'tuko-people',url:'https://www.tuko.co.ke/rss/people.rss',name:'Tuko',owner:'tuko',country:'KE',hosts:['www.tuko.co.ke','tuko.co.ke'],mixed:true},
 {id:'capitalfm-lifestyle',url:'https://www.capitalfm.co.ke/lifestyle/feed/',name:'Capital FM',owner:'capital-group',country:'KE',hosts:['www.capitalfm.co.ke','capitalfm.co.ke']},
 {id:'capitalfm-sport',url:'https://www.capitalfm.co.ke/sports/feed/',name:'Capital FM',owner:'capital-group',country:'KE',hosts:['www.capitalfm.co.ke','capitalfm.co.ke'],desk:'sport'},
 {id:'standard-evewoman',url:'https://www.standardmedia.co.ke/rss/evewoman.php',name:'The Standard',owner:'standard-group',country:'KE',hosts:['www.standardmedia.co.ke','standardmedia.co.ke'],mixed:true},
 {id:'kbc-kenya',url:'https://www.kbc.co.ke/feed/',name:'KBC',owner:'kbc',country:'KE',hosts:['www.kbc.co.ke','kbc.co.ke'],mixed:true},
 {id:'ntv-kenya',url:'https://ntvkenya.co.ke/feed/',name:'NTV Kenya',owner:'nation-media',country:'KE',hosts:['ntvkenya.co.ke','www.ntvkenya.co.ke'],mixed:true},
 {id:'kahawa-tungu',url:'https://kahawatungu.com/feed/',name:'Kahawa Tungu',owner:'kahawa-tungu',country:'KE',hosts:['kahawatungu.com','www.kahawatungu.com'],mixed:true},
 {id:'mwakilishi',url:'https://www.mwakilishi.com/rss.xml',name:'Mwakilishi',owner:'mwakilishi',country:'KE',hosts:['www.mwakilishi.com','mwakilishi.com'],mixed:true},
 {id:'nairobi-leo',url:'https://nairobileo.co.ke/feed',name:'Nairobi Leo',owner:'nairobi-leo',country:'KE',hosts:['nairobileo.co.ke','www.nairobileo.co.ke'],mixed:true},
 {id:'hapa-kenya',url:'https://hapakenya.com/feed/',name:'HapaKenya',owner:'hapa-kenya',country:'KE',hosts:['hapakenya.com','www.hapakenya.com'],mixed:true},
 {id:'mbu-ug',url:'https://www.mbu.ug/feed/',name:'MBU',owner:'mbu',country:'UG',hosts:['mbu.ug','www.mbu.ug']},
 {id:'sqoop-ug',url:'https://www.sqoop.co.ug/feed',name:'Sqoop',owner:'nation-media',country:'UG',hosts:['www.sqoop.co.ug','sqoop.co.ug']},
 {id:'thecitizen-tz',url:'https://www.thecitizen.co.tz/tanzania/rss.xml',name:'The Citizen',owner:'nation-media',country:'TZ',hosts:['www.thecitizen.co.tz','thecitizen.co.tz'],mixed:true},
 {id:'pulse-kenya',url:'https://www.pulse.co.ke/sitemap-news.xml',name:'Pulse Kenya',owner:'pulse',country:'KE',hosts:['www.pulse.co.ke','pulse.co.ke'],mixed:true,format:'news-sitemap'},
 {id:'citizen-digital',url:'https://citizen.digital/sitemap-news.xml',name:'Citizen Digital',owner:'royal-media',country:'KE',hosts:['citizen.digital','www.citizen.digital'],mixed:true,format:'news-sitemap'},
];

/** The engine's own exclusion: the reader-feed filter minus death/funeral terms, which the engine publishes only with three independent outlets. */
export const ENGINE_SENSITIVE=new RegExp('(?:'+sensitive.source.replace('death|dies|died|dead|funeral|','')+')|\\b(?:guilty|victims?|sentenc\\w*|jail\\w*|prison\\w*|indecent|sexual\\w*|harass\\w*|scandal\\w*|backlash|sued|sues|abduct\\w*|hospitali[sz]ed|accident)\\b','i');
/** Gambling, betting, lotteries and adult material never enter the engine, in any language we read. */
export const ENGINE_BLOCKED=/(?:tushinde|bingo|\bbet(?:s|ting|tor)?\b(?!\s+(?:awards?|hip\s*hop|experience|network))|betika|sportpesa|odibets|mozzart\w*|betway|1xbet|22bet|bet(?:9ja|365|pawa|lion|king|winner|boro|safe|fair|fred)|sportybet|melbet|parimatch|helabet|paripesa|premierbet|dafabet|chezacash|mcheza|msport\b|stake\.com|bwin\b|ladbrokes|william\s*hill|paddy\s*power|draftkings|fanduel|sportsbook|shabiki|kubeti|gambl\w*|casino\w*|jackpot\w*|lotto|lotter(?:y|ies)|sweepstake\w*|wager\w*|odds|porn\w*|xxx|onlyfans|nude\w*|nudity|sex\s*tape|erotic\w*|escort\w*|adult content|strip\s*club)/i;

export type EngineHeadline=DiscoveredNews&{feedId:string;owner:string;publishedAt:string;desk?:'sport'};
const NEVER=/(?!)/;
type TaggedHeadline=EngineHeadline&{sensitive?:boolean};
/** Rows for the engine. Sensitive titles come back tagged `sensitive` (never as story material) so their subjects can be held. */
export function taggedEngineRows(xml:string,feed:EngineFeed,maxAge:number):TaggedHeadline[]{
 const publisher:Publisher={url:feed.url,name:feed.name,language:feed.language,hosts:feed.hosts,mixed:feed.mixed};
 return rssRows(feed.format==='news-sitemap'?newsSitemapToRss(xml):xml,publisher,feed.country,false,NEVER,maxAge).flatMap(row=>{
  const title=cleanReaderText(row.title);
  const sensitive=ENGINE_SENSITIVE.test(title);
  // Gambling and adult material never enter, sensitive or not.
  if(!row.publishedAt||!clean(title,300)||ENGINE_BLOCKED.test(title)||ENGINE_BLOCKED.test(row.url))return [];
  return [{url:row.url,title:title.slice(0,300),publisher:feed.name,country:feed.country,language:row.language,observedAt:row.observedAt,publishedAt:row.publishedAt,provider:'publisher_feed' as const,feedId:feed.id,owner:feed.owner,...(feed.desk?{desk:feed.desk}:{}),...(sensitive?{sensitive:true}:{})}];
 });
}

/** The 5-minute collector mirror, keyed by engine feed id. */
export async function enginePressArchive():Promise<Record<string,unknown>>{
 return (await feedArchive()).press;
}

/** Feeds read directly per tick (8 of 40: a full sweep about every 75 minutes at `*\/15`). Lower it if CPU gets tight. */
export const ENGINE_DIRECT_FEEDS=8;
/** The collector mirror is an extra source only while it is this fresh. */
export const ENGINE_MIRROR_MAX_AGE=45*60_000;

/**
 * Mirror freshness: the collector's `generatedAt` when present; otherwise the
 * newest headline in it (40 busy feeds always carry something under 45 minutes
 * old when the collector has just run). The bundled offline copy never counts.
 */
function mirrorFresh(archive:SourceArchive,rows:readonly EngineHeadline[],now=Date.now()):boolean{
 if(archive.bundled)return false;
 if(archive.generatedAt!==undefined)return now-archive.generatedAt<=ENGINE_MIRROR_MAX_AGE;
 const newest=Math.max(0,...rows.map(row=>Date.parse(row.publishedAt)).filter(Number.isFinite));
 return newest>0&&now-newest<=ENGINE_MIRROR_MAX_AGE;
}

/**
 * Headlines for the engine, without depending on the GitHub collector:
 *  1. `direct` feeds read straight from their fixed origins (4.5 s, no
 *     redirects), rotating through ENGINE_FEEDS with a cursor in Postgres;
 *  2. every headline read in the last `maxAge` from Postgres (so one sweep's
 *     reports from different outlets still meet);
 *  3. the collector mirror (`feeds.json`), only while it is under 45 minutes old.
 * Without a database the rotation follows `tick` and nothing is remembered.
 * Items older than `maxAge` (36 hours) are ignored. `tainted` receives the
 * titles excluded as sensitive so their subjects can be held too.
 */
export async function readEngineHeadlines(tick:number,direct=4,maxAge=36*hour,tainted?:string[]):Promise<EngineHeadline[]>{
 const count=Math.min(Math.max(0,Math.floor(direct)),ENGINE_FEEDS.length);
 // Loaded lazily: the many readers of this module never pull in the database client.
 const memory=await import('./db').then(db=>db.hasDb()?import('./news-engine/intake'):null).catch(()=>null);
 let start=((tick%ENGINE_FEEDS.length)+ENGINE_FEEDS.length)%ENGINE_FEEDS.length;
 if(memory&&count)start=await memory.nextFeedPosition(count,ENGINE_FEEDS.length).catch(()=>start);
 const live=Array.from({length:count},(_,index)=>ENGINE_FEEDS[(start+index)%ENGINE_FEEDS.length]);
 const [archive,fetched]=await Promise.all([
  feedArchive().catch(():SourceArchive=>({charts:{},press:{},bundled:true})),
  Promise.all(live.map(feed=>readFeed(feed.url,'xml').then(xml=>taggedEngineRows(xml,feed,maxAge)).catch(()=>[] as TaggedHeadline[]))),
 ]);
 const direct_=fetched.flat();
 let remembered:TaggedHeadline[]=[];
 if(memory){
  await memory.rememberHeadlines(direct_).catch(()=>{});
  remembered=await memory.recallHeadlines(maxAge).catch(()=>[]);
 }
 const archived=archive.bundled?[]:ENGINE_FEEDS.flatMap(feed=>typeof archive.press[feed.id]==='string'?taggedEngineRows(archive.press[feed.id] as string,feed,maxAge):[]);
 const mirror_=mirrorFresh(archive,archived)?archived:[];
 const seen=new Set<string>(),out:EngineHeadline[]=[];
 for(const row of [...direct_,...remembered,...mirror_]){
  if(seen.has(row.url)||!fresh(Date.parse(row.publishedAt),maxAge))continue;
  seen.add(row.url);
  // Autonomous newsroom (owner decision, 3 Dec 2026): sensitive titles are story material. The
  // publication policy decides (three newsrooms, a public subject, never a child); nothing is tainted.
  const {sensitive:_ignored,...headline}=row;
  out.push(headline);
 }
 return out;
}
