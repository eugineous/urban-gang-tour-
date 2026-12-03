import {permanentRedirect} from 'next/navigation';
import {watchRedirectTarget} from '@/lib/shared/video-library';
// /watch is now the Videos view of the gallery: one canonical page for every
// film (308, so old links, shares and bookmarks keep working). Old deep links
// land on the same film: ?clip=<media id> and ?managed=<upload id>.
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{clip?:string|string[];managed?:string|string[]}>}){
 permanentRedirect(watchRedirectTarget(await searchParams));
}
