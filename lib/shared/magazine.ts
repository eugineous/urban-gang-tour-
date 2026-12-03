// Urban News Magazine: shared contracts and pure helpers (server, client, tests).
// No I/O here. Everything that touches money, storage or the network lives in
// lib/server/magazine/**.

export const MAGAZINE_BYLINE='Eugine Micah and Lucy Ogunde';
export const MAGAZINE_NAME='Urban News Magazine';
export const MAGAZINE_SITE='https://urbangangtour.co.ke';
/** Owner input: the default cover price until the owner sets one in the Control Room. */
export const MAGAZINE_DEFAULT_PRICE_KES=200;
export const MAGAZINE_MIN_PRICE_KES=20;
export const MAGAZINE_MAX_PRICE_KES=100_000;
/** The order line id prefix that marks a digital (non-stock, non-ticket) product. */
export const DIGITAL_LINE_PREFIX='digital:';
export const MAGAZINE_LINE_PREFIX='digital:magazine:';
/** A month needs at least this many of our published stories before an issue is built. */
export const MAGAZINE_MIN_STORIES=3;

export const SLIDE_WIDTH=1080;
export const SLIDE_HEIGHT=1350;
export const SLIDE_MAX_BYTES=400*1024;
export const SLIDE_MIN=6;
export const SLIDE_MAX=10;
/** Workers KV values are capped at 25 MiB; keep headroom. */
export const PDF_MAX_BYTES=24*1024*1024;

export const ISSUE_ID=/^(\d{4})-(0[1-9]|1[0-2])$/;
export const isIssueId=(value:unknown):value is string=>typeof value==='string'&&ISSUE_ID.test(value)&&Number(value.slice(0,4))>=2024&&Number(value.slice(0,4))<=2100;

export type MagazineStatus='building'|'built'|'published'|'unpublished';
export type MagazineEdition='kenya'|'east-africa'|'global';
export const EDITION_LABEL:Record<MagazineEdition,string>={kenya:'Kenya','east-africa':'East Africa',global:'Global'};

/** src is always a site-relative path on urbangangtour.co.ke that we hold rights to. */
export type MagazineImage={src:string;alt:string;credit:string};
export type MagazineStory={slug:string;headline:string;dek:string;body:string[];edition:MagazineEdition;category:string;reads:number;publishedAt:string;image:MagazineImage|null;author:string};
export type MagazineChartRow={market:string;artist:string;track:string;peak:number;daysOn:number};
export type MagazineEvent={slug:string;name:string;date:string|null;dateLabel:string;venue:string;city:string;image:MagazineImage|null};
export type MagazinePromo={title:string;body:string;href:string};
export type MagazineCover={headline:string;standfirst:string;coverLines:string[];storySlug:string|null;image:MagazineImage|null};
export type MagazineSections={
 letter:{title:string;paragraphs:string[];byline:string};
 coverStory:MagazineStory|null;
 features:{intro:string;editions:{edition:MagazineEdition;label:string;stories:MagazineStory[]}[]};
 charts:{intro:string;rows:MagazineChartRow[];stories:MagazineStory[]};
 events:{intro:string;recap:MagazineEvent[];upcoming:MagazineEvent[]};
 promos:MagazinePromo[];
};
export type MagazineSlideRef={n:number;key:string;bytes:number};
export type MagazineInstagram={status:'not_configured'|'pending'|'posting'|'posted'|'failed';mediaId?:string;at?:string;code?:string};
export type MagazineIssue={
 id:string;title:string;monthLabel:string;cover:MagazineCover;sections:MagazineSections;priceKes:number;status:MagazineStatus;
 pdfKey:string|null;pdfBytes:number;slides:MagazineSlideRef[];copySource:'ai'|'template';copyProvider:string|null;
 instagram:MagazineInstagram|null;autoPublish:boolean;titleLocked:boolean;revision:number;createdAt:string;updatedAt:string;publishedAt:string|null;
};
/** What anonymous readers may see. No storage keys, no buyer data, no full features. */
export type MagazinePublicIssue={
 id:string;title:string;monthLabel:string;priceKes:number;publishedAt:string|null;
 cover:{headline:string;standfirst:string;coverLines:string[];image:MagazineImage|null;slide:string|null};
 contents:{title:string;items:string[]}[];pageCount:number;
};

const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
export function monthLabel(issueId:string):string{
 if(!isIssueId(issueId))throw Error('invalid_issue');
 return MONTHS[Number(issueId.slice(5,7))-1]+' '+issueId.slice(0,4);
}
export function defaultIssueTitle(issueId:string):string{return MAGAZINE_NAME+': '+monthLabel(issueId)}

