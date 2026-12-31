import {photoWindow} from '@/lib/server/gallery-window';
import { NextResponse } from 'next/server';
import { hasDb } from '@/lib/server/db';
import { rateLimit, clientIp, PUBLIC_READ_NETWORK_LIMIT } from '@/lib/server/ratelimit';
import {publishedGallery} from '@/lib/server/published-gallery';
import { GALLERY_ARCHIVE } from '@/lib/gallery-archive';

// Published-only gallery DTO. The page uses the same reader, with five-second
// coalescing, but a failed refresh never becomes a successful empty list. No retired
// frontend bridge or intermediary cache is needed to display admin uploads.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE_HEADERS = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  // Loose: a public read that every page load makes, and a whole venue shares
  // one IP. The strict budget is per-device — see ratelimit.ts.
  if (!rateLimit('site-gallery:' + clientIp(req), 60, 60_000, req, PUBLIC_READ_NETWORK_LIMIT)) {
    return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  }
  const params = new URL(req.url).searchParams;
  if (params.get('view') === 'photos') {
    try {
      const page=await photoWindow(params.get('after'),params.get('q')||'');
      return NextResponse.json({ok:true,verified:true,...page},{headers:CACHE_HEADERS});
    } catch(error) {
      const bad=error instanceof Error&&error.message==='invalid_photo_cursor';
      return NextResponse.json({ok:false,error:bad?'invalid_photo_cursor':'gallery_unavailable'},
        {status:bad?400:503,headers:CACHE_HEADERS});
    }
  }
  try {
    if (!hasDb()) return NextResponse.json({ ok: true, source: 'archive', photos: GALLERY_ARCHIVE }, { headers: CACHE_HEADERS });
    const photos = await publishedGallery({strict:true});
    return NextResponse.json({ ok: true, verified:true, source: 'published', photos }, { headers: CACHE_HEADERS });
  } catch {
    // A genuinely empty successful query is distinct from a failed query;
    // never resurrect retired gallery records or imply an empty database.
    return NextResponse.json({ok:false,error:'gallery_unavailable'},{status:503,headers:CACHE_HEADERS});
  }
}
