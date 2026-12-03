/** Text helpers for the news engine: reader-safe cleaning, tokens and named entities. */

const NAMED_ENTITIES:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…',eacute:'é',egrave:'è',aacute:'á',oacute:'ó',uuml:'ü',ouml:'ö',auml:'ä',ccedil:'ç',ntilde:'ñ'};

/** Decode HTML entities repeatedly so double-escaped feed text (&amp;#39;) cannot survive. */
export function decodeEntities(value:string):string{
 let text=value;
 for(let pass=0;pass<3;pass++){
  const next=text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,(original,key:string)=>{
   if(key[0]==='#'){const cp=key[1]==='x'||key[1]==='X'?parseInt(key.slice(2),16):Number(key.slice(1));return cp>0&&cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):''}
   return NAMED_ENTITIES[key.toLowerCase()]??original;
  });
  if(next===text)break;
  text=next;
 }
 return text;
}

/**
 * Reader-safe plain text. Raw formatting marks (**, __, `code`, # headings,
 * [links](url), HTML tags and entities) never reach readers.
 */
export function cleanReaderText(value:unknown):string{
 if(typeof value!=='string')return '';
 let text=decodeEntities(value);
 text=text.replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<\/?[a-z][^<>]*>/gi,' ').replace(/<[^<>]*>/g,' ');
 text=decodeEntities(text);
 text=text.replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\[([^\]]+)\]\((?:[^)]*)\)/g,'$1');
 text=text.replace(/(\*\*|__)(.*?)\1/g,'$2').replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g,'$1$2');
 text=text.replace(/\*\*|__|`+/g,'').replace(/^\s{0,3}(?:#{1,6}|>|[-*+]\s)\s*/gm,'');
 text=text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]/g,'');
 text=text.replace(/(^|\s)[*_~]+(?=\s|$)/g,'$1');
 return text.replace(/\s+/g,' ').trim();
}

/** True when text still carries a formatting artefact a reader should never see. */
export function hasFormattingResidue(value:string):boolean{
 return /\*\*|__|&(?:#\d+|#x[0-9a-f]+|[a-z]{2,8});|<\/?[a-z][^>]*>|\]\(|^#{1,6}\s/im.test(value);
}

const STOP=new Set(('a an and are as at be been but by for from has have he her his i in into is it its of on or our over she so that the their them they this to up was we were what when who will with after before new says said say just more than out about how why your you not off amid via vs vs. latest live watch video photos see here now first back over under year years day days week today tonight '
 +'ya na wa kwa ni la za katika the').split(/\s+/));

export function normalizeTitle(value:string):string{
 return cleanReaderText(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

/** Very light stemming so "wins"/"won"/"winning" and "albums"/"album" meet. */
function stem(word:string):string{
 const irregular:Record<string,string>={won:'win',wins:'win',winning:'win',dies:'die',died:'die',released:'release',releases:'release',releasing:'release',announces:'announce',announced:'announce',announcing:'announce',cancelled:'cancel',canceled:'cancel',cancels:'cancel',drops:'drop',dropped:'drop',unveils:'unveil',unveiled:'unveil'};
 if(irregular[word])return irregular[word];
 if(word.length>5&&word.endsWith('ing'))return word.slice(0,-3);
 if(word.length>5&&word.endsWith('ed'))return word.slice(0,-2);
 if(word.length>4&&word.endsWith('es'))return word.slice(0,-2);
 if(word.length>3&&word.endsWith('s')&&!word.endsWith('ss'))return word.slice(0,-1);
 return word;
}

export function titleTokens(value:string):Set<string>{
 return new Set(normalizeTitle(value).split(' ').filter(word=>word.length>1&&!STOP.has(word)).map(stem));
}

export function jaccard(a:Set<string>,b:Set<string>):number{
 if(!a.size||!b.size)return 0;
 let shared=0;for(const word of a)if(b.has(word))shared++;
 return shared/(a.size+b.size-shared);
}

const ENTITY_STOP=new Set(['The','A','An','How','Why','What','When','Who','Watch','Video','Photos','Breaking','Exclusive','Review','Live','New','Kenya','Kenyan','Kenyans','Uganda','Ugandan','Tanzania','Tanzanian','Rwanda','Nigeria','Nigerian','Africa','African','East','West','South','North','Global','World','UK','US','USA','BBC','Netflix','I','He','She','They','We','It','His','Her','Their','My','Our','After','Before','Amid','As','In','On','At','For','From','To','Of','And','But','Inside','Meet','Top','Best','Here','This','That','These','Those','Musician','Musicians','Singer','Rapper','Actor','Actress','Artist','Artiste','Comedian','Producer','Director','Ugandan','Tanzanian','Rwandan','Somali','Ethiopian','Burundian','American','British','Ghanaian','Mr','Mrs','Ms','Dr','Sir','January','February','March','April','May','June','July','August','September','October','November','December','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']);

/**
 * Proper-name phrases from a headline: runs of capitalised words, ignoring
 * sentence-start function words. Single generic words (countries, weekdays)
 * are dropped so they cannot glue unrelated stories together.
 */
export function namedEntities(value:string):string[]{
 const text=cleanReaderText(value).replace(/[’']s\b/g,'').replace(/[“”"‘’']/g,' ').replace(/[:|–—\-,.!?;()]/g,' , ');
 const words=text.split(/\s+/).filter(Boolean);
 const found:string[]=[];let run:string[]=[];
 const flush=()=>{while(run.length&&(ENTITY_STOP.has(run[0])||/^\p{N}+$/u.test(run[0])))run.shift();while(run.length&&ENTITY_STOP.has(run[run.length-1]))run.pop();if(run.length&&(run.length>1||run[0].length>3))found.push(run.join(' '));run=[]};
 for(const word of words){
  if(word===','){flush();continue}
  // A capitalised common word ("Watch", "Legend", "Dies") ends a name in Title Case headlines.
  if(COMMON.has(word.toLowerCase())){flush();continue}
  if(/^(?:\p{Lu}[\p{L}\p{N}&.]*|\p{N}+\p{L}+)$/u.test(word)&&!/^[A-Z]{2,}$/.test(word)||/^[A-Z]{3,}$/.test(word)&&!ENTITY_STOP.has(word)||run.length>0&&/^\p{N}{1,3}$/u.test(word))run.push(word);
  else flush();
 }
 flush();
 return [...new Set(found)];
}
/** Everyday words that are capitalised in Title Case headlines but are not names. */
const COMMON=new Set(('backs back supports support sponsors sponsor names leads beats signs joins hails slams blasts reacts responds speaks opens opened a about after again against ahead album albums all also amid an and announces anniversary apologises are as at award awards back be becomes before behind best breaks bring brings but by can celebrates celebration chart christmas city club comeback concert confirms could country crowd cup dance date day days dead death debut details dies director documentary does down drops early emerges emotional end ends era event every exclusive fails family fans father festival film final first for free friday from full gets gives goes guide has have he heads her here hit his history home honours host hosts how icon if in inside interview into is it its join joins just last latest launch launches league legend life like line list live looks major makes meet mother mourns movie music must my named new news next night no not now of off on one online open or our out over party passes pays people photos plans play plays record release released releases reveals review role says season see series set sets share shares she show shows single song songs stream streaming sudden takes talks than that the their them then these they this three thursday time to today tonight top tour tribute tributes tuesday two up us video was watch way we wednesday week weekend what when where who why will win wins with world year years you your').split(' '));

export const entityKey=(entity:string)=>normalizeTitle(entity);

/** Longest run of consecutive words shared by two texts (copy detection). */
export function longestSharedRun(a:string,b:string):number{
 const x=normalizeTitle(a).split(' ').filter(Boolean),y=normalizeTitle(b).split(' ').filter(Boolean);
 let best=0;const previous=new Array(y.length+1).fill(0);
 for(let i=1;i<=x.length;i++){let diagonal=0;for(let j=1;j<=y.length;j++){const above=previous[j];previous[j]=x[i-1]===y[j-1]?diagonal+1:0;if(previous[j]>best)best=previous[j];diagonal=above}}
 return best;
}

/** Two entity keys name the same subject when equal or when one is a whole-word part of the other. */
export function sameEntity(a:string,b:string):boolean{
 if(a===b)return true;
 const [short,long]=a.length<b.length?[a,b]:[b,a];
 return (short.includes(' ')||short.length>=6)&&(' '+long+' ').includes(' '+short+' ');
}

/**
 * Event vocabulary shared by clustering and fact briefs. Each pattern is a
 * per-headline signal; a cluster's kind needs two independent outlets to agree.
 * 'death' here is the broad bereavement vocabulary (mourning, tributes, funerals),
 * which is never enough on its own to say that a person has died.
 */
export type HeadlineKind='death'|'win'|'nomination'|'cancel'|'release'|'announce'|'live'|'screen'|'sport';
const MUSIC_WORK=/(?:single|album|song|ep|video|track|mixtape|visuals|project|collabo\w*|remix)/.source;
export const EVENT_PATTERNS:readonly [HeadlineKind,RegExp][]=[
 ['death',/\b(?:dies|died|death|dead|passes away|passed away|mourn\w*|tributes?|funeral|laid to rest|burial|buried|rip|r\.i\.p|condolences|demise|late (?:mum|mom|mother|father|dad|wife|husband|son|daughter|brother|sister|grandmother|grandfather|grandma|grandpa|friend|manager|colleague))\b/i],
 ['win',/\b(?:(?:wins?|won|winners?|crowned)\b(?!\s+(?:over|hearts?|fans|praise|the internet|admiration|support|sympathy|custody|case|battle|lawsuit|appeal|bid|contract|deal)\b)|(?:scoops?|scooped|bags?|bagged|clinch(?:es|ed)?|takes? home)\b(?=[^.:;!?]{0,30}\b(?:awards?|title|trophy|prize|gong|plaque|medal|crown|honou?rs?|category|accolade)\b))/i],
 ['nomination',/\bnomin(?:at\w*|ees?)\b/i],
 ['cancel',/\b(?:cancel\w*|postpon\w*|call(?:s|ed)? off|scrapp\w*)\b/i],
 ['release',new RegExp(/\b(?:out now|new (?:single|album|song|ep|music video|video|track|mixtape|visuals|music)|debut (?:single|album|ep)|music video|wimbo mpya)\b|\b(?:releas\w*|drops?|dropped|dropping|unveil\w*|premier\w*|shares?)\b(?!\s+(?:out|from)\b)[^.:;!?]{0,40}?\b/.source+MUSIC_WORK+/\b/.source,'i')],
 ['announce',/\b(?:announc\w*|unveil\w*|reveal\w*|confirm\w*|launch\w*|signs?|signed)\b/i],
 ['live',/\b(?:tour\w*|concerts?|festivals?|performs?|performance|headlin\w*|show|gig|lineup|line-up|stage)\b/i],
 ['screen',/\b(?:film|movie|series|season|netflix|showmax|cast|casting|actor|actress|director|episode|box office|trailer)\b/i],
 ['sport',/\b(?:beat|beats|defeat\w*|draw|final|champion\w*|marathon|league|cup|match|coach|sack\w*|squad|medal)\b/i],
];
/** Speculation never counts as an outcome ("set to win", "could win", "who will win?"). */
const SPECULATIVE=/\b(?:to|could|will|would|may|might|can|cannot|can't|not|never|fails? to|bid to|hopes? to|eyes?|eyeing|chasing)\s+$/i;
/** Future or teased work is not yet out ("set to drop", "new album in March", "dropping Friday?"). */
export const FUTURE=/\b(?:set to|to (?:release|drop|unveil|premiere|share|cancel|postpone)|will|plans? to|upcoming|coming soon|teases?|teased|teasing|next (?:week|month|year)|this (?:friday|saturday|sunday|weekend|month)|in (?:january|february|march|april|may|june|july|august|september|october|november|december)|dropping (?:on )?\w+day|pre-?save|countdown|could|may be|might)\b|\?\s*$/i;
const NOMINATION_NEGATIVE=/\b(?:snub\w*|miss(?:es|ed)? out|left out|overlooked|denied|without)\b/i;

/** The kinds a single headline signals, for clustering (no subject needed). */
export function headlineKinds(title:string):Set<HeadlineKind>{
 const text=cleanReaderText(title);
 const kinds=new Set<HeadlineKind>();
 for(const [kind,pattern] of EVENT_PATTERNS){
  if(kind==='win'&&(/\bnomin(?:at\w*|ees?)\b/i.test(text)||!outcomeVerb(text,pattern)))continue;
  if((kind==='release'||kind==='cancel')&&FUTURE.test(text))continue;
  if(pattern.test(text))kinds.add(kind);
 }
 return kinds;
}
function outcomeVerb(text:string,pattern:RegExp):boolean{
 if(/\?\s*$/.test(text))return false;
 const global=new RegExp(pattern.source,'gi');
 for(const match of text.matchAll(global))if(!SPECULATIVE.test(text.slice(Math.max(0,match.index-20),match.index)))return true;
 return false;
}

const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
/** Where a headline names the subject (or a recognised variant of it), in reader-clean text. */
export function subjectSpan(title:string,subject:string):{text:string;start:number;end:number}|null{
 const text=cleanReaderText(title),wanted=entityKey(subject);
 const labels=[subject,...namedEntities(text).filter(label=>sameEntity(entityKey(label),wanted))];
 let best:{start:number;end:number}|null=null;
 for(const label of labels){
  const match=new RegExp('(?:^|[^\\p{L}\\p{N}])('+escape(label)+')(?![\\p{L}\\p{N}])','iu').exec(text);
  if(!match)continue;
  const start=match.index+match[0].length-match[1].length;
  if(!best||start<best.start)best={start,end:start+match[1].length};
 }
 return best?{text,...best}:null;
}

/** Text right after a death verb that makes it figurative, fictional or a role ("dies laughing", "dies in Netflix finale"). */
const NOT_A_REAL_DEATH=/^\s*(?:laughing|inside|of (?:embarrassment|shame|laughter|boredom)|on (?:screen|stage|set|camera)|in (?:the |a |new |latest )?(?:[\p{L}\p{N}'’-]+\s+){0,3}(?:film|movie|series|show|episode|finale|season|drama|trailer|scene|soap|telenovela|sitcom|role|video)|as (?:a |the )?\p{L}+|again)(?![\p{L}\p{N}])/iu;
const SUBJECT_DIES=/^(?:\s*,[^,]{1,60},|\s*\(\d{1,3}\))?\s+(?:has\s+|is\s+|reportedly\s+|has\s+reportedly\s+)?(?:dies|died|passes away|passed away|dead)\b/i;
/** True only when the death verb applies to the subject itself: "<subject>[, 47,] dies". */
export function subjectDies(title:string,subject:string):boolean{
 const span=subjectSpan(title,subject);
 if(!span)return false;
 // A question, a quoted claim or a teaser is never a confirmed death.
 if(/\?|["“”]/.test(span.text))return false;
 const rest=span.text.slice(span.end),match=SUBJECT_DIES.exec(rest);
 if(!match)return false;
 return !NOT_A_REAL_DEATH.test(rest.slice(match[0].length));
}
/** Headlines that make any death report unsafe to publish automatically. */
export const DEATH_BLOCKERS=/\b(?:mum|mom|mother|father|dad|wife|husband|son|daughter|grandmother|grandfather|grandma|grandpa|granny|grandson|granddaughter|brother|sister|sibling|child|children|kid|baby|uncle|aunt|cousin|niece|nephew|parent|parents|fianc[eé]e?|girlfriend|boyfriend|fan|fans|friend|bodyguard|dancer|hoax|fake|rumou?rs?|alive|false|debunk\w*|denies|denied|not dead|viral|truth|claims?|claimed|speculat\w*|reportedly|allegedly|episode|finale|season|character|scene|series|film|movie|netflix|showmax|laughing|role)\b|\?|[’']s\b[^.:;]{0,40}\b(?:dies|died|death|dead|passes away|passed away|funeral|burial|laid to rest)\b/i;

const WIN_LOSS=/\b(?:loses?|lost|losing|loss|misses? out|missed out|beaten|snubb?\w*|runner-?up|second place|falls? short|edged out|pipped)\b|\bas\s+\p{Lu}[\p{L}'’.-]+(?:\s+\p{Lu}[\p{L}'’.-]+){0,3}\s+(?:wins?|won|scoops?|bags?|takes? home|clinch\w*)\b/u;
const SUBJECT_WINS=/^(?:\s*,[^,]{1,60},|\s*\(\d{1,3}\))?\s+(?:has\s+|have\s+|reportedly\s+|has\s+reportedly\s+|finally\s+)?(?:wins?|won|crowned|(?:scoops?|scooped|bags?|bagged|clinch(?:es|ed)?|takes? home|took home)\b[^.:;!?]{0,30}\b(?:awards?|title|trophy|prize|gong|plaque|medal|crown|honou?rs?|category|accolade))\b/i;
/** An outcome verb ("wins", "nominated") that follows the subject in the same headline. */
export function subjectOutcome(title:string,subject:string,kind:'win'|'nomination'):boolean{
 const span=subjectSpan(title,subject);
 if(!span)return false;
 const after=span.text.slice(span.end,span.end+80);
 if(kind==='nomination'){
  if(NOMINATION_NEGATIVE.test(span.text))return false;
  return /\bnomin(?:at\w*|ees?)\b/i.test(after);
 }
 if(/\bnomin(?:at\w*|ees?)\b/i.test(span.text))return false;
 // Someone else's win in the same headline ("X loses as Y wins", "Y beats X") is never X's win.
 if(WIN_LOSS.test(span.text))return false;
 // The win verb must belong to the subject: "<subject>[, appositive,] (has|reportedly) wins/won …".
 if(!SUBJECT_WINS.test(after))return false;
 const pattern=EVENT_PATTERNS.find(row=>row[0]==='win')![1];
 return outcomeVerb(after,pattern)&&!/\?\s*$/.test(span.text);
}
