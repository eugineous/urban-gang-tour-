import {notFound} from 'next/navigation';
import {experiences as items} from '@/lib/programmes';
import {Detail} from '../../_components/Programmes';

type Props={params:Promise<{slug:string}>};
export function generateStaticParams(){return items.map(([slug])=>({slug}));}
function find(slug:string){return items.find(p=>p[0]===slug)??notFound();}
export async function generateMetadata({params}:Props){
  const p=find((await params).slug);
  return {title:p[1]+' | Urban Gang Tour Experiences',description:p[4],alternates:{canonical:'/experiences/'+p[0]}};
}
export default async function Page({params}:Props){
  return <Detail community={false} item={find((await params).slug)}/>;
}
