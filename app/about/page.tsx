import type { Metadata } from 'next';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { structuredDataForPath } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import { RenderedPage } from '@/app/_components/RenderedPage';
import styles from '../editorial-policy/policy.module.css';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return metadataForPathDynamic('/about');
}

// The owner-editable About copy (RenderedPage) covers the events business.
// This panel adds the newsroom half of the brand, using only facts already
// published elsewhere on the site: the two hosts co-present Urban News on
// PPP TV Kenya, and the newsroom's beats and rules from /editorial-policy.
function UrbanNewsPanel() {
  return <section className={styles.panel} aria-labelledby="about-urban-news" lang="en-KE">
    <div className={styles.card}>
      <p className={styles.kicker}>Urban News</p>
      <h2 id="about-urban-news">Our newsroom</h2>
      <p>Urban Gang Tour is founded and run by Eugine Micah and Lucy Ogunde, with partner Hype Ola. Urban News is its newsroom.</p>
      <p>Eugine Micah and Lucy Ogunde co-present Urban News on PPP TV Kenya. On this site, Urban News covers entertainment, music, screen, style, creators, sport and culture in Kenya, across East Africa and around the world. Newsroom reports carry the Urban News Desk byline. Individual contributors sign their own work.</p>
      <p>Our editorial policy explains how we use sources, review sensitive stories and handle corrections.</p>
      <ul className={styles.hosts}>
        <li><a className={styles.host} href="/author/eugine-micah"><strong>Eugine Micah</strong><span>Co-founder · Host, Urban News</span></a></li>
        <li><a className={styles.host} href="/author/lucy-ogunde"><strong>Lucy Ogunde</strong><span>Co-founder · Host, Urban News</span></a></li>
      </ul>
      <div className={styles.actions}>
        <a className={styles.button} href="/news">Read Urban News</a>
        <a className={styles.ghost} href="/editorial-policy">Editorial policy</a>
        <a className={styles.ghost} href="/corrections">Corrections</a>
        <a className={styles.ghost} href="/ownership">Ownership</a>
      </div>
    </div>
  </section>;
}

export default function Page() {
  return <>
    <JsonLd data={structuredDataForPath('/about')} />
    <RenderedPage pathName="/about" />
    <UrbanNewsPanel />
  </>;
}
