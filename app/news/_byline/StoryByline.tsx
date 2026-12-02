import reading from '@/app/_components/StoryReading.module.css';
import {COMPILED_LINE,type NewsByline} from '@/lib/shared/urban-news-editing';

/**
 * The only visible authors are Eugine Micah and Lucy Ogunde. A story compiled
 * from several sources says so, and points readers at the sources below it.
 */
export default function StoryByline({byline,showCompiled=byline.compiled}:{byline:NewsByline;showCompiled?:boolean}){
  return <div data-story-byline={byline.slug}>
    <p className={reading.byline} lang="en-KE">
      <span>By <a href={byline.href} rel="author">{byline.name}</a></span>
      <span className={reading.role}>Host, Urban News</span>
    </p>
    {showCompiled&&<p className={reading.compiled} lang="en-KE" data-compiled-story>{COMPILED_LINE}</p>}
  </div>;
}
