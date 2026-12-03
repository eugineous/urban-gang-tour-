import Link from 'next/link';
import {NEWS_MARKETS} from '@/lib/shared/news-preferences';
import type {NewsVerification} from '@/lib/shared/urban-news';
import {MediaCard} from '@/ui/components/MediaCard';
import styles from './UrbanNewsFrontPage.module.css';

export type NewsDeskStory={
  href:string;slug:string;headline:string;summary:string;description:string;section:string;
  image:string;imageAlt?:string;imageSrcSet?:string;newsCountry?:string;datePublished:string;
  sourceCount:number;sourceDate?:string;kind?:string;newsVerification?:NewsVerification;
};
export type NewsDeskCard=Pick<NewsDeskStory,'href'|'headline'|'summary'|'section'|'image'|'imageAlt'|'imageSrcSet'|'newsCountry'|'datePublished'>;
export const calendar=new Intl.DateTimeFormat('en-KE',{month:'short',day:'numeric',timeZone:'Africa/Nairobi'});
export const countryName=(code?:string)=>NEWS_MARKETS.find(market=>market.code===code)?.name;
export const topicName=(topic:string)=>topic.toLowerCase()==='sport'?'Sports':topic[0]?.toUpperCase()+topic.slice(1);
export const categoryName=(category:string)=>category==='music'?'Music & composers':topicName(category);

export function StoryCredit({story}:{story:NewsDeskCard}){
  return <p className={styles.credit}><span>{topicName(story.section)}</span>{countryName(story.newsCountry)&&<> · {countryName(story.newsCountry)}</>}{Number.isFinite(Date.parse(story.datePublished))&&<> · <time dateTime={story.datePublished}>{calendar.format(new Date(story.datePublished))}</time></>}</p>;
}

export function StoryImage({story,lead=false}:{story:NewsDeskCard;lead?:boolean}){
  if(!story.image)return null;
  return <img src={story.image} srcSet={story.imageSrcSet}
    sizes={lead?'(max-width:760px) 94vw, 720px':'(max-width:760px) 45vw, 400px'}
    alt={story.imageAlt||''} width={1200} height={675} loading={lead?'eager':'lazy'} fetchPriority={lead?'high':'auto'} decoding="async"/>;
}
/** A 16:9 rounded news image (Release 3 MediaCard) without overlay text. */
export function StoryMedia({story,lead=false,className}:{story:NewsDeskCard;lead?:boolean;className?:string}){
  if(!story.image)return null;
  return <MediaCard className={className} ratio="16/9" src={story.image} srcSet={story.imageSrcSet}
    sizes={lead?'(max-width:760px) 94vw, 720px':'(max-width:639px) 92vw, (max-width:1023px) 46vw, 380px'}
    alt={story.imageAlt||''} priority={lead}/>;
}
const hasDate=(value:string)=>Number.isFinite(Date.parse(value));
/**
 * A news card. With a picture and no excerpt (home and grid cards) the kicker,
 * headline and date sit in white over the 16:9 image's scrims; reading lists
 * with excerpts keep the credit and headline below the image.
 */
export function StoryTile({story,excerpt=false,overlay=!excerpt}:{story:NewsDeskCard;excerpt?:boolean;overlay?:boolean}){
  if(overlay&&story.image){
    const country=countryName(story.newsCountry);
    return <article className={styles.card} data-news-story={story.href} data-overlay=""><Link href={story.href}>
      <MediaCard className={styles.cardImage} ratio="16/9" src={story.image} srcSet={story.imageSrcSet}
        sizes="(max-width:639px) 92vw, (max-width:1023px) 46vw, 380px" alt={story.imageAlt||''}
        kicker={<>{topicName(story.section)}{country&&<> · {country}</>}</>}
        title={story.headline} titleAs="h3"
        meta={hasDate(story.datePublished)?<time dateTime={story.datePublished}>{calendar.format(new Date(story.datePublished))}</time>:undefined}/>
    </Link></article>;
  }
  return <article className={styles.card} data-news-story={story.href}><Link href={story.href}>
    {story.image&&<StoryMedia story={story} className={styles.cardImage}/>}
    <StoryCredit story={story}/><h3>{story.headline}</h3>
    {excerpt&&story.summary&&story.summary.trim()!==story.headline.trim()&&<p className={styles.excerpt}>{story.summary}</p>}
  </Link></article>;
}
