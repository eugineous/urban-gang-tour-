import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import DownloadStatus from './DownloadStatus';
import styles from '../magazine.module.css';

export const dynamic='force-dynamic';
export const metadata:Metadata={
 title:'Your magazine download | Urban News Magazine',
 description:'Confirm your Urban News Magazine payment and download your issue.',
 alternates:{canonical:SITE.domain+'/magazine/success'},
 robots:{index:false,follow:false},
};
type Props={searchParams:Promise<Record<string,string|string[]|undefined>>};
export default async function MagazineSuccess({searchParams}:Props){
 const query=await searchParams;
 const raw=Array.isArray(query.ref)?query.ref[0]:query.ref;
 const ref=typeof raw==='string'&&/^ORD-[A-Z0-9-]{4,60}$/.test(raw)?raw:null;
 return <div className={'public-page '+styles.page}>
  <p className={styles.eyebrow}>Urban News Magazine</p>
  <h1 className={styles.title}>Your issue</h1>
  {ref?<DownloadStatus orderId={ref}/>:<div className={styles.status}><p>We could not read an order reference from this link. Open the link in your email, or your <a href="/magazine/library">magazine library</a>.</p></div>}
 </div>;
}
