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

function ProductionPanel() {
  return <section className={styles.panel} aria-labelledby="programme-brief" lang="en-KE">
    <div className={styles.card}>
      <p className={styles.kicker}>Planning a show</p>
      <h2 id="programme-brief">Who does what on the day?</h2>
      <p>We can host a single stage or coordinate the full event, from the running order and sound checks to performers, photography and video.</p>
      <p>For school shows, we agree on supervision, age-appropriate content and emergency arrangements with the school. Filming and sponsor activities need prior permission. Please leave student details out of enquiries.</p>
      <div className={styles.actions}>
        <a className={styles.button} href="/experiences/schools">School programme</a>
        <a className={styles.ghost} href="/partnerships">Brand partnerships</a>
      </div>
    </div>
  </section>;
}

export default function Page() {
  return <>
    <JsonLd data={structuredDataForPath('/about')} />
    <RenderedPage pathName="/about" />
    <ProductionPanel />
  </>;
}
