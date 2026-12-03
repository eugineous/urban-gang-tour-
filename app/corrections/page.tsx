import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import styles from '../editorial-policy/policy.module.css';

const PATH='/corrections';
const title='Corrections — Urban News';
const description='Spotted an error in an Urban News story? How to request a correction, what to include, and how corrections are reviewed and shown.';
const url=SITE.domain+PATH;

export const metadata:Metadata={
 title,
 description,
 alternates:{canonical:url},
 openGraph:{type:'website',siteName:SITE.name,title,description,url,images:[{url:SITE.defaultOg,alt:title}],locale:'en_KE'},
 twitter:{card:'summary_large_image',title,description,images:[SITE.defaultOg]},
};

// Contact details are the same public ones the site footer and /contact-us
// already show (SITE.email and the business WhatsApp line in ContactInterface).
const WHATSAPP='254799886247';
const subject=encodeURIComponent('Correction request');

export default function Corrections(){return <article className={styles.page} lang="en-KE">
 <header className={styles.hero}>
  <p className={styles.kicker}>Urban News</p>
  <h1 className={styles.title}>Request a <span className={styles.mark}>correction</span></h1>
  <p className={styles.lead}>If an Urban News story gets something wrong, tell us. Every report of an error is reviewed, and substantiated mistakes are fixed in the open.</p>
 </header>
 <div className={styles.grid}>
  <section className={styles.card} aria-labelledby="c-how">
   <h2 id="c-how">How to reach us</h2>
   <p>Use the contact form, email or WhatsApp. Put “Correction” in the subject or first line so it reaches the newsroom quickly.</p>
   <div className={styles.actions}>
    <a className={styles.button} href="/contact-us">Open the contact form</a>
    <a className={styles.ghost} href={`mailto:${SITE.email}?subject=${subject}`}>Email {SITE.email}</a>
    <a className={styles.ghost} href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer">WhatsApp us</a>
   </div>
  </section>
  <section className={styles.card} aria-labelledby="c-include">
   <h2 id="c-include">What to include</h2>
   <ol>
    <li>The link to the story.</li>
    <li>The exact sentence, caption, photo or headline you believe is wrong.</li>
    <li>What is correct, with a link or document that shows it.</li>
    <li>How we can reply to you, if you would like an answer.</li>
   </ol>
   <p>Please leave out private personal information that the request does not need.</p>
  </section>
  <section className={styles.card} aria-labelledby="c-next">
   <h2 id="c-next">What happens next</h2>
   <p>One of the two Urban News hosts, <a href="/author/eugine-micah">Eugine Micah</a> or <a href="/author/lucy-ogunde">Lucy Ogunde</a>, reviews your request against the story’s sources and the evidence you sent.</p>
   <ul>
    <li><strong>If the story is wrong,</strong> we fix it and add a note explaining what changed, with an updated time. We do not quietly rewrite a published story.</li>
    <li><strong>If the concern is serious</strong>, for example about a death, a person’s safety or a legal claim, the story may be withdrawn from public view while it is reviewed.</li>
    <li><strong>If the story is accurate,</strong> it stays as published.</li>
   </ul>
  </section>
  <section className={styles.card} aria-labelledby="c-other">
   <h2 id="c-other">Other requests</h2>
   <p>A news tip is welcome through the same contact page, but it is not a promise to publish. Questions about personal data we hold go under our <a href="/privacy-policy">privacy policy</a>. For how we choose, source and review stories, read the <a href="/editorial-policy">editorial policy</a>. To see who founded and runs Urban News, read <a href="/ownership">ownership</a>.</p>
  </section>
 </div>
</article>}
