import {getCloudflareContext} from '@opennextjs/cloudflare';
import type {photoWindow,publishedMediaWindow} from './gallery-window';
import type {InstagramPublicIndex} from '@/lib/instagram-public.mjs';
type Projection={photos:Awaited<ReturnType<typeof photoWindow>>|null;films:Awaited<ReturnType<typeof publishedMediaWindow>>|null;instagram:InstagramPublicIndex|null};
export const galleryRelease=process.env.NEXT_PUBLIC_UGT_GALLERY_RENDERER_RELEASE;
export function privateGalleryProjection():Projection{const {GALLERY_PROJECTION}=getCloudflareContext().env as unknown as {GALLERY_PROJECTION?:Projection};if(!GALLERY_PROJECTION)throw Error('missing_gallery_projection');return GALLERY_PROJECTION;}
