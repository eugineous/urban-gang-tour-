// Resolve legacy directory links in one hop. Preserve query filters and
// campaign tags. Dedicated resources and transaction endpoints stay intact.
const aliases=new Map([
  ['/experience','/experiences'],['/tour','/experiences'],
  ['/clients','/our-work'],['/work-with-us','/partnerships'],
  ['/apply','/book'],['/contact','/book'],['/contact-us','/book'],
  ['/portfolio','/gallery'],['/tour-stops','/events']
]);

export function frontPage(url){
  return /^\/(?:about|search|experiences(?:\/[a-z-]+)?|impact(?:\/[a-z-]+)?|media|partnerships|our-work|podcasts|webinars|book)?$/.test(url.pathname);
}

export function deskPage(url){
  return url.pathname==='/admin'&&['Pipeline','Bookings'].includes(url.searchParams.get('tab'));
}

// Meta verifies the raw HTML before JavaScript executes. The separate front
// renderer may use an older Next.js build; insert the same public ownership
// token server-side on the homepage only, avoiding duplicate meta elements.
export function withMetaDomainVerification(request,response){
  const url=new URL(request.url);
  if(request.method!=='GET'||url.protocol!=='https:'||!['urbangangtour.co.ke','www.urbangangtour.co.ke'].includes(url.hostname)||url.pathname!=='/'||response.status!==200||!response.headers.get('Content-Type')?.includes('text/html'))return response;
  return new HTMLRewriter().on('meta[name="facebook-domain-verification"]',{element(element){element.remove()}}).on('head',{element(element){element.append('<meta name="facebook-domain-verification" content="o2p89yxg50ingzhglicy4t70nv3wqg" />',{html:true})}}).transform(response);
}

export function withFront(live) {
  return {
    ...live,
    async fetch(request,env,ctx) {
      const url=new URL(request.url);
      const read=request.method==='GET'||request.method==='HEAD';
      if(read && url.protocol==='https:' && ['urbangangtour.co.ke','www.urbangangtour.co.ke'].includes(url.hostname) && aliases.has(url.pathname)){
        url.pathname=aliases.get(url.pathname);
        return Response.redirect(url.href,308);
      }
      if(read && url.pathname==='/support' && ['urbangangtour.co.ke','www.urbangangtour.co.ke'].includes(url.hostname)){
        return Response.redirect(new URL('/faq#faq-quick-help',url).href,302);
      }
      const asset=url.pathname.startsWith('/__ugt_front/_next/static/')||url.pathname==='/events/mr-miss-uon-2026.jpg';
      const desk=deskPage(url);
      if(!read||url.protocol!=='https:'||!['urbangangtour.co.ke','www.urbangangtour.co.ke'].includes(url.hostname)||
          (!asset&&!frontPage(url)&&!desk))return live.fetch(request,env,ctx);
      if(desk){
        const session=await live.fetch(new Request(new URL('/api/admin/me',url),{headers:{cookie:request.headers.get('cookie')||''}}),env,ctx);
        if(!session.ok||!(await session.json().catch(()=>null))?.ok)return live.fetch(request,env,ctx);
      }
      // Never mix client component references between the two Next builds.
      // A document response makes the Next router perform a full navigation.
      const headers=new Headers({Accept:asset?'*/*':'text/html'});
      url.searchParams.delete('_rsc');
      try{
        const response=await env.FRONT_RENDERER.fetch(new Request(url,{method:request.method,headers}));
        if(response.status<500){
          const out=new Response(response.body,response);
          if(!asset)out.headers.set('Cache-Control','private, no-store');
          if(url.pathname==='/search')out.headers.set('Referrer-Policy','no-referrer');
          out.headers.set('X-UGT-Front','programmes-v1');
          return withMetaDomainVerification(request,out);
        }
      }catch{console.warn('UGT front service unavailable')}
      return withMetaDomainVerification(request,await live.fetch(request,env,ctx));
    },
  };
}
