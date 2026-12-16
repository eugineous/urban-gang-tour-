import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import styles from './policy.module.css';

const PATH='/editorial-policy';
const title='Editorial policy — Urban News';
const description='How Urban News credits hosts and the Urban News Desk, checks sources, reviews sensitive stories, discloses AI assistance and corrects errors.';
const url=SITE.domain+PATH;

export const metadata:Metadata={
 title,
 description,
 alternates:{canonical:url},
 openGraph:{type:'website',siteName:SITE.name,title,description,url,images:[{url:SITE.defaultOg,alt:title}],locale:'en_KE'},
 twitter:{card:'summary_large_image',title,description,images:[SITE.defaultOg]},
};

// The rules below describe what the newsroom code actually enforces
// (lib/server/news-engine/policy.ts and lib/shared/urban-news-editing.ts):
// two or more independent reports (three for a death), desk and host credits, deaths
// and sensitive topics held for a host, and the gambling/adult exclusions.
export default function EditorialPolicy(){return <article className={styles.page} lang="en-KE">
 <header className={styles.hero}>
  <p className={styles.kicker}>Urban News</p>
  <h1 className={styles.title}>How we <span className={styles.mark}>report</span></h1>
  <p className={styles.lead}>Urban News covers entertainment, music, screen, style, creators, sport and culture for Kenya, East Africa and the wider world. These are the rules every story follows.</p>
 </header>
 <div className={styles.grid}>
  <section className={styles.card} aria-labelledby="ep-sources">
   <h2 id="ep-sources">Cross-checking published reports</h2>
   <p>We write every story in our own words. For coverage compiled from other outlets, we require that at least two independent newsrooms report the same event, and at least three when the story is about a death. One report on its own is treated as a lead, not a fact.</p>
   <p>Each story links the sources it relied on, so you can read the original evidence. A source’s publication time and ours do not establish when an event happened.</p>
   <p><strong>Confirmed</strong> means the report was checked against the evidence listed. <strong>Attributed</strong> means claims are credited to named sources and independent confirmation may be limited. <strong>Developing</strong> means details are incomplete and may change. These labels describe our review; they do not guarantee accuracy.</p>
  </section>
  <section className={styles.card} aria-labelledby="ep-original">
   <h2 id="ep-original">Checking original reporting</h2>
   <p>When we report directly, the host should identify what they verified and credit the source of each claim. These checks add context to our publication rules.</p>
   <ul>
    <li><strong>Interviews.</strong> Confirm the speaker’s identity and role. Check quotes against the recording or notes, name the speaker and identify who conducted the interview.</li>
    <li><strong>Firsthand coverage.</strong> Name the reporter, place and date. Separate what the reporter witnessed from what others said and check disputed details with independent sources.</li>
    <li><strong>Primary documents.</strong> Check the issuer, date and version against the original record. Name the issuer and link the public record where safe. Explain what it establishes and what remains uncertain.</li>
   </ul>
  </section>
  <section className={styles.card} aria-labelledby="ep-bylines">
   <h2 id="ep-bylines">Who wrote the story?</h2>
   <p>The <strong>Urban News Desk</strong> byline covers compiled reports, AI-assisted briefs and stories without an individual author credit. We name Eugine Micah or Lucy Ogunde when a story credits that host as its author. Reviewing a desk brief alone does not earn a personal byline.</p>
   <ul className={styles.hosts}>
    <li><a className={styles.host} href="/author/eugine-micah"><strong>Eugine Micah</strong><span>Host, Urban News</span></a></li>
    <li><a className={styles.host} href="/author/lucy-ogunde"><strong>Lucy Ogunde</strong><span>Host, Urban News</span></a></li>
   </ul>
  </section>
  <section className={styles.card} aria-labelledby="ep-review">
   <h2 id="ep-review">Deaths and sensitive stories wait for a host</h2>
   <p>A false death notice is the worst error a newsroom can make. Stories about a death, about mourning or a funeral, and stories on sensitive subjects are never published automatically. A host reviews them before they go live, however many outlets have already reported them.</p>
   <p>Stories whose details are still developing, whose subject is unclear, or whose claims are not each backed by a listed source are also held for a host.</p>
  </section>
  <section className={styles.card} aria-labelledby="ep-copy">
   <h2 id="ep-copy">We do not copy other publishers</h2>
   <p>We do not republish another publisher’s article, headline, photograph or video. We summarise the facts in our own words and link to the original. Exact statements appear as a clearly marked quote with the speaker and source named.</p>
   <p>Photographs are our own or expressly licensed, with the credit shown alongside. A file photo is labelled when it shows an earlier occasion. When we have no rights-cleared photo, we use a plain Urban News placeholder rather than borrow one. Chart pages may use the music service’s own player to show the original artwork.</p>
  </section>
  <section className={styles.card} aria-labelledby="ep-ai">
   <h2 id="ep-ai">Automation and AI assistance</h2>
   <p>Some routine updates are compiled from the listed reports with automated help. When sources are listed below a desk brief, the byline includes the line “Compiled by Urban News from the sources listed below.” When AI helped write a story, the story carries a disclosure line. AI output is a draft, not a source, and it cannot approve a story.</p>
   <p>Breaking News alerts are never sent automatically. A host approves each breaking alert before it reaches readers who turned alerts on.</p>
  </section>
  <section className={styles.card} aria-labelledby="ep-ownership">
   <h2 id="ep-ownership">Who runs Urban News</h2>
   <p>Urban News is the newsroom of Urban Gang Tour, founded and run by Eugine Micah and Lucy Ogunde. It publishes Kenya, East Africa and Global editions.</p>
   <div className={styles.actions}>
    <a className={styles.ghost} href="/ownership">Ownership</a>
    <a className={styles.ghost} href="/about">About us</a>
   </div>
  </section>
  <section className={styles.card} aria-labelledby="ep-scope">
   <h2 id="ep-scope">Scope and independence</h2>
   <p>Urban News covers entertainment, music, culture, style and sport. We keep advertorials, affiliate offers, gambling and betting, and adult or sexually explicit material out of the newsroom. Coverage of an event depends on its news value. A commercial relationship with Urban Gang Tour does not buy coverage in Urban News.</p>
  </section>
  <section className={styles.card} aria-labelledby="ep-corrections">
   <h2 id="ep-corrections">Corrections</h2>
   <p>We review every report of an error. When a mistake is substantiated, we fix the story and add a note explaining what changed, with an updated time. A story may be withdrawn from public view while serious concerns are reviewed. Editing a private draft never silently replaces the published version.</p>
   <div className={styles.actions}>
    <a className={styles.button} href="/corrections">Request a correction</a>
    <a className={styles.ghost} href="/news">Read Urban News</a>
   </div>
  </section>
 </div>
</article>}
