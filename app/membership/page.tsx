import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import {JsonLd} from '@/app/_components/JsonLd';
import {MEMBERSHIP_TIERS,isMembershipTier} from '@/lib/shared/membership';
import JoinForm from './JoinForm';
import styles from './membership.module.css';

const URL=`${SITE.domain}/membership`;
export const metadata:Metadata={
 title:'Join the Urban Gang from KES 5 | Urban Gang Tour membership',
 description:'Become an Urban Gang member from KES 5: Fan, Insider or VIP. Member number, early ticket drops, giveaways and members-only updates. Pay with M-PESA or card.',
 alternates:{canonical:URL},
 openGraph:{type:'website',siteName:SITE.name,title:'Join the Urban Gang from KES 5',description:'Fan KES 5 · Insider KES 50 · VIP KES 100. Pay with M-PESA or card.',url:URL,images:[{url:SITE.defaultOg}]},
};
type Props={searchParams:Promise<{tier?:string}>};

export default async function MembershipPage({searchParams}:Props){
 const wanted=(await searchParams).tier;
 return <section className={`wrap ${styles.page}`}>
  <JsonLd data={{'@context':'https://schema.org','@type':'ProgramMembership','name':'Urban Gang membership','url':URL,'hostingOrganization':{'@id':`${SITE.domain}/#org`},
   'offers':MEMBERSHIP_TIERS.map(tier=>({'@type':'Offer','name':tier.name,'price':String(tier.priceKes),'priceCurrency':'KES','url':URL,'availability':'https://schema.org/InStock'}))}}/>
  <div className={styles.intro}>
   <p className={styles.eyebrow}>Urban Gang membership</p>
   <h1>Join the Gang from KES 5.</h1>
   <p>Pick a level, pay with M-PESA or card, and get your Urban Gang member number by email. Every membership runs for 30 days.</p>
  </div>
  <JoinForm initialTier={isMembershipTier(wanted)?wanted:'insider'}/>
 </section>;
}
