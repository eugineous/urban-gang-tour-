import timeline from '@/ui/data/tour-timeline.json';
import {TourExamples} from '@/ui/components/TourExamples';
import {Band,Intro,Cards} from '../_components/Programmes';
import s from '../_components/Programmes.module.css';
export const metadata={title:'Our work | Urban Gang Tour',alternates:{canonical:'/our-work'}};
export default function Page(){
  return <><div className={'wrap '+s.page}><Intro label="Our work" title="On tour in Kenya" image="loreto" body="See how a school visit became an episode, follow a campus show and go behind the scenes at a university product launch." href="/tour-stops" cta="Browse tour stops"/></div><TourExamples/>
    <section className={'wrap '+s.block}><h2>Schools we’ve visited</h2>
      <div className={s.archive}>{timeline.entries.filter(stop=>stop.status==='completed'&&stop.image).map(stop=>
        <a key={stop.id} href={'/gallery/school-'+stop.id}><img src={stop.image!} loading="lazy" alt=""/>{stop.name} ↗</a>)}</div>
      <p><a href="/experiences/schools">Share the 2027 school brief →</a></p>
    </section>
    <section className={'wrap '+s.block}><h2>Brand launches in the archive</h2>
      <Cards entries={[
        ['Infinix Hot 30 at KICC','See the Nairobi launch and live appearances.','/gallery/infinix-kicc'],
        ['Tecno Spark 10 at the University of Nairobi','See the stage build, live performances and launch films.','/gallery/tecno-uon'],
        ['Worked together before?','Request a recap or discuss the next edition.','/book?type=partnership&role=returning#booking-enquiry'],
      ]}/>
    </section><Band partner/></>;
}
