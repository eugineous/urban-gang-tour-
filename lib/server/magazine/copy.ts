// Magazine copy: the editors' letter, cover lines and section intros.
// Written fresh in the house voice from OUR OWN published stories only (rights
// 'owned'); no other publisher's text is ever sent or printed. The AI path
// reuses the Urban News provider chain (lib/server/urban-news-providers.ts
// draftFromEvidence + lib/server/news-engine/failover.ts runProviderChain), its
// keys, daily caps and attempts ledger. With no key, or when every provider
// fails, the template copy below still produces a complete issue.
import type {NewsEvidence,UrbanNewsDraft} from '@/lib/shared/urban-news';
import {MAGAZINE_BYLINE,MAGAZINE_SITE,monthLabel,type MagazineChartRow,type MagazineEvent,type MagazineStory} from '@/lib/shared/magazine';

export type CopyInput={issueId:string;cover:MagazineStory|null;top:MagazineStory[];chartRows:MagazineChartRow[];chartStories:MagazineStory[];recap:MagazineEvent[];upcoming:MagazineEvent[];storyCount:number};
export type IssueCopy={headline:string;standfirst:string;coverLines:string[];letterTitle:string;letter:string[];intros:{features:string;charts:string;events:string};source:'ai'|'template';provider:string|null};
/** One structured writing call through the provider chain. Null means "no provider could answer". */
export type CopyWriter=(input:UrbanNewsDraft,voice:string)=>Promise<{draft:UrbanNewsDraft;provider:string}|null>;

const clean=(value:string,max:number)=>value.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max).trim();
function clip(value:string,max:number){const text=clean(value,400);if(text.length<=max)return text;const cut=text.slice(0,max-1);return cut.slice(0,Math.max(cut.lastIndexOf(' '),Math.floor(max*.6))).replace(/[,;:\s-]+$/,'')+'…'}

export function templateCopy(input:CopyInput):IssueCopy{
 const month=monthLabel(input.issueId),name=month.split(' ')[0];
 const lead=input.cover??input.top[0]??null;
 const others=input.top.filter(story=>story.slug!==lead?.slug).slice(0,4);
 const letter=[
  `${name} did not whisper. Across ${input.storyCount} stories, the Urban News desk followed the songs, screens, stages and personalities that had Nairobi and the wider region talking, and this issue gathers the ones you came back to most.`,
  lead?`Our cover belongs to “${clean(lead.headline,160)}”, the story that pulled the biggest crowd on the site this month. Inside you will find it in full, followed by the month's standout reporting from our Kenya, East Africa and Global editions.`:`Inside you will find the month's standout reporting from our Kenya, East Africa and Global editions.`,
  input.chartRows.length?`We also look back at the charts: who peaked, who stayed, and which songs refused to leave your playlists.`:`We also look back at the moments that shaped the month on and off the stage.`,
  input.upcoming.length?`Then turn to the events pages for where the city went, and where we are headed next. ${input.upcoming[0].name} is already on the calendar, and we would love to see you there.`:`Then turn to the events pages for where the city went this month.`,
  `Thank you for reading, sharing and arguing with us. Keep the tips coming. See you next month.`,
 ];
 return {
  headline:lead?clip(lead.headline,90):`The ${name} issue`,
  standfirst:`The month in Kenyan, East African and global entertainment, from the Urban News desk.`,
  coverLines:others.map(story=>clip(story.headline,60)),
  letterTitle:`From the editors: ${month}`,letter,
  intros:{
   features:`The stories you read most in ${name}, edition by edition.`,
   charts:input.chartRows.length?`Who owned the charts in ${name}: peaks, staying power and the songs on repeat.`:`The music stories that moved our readers in ${name}.`,
   events:`Where the city went in ${name}, and where we go next.`,
  },
  source:'template',provider:null,
 };
}

const VOICE='Urban News Magazine house voice: warm, confident, playful and professional, like a Nairobi entertainment magazine talking to its readers. Plain English, short sentences, no clickbait, no insults, no speculation beyond the supplied stories.';

