import {Intro} from '../_components/Programmes';
import s from '../_components/Programmes.module.css';
export const metadata={title:'Podcasts | Urban Gang Tour Media',alternates:{canonical:'/podcasts'}};
export default function Page(){
  return <div className={'wrap '+s.page}>
    <Intro label="Urban Gang Tour Media · In development" title="Podcasts" image="crew" body="Help develop a series with our hosts. We agree guest consent, editorial direction and sponsorship terms before recording." cta="Discuss a series" href="/book?type=partnership&programme=podcasts#booking-enquiry"/>
    <section className={s.block}><h2>Proposed series</h2><div className={s.grid}>
      {['Urban Gang Tour Unfiltered|Candid conversations about growing up in Kenya.','Young Voices|Students and young creators discuss identity and ambition.','Behind the Stage|Artists and crew unpack a live production.','The Entrepreneur Sessions|Founders talk through their first sales and setbacks.'].map(line=>{
        const [name,copy]=line.split('|');
        return <article className={s.tile} key={name}><strong>{name}</strong><span>{copy}</span></article>;
      })}
    </div></section>
  </div>;
}
