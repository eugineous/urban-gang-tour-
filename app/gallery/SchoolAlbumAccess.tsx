'use client';
import RestrictedSchoolAlbum,{useVerifiedRestrictedAvailability} from './RestrictedSchoolAlbum';
/** Mounted only inside an existing canonical school album; no separate destination,
 * bearer URL, or authentication gate for public photos. A failed availability read
 * never creates a code affordance. */
export default function SchoolAlbumAccess({slug}:{slug:string}){
 const available=useVerifiedRestrictedAvailability(slug,/^school-[a-z0-9-]+$/.test(slug));
 return <RestrictedSchoolAlbum slug={slug} restrictedAvailable={available} allowInvitationFragment={false}/>;
}
