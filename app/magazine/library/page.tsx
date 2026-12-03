import type {Metadata} from 'next';
import {SITE} from '@/lib/site';
import Library from './Library';
import styles from '../magazine.module.css';

export const dynamic='force-dynamic';
export const metadata:Metadata={
 title:'Your magazine library | Urban News Magazine',
 description:'Download the Urban News Magazine issues you have bought.',
 alternates:{canonical:SITE.domain+'/magazine/library'},
 robots:{index:false,follow:false},
};
export default function MagazineLibrary(){
 return <div className={'public-page '+styles.page}>
  <p className={styles.eyebrow}>Urban News Magazine</p>
  <h1 className={styles.title}>Your library</h1>
  <p className={styles.lede}>Every issue you buy stays yours. Signed in, your issues are listed here; bought as a guest, use the order reference from your payment email.</p>
  <Library/>
 </div>;
}
