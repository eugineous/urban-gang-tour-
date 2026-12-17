import {Intro,Cards} from '../_components/Programmes';
import s from '../_components/Programmes.module.css';
export const metadata={title:'Webinars | Urban Gang Tour Media',alternates:{canonical:'/webinars'}};
export default function Page(){
  return <div className={'wrap '+s.page}>
    <Intro label="Urban Gang Tour Media" title="Host a webinar" image="crew" body="Suggest a topic, audience and speaker. Together we’ll plan moderation, audience questions, access and recording permissions." cta="Plan a session" href="/book?type=partnership&programme=webinars#booking-enquiry"/>
    <Cards entries={[[ 'Event calendar','Check published dates and registration options.','/events'],['Young Voices','Explore the proposed youth discussion programme.','/impact/young-voices']]}/>
  </div>;
}
