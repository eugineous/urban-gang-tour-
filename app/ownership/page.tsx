import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import {JsonLd} from '@/app/_components/JsonLd';
import {ownershipJsonLd} from '@/app/_lib/jsonld';
import styles from '../editorial-policy/policy.module.css';

const PATH='/ownership';
const title='Ownership — Who runs Urban News';
const description='Urban News is the newsroom of Urban Gang Tour, founded and run by Eugine Micah and Lucy Ogunde. Who runs it, who answers for each story, and how it stays independent.';
const url=SITE.domain+PATH;

export const metadata:Metadata={
 title,
 description,
 alternates:{canonical:url},
 openGraph:{type:'website',siteName:SITE.name,title,description,url,images:[{url:SITE.defaultOg,alt:title}],locale:'en_KE'},
 twitter:{card:'summary_large_image',title,description,images:[SITE.defaultOg]},
};

// Known facts only (owner-confirmed): Urban Gang Tour is founded and run by
// Eugine Micah and Lucy Ogunde, with partner Hype Ola, and Urban News is its
// newsroom with Kenya, East Africa and Global editions. The legal entity name,
// company registration, registered address and an editorial contact email are
// owner inputs and are deliberately not stated here until the owner supplies
// them. Contact goes through the existing public contact page.
// The legal owners are not confirmed either (Hype Ola is a partner in Urban
// Gang Tour), so the page says "founded and run by", never "owned by", until
// the owner confirms the legal owners and the entity.
export default function Ownership(){return <>
 <JsonLd data={ownershipJsonLd()}/>
 <article className={styles.page} lang="en-KE">
  <header className={styles.hero}>
   <p className={styles.kicker}>Urban News</p>
   <h1 className={styles.title}>Who <span className={styles.mark}>runs</span> Urban News</h1>
   <p className={styles.lead}>Urban News is the newsroom of Urban Gang Tour. It was founded and is run by Eugine Micah and Lucy Ogunde, who host it and answer for every story.</p>
  </header>
  <div className={styles.grid}>
   <section className={styles.card} aria-labelledby="own-owners">
    <h2 id="own-owners">Founders and partner</h2>
    <p>Urban Gang Tour was founded and is run by Eugine Micah and Lucy Ogunde. Hype Ola is a partner in Urban Gang Tour.</p>
    <ul className={styles.hosts}>
     <li><a className={styles.host} href="/author/eugine-micah"><strong>Eugine Micah</strong><span>Co-founder · Host, Urban News</span></a></li>
     <li><a className={styles.host} href="/author/lucy-ogunde"><strong>Lucy Ogunde</strong><span>Co-founder · Host, Urban News</span></a></li>
    </ul>
   </section>
   <section className={styles.card} aria-labelledby="own-newsroom">
    <h2 id="own-newsroom">The newsroom</h2>
    <p><a href="/news">Urban News</a> covers entertainment, music, screen, style, creators, sport and culture in three editions: Kenya, East Africa and Global.</p>
    <p>Every story carries the name of Eugine Micah or Lucy Ogunde, who answer for it. Only these two names appear as Urban News bylines, and there is no anonymous desk byline.</p>
   </section>
   <section className={styles.card} aria-labelledby="own-business">
    <h2 id="own-business">How Urban News relates to the events business</h2>
    <p>Urban Gang Tour also runs school, campus and live events, sells tickets and merchandise on this site, and takes bookings for hosting and production. Those are separate from the newsroom’s editorial decisions.</p>
    <p>A commercial relationship with Urban Gang Tour does not buy coverage in Urban News. Any advertising or sponsorship on the site is labelled as such, and the newsroom does not carry gambling or betting content or advertising.</p>
   </section>
   <section className={styles.card} aria-labelledby="own-accountability">
    <h2 id="own-accountability">Accountability</h2>
    <p>Read how we report in the <a href="/editorial-policy">editorial policy</a>. If a story gets something wrong, <a href="/corrections">request a correction</a>. For anything else, use the contact page.</p>
    <div className={styles.actions}>
     <a className={styles.button} href="/contact-us">Contact us</a>
     <a className={styles.ghost} href="/about">About Urban Gang Tour</a>
    </div>
   </section>
  </div>
 </article>
</>}
