import type { Metadata } from 'next';
import ColorBlastShop from '@/app/_components/merch/ColorBlastShop';
import {FanMerchShelf} from '@/app/_components/merch/FanMerch';
export const metadata: Metadata = {
  title: 'Color Blast Lookbook | Urban Gang Tour',
  description: 'Explore the official Color Blast and event fan merchandise designs.',
  alternates: { canonical: '/shop/lookbook' },
};
export default function LookbookPage() { return <><ColorBlastShop /><FanMerchShelf /></>; }
