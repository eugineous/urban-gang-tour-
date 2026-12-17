import {Cards,Intro} from '../_components/Programmes';
import s from '../_components/Programmes.module.css';

export const metadata={title:'Partner with Urban Gang Tour Africa',description:'Propose a school, community, media or brand partnership with Urban Gang Tour.',alternates:{canonical:'/partnerships'}};
export default function Page(){
  return <div className={'wrap '+s.page}>
    <Intro label="Urban Gang Tour Partnerships" title="What could we build together?" image="crew" body="Your organisation can introduce a community, offer a venue, contribute expertise or fund a programme. We handle creative planning, production and reporting." href="/book?type=partnership#booking-enquiry" cta="Discuss a partnership"/>
    <section className={s.block}><h2>Choose your role</h2>
      <Cards entries={[
        ['Institutional partner','Connect a school, campus or county team with a programme.','/book?type=partnership&role=institution#booking-enquiry'],
        ['Sponsor','Fund an experience or provide equipment and services.','/book?type=partnership&role=sponsor#booking-enquiry'],
        ['Brand activation','Plan a live launch or campaign with our production team.','/book?type=partnership&role=brand#booking-enquiry'],
        ['Technical partner','Bring qualified facilitators or specialist training.','/book?type=partnership&role=technical#booking-enquiry'],
        ['Media partner','Produce a series or collaborate on distribution.','/book?type=partnership&role=media#booking-enquiry'],
        ['Advertising','Explore paid placements and editorial boundaries.','/advertise'],
      ]}/>
    </section>
    <section className={s.block}><h2>From first call to pilot</h2><ol>
      <li>Tell us who you want to reach and what needs to change. An introduction can be enough to start.</li>
      <li>Agree on responsibilities, funding, safety, permissions and how we’ll measure the work.</li>
      <li>Run one pilot, review feedback with participants and decide together whether to expand.</li>
    </ol></section>
    <Cards entries={[[ 'Community pilots','Review proposed Urban Gang Tour Impact programmes.','/impact'],['School tours','Compare formats and costs.','/experiences/schools'],['Our work','Watch the tour archive.','/our-work'],['Partner resources','Access existing documents and contact options.','/partners']]}/>
  </div>;
}
