'use client';
// A server-rendered link card that becomes a player only after a tap. Without
// JavaScript the link opens the film itself (our YouTube upload or our MP4).
// Nothing loads from YouTube until the visitor asks, and nothing ever starts
// playing with sound on its own. Only one card plays at a time.
import {useEffect, useState, type MouseEvent} from 'react';
import {durationLabel, formatVideoDate, isReel, videoHref, youtubeEmbed, youtubeThumbnail, type LibraryVideo} from '@/lib/shared/video-library';
import {useMediaCaptions, VideoCaptionTrack, VideoTranscript} from '@/ui/components/MediaCaptions';
import styles from './gallery.module.css';
import GalleryArtwork from './GalleryArtwork';

const PLAY_EVENT = 'ugt-media-play';

function PlayIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg>;
}

type CardVideo = Omit<LibraryVideo,'date'> & {date?:string};
export function VideoCard({video, featured = false, eager = false, episode, preview = "image"}:{video:CardVideo;featured?:boolean;eager?:boolean;episode?:LibraryVideo;preview?:"image"|"neutral"}) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const captions = useMediaCaptions(video.origin === 'media-library' ? video.id : undefined, playing);
  const key = 'video-' + video.id;
  useEffect(() => {
    if (!playing) return;
    const stop = (event:Event) => { if ((event as CustomEvent).detail !== key) setPlaying(false); };
    window.addEventListener(PLAY_EVENT, stop);
    return () => window.removeEventListener(PLAY_EVENT, stop);
  }, [playing, key]);

  const reel = isReel(video) && !featured;
  const s = video.source;
  const poster = s.type === 'youtube' ? youtubeThumbnail(s.id, featured ? 'hq' : 'mq') : video.poster;
  const [w, h] = s.type === 'youtube' ? (featured ? [480, 360] : [320, 180]) : [video.width, video.height];
  const duration = durationLabel(video.duration);
  const date = formatVideoDate(video.date || '');
  const label = s.type === 'youtube' ? 'YouTube' : s.type === 'instagram' ? 'Reel' : reel ? 'Reel' : 'Film';

  const start = (event:MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    window.dispatchEvent(new CustomEvent(PLAY_EVENT, {detail: key}));
    setFailed(false);
    setPlaying(true);
  };

  const Title = featured ? 'h2' : 'h3';
  return <figure className={featured ? styles.featured : styles.card} id={key}>
    <div className={`${styles.frame} ${reel ? styles.reel : ''}`}>
      {playing
        ? s.type === 'youtube'
          ? <iframe src={youtubeEmbed(s.id)} title={video.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>
          // A tap is the visitor's own play request, so the file may start with sound.
          : <video src={s.src} poster={preview==="image"?video.poster:undefined} controls autoPlay playsInline preload="none" aria-label={video.title} onError={() => setFailed(true)}><VideoCaptionTrack captions={captions}/></video>
        : <a className={styles.frameLink} href={videoHref(video)} onClick={start} aria-label={`Play ${video.title}${duration ? ` (${duration})` : ''}`} {...(s.type === 'youtube' ? {rel: 'noopener noreferrer'} : {})}>
            <GalleryArtwork title={video.title} category={label} src={preview==="image"?poster:undefined} originalSrc={preview==='image'&&s.type==='youtube'?youtubeThumbnail(s.id,featured?'mq':'hq'):undefined} width={w} height={h} eager={eager}/>
            <span className={styles.source} aria-hidden="true">{label}</span>
            <span className={styles.play} aria-hidden="true"><PlayIcon/></span>
            {duration && <span className={styles.badge} aria-hidden="true">{duration}</span>}
          </a>}
    </div>
    <figcaption className={featured ? styles.featuredText : undefined}>
      {featured && <span className={styles.eyebrow}>Featured film</span>}
      <Title className={styles.title} lang="en-KE">{video.title}</Title>
      <p className={styles.meta}>{date && <time dateTime={video.date}>{date}</time>}{date && ' · '}<span lang="en-KE">{video.category}</span></p>
      {featured && video.description && <p lang="en-KE">{video.description}</p>}
      {playing && failed && <p role="alert">Playback failed. <a className={styles.external} href={videoHref(video)}>Open the film directly</a></p>}
      {playing && <VideoTranscript captions={captions}/>}
      {featured && video.collection && <a className={styles.external} href={`/gallery/${video.collection}`}>Explore the album →</a>}
      {episode && <a className={styles.external} href={`#video-${episode.id}`}>Full tour episode · {durationLabel(episode.duration)} ↓</a>}
      {featured && s.type === 'youtube' && <a className={styles.external} href={videoHref(video)} target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>}
    </figcaption>
  </figure>;
}