function evidenceFor(stories:MagazineStory[]):NewsEvidence[]{
 const out:NewsEvidence[]=[];
 for(const story of stories){
  const excerpt=clean([story.headline+'.',story.dek,...story.body.slice(0,2)].filter(Boolean).join(' '),1400);
  if(excerpt.length<40)continue;
  out.push({id:'story-'+(out.length+1),url:MAGAZINE_SITE+'/news/'+story.slug,publisher:'Urban News',title:clean(story.headline,300),observedAt:story.publishedAt,publishedAt:story.publishedAt,excerpt,rights:'owned',role:'primary',independenceKey:'urbangangtour.co.ke',checked:true});
  if(out.length===12)break;
 }
 return out;
}
function eventEvidence(events:MagazineEvent[]):NewsEvidence[]{
 return events.slice(0,8).map((event,index)=>({id:'event-'+(index+1),url:MAGAZINE_SITE+'/events/'+(event.slug||''),publisher:'Urban Gang Tour',title:clean(event.name,300),observedAt:new Date().toISOString(),publishedAt:null,
  excerpt:clean(`${event.name} at ${event.venue||'a venue to be announced'}${event.city?', '+event.city:''} on ${event.dateLabel||event.date||'a date to be announced'}.`,600),rights:'owned' as const,role:'primary' as const,independenceKey:'urbangangtour.co.ke',checked:true}))
  .filter(item=>item.excerpt.length>=20&&item.url.length>MAGAZINE_SITE.length+8);
}
function brief(topic:string,evidence:NewsEvidence[]):UrbanNewsDraft{
 return {headline:topic,dek:'',body:[],category:'culture',country:'KE',verification:'confirmed',subjectKind:'organization',risk:'routine',evidence,claims:[],image:'',imageAlt:'',imageRights:'none',author:'Eugine Micah',disclosure:''};
}
const paragraphs=(draft:UrbanNewsDraft,max:number,each:number)=>draft.body.map(p=>clean(p,each)).filter(p=>p.length>=20).slice(0,max);

/**
 * AI copy with per-part fallback: each call that fails keeps that part's
 * template text, so one bad provider answer never blocks the issue.
 */
export async function writeIssueCopy(input:CopyInput,writer:CopyWriter|null):Promise<IssueCopy>{
 const copy=templateCopy(input);
 if(!writer)return copy;
 const month=monthLabel(input.issueId);
 const stories=[...(input.cover?[input.cover]:[]),...input.top.filter(s=>s.slug!==input.cover?.slug)];
 const evidence=evidenceFor(stories);
 if(evidence.length<2)return copy;
 const used={provider:null as string|null};
 const attempt=async(topic:string,items:NewsEvidence[],voice:string)=>{
  try{const result=await writer(brief(topic,items),voice);if(result)used.provider=result.provider;return result?.draft??null}
  catch{return null}
 };
 const letter=await attempt(`Editors' letter for the ${month} issue of Urban News Magazine: the month in Urban News, written as a warm monthly letter to readers from the editors, Eugine Micah and Lucy Ogunde`,evidence,VOICE+' Write the body as 3 to 5 paragraphs of a letter in the first person plural. The headline is the issue cover line. The dek is a one-sentence cover standfirst.');
 if(letter){
  const body=paragraphs(letter,5,900);
  if(body.length>=2)copy.letter=body;
  const headline=clean(letter.headline,120);if(headline.length>=8&&headline.length<=90)copy.headline=headline;
  const dek=clean(letter.dek,240);if(dek.length>=20)copy.standfirst=dek;
 }
 const lines=await attempt(`Cover lines for the ${month} issue of Urban News Magazine`,evidence.slice(0,8),VOICE+' Each body paragraph is one punchy magazine cover line of at most 60 characters about one supplied story.');
 if(lines){const picked=lines.body.map(line=>clean(line,80)).filter(line=>line.length>=6&&line.length<=64).slice(0,4);if(picked.length>=3)copy.coverLines=picked}
 const intro=async(topic:string,items:NewsEvidence[]):Promise<string|null>=>{
  if(items.length<1)return null;
  const draft=await attempt(topic,items,VOICE+' The dek is a single inviting sentence introducing this magazine section.');
  const text=draft?clean(draft.dek||draft.body[0]||'',260):'';
  return text.length>=20?text:null;
 };
 const features=await intro(`Section introduction: the most-read Urban News stories of ${month}`,evidence.slice(0,8));if(features)copy.intros.features=features;
 const chartEvidence=evidenceFor(input.chartStories);
 const charts=chartEvidence.length?await intro(`Section introduction: the ${month} charts recap`,chartEvidence):null;if(charts)copy.intros.charts=charts;
 const events=await intro(`Section introduction: ${month} events recap and what is coming next`,eventEvidence([...input.recap,...input.upcoming]));if(events)copy.intros.events=events;
 if(used.provider){copy.source='ai';copy.provider=used.provider}
 return copy;
}
export const MAGAZINE_COPY_BYLINE=MAGAZINE_BYLINE;
