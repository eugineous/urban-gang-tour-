// to_jsonb keeps older installations without a removal column compatible.
// Do not cache this decision. A photo can be withdrawn between range requests.
export const publicGalleryAccess = "SELECT 1 FROM gallery_photos WHERE url=$1 AND published=true AND to_jsonb(gallery_photos)->>'removed_at' IS NULL LIMIT 1";
