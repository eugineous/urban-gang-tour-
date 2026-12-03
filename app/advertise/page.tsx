import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import AdvertiseEnquiry from './AdvertiseEnquiry';
import styles from './advertise.module.css';

const PATH='/advertise';
const title='Advertise with Urban News and Urban Gang Tour';
const description='Sponsored tiles, in-story placements and site announcements on Urban News and Urban Gang Tour, clearly labelled, never on checkout and never for gambling. Ask for our rate card.';
const url=SITE.domain+PATH;

export const metadata:Metadata={
  title,
  description,
  alternates:{canonical:url},
  openGraph:{type:'website',siteName:SITE.name,title,description,url,images:[{url:SITE.defaultOg,alt:title}],locale:'en_KE'},
  twitter:{card:'summary_large_image',title,description,images:[SITE.defaultOg]},
};

// Every placement below is live once an administrator publishes a campaign
// marked "Paid campaign" in Marketing campaigns (campaign.sponsored):
//   - Sponsored tile: loadSponsorTile/pickSponsorTile on the edition fronts
//     (app/news/_edition/edition-page.tsx) and /events (app/events/page.tsx).
//   - In-story placement: InArticleAd inside AdInventoryProvider on
//     app/news/[slug]/page.tsx, planned by planStoryAds.
//   - Site announcement: the banner and pop-up in CampaignDisplays.tsx, which
//     carry a visible 'Sponsored' label for paid campaigns.
// No audience numbers or prices are published here: the owner supplies the
// rate card on request.
const PLACEMENTS=[
  {name:'Sponsored tile',where:'On the Urban News front page and the events page.',detail:'One campaign at a time in a full-width tile beside the top stories or featured events, with your headline, short description, image and button. Labelled “Sponsored”.'},
  {name:'In-story placement',where:'Inside Urban News stories.',detail:'A card inside the story, never before the third paragraph, never in stories under 400 words and at most one every 400 words, so it does not interrupt reading. Labelled “Sponsored”.'},
  {name:'Site announcement',where:'On the pages you choose across the site.',detail:'A banner or a pop-up for an event, release or offer, with a start and end date, a delay before it appears and a cooldown so readers are not shown it again and again. Labelled “Sponsored”.'},
];

const STANDARDS=[
  ['Always labelled','Every paid placement carries a “Sponsored” or “Advertisement” label, so readers can tell it apart from our journalism. Our own promotions in ad spaces are labelled “From Urban Gang Tour”.'],
  ['Never in checkout or tickets','No placement appears on checkout, payment, ticket, My Tickets, organiser or admin pages.'],
  ['No gambling or adult content','We do not accept betting, gambling, lottery or adult advertising, in any edition.'],
  ['Coverage is not for sale','Advertising with Urban Gang Tour does not buy coverage in Urban News. Our editorial policy explains how stories are chosen.'],
  ['Pages that do not jump','Tiles and in-story placements are settled before the page loads, so readers do not lose their place.'],
  ['Links stay on our site','Campaign buttons link to a page on urbangangtour.co.ke, such as your event page.'],
] as const;

export default function AdvertisePage(){
  return <article className={styles.page} lang="en-KE">
    <header className={styles.hero}>
      <p className={styles.kicker}>Advertise</p>
      <h1 className={styles.title}>Put your event, release or brand in front of <span className={styles.mark}>the culture</span></h1>
      <p className={styles.lead}>Urban Gang Tour is an events and ticketing platform founded and run by Eugine Micah and Lucy Ogunde, with partner Hype Ola. Urban News is its newsroom, covering entertainment, music, screen, sport and culture in Kenya, East Africa and Global editions.</p>
      <a className={styles.primary} href="#enquiry">Ask for our rate card</a>
    </header>

    <section className={styles.section} aria-labelledby="formats-heading">
      <h2 id="formats-heading" className={styles.sectionTitle}>What you can book</h2>
      <ul className={styles.formats}>
        {PLACEMENTS.map(placement=><li key={placement.name} className={styles.card}>
          <h3>{placement.name}</h3>
          <p className={styles.where}>{placement.where}</p>
          <p>{placement.detail}</p>
        </li>)}
      </ul>
      <p className={styles.note}>Rates depend on the placement, the edition and the dates. <a href="#enquiry">Ask for our rate card</a> and we will reply with prices and availability.</p>
    </section>

    <section className={styles.section} aria-labelledby="audience-heading">
      <h2 id="audience-heading" className={styles.sectionTitle}>Who you reach</h2>
      <div className={styles.card}>
        <p>Urban News readers follow entertainment, music, screen, sport and culture in three editions: Kenya, East Africa and Global. Urban Gang Tour visitors come to find events, buy tickets and shop official merch.</p>
        <p>We do not publish audience figures on this page. Ask us, and we will share what we can measure for the placement you are considering.</p>
      </div>
    </section>

    <section className={styles.section} aria-labelledby="standards-heading">
      <h2 id="standards-heading" className={styles.sectionTitle}>How we keep advertising honest</h2>
      <ul className={styles.standards}>
        {STANDARDS.map(([name,detail])=><li key={name} className={styles.card}><h3>{name}</h3><p>{detail}</p></li>)}
      </ul>
      <p className={styles.note}>Read our <a href="/editorial-policy">editorial policy</a>. Selling tickets for your own event instead? <a href="/organizer/signup">List it on Urban Gang Tour</a>.</p>
    </section>

    <section id="enquiry" className={`${styles.section} ${styles.enquiry}`} aria-labelledby="enquiry-heading">
      <div className={styles.enquiryIntro}>
        <h2 id="enquiry-heading" className={styles.sectionTitle}>Ask for our rate card</h2>
        <p>Tell us what you would like to promote and when. The Urban Gang Tour team replies by email.</p>
        <p className={styles.small}>Prefer another route? Use our <a href="/contact-us">contact page</a>.</p>
      </div>
      <AdvertiseEnquiry/>
    </section>
  </article>;
}
