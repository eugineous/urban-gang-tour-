import reading from '@/app/_components/StoryReading.module.css';
import {COMPILED_LINE,type NewsByline} from '@/lib/shared/urban-news-editing';

export default function StoryByline({byline,showCompiled=byline.compiled}:{byline:NewsByline;showCompiled?:boolean}){
  return <div data-story-byline={byline.slug??'desk'}>
    <p className={reading.byline} lang="en-KE">
      <span>By <a href={byline.href} rel="author">{byline.name}</a></span>
      <span className={reading.role}>{byline.compiled?'Desk brief':'Host, Urban News'}</span>
    </p>
    {showCompiled&&<p className={reading.compiled} lang="en-KE" data-compiled-story>{COMPILED_LINE}</p>}
  </div>;
}
