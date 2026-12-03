import {describe,expect,it} from 'vitest';
import fixture from './fixtures/news-event-keys.json';
import {appleIds,eventKeys,isListingUrl,normalizeNewsUrl,sameNewsEvent,strongEventKeys} from '@/lib/shared/news-event-key';

describe('C1 shared fixture (the Python mirror passes the same file)',()=>{
  it.each(fixture.normalizeNewsUrl)('normalizeNewsUrl($input)',({input,expected})=>expect(normalizeNewsUrl(input)).toBe(expected));
  it.each(fixture.appleIds)('appleIds %#',({input,expected})=>expect(appleIds(input)).toEqual(expected));
  it.each(fixture.eventKeys)('eventKeys %#',({input,expected})=>expect(eventKeys(input)).toEqual(expected));
  it.each(fixture.sameNewsEvent)('sameNewsEvent: $name',({a,b,expected})=>{
    expect(sameNewsEvent(a,b)).toBe(expected);
    expect(sameNewsEvent(b,a)).toBe(expected);
  });
});

describe('C1 helpers',()=>{
  it('treats chart and listing pages as no identity',()=>{
    expect(isListingUrl(normalizeNewsUrl('https://www.soundcharts.com/en/charts/apple-music/kenya'))).toBe(true);
    expect(isListingUrl(normalizeNewsUrl('https://music.apple.com/ke/playlist/top-100-kenya/pl.1'))).toBe(true);
    expect(isListingUrl(normalizeNewsUrl('https://music.apple.com/ke/album/x/1?i=2'))).toBe(false);
    expect(isListingUrl(normalizeNewsUrl('https://tuko.co.ke/a'))).toBe(false);
  });
  it('keeps strong keys only',()=>{
    expect(strongEventKeys(['chart|1','album|2','url|https://a.com/','ent|x|news|1'])).toEqual(['chart|1','album|2','url|https://a.com/']);
  });
  it('a missing date gives no entity keys and never matches on wording alone',()=>{
    expect(eventKeys({headline:'Sauti Sol announce tour',urls:[]})).toEqual([]);
    expect(sameNewsEvent({headline:'Sauti Sol announce tour'},{headline:'Sauti Sol announce tour'})).toBe(false);
  });
});
