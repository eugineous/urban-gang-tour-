import {Pool} from '@neondatabase/serverless';
import * as catalogue from './data/official-merch.ts';
import {replaceColorBlast} from './lib/official-merch-replacement.mjs';

const stageKey = 'catalogue-official-cutover/pending-v1';
const statusKey = 'catalogue-official-cutover/status-v1';

async function applyStagedCutover(env) {
  const enabled = await env.UGT_MEDIA?.get(stageKey, 'json');
  if (!enabled || enabled.collection !== 'official-ugt-v1' || typeof enabled.id !== 'string' ||
    !/^[a-z0-9-]{1,64}$/.test(enabled.id) || !Number.isFinite(enabled.expiresAt) || enabled.expiresAt <= Date.now()) return;
  const status = await env.UGT_MEDIA.get(statusKey, 'json');
  if (status?.id === enabled.id) return;
  let result;
  try {
    if (!env.DATABASE_URL) throw new Error('database_binding_unavailable');
    const pool = new Pool({connectionString: env.DATABASE_URL, max: 1});
    try {
      const client = await pool.connect();
      try { result = {ok: true, ...await replaceColorBlast(client, catalogue)}; }
      finally { client.release(); }
    } finally { await pool.end(); }
  } catch (error) {
    const code = error instanceof Error ? error.message.split(':')[0] : '';
    result = {ok: false, error: /^(database_binding_unavailable|replacement_[a-z_]+|expected_active_made_to_order_product_required)$/.test(code) ? code : 'official_cutover_failed'};
    console.error('[official-merch-cutover]', result.error);
  }
  await env.UGT_MEDIA.put(statusKey, JSON.stringify({id: enabled.id, ...result}));
}

export function wrapLiveWorker(live, homepageChunk) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const path = url.pathname;
      const read = request.method === 'GET' || request.method === 'HEAD';
      if (read && url.origin === 'https://urbangangtour.co.ke' && homepageChunk?.path === path) {
        return new Response(request.method === 'HEAD' ? null : homepageChunk.code, {headers: {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
        }});
      }
      // Render all HTML and RSC with the main app so the header, catalogue
      // and checkout share one release. Keep older open tabs' assets working.
      const shopAsset = path.startsWith('/merch/official/') || path.startsWith('/__ugt_shop/_next/static/');
      if (read && url.origin === 'https://urbangangtour.co.ke' && shopAsset) {
        try {
          const response = await env.SHOP_RENDERER.fetch(request);
          if (response.status < 500) return response;
          console.warn('[shop-renderer] response status', response.status);
        } catch { console.warn('[shop-renderer] unavailable'); }
      }
      if (read && url.origin === 'https://urbangangtour.co.ke' && (path === '/cart' || path === '/checkout')) {
        const response = await live.fetch(request, env, ctx);
        const headers = new Headers(response.headers);
        headers.set('Cache-Control', 'private, no-store');
        headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
        return new Response(response.body, {status: response.status, headers});
      }
      return live.fetch(request, env, ctx);
    },
    async scheduled(controller, env, ctx) {
      ctx.waitUntil(applyStagedCutover(env).catch(() => console.error('[official-merch-cutover] staging unavailable')));
      return live.scheduled(controller, env, ctx);
    },
  };
}
