import {SchoolActions} from './SchoolActions';
import {HOME_PRESENTERS} from './HomeFrontData';
import studio from './Studio.module.css';
import NextLink from 'next/link';
import DocumentLink from '@/ui/components/DocumentLink';
import {experiences,impact,enquiry} from '@/lib/programmes';
import s from './Programmes.module.css';

// Never use Next client navigation across renderer builds. Normal main is unchanged.
const BaseLink=process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE?DocumentLink:NextLink;
const Link=process.env.NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE?DocumentLink:BaseLink;
type Entry = readonly [string,string,string];
const divisions:Entry[]=[
  ['Experiences','School tours, campus shows and festivals','/experiences'],
  ['Impact','Youth and community programmes','/impact'],
  ['Gallery','Photos and films from the tour','/gallery'],
  ['Tickets','Find a show or sell tickets','/events'],
  ['Store','Official tour merchandise','/shop'],
  ['Partnerships','Sponsor or co-create a programme','/partnerships'],
];
export function Cards({entries,compact=false}:{entries:readonly Entry[],compact?:boolean}){
  return <div className={s.grid+(compact?' '+s.compact:'')}>{entries.map(([title,description,href])=>
    <Link className={s.tile} key={href} href={href}><strong>{title}</strong><b aria-hidden>↗</b><span>{description}</span></Link>)}</div>;
}
export function OpportunityRoutes(){
  return <nav aria-label="Plan an event or partnership" className={'wrap '+s.routes}>
    <strong>Work with us</strong>
    <a href="/experiences/schools">School tours 2027 ↗</a>
    <a href="/partnerships">Sponsors &amp; agencies ↗</a>
    <a href="/experiences/production">Hire our crew ↗</a>
  </nav>;
}
export function Divisions(){
  return <section className={studio.services}>
    <header><span>What we do</span><h2>Services</h2></header>
    {divisions.map(([title,description,href],index)=>
      <details key={href} name="tour-services" open={index===0}>
        <summary><small>00{index+1}</small>{title}</summary>
        <div><p>{description}</p><Link href={href}>Explore {title} ↗</Link></div>
      </details>)}
  </section>;
}
export function Band({partner=false}:{partner?:boolean}){
  return <section className={'wrap '+s.block}><div className={s.band}><div>
    <h2>{partner?'Partner with us':'Beyond the stage'}</h2>
    <p>{partner?'Bring a venue, expertise or funding. We’ll plan the programme, production and reporting together.':'What happens after the talent show? Explore mentorship, youth media and community projects for your school or county.'}</p>
  </div><Link className={s.action} href={partner?'/partnerships':'/impact'}>{partner?'Discuss a partnership':'Explore Urban Gang Tour Impact'} →</Link></div></section>;
}
export function Intro({label,title,body,image,cta,href}:{label:string,title:string,body:string,image:string,cta:string,href:string}){
  return <header className={s.hero}><div><p className={s.kicker}>{label}</p><h1>{title}</h1><p>{body}</p>
    <Link className={s.action} href={href}>{cta} →</Link></div>
    <img className={s.photo} src={'/assets/gal/'+image+'.jpg'} width="720" height="580" alt=""/>
  </header>;
}
export function Hub({community=false}:{community?:boolean}){
  const base=community?'/impact':'/experiences';
  return <div className={'wrap '+s.page}>
    {community?<Intro label="Urban Gang Tour Impact" title="Culture and community" image="g-trees" body="Explore proposed programmes for schools, youth groups and public institutions. Start with a local need, agree a pilot and decide together how to measure the results." cta="Discuss a pilot" href="/partnerships"/>:
    <Intro label="Urban Gang Tour Experiences" title="From school halls to festival stages" image="campus-rave" body="Choose a format for your audience. We coordinate hosts, performers and production around your venue, budget and timetable." cta="Plan a school tour" href="/experiences/schools"/>}
    <section className={s.block}><h2>{community?'Proposed programmes':'Choose an experience'}</h2>
      <Cards entries={(community?impact:experiences).map(p=>[p[1],p[4],base+'/'+p[0]])}/>
    </section>
    <Cards entries={community?[['Our work','Explore documented stops and films from the tour.','/our-work'],['Become a partner','Offer specialist support, coordination or funding.','/partnerships']]:[['Upcoming events','See dates, venues and ticket availability.','/events'],['Sell tickets','Register as an event organiser.','/organizer/signup'],['Community programmes','Plan a pilot with Urban Gang Tour Impact.','/impact']]}/>
  </div>;
}
export function Detail({item,community}:{item:typeof experiences[number]|typeof impact[number],community:boolean}){
  const school=item[0]==='schools';
  return <div data-school-brief={school||undefined} className={'wrap '+s.page+(school?' '+s.school:'')}>
    <Intro label={school?'Urban Gang Tour · 2027 high school brief':community?'Urban Gang Tour Impact · Proposed programme':'Urban Gang Tour Experiences'} title={item[1]} image={item[3]} body={item[4]} href={school?'/book?type=school&programme=schools&season=2027#booking-enquiry':enquiry(item)} cta={school?'Request a 2027 visit':community?'Propose a partnership':'Request a quote'}/>
    <section className={s.block}><h2>{community?'Plan a pilot':item[5]}</h2>
      {school&&<SchoolActions/>}
      {school&&<p><strong>From KES 250,000</strong> for the flagship school experience. We quote other formats individually. Location, audience size, duration, production and guest requirements determine the final price.</p>}
      {school?<><h3 className={s.offerTitle}>The 2027 programme</h3>
        <p className={s.offerNote}>The school agrees the activities, lineup and production in the quote. Environmental activities and Color Blast require separate school approval.</p>
        <dl className={s.schoolOffer} aria-label="School programme modules">
          <div><dt>Talent Day</dt><dd>Auditions, competitions and a grand finale across 12 talent categories.</dd></div>
          <div><dt>Inspire</dt><dd>Mentorship, confidence, leadership and personal growth.</dd></div>
          <div><dt>Green Impact</dt><dd>School clubs, tree planting and environmental action.</dd></div>
          <div><dt>Live show</dt><dd>MCs, DJs, musicians and creators.</dd></div>
          <div><dt>Full production</dt><dd>Nganya arrival, stage, sound, security, photo and video.</dd></div>
          <div><dt>Recognition</dt><dd>Certificates, prizes and awards.</dd></div>
          <div><dt>Color Blast</dt><dd>A vibrant school-wide celebration.</dd></div>
        </dl>
        <h3 className={s.offerTitle}>12 talent categories</h3>
        <p className={s.offerNote}>Dance · Singing · Modelling · Comedy · Spoken word · Rap · Drama · Acrobatics · Public speaking · News reading · Painting · Drawing</p>
      </>:<ul><li>{item[6]}</li><li>{item[7]}</li></ul>}
      {community&&<p>Identify a local coordinator, the intended audience and any specialist support needed. Agree on measures such as attendance, participant feedback and next steps before launch.</p>}
      {!school&&item[2]==='school'&&<p>Before confirming, we agree on age-appropriate content, approved guests, supervision, crowd safety and emergency arrangements with the school. Filming and sponsor activities require prior permission. Please leave student details out of your enquiry.</p>}
    </section>
    {item[0]==='production'&&<section className={s.block}>
      <h2>One production lead, from brief to wrap</h2>
      <p>Give us the full running order or one part of the show. We can source MCs, hype artists, DJs and dancers, coordinate sound and lighting, run rehearsals and direct the stage on the day.</p>
      <p>For coverage, agree on a shot list, interviews, edit lengths, delivery dates and usage rights before the cameras roll.</p>
      <a className={s.action} href="/book?type=partnership&role=agency#booking-enquiry">Send an agency brief →</a>
    </section>}
    {school&&<section className={s.block}>
      <h2>What students take away</h2>
      <p>A student can pitch a story, interview a guest, rehearse with a mentor or perform for peers. Students who prefer to work backstage can learn how a producer calls a show. Each group gets feedback and a practical next step.</p>
      <h2>A sample morning</h2>
      <ol>
        <li><strong>Before the visit</strong> · Teachers approve the theme, guests, activities and timetable.</li>
        <li><strong>9 am</strong> · Students rehearse in small groups with a creative professional. </li>
        <li><strong>10 am</strong> · Hosts introduce the showcase. Teachers can opt for a moderated audience vote.</li>
        <li><strong>11 am</strong> · Judges give feedback against agreed criteria. Teachers receive a recap with participation totals and ideas for the next club session.</li>
      </ol>
      <h2>Student safety and participation</h2>
      <p>Before confirming, the school and producer should name a supervising teacher and a production lead. Agree on accessible seating, quiet space, first aid, exits and who can stop the show. Report concerns to the supervising teacher immediately.</p>
      <p>Plan a camera-free option so students can take part without being photographed. Agree on required permissions before recording or sharing images. Ask the school to approve sponsor activities separately. For a photo removal request, email the album link to <a href="mailto:admin@urbangangtour.co.ke?subject=Photo%20removal">admin@urbangangtour.co.ke</a> without sending student details.</p>
      <h2>2027 school invitations</h2>
      <p>We welcome enquiries for talent days, career sessions and interschool showcases. Tell us your county, preferred term, approximate group size and learning goal. Dates are confirmed only after the school and our team agree on scope, safety and costs.</p>
      <p>For a previous visit, see <a href="/gallery/school-loreto">Loreto Kiambu Girls</a>. For a proposal, contact <a href="mailto:admin@urbangangtour.co.ke">admin@urbangangtour.co.ke</a> or <a href="tel:+254799886247">+254 799 886 247</a>; visit urbangangtour.co.ke/experiences/schools.</p>
      <div className={s.share}><a className={s.action} href="/book?type=school&programme=schools&season=2027#booking-enquiry">Request a 2027 visit →</a>
      <a className={s.action} href="/book?type=partnership&role=referral#booking-enquiry">Introduce a school →</a></div>
      <Cards entries={experiences.filter(p=>['talent','inspire','discovery','campus'].includes(p[0])).map(p=>[p[5],p[4],'/experiences/'+p[0]])}/></section>}
    <Cards entries={[[community?'All impact programmes':'All experiences','Compare other formats.',community?'/impact':'/experiences'],['Our work','See past productions and watch the films.','/our-work'],[community?'Discuss this pilot':'Get a quote',item[5],enquiry(item)]]}/>
  </div>;
}