/** Calendar parts of an instant in Africa/Nairobi (UTC+3, no daylight saving). */
export function nairobiParts(now:number):{year:number;month:number;day:number;hour:number}{
 const d=new Date(now+3*3600_000);
 return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate(),hour:d.getUTCHours()};
}
export const isReleaseDay=(now:number)=>nairobiParts(now).day===1;
/** The issue a release on `now` covers: the previous Nairobi calendar month. */
export function previousIssueId(now:number):string{
 const {year,month}=nairobiParts(now);
 const y=month===1?year-1:year,m=month===1?12:month-1;
 return y+'-'+String(m).padStart(2,'0');
}
/** [start,end) of an issue month as UTC instants (Nairobi midnight boundaries). */
export function issueWindow(issueId:string):{start:string;end:string}{
 if(!isIssueId(issueId))throw Error('invalid_issue');
 const y=Number(issueId.slice(0,4)),m=Number(issueId.slice(5,7));
 const start=Date.UTC(y,m-1,1)-3*3600_000,end=Date.UTC(m===12?y+1:y,m===12?0:m,1)-3*3600_000;
 return {start:new Date(start).toISOString(),end:new Date(end).toISOString()};
}

export function validPrice(value:unknown):value is number{
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>=MAGAZINE_MIN_PRICE_KES&&value<=MAGAZINE_MAX_PRICE_KES;
}
export const magazineLineId=(issueId:string)=>MAGAZINE_LINE_PREFIX+issueId;
export function issueFromLineId(id:unknown):string|null{
 if(typeof id!=='string'||!id.startsWith(MAGAZINE_LINE_PREFIX))return null;
 const issue=id.slice(MAGAZINE_LINE_PREFIX.length);return isIssueId(issue)?issue:null;
}
export const formatKes=(n:number)=>'KES '+Math.round(n).toLocaleString('en-US');

/**
 * Width/height of a baseline or progressive JPEG, read from its SOF marker.
 * Returns null for anything that is not a well-formed JPEG header.
 */
export function jpegSize(bytes:Uint8Array):{width:number;height:number}|null{
 if(bytes.length<4||bytes[0]!==0xff||bytes[1]!==0xd8)return null;
 let i=2;
 while(i+9<bytes.length){
  if(bytes[i]!==0xff)return null;
  const marker=bytes[i+1];
  if(marker===0xff){i++;continue}
  if(marker===0xd8||marker>=0xd0&&marker<=0xd7||marker===0x01){i+=2;continue}
  const length=(bytes[i+2]<<8)|bytes[i+3];
  if(length<2)return null;
  if(marker>=0xc0&&marker<=0xcf&&marker!==0xc4&&marker!==0xc8&&marker!==0xcc){
   return {height:(bytes[i+5]<<8)|bytes[i+6],width:(bytes[i+7]<<8)|bytes[i+8]};
  }
  if(marker===0xda)return null;
  i+=2+length;
 }
 return null;
}
/** A carousel slide we will store and post: a 1080x1350 JPEG under 400 KB. */
export function slideProblem(bytes:Uint8Array):'not_jpeg'|'wrong_size'|'too_large'|null{
 if(bytes.byteLength>SLIDE_MAX_BYTES)return 'too_large';
 const size=jpegSize(bytes);
 if(!size)return 'not_jpeg';
 return size.width===SLIDE_WIDTH&&size.height===SLIDE_HEIGHT?null:'wrong_size';
}
export const isPdf=(bytes:Uint8Array)=>bytes.byteLength>8&&bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46&&bytes[4]===0x2d;

/** Public projection of an issue (also used for the landing page contents preview). */
export function publicIssue(issue:MagazineIssue):MagazinePublicIssue{
 const s=issue.sections,contents:{title:string;items:string[]}[]=[];
 contents.push({title:'From the editors',items:[s.letter.title]});
 if(s.coverStory)contents.push({title:'Cover story',items:[s.coverStory.headline]});
 for(const edition of s.features.editions)if(edition.stories.length)contents.push({title:edition.label+' edition',items:edition.stories.slice(0,3).map(story=>story.headline)});
 if(s.charts.rows.length)contents.push({title:'The charts',items:s.charts.rows.slice(0,3).map(row=>row.artist+' - '+row.track)});
 if(s.events.recap.length||s.events.upcoming.length)contents.push({title:'Events',items:[...s.events.recap,...s.events.upcoming].slice(0,3).map(event=>event.name)});
 return {id:issue.id,title:issue.title,monthLabel:issue.monthLabel,priceKes:issue.priceKes,publishedAt:issue.publishedAt,
  cover:{headline:issue.cover.headline,standfirst:issue.cover.standfirst,coverLines:issue.cover.coverLines.slice(0,5),image:issue.cover.image,slide:issue.slides.length?'/api/magazine/'+issue.id+'/slides/1':null},
  contents,pageCount:pageCount(issue)};
}
/** Pages in the rendered PDF (kept in step with lib/server/magazine/layout.ts). */
export function pageCount(issue:Pick<MagazineIssue,'sections'>):number{
 const s=issue.sections;
 return 3+(s.coverStory?1:0)+s.features.editions.filter(e=>e.stories.length).length+(s.charts.rows.length||s.charts.stories.length?1:0)+(s.events.recap.length||s.events.upcoming.length?1:0)+1;
}
