import {durationLabel, formatVideoDate, isReel, videoHref, youtubeThumbnail, type LibraryVideo} from '@/lib/shared/video-library';
import GalleryVideoOverlay from './GalleryVideoOverlay';
import styles from './gallery.module.css';
import GalleryArtwork from './GalleryArtwork';


function PlayIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg>;
}

type CardVideo = Omit<LibraryVideo,'date'> & {date?:string};
export function VideoCard({video, featured = false, eager = false, episode, preview = "image"}:{video:CardVideo;featured?:boolean;eager?:boolean;episode?:LibraryVideo;preview?:"image"|"neutral"}) {
  const key = 'video-' + video.id;
  const reel = isReel(video) && !featured;
  const s = video.source;
  const poster = s.type === 'youtube' ? youtubeThumbnail(s.id, featured ? 'hq' : 'mq') : video.poster;
  const [w, h] = s.type === 'youtube' ? (featured ? [480, 360] : [320, 180]) : [video.width, video.height];
  const duration = durationLabel(video.duration);
  const date = formatVideoDate(video.date || '');
  const dateLabel=date?(video.origin.startsWith('youtube:')||video.origin==='instagram-archive'?'Published ':'Archive record: ')+date:'Upload date not recorded';
  const label = s.type === 'youtube' ? 'YouTube' : s.type === 'instagram' ? 'Reel' : reel ? 'Reel' : 'Film';

  const Title = featured ? 'h2' : 'h3';
  return <figure className={featured ? styles.featured : styles.card} id={key}>
    <div className={`${styles.frame} ${reel ? styles.reel : ''}`}>
      <GalleryVideoOverlay video={video} className={styles.frameLink} ariaLabel={`Play ${video.title}${duration ? ` (${duration})` : ''}`}>
            <GalleryArtwork title={video.title} category={label} src={preview==="image"?poster:undefined} originalSrc={preview==='image'&&s.type==='youtube'?youtubeThumbnail(s.id,featured?'mq':'hq'):undefined} width={w} height={h} eager={eager}/>
            <span className={styles.source} aria-hidden="true">{label}</span>
            <span className={styles.play} aria-hidden="true"><PlayIcon/></span>
            {duration && <span className={styles.badge} aria-hidden="true">{duration}</span>}
          </GalleryVideoOverlay>
    </div>
    <figcaption className={featured ? styles.featuredText : undefined}>
      {featured && <span className={styles.eyebrow}>Featured film</span>}
      <Title className={styles.title} lang="en-KE">{video.title}</Title>
      <p className={styles.meta}>{date?<time dateTime={video.date}>{dateLabel}</time>:<span>{dateLabel}</span>}{' · '}<span lang="en-KE">{video.category}</span></p>
      {featured && video.description && <p lang="en-KE">{video.description}</p>}
      {featured && video.collection && <a className={styles.external} href={`/gallery/${video.collection}`}>Explore the album →</a>}
      {episode && <a className={styles.external} href={`#video-${episode.id}`}>Full tour episode · {durationLabel(episode.duration)} ↓</a>}
      {featured && s.type === 'youtube' && <a className={styles.external} href={videoHref(video)} target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>}
    </figcaption>
  </figure>;
}
