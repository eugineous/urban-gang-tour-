import exclusions from '@/data/urban-news-exclusions.json';
import {editionFor,type NewsEditionId} from './news-preferences';

/**
 * Owner rule: no gambling, betting or adult material anywhere; Tushinde Bingo never appears.
 * Only brand names and unambiguous terms belong here: this runs on every published body, and a
 * match hides the story (its URL 404s). "Shabiki" is the Swahili word for "fan" and "lottery"
 * covers the US green card (DV) lottery, so only the betting brand forms of those are listed.
 */
const ALWAYS_EXCLUDED=['tushinde','tushinde bingo','bingo','odibets','mozzart','mozzartbet','1xbet','betway','betlion','bet9ja','bet365','betpawa','betking','sportybet','melbet','parimatch','helabet','paripesa','premierbet','dafabet','chezacash','mcheza','msport','sportsbook','draftkings','fanduel','shabiki.com','shabiki bet','shabiki jackpot','lotto','xxx','sex tape'];
const escapedTerms=[...exclusions.terms,...ALWAYS_EXCLUDED].map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
const blocked=new RegExp('(?:^|[^\\p{L}\\p{N}])(?:'+escapedTerms+')(?=$|[^\\p{L}\\p{N}])','iu');
/**
 * Site brand art that is never a story's image (the portrait event poster,
 * placeholders, the retired chart illustration). The single definition: the
 * read/publish path (realNewsImage) and the page/SEO path (app/_lib/seo.ts
 * storyOwnImage) must agree on which images are real.
 */
export const PLACEHOLDER_IMAGE=/(?:^|[/.-])(?:placeholder|chart-edition|brand-tile|poster|default|fallback|og-default|pwa-512|news-card-default)(?:[/_.-]|$)/i;
const placeholder=PLACEHOLDER_IMAGE;

/** True for the site's brand art and placeholders, which never stand for a story's image. */
export function isPlaceholderImage(path:string){
  return PLACEHOLDER_IMAGE.test(path);
}

export function blockedNewsMaterial(...text:(string|undefined)[]){
  return text.some(value=>typeof value==='string'&&blocked.test(value.normalize('NFKC').replace(/\s+/gu,' ')));
}

export function realNewsImage(value?:string){
  if(!value||!value.startsWith('/')||value.startsWith('//')||placeholder.test(value))return '';
  if(/^\/news\/brief\/20\d\d-\d\d-\d\d\/[a-f0-9]{24}\/photo\/(?:480|960)$/.test(value))return value;
  if(value.startsWith('/news/photos/')||value.startsWith('/media/admin-stories/'))return /\.(?:png|jpe?g|webp|avif)$/i.test(value)?value:'';
  return '';
}

const NAMED_ENTITIES:Record<string,string>={
  amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ensp:' ',emsp:' ',thinsp:' ',
  ndash:'–',mdash:'—',hellip:'…',lsquo:'‘',rsquo:'’',sbquo:'‚',ldquo:'“',rdquo:'”',bdquo:'„',
  laquo:'«',raquo:'»',bull:'•',middot:'·',copy:'©',reg:'®',trade:'™',deg:'°',times:'×',divide:'÷',
  eacute:'é',egrave:'è',ecirc:'ê',euml:'ë',aacute:'á',agrave:'à',acirc:'â',auml:'ä',atilde:'ã',aring:'å',
  iacute:'í',igrave:'ì',icirc:'î',iuml:'ï',oacute:'ó',ograve:'ò',ocirc:'ô',ouml:'ö',otilde:'õ',oslash:'ø',
  uacute:'ú',ugrave:'ù',ucirc:'û',uuml:'ü',ccedil:'ç',ntilde:'ñ',szlig:'ß',euro:'€',pound:'£',cent:'¢',yen:'¥',
  Eacute:'É',Aacute:'Á',Oacute:'Ó',Uacute:'Ú',Ccedil:'Ç',Ntilde:'Ñ',
};

/** Decodes named and numeric HTML entities, repeatedly, so double-encoded feed text ("&amp;#39;") reads correctly. */
export function decodeNewsEntities(value:string){
  let text=value;
  for(let pass=0;pass<3;pass++){
    const next=text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,8});/gi,(entity,body:string)=>{
      if(body[0]==='#'){
        const code=body[1]==='x'||body[1]==='X'?parseInt(body.slice(2),16):parseInt(body.slice(1),10);
        return Number.isFinite(code)&&code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):'';
      }
      return NAMED_ENTITIES[body]??NAMED_ENTITIES[body.toLowerCase()]??entity;
    });
    if(next===text)break;
    text=next;
  }
  return text;
}

/** Removes HTML elements (script/style with their contents) while keeping the words between tags. */
export function stripNewsHtml(value:string){
  return value
    .replace(/<!--[\s\S]*?(?:-->|$)/g,'')
    .replace(/<(script|style|iframe|noscript|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,'')
    .replace(/<br\s*\/?>/gi,' ')
    .replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi,match=>/^<\/?(?:p|div|li|h[1-6]|blockquote|tr|td|section|article)\b/i.test(match)?' ':'');
}