export function TourWork(){
  const projects=[
    ['School tours','loreto','/experiences/schools'],
    ['Campus shows','campus-rave','/experiences/campus'],
    ['Talent showcases','g-winning','/experiences/talent'],
    ['Media production','xp-dance','/media'],
    ['Community programmes','g-trees','/impact'],
    ['Partner with us','crew','/partnerships'],
  ] as const;
  return <section className={studio.work}>
    <header><small>On tour in Kenya</small><h2>Featured projects</h2></header>
    {projects.map(([title,image,href])=><Link href={href} key={href}>
      <span>{title}</span>
      <div><img src={'/assets/gal/'+image+'.jpg'} alt="" loading="lazy" width="720" height="480"/><b aria-hidden>↗</b></div>
    </Link>)}
    <Link className={studio.all} href="/our-work">See all projects</Link>
  </section>;
}

export function TourQuestions(){
  const questions=[
    ['Where are my tickets?','Use the email address or phone number you entered at checkout.','Find my tickets','/my-tickets'],
    ['Can we book both hosts?','Tell us your date, venue and audience. The team will confirm availability and agree on a fee with you.','Book the hosts','/apply'],
    ['How do we arrange a school tour?','Choose a format and share your school’s location, audience size and preferred dates.','Explore school tours','/experiences/schools'],
    ['Can I sell tickets here?','Register as an organiser to get started with your event listing.','Register an event','/organizer/signup'],
  ];
  return <div className={studio.end}>
    <section className={studio.team}>
      <div><h2>Your hosts,<br/><em>on and off stage</em></h2><Link className={studio.all} href="/apply">Book us</Link></div>
      {HOME_PRESENTERS.map(host=><Link key={host.href} href={host.href}>
        <img src={host.image} loading="lazy" alt="" width="360" height="480" style={{objectPosition:host.objectPosition}}/>
        <span>{host.name}</span></Link>)}
    </section>
    <section className={studio.questions}>
      <h2>FAQ</h2>
      <div>{questions.map(([question,description,label,url])=>
        <details key={url} name="tour-questions"><summary>{question}</summary>
          <p>{description} <a href={url}>{label} ↗</a></p>
        </details>)}</div>
    </section>
  </div>;
}
