import type { Metadata } from 'next';
import OfficialMerchShop from '@/app/_components/merch/OfficialMerchShop';
import {FanMerchShelf} from '@/app/_components/merch/FanMerch';
export const metadata: Metadata = {
  robots: {index: false, follow: true},
  title: 'Official UGT Lookbook | Urban Gang Tour',
  description: 'Explore official UGT and event fan merchandise.',
  alternates: { canonical: '/shop/lookbook' },
};
export default function LookbookPage() { return <><OfficialMerchShop /><FanMerchShelf /></>; }
