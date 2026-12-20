import styles from '../_components/Programmes.module.css';
import {Cards} from '../_components/Programmes';

export const metadata={title:'Explore Urban Gang Tour',alternates:{canonical:'/explore'}};
const groups=[
  ['Read, watch and play',[
    ['Read Urban News','Catch up on music, culture and entertainment.','/news'],
    ['Watch highlights','See photos and films from the tour.','/gallery'],
    ['Play TV trivia','Answer the question on air and earn points.','/play']]],
  ['Come to a show',[
    ['Events','See upcoming dates and recent shows together.','/events'],
    ['My tickets','Open a ticket with its link or order reference.','/my-tickets'],
    ['Tour shop','Browse clothing and fan merchandise.','/shop']]],
  ['Meet the team',[
    ['About Urban Gang Tour','Meet the hosts and learn how the tour works.','/about'],
    ['Our work','See past projects and the teams behind them.','/our-work'],
    ['Membership','Compare benefits and join for 30 days.','/membership']]],
  ['Work with us',[
    ['School tours 2027','Share the school brief, explore costs or introduce a school.','/experiences/schools'],
    ['Event production','Hire our team for the full event, entertainment or coverage.','/experiences/production'],
    ['Campus shows and festivals','Choose a format for your audience.','/experiences'],
    ['Community programmes','Find a youth project to support.','/impact'],
    ['Sponsors and agencies','See deliverables and start a new or returning partnership.','/partnerships'],
    ['Book or contact us','Tell us about your event or send a question.','/book'],
    ['Sell tickets','Register as an event organiser.','/organizer/signup'],
    ['Advertise','Reach readers through Urban News.','/advertise']]]
] as const;

export default function Explore(){
  return <div className="wrap tour-directory">
    <h1>Explore Urban Gang Tour</h1>
    {groups.map(([title,entries])=><section className={styles.block} key={title}>
      <h2>{title}</h2><Cards entries={entries}/>
    </section>)}
  </div>;
}
