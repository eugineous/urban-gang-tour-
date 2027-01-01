import {getCloudflareContext} from '@opennextjs/cloudflare';
import type {WebsiteContent} from '@/lib/website-content';
type AboutProjection={published:WebsiteContent|null;seo:{title?:string;description?:string}};
export const aboutRelease=process.env.NEXT_PUBLIC_UGT_ABOUT_RENDERER_RELEASE;
export function privateAboutProjection():AboutProjection{
 const {ABOUT_PROJECTION}=getCloudflareContext().env as unknown as {ABOUT_PROJECTION?:AboutProjection};
 if(!ABOUT_PROJECTION||!Object.hasOwn(ABOUT_PROJECTION,'published')||!ABOUT_PROJECTION.seo)throw Error('missing_about_projection');
 return ABOUT_PROJECTION;
}
