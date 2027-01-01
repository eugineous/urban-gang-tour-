import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {verifyAdminSession,isSuperAdmin,adminActor} from '@/lib/server/session';
import GalleryEngagementDesk from './GalleryEngagementDesk';
export const dynamic='force-dynamic';
export const metadata={title:'Gallery feedback | Urban Gang Tour Control Room',robots:{index:false,follow:false}};
export default async function Page(){
 const c=await cookies(),req=new Request('https://urbangangtour.co.ke/admin/gallery-engagement',{headers:{cookie:c.toString()}});
 const owner=process.env.CONTROL_ROOM_APPROVER?.trim().toLowerCase();
 if(!owner||!await verifyAdminSession(req)||!isSuperAdmin(req)||adminActor(req).trim().toLowerCase()!==owner)redirect('/admin');
 return <GalleryEngagementDesk/>;
}
