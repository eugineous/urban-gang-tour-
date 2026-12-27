import type {Metadata} from 'next';
import OrderLookup from './OrderLookup';
export const metadata:Metadata={title:'Track your order | Urban Gang Tour',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function Tracking({searchParams}:{searchParams:Promise<{ref?:string}>}){
 const {ref}=await searchParams;
 const id=typeof ref==='string'&&/^ORD-[A-Z0-9-]{4,40}$/.test(ref)?ref:'';
 return <OrderLookup key={id} initialId={id}/>;
}
