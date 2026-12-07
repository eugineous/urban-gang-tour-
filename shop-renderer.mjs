import shopApp from './.open-next/worker.js';

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, {status: 405});
    if (url.pathname.startsWith('/__ugt_shop/_next/static/')) {
      url.pathname = url.pathname.slice('/__ugt_shop'.length);
      return env.ASSETS.fetch(new Request(url, request));
    }
    if (url.pathname.startsWith('/merch/official/')) return env.ASSETS.fetch(request);
    const page = url.pathname === '/shop' || url.pathname.startsWith('/shop/') ||
      url.pathname === '/cart' || (url.pathname === '/checkout' && !url.searchParams.has('event'));
    if (!page) return new Response(null, {status: 404});
    return shopApp.fetch(request, env, ctx);
  },
};
