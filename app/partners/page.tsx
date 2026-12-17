import {marketingMessages} from '@/ui/i18n/catalogues/marketing';
import {MessageText} from '@/ui/i18n/MessageText';
import type { Metadata } from 'next';
import { metadataForPathDynamic } from '@/app/_lib/seo';
import { structuredDataForPath } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import Link from 'next/link';
import {TourExamples} from '@/ui/components/TourExamples';
import styles from '../vendors/vendors.module.css';
import {vendorMessages,type VendorMessageKey} from '@/lib/vendor/messages';
import DocumentLink from '@/ui/components/DocumentLink';

function T({id}:{id:VendorMessageKey}) { return <MessageText catalogue={vendorMessages} message={id}/>; }

const PATH = '/partners';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  return metadataForPathDynamic(PATH);
}

export default function Page() {
  return (
    <>
      <JsonLd data={structuredDataForPath(PATH)} />
      <section className="page-intro wrap"><div><p className="eyebrow"><MessageText catalogue={marketingMessages} message="partners.eyebrow"/></p><h1><MessageText catalogue={marketingMessages} message="partners.title"/></h1></div><p><MessageText catalogue={marketingMessages} message="partners.summary"/></p></section>
      <div className="wrap"><Link className="button" href="/partnerships">Explore partnerships →</Link></div>
      <section className="wrap current-grid">
        {[
          {title:<MessageText catalogue={marketingMessages} message="partners.school.title"/>,copy:<MessageText catalogue={marketingMessages} message="partners.school.text"/>,href:'/book?type=school',action:<MessageText catalogue={marketingMessages} message="planEvent"/>},
          {title:<MessageText catalogue={marketingMessages} message="partners.brands.title"/>,copy:<MessageText catalogue={marketingMessages} message="partners.brands.text"/>,href:'/work-with-us',action:<MessageText catalogue={marketingMessages} message="partners.brands.action"/>},
          {title:<MessageText catalogue={marketingMessages} message="partners.media.title"/>,copy:<MessageText catalogue={marketingMessages} message="partners.media.text"/>,href:'#sponsorship',action:<MessageText catalogue={marketingMessages} message="partners.media.action"/>},
        ].map(item=><article className="current-card" key={item.href}><h2>{item.title}</h2><p>{item.copy}</p><Link className="button" href={item.href}>{item.action} →</Link></article>)}
      </section>
      <TourExamples/>
      <section className={`wrap ${styles.sponsors}`} id="sponsorship" aria-labelledby="sponsor-title">
        <div className={styles.sponsorIntro}>
          <p className="eyebrow"><T id="sponsorEyebrow"/></p>
          <h2 id="sponsor-title"><T id="sponsorTitle"/></h2>
          <p><T id="sponsorIntro"/></p>
        </div>
        <div>
          <ul className={styles.opportunities}>{(['principal','activation','community','media'] as const).map((id,i) => <li key={id}><span aria-hidden="true">0{i+1}</span><T id={id}/></li>)}</ul>
          <p className={styles.sponsorTerms}><T id="quoteOnly"/></p>
        </div>
        <div className={styles.sponsorActions}>
          <DocumentLink className="button light" href="/downloads/sponsorship-partnership-pack.pdf" download><T id="downloadSponsor"/><span aria-hidden="true">↓</span></DocumentLink>
          <p className={styles.documentNote}><T id="pdfNote"/></p>
          <div><Link className="text-link" href="/book?type=sponsorship"><T id="enquireSponsor"/> <span aria-hidden="true">↗</span></Link><Link className="text-link" href="/book?type=partnership"><T id="enquirePartnership"/> <span aria-hidden="true">↗</span></Link></div>
        </div>
      </section>
      <section className="section wrap">
        <div className="section-title"><h2><T id="eyebrow"/></h2><p><T id="intro"/></p></div>
        <Link className="button" href="/vendors"><T id="visitVendors"/> →</Link>
      </section>
      <section className="section wrap"><div className="section-title"><h2><MessageText catalogue={marketingMessages} message="partners.archive"/></h2></div><Link className="button" href="/clients"><MessageText catalogue={marketingMessages} message="partners.clients"/> →</Link><Link className="text-link" href="/portfolio"><MessageText catalogue={marketingMessages} message="partners.portfolio"/> →</Link></section>
    </>
  );
}
