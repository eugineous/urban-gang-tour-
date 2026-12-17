import {Cards,Intro} from '../_components/Programmes';
import s from '../_components/Programmes.module.css';
export const metadata={title:'Urban Gang Tour Media',alternates:{canonical:'/media'}};
export default function Page(){
  return <div className={'wrap '+s.page}>
    <Intro label="Urban Gang Tour Media" title="On screen and on stage" image="xp-dance" body="Read Urban News for music, culture and entertainment coverage. Watch our tour films or bring a production idea to the team." href="/news" cta="Read Urban News"/>
    <Cards entries={[
      ['Original productions','Watch performances and films from the tour.','/watch'],
      ['Podcasts','Explore proposed series and sponsorships.','/podcasts'],
      ['Webinars','Plan a moderated online discussion.','/webinars'],
      ['Production enquiries','Brief the team on an original production.','/book?type=partnership&programme=production-media#booking-enquiry'],
      ['Advertise','Discuss a clearly labelled paid campaign.','/advertise'],
      ['Editorial policy','How Urban News handles sources and corrections.','/editorial-policy']
    ]}/>
  </div>;
}
