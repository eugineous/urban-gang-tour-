import {schoolDownloadResponse} from '@/lib/server/school-photo-download';
import {downloadEligibleByUrl} from '@/lib/server/gallery-engagement';
import {publicGalleryAccess} from '@/lib/server/gallery-access';
import { mediaGet, mediaKey } from '@/lib/server/media';
import { hasPerm, verifyAdminSession } from '@/lib/server/session';
import { currentApprovedOrganizer } from '@/lib/server/organizer-session';
import { hasDb, q } from '@/lib/server/db';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { cached } from '@/lib/server/microcache';
import {getPublicPostPredicate} from '@/lib/server/editorial-publication';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {uploadedMediaIsPublic} from '@/lib/server/upload-publication';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ path: string[] }> };

async function serve(req: Request, context: Context, head = false): Promise<Response> {
  if (!rateLimit('media:' + clientIp(req), 240, 60_000, req)) return new Response('Too many requests', { status: 429 });
  const { path } = await context.params;
  const url = '/media/' + path.join('/');
  const key = mediaKey(url);
  if (!key) return new Response('Not found', { status: 404 });
  const [scope, owner] = key.split('/');
  let privateAsset = scope === 'documents';
  try {
    if (scope === 'documents') {
      if (!(await verifyAdminSession(req)) || !hasPerm(req, 'documents')) return new Response('Unauthorized', { status: 401 });
    } else if (scope === 'gallery') {
      // A withdrawal takes precedence over prior reads, byte ranges and ETags.
      privateAsset = true;
      const admin = await verifyAdminSession(req);
      if (!(admin && hasPerm(req, 'gallery'))) {
        if(new URL(req.url).searchParams.get('download')==='1'){
          const approval=hasDb()?await downloadEligibleByUrl(url):null;if(!approval)return new Response('Download not approved',{status:404,headers:{'Cache-Control':'private, no-store'}});
          if(!rateLimit('school-photo-download:'+clientIp(req),12,60000))return new Response('Too many requests',{status:429,headers:{'Cache-Control':'private, no-store'}});
          const photo=await mediaGet(url);if(!photo)return new Response('Not found',{status:404});
          const stamped=schoolDownloadResponse(approval,new Uint8Array(photo.value),photo.metadata.contentType);
          return head?new Response(null,{status:stamped.status,headers:stamped.headers}):stamped;
        }else{
        const rows = hasDb() && await q(publicGalleryAccess, [url]).catch(() => []);
        if (!rows || !rows.length) return new Response('Not found', {
          status: 404, headers: {'Cache-Control': 'private, no-store'}
        });
        }
      }
    } else if (scope === 'admin-stories') {
      // Both story and website editors use this upload scope. Knowing a draft
      // URL is not publication authority; do not expose private draft images.
      privateAsset = true; // publication changes must not leave browser caches
      const admin = await verifyAdminSession(req);
      if (!(admin && (hasPerm(req, 'content') || hasPerm(req, 'site_seo')))) {
        if (!hasDb()) return new Response('Not found', {status:404,headers:{'Cache-Control':'no-store'}});
        const published=await cached('media-story:'+(urbanNewsEnabled()?'urban-news:':'')+url,1000,async()=>{
          const posts = await q(`SELECT 1 FROM posts WHERE (image=$1 OR to_jsonb(posts)->'asset_manifest'->>'og'=$1) AND ${getPublicPostPredicate()} LIMIT 1`,[url]).catch(()=>[]);
          // Independent reads support installations before the additive CMS schema.
          const pages = posts.length ? [] : await q("SELECT 1 FROM website_pages WHERE published->>'image'=$1 LIMIT 1",[url]).catch(()=>[]);
          return posts.length>0||pages.length>0;
        },false);
        if (!published) return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
      }
    } else if (['admin-events','admin-products','admin-campaigns'].includes(scope)) {
      const permission=scope==='admin-events'?'events':scope==='admin-products'?'products':'ops_promos';
      if(await verifyAdminSession(req)&&hasPerm(req,permission))privateAsset=true;
      else if(!await uploadedMediaIsPublic(scope,url))return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
    } else if (scope === 'organizer-events') {
      let published = false;
      if (hasDb()) {
        const rows = await cached('media-event:' + url, 1000, () => q(`SELECT 1 FROM marketplace_events WHERE image=$1 AND status IN ('published','completed') LIMIT 1`, [url]).catch(() => []));
        published = rows.length > 0;
      }
      if (!published) {
        const admin = await verifyAdminSession(req);
        if (!(admin && hasPerm(req, 'marketplace'))) {
          const access = await currentApprovedOrganizer(req);
          if (!access.organizer || access.organizer.id !== owner) return new Response('Not found', { status: 404 });
        }
        privateAsset = true;
      }
    }
    const asset = await mediaGet(url);
    if (!asset) return new Response('Not found', { status: 404 });
    const etag = '"' + key.split('/').at(-2) + '"';
    const headers: Record<string, string> = {
      'Content-Type': asset.metadata.contentType,
      'Content-Length': String(asset.value.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': privateAsset ? 'private, no-store' : 'public, max-age=60',
      'ETag': etag,
      'Vary': 'Cookie',
      'Accept-Ranges':'bytes',
      'Content-Disposition': `${scope === 'documents'||new URL(req.url).searchParams.get('download')==='1' ? 'attachment' : 'inline'}; filename="${path.at(-1)}"`,
    };
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    const range=req.headers.get('range');
    if(range&&(!req.headers.get('if-range')||req.headers.get('if-range')===etag)){
      const match=/^bytes=(\d*)-(\d*)$/.exec(range),size=asset.value.byteLength;
      if(!match||!match[1]&&!match[2])return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size,'Cache-Control':'no-store'}});
      const suffix=match[1]==='',start=suffix?Math.max(0,size-Number(match[2])):Number(match[1]),end=suffix?size-1:match[2]?Math.min(Number(match[2]),size-1):size-1;
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start||suffix&&Number(match[2])===0)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size,'Cache-Control':'no-store'}});
      headers['Content-Range']=`bytes ${start}-${end}/${size}`;headers['Content-Length']=String(end-start+1);
      return new Response(head?null:asset.value.slice(start,end+1),{status:206,headers});
    }
    return new Response(head ? null : asset.value, { headers });
  } catch {
    return new Response('Media temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
export const GET = (req: Request, context: Context) => serve(req, context);
export const HEAD = (req: Request, context: Context) => serve(req, context, true);
