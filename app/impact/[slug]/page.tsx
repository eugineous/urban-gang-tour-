import {notFound} from 'next/navigation';
import {impact as items} from '@/lib/programmes';
import {Detail} from '../../_components/Programmes';

type Props={params:Promise<{slug:string}>};
export function generateStaticParams(){return items.map(([slug])=>({slug}));}
function find(slug:string){return items.find(p=>p[0]===slug)??notFound();}
export async function generateMetadata({params}:Props){
  const p=find((await params).slug);
  return {title:p[1]+' | Urban Gang Tour Impact',description:p[4],alternates:{canonical:'/impact/'+p[0]}};
}
export default async function Page({params}:Props){
  return <Detail community={true} item={find((await params).slug)}/>;
}
