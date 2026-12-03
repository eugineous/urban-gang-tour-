import {campaignAdvertisable,campaignIsLive,campaignIsSponsored,campaignTargets,campaignsAllowedOn,safeCampaignImage,safeCampaignLink,type Campaign} from '@/lib/marketing-campaigns';

/**
 * Ad placement rules for Urban Gang Tour and Urban News (Release 6).
 *
 * Pure and shared: the server decides every slot before paint, and the client
 * renders the same decision, so no slot appears or collapses after load.
 */

/** The first in-article slot follows this many paragraphs. */
export const IN_ARTICLE_FIRST_AFTER=3;
/** Later slots need at least this many words since the previous slot... */
export const IN_ARTICLE_GAP_WORDS=400;
/** ...and at least this many paragraphs since the previous slot. */
export const IN_ARTICLE_GAP_PARAGRAPHS=4;
/** Height of the 'Advertisement' label row each reserved slot carries. */
export const AD_LABEL_HEIGHT=36;

/** Reserved sizes. A reserved slot holds its height before anything loads (CLS-safe). */
export const AD_FORMATS={
  inArticle:{width:300,height:250,minHeight:'calc(250px + 36px)'},
  feed:{width:300,height:250,minHeight:'calc(250px + 36px)'},
  leaderboard:{width:728,height:90,minHeight:'calc(90px + 36px)',desktopOnly:true},
  sidebar:{width:300,height:600,minHeight:'calc(600px + 36px)',desktopOnly:true,stickyTop:144},
  anchor:{width:300,height:50,maxHeight:60,mobileOnly:true,dismissible:true},
} as const;
export type AdFormat=keyof typeof AD_FORMATS;

/** Words in one paragraph of plain text. */
export function countWords(text:string):number{
  const words=String(text||'').trim().match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu);
  return words?words.length:0;
}

/**
 * Plans in-article slots for a story.
 *
 * Input: the word count of each body paragraph, in order.
 * Output: the 0-based index of each paragraph a slot FOLLOWS, ascending.
 * Render a slot straight after body[index]; slot n gets slotIndex n.
 *
 * - The first slot follows paragraph 3 (index 2).
 * - Each later slot needs at least 400 words AND at least 4 paragraphs since
 *   the previous one, so a 1,600-word story carries at most 4 slots.
 * - A slot never follows the last paragraph, and never exceeds one per 400
 *   words of the whole story, so a story under 400 words carries none.
 */
export function planInArticleAds(paragraphWordCounts:number[]):number[]{
  if(!Array.isArray(paragraphWordCounts))return [];
  const counts=paragraphWordCounts.map(value=>typeof value==='number'&&Number.isFinite(value)&&value>0?Math.floor(value):0);
  const last=counts.length-1;
  const first=IN_ARTICLE_FIRST_AFTER-1;
  if(first>=last)return [];
  const total=counts.reduce((sum,value)=>sum+value,0);
  const cap=Math.floor(total/IN_ARTICLE_GAP_WORDS);
  if(cap<1)return [];
  const slots=[first];
  let words=0,paragraphs=0;
  for(let index=first+1;index<last&&slots.length<cap;index++){
    words+=counts[index];paragraphs++;
    if(words>=IN_ARTICLE_GAP_WORDS&&paragraphs>=IN_ARTICLE_GAP_PARAGRAPHS){slots.push(index);words=0;paragraphs=0;}
  }
  return slots;
}

/** A story body entry that ArticleText renders as a subheading. */
const SUBHEADING=/^#{1,6}\s/;

/**
 * Plans in-article slots for a story body as stored (raw paragraphs).
 * Subheadings are left out of the plan: they count neither as a paragraph nor
 * as words, and a slot never sits straight after one (cutting it off from its
 * section). Returns body indices; render slot n straight after body[index].
 */
export function planStoryAds(paragraphs:readonly unknown[]):number[]{
  if(!Array.isArray(paragraphs))return [];
  const text=paragraphs.flatMap((paragraph,index)=>{const value=String(paragraph??'').trim();return SUBHEADING.test(value)?[]:[{index,value}]});
  return planInArticleAds(text.map(entry=>countWords(entry.value))).map(slot=>text[slot].index).filter(index=>index<paragraphs.length-1);
}

/** Private journeys that never carry an ad slot, a sponsor tile or the ad loader. */
const AD_FREE_ROUTES=/^\/(?:checkout|pay|tickets|my-tickets|organizer|admin)(?:\/|$)/;

/** Route guard for every ad slot: the explicit ad-free list plus the campaign exclusions. */
export function adsAllowedOn(path:string|null|undefined):path is string{
  return typeof path==='string'&&path.startsWith('/')&&!path.startsWith('//')&&!AD_FREE_ROUTES.test(path)&&campaignsAllowedOn(path);
}

