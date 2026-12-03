// Owned video files (/media-library/**.mp4|webm, /assets/video/**.mp4) served
// straight from Workers static assets with byte-range support, so a phone can
// start playback after the first few hundred kilobytes and seek anywhere.
// iOS Safari will not play a video whose server ignores Range at all.
// The file names are stable per film, so browsers may keep them for 30 days.
export const VIDEO_PATH = /^\/(?:media-library\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:mp4|webm|m4v)|assets\/video\/[A-Za-z0-9_.-]+\.mp4)$/;
const CACHE = 'public, max-age=2592000, stale-while-revalidate=86400';

/** Parses a single "bytes=a-b" / "bytes=a-" / "bytes=-n" range against a file size; null = not satisfiable. */
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start, end;
  if (m[1] === '') { const n = Number(m[2]); if (!n) return null; start = Math.max(0, size - n); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end && start < size ? {start, end} : null;
}

function headersFor(source, length) {
  const headers = new Headers();
  headers.set('Content-Type', source.headers.get('Content-Type') || 'video/mp4');
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', CACHE);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Length', String(length));
  const etag = source.headers.get('ETag'); if (etag) headers.set('ETag', etag);
  return headers;
}

/** Returns the video response, or null when the path is not an owned video (the app handles it). */
export async function serveVideo(request, env) {
  if (!['GET', 'HEAD'].includes(request.method) || !env?.ASSETS) return null;
  const url = new URL(request.url);
  if (!VIDEO_PATH.test(url.pathname)) return null;
  const range = request.headers.get('Range');
  const asset = await env.ASSETS.fetch(new Request(url.origin + url.pathname, {method: 'GET', headers: range ? {Range: range} : {}}));
  if (asset.status === 404) return null;
  if (!asset.ok) return asset;
  // Workers assets may already answer the range; pass it through with our headers.
  if (asset.status === 206) {
    const headers = headersFor(asset, Number(asset.headers.get('Content-Length') || 0));
    headers.set('Content-Range', asset.headers.get('Content-Range') || '');
    return new Response(request.method === 'HEAD' ? null : asset.body, {status: 206, headers});
  }
  const size = Number(asset.headers.get('Content-Length') || 0);
  if (!range || !size) {
    const headers = headersFor(asset, size);
    return new Response(request.method === 'HEAD' ? null : asset.body, {status: 200, headers});
  }
  const wanted = parseRange(range, size);
  if (!wanted) { await asset.body?.cancel(); return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes'}}); }
  const length = wanted.end - wanted.start + 1;
  const headers = headersFor(asset, length);
  headers.set('Content-Range', `bytes ${wanted.start}-${wanted.end}/${size}`);
  if (request.method === 'HEAD') { await asset.body?.cancel(); return new Response(null, {status: 206, headers}); }
  // Stream only the requested bytes: skip `start`, stop after `length`.
  let seen = 0;
  const body = asset.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      const from = Math.max(0, wanted.start - seen), to = Math.min(chunk.byteLength, wanted.end + 1 - seen);
      if (to > from) controller.enqueue(chunk.subarray(from, to));
      seen += chunk.byteLength;
      if (seen > wanted.end) controller.terminate();
    },
  }));
  return new Response(body, {status: 206, headers});
}