/** Markdown leftovers in text that is rendered as plain words (headlines, standfirsts, feeds, cards). */
function stripInlineMarkdown(value:string){
  return value
    .replace(/!\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g,'$1')
    .replace(/\[([^\]\n]+)\]\((?:[^()\s]|\([^()\s]*\))*\)/g,'$1')
    .replace(/(\*\*|__)(?=\S)([^\n]*?\S)\1/g,'$2')
    .replace(/~~(?=\S)([^\n]*?\S)~~/g,'$1')
    .replace(/(^|[\s(“"'‘])[*_](?=[^\s*_])([^*_\n]*?[^\s*_])[*_](?=$|[\s).,;:!?”"'’])/g,'$1$2')
    .replace(/`+([^`\n]*)`+/g,'$1')
    .replace(/\*{2,}|_{2,}|~{2,}|`+/g,'')
    .replace(/(^|\s)\*(?=\s|$)/g,'$1');
}

/**
 * The single text cleaner for reader-facing story copy: headlines, standfirsts,
 * card summaries and feed fields. Decodes entities, drops HTML and markdown marks.
 */
export function cleanNewsText(value:unknown){
  if(typeof value!=='string'||!value)return '';
  const withoutHtml=stripNewsHtml(decodeNewsEntities(stripNewsHtml(value)));
  return stripInlineMarkdown(withoutHtml)
    .replace(/^\s*(?:#{1,6}\s+|>\s+|[-*+•]\s+)/,'')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'')
    .replace(/\s+/g,' ')
    .trim();
}

/**
 * Story body paragraphs keep the small markdown subset ArticleText renders
 * (## / ### headings, > quotes, - lists, **bold**, [cited](https://…) links),
 * but lose entities, HTML and blank padding. ArticleText strips any other marks.
 */
export function cleanNewsParagraph(value:unknown){
  if(typeof value!=='string'||!value)return '';
  return stripNewsHtml(decodeNewsEntities(stripNewsHtml(value)))
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'')
    .split('\n').map(line=>line.replace(/[ \t\u00a0]+/g,' ').trim()).join('\n')
    .replace(/\n{2,}/g,'\n')
    .trim();
}

/** Plain-text parts of an article paragraph, after the supported markdown has been parsed out. */
export function cleanArticleInline(value:string){
  return stripInlineMarkdown(value).replace(/[ \t]{2,}/g,' ');
}

export const NEWS_AUTHORS={
  'eugine-micah':{slug:'eugine-micah',name:'Eugine Micah',href:'/author/eugine-micah'},
  'lucy-ogunde':{slug:'lucy-ogunde',name:'Lucy Ogunde',href:'/author/lucy-ogunde'},
} as const;
export type NewsAuthorSlug=keyof typeof NEWS_AUTHORS;
export type NewsByline={slug:NewsAuthorSlug;name:string;href:string;compiled:boolean};
export const COMPILED_LINE='Compiled by Urban News from the sources listed below.';

/**
 * Splits a saved disclosure into "is this the compiled-story line?" and
 * whatever follows it, so the line is shown once (under the byline) and only
 * the rest stays in the source panel.
 */
export function compiledDisclosure(disclosure?:string):{compiled:boolean;rest?:string}{
  const text=typeof disclosure==='string'?disclosure.trim():'';
  if(!text.startsWith(COMPILED_LINE))return {compiled:false,...(text?{rest:text}:{})};
  const rest=text.slice(COMPILED_LINE.length).trim();
  return {compiled:true,...(rest?{rest}:{})};
}

export function newsAuthorSlug(value:unknown):NewsAuthorSlug|undefined{
  if(typeof value!=='string')return undefined;
  const text=value.normalize('NFKC').toLowerCase().replace(/[^a-z]+/g,' ').trim();
  if(/\beugine\b/.test(text)&&!/\blucy\b/.test(text))return 'eugine-micah';
  if(/\blucy\b/.test(text)&&!/\beugine\b/.test(text))return 'lucy-ogunde';
  return undefined;
}

/**
 * Only Eugine Micah and Lucy Ogunde ever appear as authors. A story whose saved
 * author is one of them keeps it. Any other story was compiled from sources and
 * is assigned deterministically: Music/Sport go to Eugine and Screen/Style/
 * Culture to Lucy; any other topic follows the edition (Kenya -> Eugine,
 * East Africa or Global -> Lucy).
 * A story is compiled when it has no host author, or when its disclosure opens
 * with COMPILED_LINE: the automatic engine saves a host as author and marks
 * the story that way.
 */
export function newsByline(story:{author?:string;section?:string;categories?:readonly string[];newsCountry?:string;edition?:NewsEditionId;disclosure?:string}):NewsByline{
  const named=newsAuthorSlug(story.author);
  if(named)return {...NEWS_AUTHORS[named],compiled:compiledDisclosure(story.disclosure).compiled};
  const topics=[story.section,...(story.categories??[])].map(value=>(value??'').toLowerCase().trim());
  const edition=story.edition??editionFor(story.newsCountry);
  const slug:NewsAuthorSlug=topics.some(topic=>/^(?:music|sport|sports)$/.test(topic))?'eugine-micah'
    :topics.some(topic=>/^(?:screen|style|culture|film|tv|fashion)$/.test(topic))?'lucy-ogunde'
    :edition==='ke'?'eugine-micah':'lucy-ogunde';
  return {...NEWS_AUTHORS[slug],compiled:true};
}
