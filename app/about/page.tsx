import type { Metadata } from 'next';
import { metadataForPath, metadataForPathDynamic } from '@/app/_lib/seo';
import { structuredDataForPath } from '@/app/_lib/jsonld';
import { JsonLd } from '@/app/_components/JsonLd';
import { readWebsiteContent } from '@/lib/server/website-content';
import { WEBSITE_DEFAULTS } from '@/lib/website-content';
import { galleryCollection } from '@/data/gallery-collections';
import { HOME_PRESENTERS } from '@/app/_components/HomeFrontData';
import { PRESENTER_BIOGRAPHIES } from '@/ui/lib/presenter-biography';
import { FallbackImage } from '@/app/_components/FallbackImage';
import { MessageText } from '@/ui/i18n/MessageText';
import { marketingMessages } from '@/ui/i18n/catalogues/marketing';
import styles from './about.module.css';
import {aboutRelease,privateAboutProjection} from '@/lib/server/about-renderer-projection';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  if(!aboutRelease)return metadataForPathDynamic('/about');
 const base=metadataForPath('/about'),{title,description}=privateAboutProjection().seo;
 if(!title&&!description)return base;
 return {...base,title:title||base.title,description:description||base.description,
   openGraph:{...base.openGraph,title:title||base.openGraph?.title,description:description||base.openGraph?.description},
   twitter:{...base.twitter,title:title||base.twitter?.title,description:description||base.twitter?.description} };
}

const services = [
  { title:'Schools', body:'Talent showcases, cultural days, colour festivals and age-appropriate experiences.', href:'/experiences/schools', tag:'01', color:'pink' },
  { title:'Campus & live events', body:'Concerts, campus stages, festivals and live hosting built around the audience.', href:'/experiences', tag:'02', color:'yellow' },
  { title:'Production', body:'Running orders, sound checks, stage coordination, photography and video.', href:'/experiences/production', tag:'03', color:'blue' },
  { title:'Brand partnerships', body:'Work with us on a programme, activation or youth-focused event.', href:'/partnerships', tag:'04', color:'white' },
] as const;
const albums = ['machakos-campus','tibs-campus','tecno-uon'].flatMap(slug => {
  const album = galleryCollection(slug);
  return album ? [album] : [];
});

