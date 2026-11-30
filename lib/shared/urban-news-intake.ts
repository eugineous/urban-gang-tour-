import terms from '@/data/urban-news-topic-terms.json';
import type {DiscoveredNews,UrbanNewsDraft} from './urban-news';

const desks = Object.entries(terms).map(([desk,words]) => ({
  desk:desk as UrbanNewsDraft['category'],
  pattern:new RegExp('\\b(?:'+words.join('|')+')\\b','iu'),
}));

export function deskForNewsLead(lead:Pick<DiscoveredNews,'title'|'publisher'>){
  if (lead.publisher==='The Standard Sport') return 'sport';
  return desks.find(({pattern})=>pattern.test(lead.title))?.desk;
}
