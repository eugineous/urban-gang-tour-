import {getCloudflareContext} from '@opennextjs/cloudflare';
import {SITE} from '@/lib/site';

// The isolated presentation service has no database credentials.
export async function frontCatalogue<T>(kind:'events'|'news-desk'|'products'):Promise<T[]>{
  const {LIVE_CATALOGUE}=getCloudflareContext().env as unknown as {LIVE_CATALOGUE:{fetch(request:Request):Promise<Response>}};
  const url=SITE.domain+'/api/site-data/'+kind+(kind==='news-desk'?'?include=cards':'');
  const response=await LIVE_CATALOGUE.fetch(new Request(url,{signal:AbortSignal.timeout(6000)}));
  if(!response.ok)throw Error('catalogue_unavailable');
  const data=await response.json() as Record<string,unknown>;
  const rows=data[kind==='news-desk'?'stories':kind];
  if(!Array.isArray(rows))throw Error('catalogue_unavailable');
  return rows;
}
