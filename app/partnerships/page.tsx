import {Cards,Intro} from '../_components/Programmes';
import s from '../_components/Programmes.module.css';

export const metadata={title:'Sponsorship, agencies and event services | Urban Gang Tour',description:'Commission a live event in Kenya, sponsor a youth programme or introduce a school. See past productions and agree what your team will receive.',alternates:{canonical:'/partnerships'}};
const roles=[
  ['Sponsor a programme','Fund a workshop, a showcase or a series of school visits. Agree on recognition, a participation target and the report you need.','sponsor','Discuss sponsorship'],
  ['Brief us as an agency','Keep the client relationship. Give us the production brief and we’ll scope crew, performers, content rights and delivery dates under your direction.','agency','Send an agency brief'],
  ['Launch a brand campaign','Bring a product to a campus or public event. Plan a demonstration, a live set and a recap film with agreed usage rights.','brand','Plan an activation'],
  ['Introduce a school','Connect us with an adult decision-maker for the 2027 programme. You can forward the school brief without sharing anyone’s contact details.','referral','Offer an introduction'],
  ['Collaborate on a project','Contribute a venue, specialist facilitators or distribution. Tell us what you can provide and what you need our team to handle.','technical','Propose a collaboration'],
  ['Return for another season','Tell us which project we worked on, what changed and which results matter this time. Ask for a recap, a new date or a wider rollout.','returning','Continue a partnership'],
] as const;

export default function Page(){
  return <div className={'wrap '+s.page}>
    <Intro label="Schools · Sponsors · Agencies" title="Work with Urban Gang Tour" image="crew" body="We produce live shows and tell the stories behind them. Hire a host, commission the entire event or help a young performer get their first audience." href="#ways-to-work" cta="Choose how to work with us"/>
    <section className={s.block} id="ways-to-work"><h2>What do you have in mind?</h2>
      <div className={s.paths}>{roles.map(([title,copy,role,action])=><article key={role}>
        <h3>{title}</h3><p>{copy}</p>
        <div>{role==='referral'&&<a href="/experiences/schools">2027 school brief ↗</a>}
          <a href={'/book?type=partnership&role='+role+'#booking-enquiry'}>{action} →</a></div>
      </article>)}</div>
    </section>
    <section className={s.block}><h2>Hire the team</h2>
      <Cards entries={[
        ['Full event production','We coordinate suppliers, production, rehearsals, stage cues and the final handover.','/experiences/production'],
        ['Hosts and performers','Book MCs, hype artists, DJs, dancers or a live act for one part of your event.','/book?type=hosts#booking-enquiry'],
        ['Photography and film','Commission interviews, a photo selection or a highlight edit. Agree on filming permissions and delivery formats.','/book?type=partnership&programme=production-media&role=media#booking-enquiry'],
      ]}/>
    </section>
    <section className={s.block}><h2>What a sponsor receives</h2>
      <ol>
        <li><strong>Before the show.</strong> A written scope, itemised quote, named responsibilities, audience plan and agreed measures of success.</li>
        <li><strong>On the day.</strong> The agreed activities, approved acknowledgements and a record of what the crew delivered.</li>
        <li><strong>Afterwards.</strong> A comparison of planned and actual participation, anonymised feedback, cleared media where agreed and a recommendation for the next event.</li>
      </ol>
      <p>Schools approve activities, guests and recognition in advance. Sponsors receive no student contact lists. Recording and publishing require separate permissions. Sponsorship does not buy editorial coverage.</p>
      <a className={s.action} href="/our-work">See past productions ↗</a>
    </section>
    <Cards entries={[
      ['Institutional partner','Plan a programme with a school, campus or county.','/book?type=partnership&role=institution#booking-enquiry'],
      ['Community pilots','Review proposed projects and discuss a pilot.','/impact'],
      ['Brand promotion','Discuss a campaign, event or launch and agree on scope and usage rights.','/book?type=partnership&role=brand#booking-enquiry'],
    ]}/>
  </div>;
}
