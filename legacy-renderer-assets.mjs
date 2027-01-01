// The old renderer services retain the exact asset bytes their open tabs request.
// Do not forward HTML, RSC, credentials, writes, or scheduled cutover logic.
const origins=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const safeStatuses=new Set([200,206,304,416]);
const safeHeaders=['accept','range','if-none-match','if-modified-since','if-range'];
export function withLegacyRendererAssets(live){
  return {
    ...live,
    async fetch(request,env,ctx){
      const url=new URL(request.url);
      const path=url.pathname;
      if(!['GET','HEAD'].includes(request.method)||!origins.has(url.origin)||
          /%(?:2f|5c|2e|25)|\\/i.test(path))return live.fetch(request,env,ctx);
      const shop=path.startsWith('/__ugt_shop/_next/static/')||path.startsWith('/merch/official/');
      const front=path.startsWith('/__ugt_front/_next/static/')||path==='/events/mr-miss-uon-2026.jpg';
      const binding=shop?env.SHOP_RENDERER:front?env.FRONT_RENDERER:null;
      if(!binding)return live.fetch(request,env,ctx);
      const headers=new Headers();
      for(const name of safeHeaders){
        const value=request.headers.get(name);
        if(value!==null)headers.set(name,value);
      }
      // Public asset identity is its path, not query/cookie or a private API.
      url.search='';
      try{
        const response=await binding.fetch(new Request(url,{method:request.method,headers,redirect:'manual'}));
        if(safeStatuses.has(response.status)&&!response.headers.has('location')){
          const outHeaders=new Headers(response.headers);
          outHeaders.delete('set-cookie');outHeaders.delete('clear-site-data');
          return new Response(request.method==='HEAD'||response.status===304?null:response.body,
            {status:response.status,statusText:response.statusText,headers:outHeaders});
        }
      }catch{}
      return live.fetch(request,env,ctx);
    },
  };
}