/**
 * What a slot shows when it is not an AdSense unit.
 * 'house' is a real Urban Gang Tour promotion; 'sponsored' is a real campaign
 * an administrator published in Marketing campaigns. Nothing else is allowed.
 */
export type AdFill={
  kind:'house'|'sponsored';
  id:string;
  headline:string;
  description:string;
  href:string;
  ctaLabel:string;
  image:string;
};
/** Server-loaded fills for a page: live campaigns and upcoming Urban Gang Tour events. */
export type AdInventory={sponsored:AdFill[];events:AdFill[]};
export const EMPTY_AD_INVENTORY:AdInventory={sponsored:[],events:[]};

export const AD_FILL_LABELS={house:'From Urban Gang Tour',sponsored:'Sponsored'} as const;

/**
 * Real first-party promotions. Each points at a page that exists on this site
 * and says only what that page offers: no prices, numbers or third parties.
 */
export const HOUSE_PROMOTIONS:readonly AdFill[]=[
  {kind:'house',id:'house-events',headline:'See what’s on with Urban Gang Tour',description:'Tour stops, ticketed shows and partner events in one place.',href:'/events',ctaLabel:'Browse events',image:''},
  {kind:'house',id:'house-newsletter',headline:'Urban Gang Tour in your inbox',description:'Hear about Urban Gang Tour dates and selected entertainment events. Unsubscribe at any time.',href:'/#home-subscribe',ctaLabel:'Join the newsletter',image:''},
  {kind:'house',id:'house-app',headline:'Get the Urban Gang Tour app',description:'Keep the shop, your order progress and your tickets within reach.',href:'/app',ctaLabel:'Get the app',image:''},
  {kind:'house',id:'house-shop',headline:'Official Urban Gang Tour merch',description:'Shop the official Urban Gang Tour collection.',href:'/shop',ctaLabel:'Visit the shop',image:''},
];

type CampaignLike=Pick<Campaign,'id'|'headline'|'description'|'image'|'href'|'ctaLabel'|'targets'|'status'|'startsAt'|'endsAt'|'sponsored'>&{priority?:number};

/**
 * A live, targeted, advertisable campaign as a fill, or null. Only a campaign
 * an administrator marked as paid (sponsored: true) is a 'Sponsored' fill; the
 * team's own campaigns are house fills labelled 'From Urban Gang Tour'.
 */
export function campaignAdFill(campaign:CampaignLike,path:string,now=Date.now()):AdFill|null{
  if(!campaign||typeof campaign.id!=='string'||typeof campaign.headline!=='string'||!campaign.headline.trim())return null;
  if(!adsAllowedOn(path)||!Array.isArray(campaign.targets)||!campaignTargets(campaign,path)||!campaignIsLive(campaign,now))return null;
  if(!safeCampaignLink(campaign.href)||!safeCampaignImage(campaign.image)||!campaignAdvertisable(campaign))return null;
  return {kind:campaignIsSponsored(campaign)?'sponsored':'house',id:campaign.id,headline:campaign.headline.trim(),description:String(campaign.description||'').trim(),href:campaign.href,ctaLabel:String(campaign.ctaLabel||'').trim()||'Find out more',image:campaign.image};
}

/** Path part of a site link ('/events?x#y' becomes '/events'). */
function linkPath(href:string){return href.split(/[?#]/)[0]||'/';}

/**
 * Every fill a page may show, in priority order: sponsored campaigns, then
 * upcoming events, then house promotions. A fill never promotes the page the
 * reader is on, and each fill appears once per page.
 */
export function adFillQueue(inventory:AdInventory|null|undefined,path:string):AdFill[]{
  const source=inventory||EMPTY_AD_INVENTORY;
  const seen=new Set<string>(),queue:AdFill[]=[];
  for(const fill of [...(source.sponsored||[]),...(source.events||[]),...HOUSE_PROMOTIONS]){
    if(!fill||seen.has(fill.id)||!safeCampaignLink(fill.href))continue;
    if(linkPath(fill.href)===path)continue;
    seen.add(fill.id);queue.push(fill);
  }
  return queue;
}

/** The fill for slot n on a page, or null when nothing real is left (the slot collapses). */
export function pickAdFill(slotIndex:number,inventory:AdInventory|null|undefined,path:string|null|undefined):AdFill|null{
  if(!adsAllowedOn(path)||!Number.isSafeInteger(slotIndex)||slotIndex<0)return null;
  return adFillQueue(inventory,path)[slotIndex]??null;
}

/** The first sponsored campaign for a sponsor tile, or null (no tile is rendered). */
export function pickSponsorTile(inventory:AdInventory|null|undefined,path:string|null|undefined):AdFill|null{
  if(!adsAllowedOn(path))return null;
  return (inventory?.sponsored||[]).find(fill=>fill&&fill.kind==='sponsored'&&safeCampaignLink(fill.href)&&linkPath(fill.href)!==path)??null;
}
