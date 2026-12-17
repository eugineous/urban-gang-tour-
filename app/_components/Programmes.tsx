import studio from './Studio.module.css';
import Link from 'next/link';
import {experiences,impact,enquiry} from '@/lib/programmes';
import s from './Programmes.module.css';

type Entry = readonly [string,string,string];
const divisions:Entry[]=[
  ['Experiences','School tours, campus shows and festivals','/experiences'],
  ['Impact','Youth and community programmes','/impact'],
  ['Media','Urban News, films and conversations','/media'],
  ['Tickets','Find a show or sell tickets','/events'],
  ['Store','Official tour merchandise','/shop'],
  ['Partnerships','Sponsor or co-create a programme','/partnerships'],
];
export function Cards({entries,compact=false}:{entries:readonly Entry[],compact?:boolean}){
  return <div className={s.grid+(compact?' '+s.compact:'')}>{entries.map(([title,description,href])=>
    <Link className={s.tile} key={href} href={href}><strong>{title}</strong><b aria-hidden>↗</b><span>{description}</span></Link>)}</div>;
}
export function Divisions(){
  return <section className={studio.services}>
    <header><span>What we do</span><h2>Explore Urban Gang Tour</h2></header>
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
  </div><Link className={s.action} href={partner?'/partnerships':'/impact'}>{partner?'Discuss a partnership':'Explore UGT Impact'} →</Link></div></section>;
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
    {community?<Intro label="UGT Impact" title="Culture and community" image="g-trees" body="Explore proposed programmes for schools, youth groups and public institutions. Start with a local need, agree a pilot and decide together how to measure the results." cta="Discuss a pilot" href="/partnerships"/>:
    <Intro label="UGT Experiences" title="From school halls to festival stages" image="campus-rave" body="Choose a format for your audience. We coordinate hosts, performers and production around your venue, budget and timetable." cta="Plan a school tour" href="/experiences/schools"/>}
    <section className={s.block}><h2>{community?'Proposed programmes':'Choose an experience'}</h2>
      <Cards entries={(community?impact:experiences).map(p=>[p[1],p[4],base+'/'+p[0]])}/>
    </section>
    <Cards entries={community?[['Our work','Explore documented stops and films from the tour.','/our-work'],['Become a partner','Offer specialist support, coordination or funding.','/partnerships']]:[['Upcoming events','See dates, venues and ticket availability.','/events'],['Sell tickets','Register as an event organiser.','/organizer/signup'],['Community programmes','Plan a pilot with UGT Impact.','/impact']]}/>
  </div>;
}
export function Detail({item,community}:{item:typeof experiences[number]|typeof impact[number],community:boolean}){
  const school=item[0]==='schools';
  return <div className={'wrap '+s.page}>
    <Intro label={community?'UGT Impact · Proposed programme':'UGT Experiences'} title={item[1]} image={item[3]} body={item[4]} href={enquiry(item)} cta={community?'Propose a partnership':'Request a quote'}/>
    <section className={s.block}><h2>{community?'Plan a pilot':item[5]}</h2>
      {school&&<p><strong>From KES 250,000</strong> for the flagship school experience. We quote other formats individually. Location, audience size, duration, production and guest requirements determine the final price.</p>}
      <ul><li>{item[6]}</li><li>{item[7]}</li></ul>
      {community&&<p>Identify a local coordinator, the intended audience and any specialist support needed. Agree on measures such as attendance, participant feedback and next steps before launch.</p>}
      {item[2]==='school'&&<p>Before confirming, we agree on age-appropriate content, approved guests, supervision, crowd safety and emergency arrangements with the school. Filming and sponsor activities require prior permission. Please leave student details out of your enquiry.</p>}
    </section>
    {school&&<section className={s.block}><h2>A day on tour</h2><p>Hosts welcome the school, then a guest leads a career conversation. Students try a creative workshop before the talent showcase. A live set and awards close the day.</p>
      <Cards entries={experiences.filter(p=>['talent','inspire','discovery','campus'].includes(p[0])).map(p=>[p[5],p[4],'/experiences/'+p[0]])}/></section>}
    <Cards entries={[[community?'All impact programmes':'All experiences','Compare other formats.',community?'/impact':'/experiences'],['Our work','See past productions and watch the films.','/our-work'],[community?'Discuss this pilot':'Get a quote',item[5],enquiry(item)]]}/>
  </div>;
}

export function TourWork(){
  const projects=[
    ['School tours','loreto','/experiences/schools'],
    ['Campus shows','campus-rave','/experiences/campus'],
    ['Community programmes','g-trees','/impact'],
    ['Partner with us','crew','/partnerships'],
  ] as const;
  return <section className={studio.work}>
    <header><h2>On tour</h2><Link href="/our-work">All work ↗</Link></header>
    {projects.map(([title,image,href])=><Link href={href} key={href}>
      <div><img src={'/assets/gal/'+image+'.jpg'} alt="" loading="lazy" width="720" height="480"/></div>
      <span>{title} <b aria-hidden>↗</b></span>
    </Link>)}
  </section>;
}