export default async function Page() {
  const published = aboutRelease?privateAboutProjection().published:await readWebsiteContent('/about');
  const copy = published ?? WEBSITE_DEFAULTS['/about'];
  const hero = galleryCollection('uon-mr-miss-2022')?.cover;
  return <>
    <JsonLd data={structuredDataForPath('/about')} />
    <div className={'wrap '+styles.about} lang="en-KE" data-section="about-reconstruction" data-about-release={aboutRelease||undefined}>
      <section className={styles.hero} aria-labelledby="about-heading">
        <div className={styles.intro}>
          <span className={styles.kicker}>Urban Gang Tour / Our story</span>
          <h1 id="about-heading">{published ? copy.title : <>We move <span>different.</span></>}</h1>
          <p>{published ? copy.summary : <MessageText catalogue={marketingMessages} message="about.summary"/>}</p>
          <div className={styles.actions}>
            <a className={styles.primary} href="/book">Plan your event <span aria-hidden>↗</span></a>
            <a className={styles.secondary} href="/events?period=past">See our work <span aria-hidden>↗</span></a>
          </div>
        </div>
        <figure className={styles.heroMedia}>
          {copy.image ? <FallbackImage src={copy.image} original={hero?.src || '/assets/gal/campus-rave.jpg'} alt="Urban Gang Tour" width={1200} height={800} loading="eager" decoding="async"/> :
            hero ? <FallbackImage src={hero.display} original={hero.src} srcSet={hero.srcSet||undefined} sizes="(max-width: 900px) 92vw, 50vw" width={hero.width} height={hero.height} alt="Mr & Miss University of Nairobi 2022 event archive" loading="eager" decoding="async" style={{objectPosition:hero.objectPosition}}/> : <img src="/assets/gal/campus-rave.jpg" alt="Urban Gang Tour event archive" width={1200} height={800}/>}
          <figcaption>{copy.image ? 'Urban Gang Tour' : 'From the archive · Mr & Miss UoN 2022'}</figcaption>
        </figure>
      </section>
      <section className={styles.story} aria-labelledby="about-story">
        <header><span className={styles.kicker}>The movement</span><h2 id="about-story">Our story.</h2></header>
        <div>{published ? copy.body.map((paragraph,index)=><p key={index}>{paragraph}</p>) : <><p><MessageText catalogue={marketingMessages} message="about.body.introduction"/></p><p><MessageText catalogue={marketingMessages} message="about.body.hosts"/></p></>}</div>
      </section>

      <section aria-labelledby="about-services">
        <div className={styles.heading}><div><span className={styles.kicker}>What we do</span><h2 id="about-services">Make it happen.</h2></div><a className={styles.textLink} href="/experiences">All experiences ↗</a></div>
        <div className={styles.services}>{services.map(item=><a key={item.href} className={styles.service} data-color={item.color} href={item.href}>
          <span className={styles.small}>/{item.tag} <span aria-hidden>↗</span></span><h3>{item.title}</h3><p>{item.body}</p>
        </a>)}</div>
      </section>

      <section aria-labelledby="about-people">
        <div className={styles.heading}><div><span className={styles.kicker}>On and off stage</span><h2 id="about-people">Meet the hosts.</h2></div><a className={styles.textLink} href="/book">Book the hosts ↗</a></div>
        <div className={styles.hosts}>{HOME_PRESENTERS.map((host,index)=>{
          const bio=index===0?PRESENTER_BIOGRAPHIES.eugine:PRESENTER_BIOGRAPHIES.lucy;
          return <a className={styles.host} key={host.href} href={host.href}>
            <div className={styles.hostPhoto}><FallbackImage src={host.image} original={index===0?'/assets/team/eugine.jpg':'/assets/team/lucy.jpg'} alt={host.name} width={360} height={480} loading="lazy" decoding="async" style={{objectPosition:host.objectPosition}}/></div>
            <div className={styles.hostBody}><h3>{host.name} <span aria-hidden>↗</span></h3><p>{bio.position}</p></div>
          </a>;
        })}</div>
      </section>

      <section aria-labelledby="about-work">
        <div className={styles.heading}><div><span className={styles.kicker}>Real moments. Real work.</span><h2 id="about-work">From the archive.</h2></div><a className={styles.textLink} href="/gallery">Open the gallery ↗</a></div>
        <div className={styles.work}>{albums.map(({slug,title,category,cover})=><a className={styles.workCard} key={slug} href={'/gallery/'+slug}>
          <div className={styles.workImage}><FallbackImage src={cover.display} original={cover.src} srcSet={cover.srcSet||undefined} sizes="(max-width:700px) 92vw, 32vw" alt="" width={cover.width} height={cover.height} loading="lazy" decoding="async" style={{objectPosition:cover.objectPosition}}/></div>
          <div className={styles.workBody}><span>{category} · Archive</span><h3>{title} <span aria-hidden>↗</span></h3></div>
        </a>)}</div>
        <div className={styles.actions}><a href="/our-work" className={styles.textLink}>More of our work ↗</a><a href="/tour-stops" className={styles.textLink}>Tour events ↗</a></div>
      </section>

      <section className={styles.planning} aria-labelledby="programme-brief">
        <div>
          <span className={styles.kicker}>Planning a show</span>
          <h2 id="programme-brief">Who does what on the day?</h2>
          <p>We can host a single stage or coordinate the full event, from the running order and sound checks to performers, photography and video.</p>
          <p>For school shows, we agree on supervision, age-appropriate content and emergency arrangements with the school. Filming and sponsor activities need prior permission. Please leave student details out of enquiries.</p>
        </div>
        <div className={styles.planningActions}>
          <a className={styles.primary} href="/book">Start an enquiry ↗</a>
          <a className={styles.secondary} href="/experiences/schools">School programme</a>
          <a className={styles.secondary} href="/partnerships">Brand partnerships</a>
        </div>
      </section>
      {copy.faqs.length>0 && <section className={styles.faqs} aria-labelledby="about-faq"><h2 id="about-faq">Frequently asked questions</h2>{copy.faqs.map(({question,answer},i)=><details key={i}><summary>{question}</summary><p>{answer}</p></details>)}</section>}
    </div>
  </>;
}
