import app from './.open-next/worker.js';
import {frontPage,deskPage} from './front-routing.mjs';

export default {
  async fetch(request,env,ctx) {
    const url=new URL(request.url);
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
    if(url.pathname.startsWith('/__ugt_front/_next/static/')){
      url.pathname=url.pathname.slice('/__ugt_front'.length);
      return env.ASSETS.fetch(new Request(url,request));
    }
    if(url.pathname==='/events/mr-miss-uon-2026.jpg')return env.ASSETS.fetch(request);
    if(!frontPage(url)&&!deskPage(url))return new Response(null,{status:404});
    return app.fetch(request,env,ctx);
  }
};
