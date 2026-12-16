import {marketingMessages} from '@/ui/i18n/catalogues/marketing';
import {MessageText} from '@/ui/i18n/MessageText';
import Link from 'next/link';
import styles from './TourExamples.module.css';

// Public timeline, gallery and channel records establish the stops and the
// published work. They do not establish a contracting party or audience size.
const examples = [
  {
    kind: 'School tour · 1 Jun 2026',
    title: 'Loreto Kiambu Girls',
    recap: 'The tour stopped in Kiambu County. We turned the school visit into the second episode of Urban Gang Tour, a 31-minute film.',
    album: '/gallery/school-loreto',
    film: '/gallery?type=videos#video-yt-P7a9iFNE33g',
    watch: 'Watch episode 2',
  },
  {
    kind: 'Campus show',
    title: 'Machakos University',
    recap: 'At Campus Rave 3, the camera turns from the performers to a field of raised hands. The tour archive brings together nine clips from the night.',
    album: '/gallery/machakos-campus',
    film: '/gallery?type=videos#video-M068',
    watch: 'Watch the 57-second clip',
  },
  {
    kind: 'Brand activation',
    title: 'Tecno Spark 10',
    recap: 'Our coverage of the University of Nairobi launch follows the stage build, the performances and the crowd through nine photographs and five films.',
    album: '/gallery/tecno-uon',
    film: '/gallery/tecno-uon#collection-films',
    watch: 'Watch the launch films',
  },
];

export function TourExamples() {
  return <section className={`wrap ${styles.examples}`} aria-labelledby="tour-examples">
    <p className="eyebrow"><MessageText catalogue={marketingMessages} message="aboutPortfolio.bring"/></p>
    <h2 lang="en-KE" id="tour-examples">From the tour archive</h2>
    <div className={styles.stories} lang="en-KE">
      {examples.map(example => <article key={example.album}>
        <p className="eyebrow">{example.kind}</p>
        <h3><Link href={example.album}>{example.title}</Link></h3>
        <p>{example.recap}</p>
        <Link href={example.film}>{example.watch} →</Link>
      </article>)}
    </div>
  </section>;
}
