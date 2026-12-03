import {createHash} from 'node:crypto';
import {deskForNewsLead} from '@/lib/shared/urban-news-intake';
import type {NewsCategory} from '@/lib/shared/urban-news';
import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';
import {editionFor} from './editions';
import {clusterEventKey} from './event-keys';
import {analyseItems} from './facts';
import {entityKey,headlineKinds,jaccard,namedEntities,sameEntity,titleTokens,type HeadlineKind} from './text';

export type NewsCluster={
 /** Short stable token derived from eventKey (sha256, 24 hex). */
 key:string;
 /** C1 event key: `ent|<subject>|<kind>|<48h bucket>`, or `url|<normalized>` without a subject. */
 eventKey?:string;
 items:EngineHeadline[];
 /** Independent newsrooms (feed owner groups), earliest report first. */
 outlets:string[];
 /** Proper names reported by at least two items, most frequent first. */
 entities:string[];
 firstSeen:string;
 lastSeen:string;
 country:string;
 category:NewsCategory;
};

export type ClusterOptions={windowHours?:number};
const HOUR=3600_000;

function rank(country:string){const edition=editionFor(country);return edition==='kenya'?0:edition==='east-africa'?1:2}
function time(item:EngineHeadline){return Date.parse(item.publishedAt||item.observedAt)}

/**
 * Two headlines that share a name describe the same event only when the rest of
 * their wording agrees too: a shared name alone ("Diamond Platnumz wins..." and
 * "Diamond Platnumz releases...") is two stories. The shared names' words are
 * removed before comparing, and headlines that signal different events (a win
 * and a release) never join.
 */
function sameEvent(a:Set<string>,b:Set<string>,namesA:Set<string>,namesB:Set<string>,kindsA:Set<HeadlineKind>,kindsB:Set<HeadlineKind>):boolean{
 const sharedNames:string[]=[];
 for(const key of namesA)for(const other of namesB)if(sameEntity(key,other))sharedNames.push(key,other);
 const shared=new Set(sharedNames.filter((_,index)=>index%2===0)).size;
 if(!shared)return false;
 const agreeing=[...kindsA].some(kind=>kindsB.has(kind));
 if(kindsA.size&&kindsB.size&&!agreeing)return false;
 const nameTokens=new Set(sharedNames.flatMap(name=>[...titleTokens(name)]));
 // The signalled events count as words, so "nominated" and "nomination" agree.
 const rest=(tokens:Set<string>,kinds:Set<HeadlineKind>)=>new Set([...[...tokens].filter(token=>!nameTokens.has(token)),...[...kinds].map(kind=>'event:'+kind)]);
 const residual=jaccard(rest(a,kindsA),rest(b,kindsB));
 // One signalled event against an unknown one needs the most agreement. Two shared names lower the bar.
 const needed=(agreeing?0.2:kindsA.size||kindsB.size?0.3:0.2)-(shared>=2?0.1:0);
 return residual>=needed;
}

/**
 * Group reports from different outlets about the same event. Two headlines join
 * when they fall inside the time window and either read alike (token Jaccard
 * >= 0.5) or share a proper name and agree on the event (see sameEvent).
 * Union-find keeps the result independent of input order.
 */
export function clusterHeadlines(rows:EngineHeadline[],options:ClusterOptions={}):NewsCluster[]{
 const window=(options.windowHours??36)*HOUR;
 const items=rows.filter(row=>Number.isFinite(time(row))).slice(0,1500);
 const tokens=items.map(item=>titleTokens(item.title));
 const entities=items.map(item=>new Set(namedEntities(item.title).map(entityKey).filter(key=>key.length>3)));
 const kinds=items.map(item=>headlineKinds(item.title));
 const parent=items.map((_,index)=>index);
 const find=(i:number):number=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i};
 for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
  if(Math.abs(time(items[i])-time(items[j]))>window||items[i].url===items[j].url)continue;
  const similarity=jaccard(tokens[i],tokens[j]);
  if(similarity>=0.5||sameEvent(tokens[i],tokens[j],entities[i],entities[j],kinds[i],kinds[j])){const a=find(i),b=find(j);if(a!==b)parent[Math.max(a,b)]=Math.min(a,b)}
 }
 const groups=new Map<number,number[]>();
 items.forEach((_,index)=>{const root=find(index);groups.set(root,[...(groups.get(root)??[]),index])});
 const clusters:NewsCluster[]=[];
 for(const members of groups.values()){
  const group=members.map(index=>items[index]).sort((a,b)=>time(a)-time(b)||a.url.localeCompare(b.url));
  const outlets:string[]=[];for(const item of group)if(!outlets.includes(item.owner))outlets.push(item.owner);
  const shared=sharedEntities(members.map(index=>items[index].title),group.length===1);
  const countries=new Map<string,number>();for(const item of group)countries.set(item.country,(countries.get(item.country)??0)+1);
  const country=[...countries.entries()].sort((a,b)=>b[1]-a[1]||rank(a[0])-rank(b[0])||a[0].localeCompare(b[0]))[0][0];
  const desks=new Map<NewsCategory,number>();for(const item of group){const desk=item.desk??deskForNewsLead(item);if(desk)desks.set(desk,(desks.get(desk)??0)+1)}
  const category=[...desks.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]??'celebrity';
  // Stable event identity (C1): subject + agreed kind + 48-hour bucket, not a hash of the first URL.
  // `key` stays a short [\w-] token (breaking proposals and opinion caches require it).
  const eventKey=clusterEventKey(shared[0],analyseItems(group,shared[0],category).kind,group);
  const key=createHash('sha256').update(eventKey).digest('hex').slice(0,24);
  clusters.push({key,eventKey,items:group,outlets,entities:shared,firstSeen:new Date(time(group[0])).toISOString(),lastSeen:new Date(time(group[group.length-1])).toISOString(),country,category});
 }
 return clusters.sort((a,b)=>b.outlets.length-a.outlets.length||Date.parse(b.lastSeen)-Date.parse(a.lastSeen));
}

/**
 * Subjects named in at least two headlines (or the only headline), counted once
 * per headline. Variants of one name ("Edwards", "Huw Edwards") are counted
 * together and shown in the form most headlines use, the fuller form on a tie.
 */
export function sharedEntities(titles:string[],single=false):string[]{
 const groups:{keys:Set<string>;count:number;position:number;variants:Map<string,number>}[]=[];
 for(const title of titles){
  const seen=new Set<object>();
  for(const label of namedEntities(title)){
   const key=entityKey(label);if(key.length<=3)continue;
   let group=groups.find(row=>[...row.keys].some(other=>sameEntity(key,other)));
   if(!group){group={keys:new Set(),count:0,position:0,variants:new Map()};groups.push(group)}
   group.keys.add(key);group.variants.set(label,(group.variants.get(label)??0)+1);
   if(seen.has(group))continue;seen.add(group);
   group.count++;group.position+=Math.max(0,title.indexOf(label))/Math.max(1,title.length);
  }
 }
 const words=(label:string)=>label.split(' ').length;
 return groups.filter(group=>group.count>=2||single)
  .sort((a,b)=>b.count-a.count||a.position/a.count-b.position/b.count)
  .map(group=>[...group.variants.entries()].sort((a,b)=>b[1]-a[1]||words(b[0])-words(a[0])||a[0].localeCompare(b[0]))[0][0]);
}
