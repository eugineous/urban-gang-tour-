import {NEWS_CARD_SMALL,newsCardAlt,newsCardPath,newsCardSmallPath,type NewsCardKind} from '@/app/_lib/seo';
import styles from './StoryCard.module.css';

/**
 * The Urban News card for a story without its own photo: the same 16:9 crop
 * the story's NewsArticle `image` and og:image name, so the structured-data
 * image is visible on the page. A modest, labelled graphic (never presented
 * as a photo of the story). Intrinsic width/height reserve its box before the
 * file arrives, so it causes no layout shift. It sits right under the summary,
 * so it is usually the page's LCP element: high fetch priority, and phones
 * pick the 800px variant (~20-26 KB) instead of the 1600px file. The card is
 * never wider than 560 CSS px (StoryCard.module.css).
 */
export default function StoryCard({kind}:{kind:NewsCardKind}){
  const full=newsCardPath(kind,'16:9');
  return <figure className={styles.card} data-news-card={kind}>
    <img src={full} width={1600} height={900} alt={newsCardAlt(kind)} decoding="async" loading="eager" fetchPriority="high"
      srcSet={`${newsCardSmallPath(kind)} ${NEWS_CARD_SMALL.width}w, ${full} 1600w`} sizes="(max-width:600px) 94vw, 560px"/>
    <figcaption>Urban News graphic</figcaption>
  </figure>;
}
