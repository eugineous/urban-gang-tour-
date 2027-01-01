// Use the Workers HTML parser. Keep staff pages and non-document payloads intact.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const fixture='<html><head></head><body><p>Updated 2025</p><footer data-site-footer><div class="ContactChrome_bottom__test"><p>© <!-- -->2025<!-- --> Urban Gang Tour</p></div></footer><nav><a href="/news">News</a><a href="/gallery">Gallery</a><a href="/newsletter">Subscribe</a></nav><section aria-label="Urban News preview"><a href="/news/a">Old</a></section><section data-author-stories="host"><script type="application/ld+json">{}</script></section><footer><a href="/ownership">Owner</a></footer></body></html>';
const script=readFileSync('installed-app-bridge.mjs','utf8').replace(/^export /gm,'')+
 '\nexport default installAppBridge({fetch:async()=>new Response('+JSON.stringify(fixture)+',{headers:{"Content-Type":"text/html","ETag":"old"}})},()=>null);';
const options=convertV4MiniflareOptions({workers:[{name:'tour',modules:true,script,compatibilityDate:'2024-09-23'}]});
options.workers[0].config.exports.default={type:'worker'};
const runtime=new Miniflare(options);
try{
 for(const [path,headers={},method='GET',clean=true] of [
  ['/terms'],['/privacy-policy'],['/refund-policy'],['/cookie-policy'],['/events'],['/author/lucy-ogunde'],['/international'],['/welcome/sw'],['/cart',{Accept:'text/html'}],['/shop/tee'],['/gallery'],
  ['/events',{RSC:'1'},'GET',false],['/events?_rsc=test',{},'GET',false],
  ['/admin',{},'GET',false],['/checkout',{},'POST',false]
 ]){
  const response=await runtime.dispatchFetch('https://example.com'+path,{headers,method});
  const html=await response.text();
  if(!clean){assert.equal(html,fixture);continue}
  assert(html.includes('© <!-- -->'+new Date().getUTCFullYear()+'<!-- --> Urban Gang Tour'));
  assert(html.includes('<p>Updated 2025</p>'));
  assert.doesNotMatch(html,/href="\/(?:news["/]|ownership)/);
  assert.match(html,/href="\/gallery"/);
  assert.match(html,/href="\/newsletter"/);
  assert.match(html,/inert/);
  if(path.startsWith('/author/')){
   assert.match(html,/display:none!important/);
   assert.doesNotMatch(html,/application\/ld\+json/);
  }else assert.match(html,/application\/ld\+json/);
  assert.equal(response.headers.get('etag'),null);
  assert.equal(html.includes('name="ugt-app-release"'),Boolean(headers.Accept));
 }
 console.log('Public shell, crawler, RSC and protected response checks passed');
}finally{await runtime.dispose()}
