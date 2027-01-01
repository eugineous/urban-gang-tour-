import {Cards,Intro} from '../_components/Programmes';
import s from '../_components/Programmes.module.css';
export const metadata={title:'Urban Gang Tour Media',alternates:{canonical:'/media'}};
export default function Page(){
  return <div className={'wrap '+s.page}>
    <Intro label="Urban Gang Tour Media" title="On screen and on stage" image="xp-dance" body="Watch our tour films and performances, or bring a production idea to the team." href="/gallery?type=videos" cta="Watch our films"/>
    <Cards entries={[
      ['Original productions','Watch performances and films from the tour.','/gallery?type=videos'],
      ['Podcasts','Explore proposed series and sponsorships.','/podcasts'],
      ['Webinars','Plan a moderated online discussion.','/webinars'],
      ['Production enquiries','Brief the team on an original production.','/book?type=partnership&programme=production-media#booking-enquiry'],
      ['Brand promotion','Discuss a clearly labelled paid campaign.','/book?type=partnership&role=brand#booking-enquiry'],
      ['Urban News Magazine','Explore monthly issues and your magazine library.','/magazine']
    ]}/>
  </div>;
}
