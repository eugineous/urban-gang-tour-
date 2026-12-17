import {TourExamples} from '@/ui/components/TourExamples';
import {Band,Intro} from '../_components/Programmes';
import s from '../_components/Programmes.module.css';
export const metadata={title:'Our work | Urban Gang Tour',alternates:{canonical:'/our-work'}};
export default function Page(){
  return <><div className={'wrap '+s.page}><Intro label="Our work" title="On tour in Kenya" image="loreto" body="See how a school visit became an episode, follow a campus show and go behind the scenes at a university product launch." href="/tour-stops" cta="Browse tour stops"/></div><TourExamples/><Band partner/></>;
}
