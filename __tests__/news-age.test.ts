import {expect,it} from 'vitest';
import {CURRENT_NEWS_MS,newsAge} from '../lib/shared/news-age';

const now=Date.parse('2026-12-24T09:00:00+03:00');
it('keeps the 48-hour boundary inclusive and moves expired reports to the archive',()=>{
  expect(CURRENT_NEWS_MS).toBe(48*3600000);
  expect(newsAge('2026-12-22T06:00:00Z',now)).toBe('current');
  expect(newsAge('2026-12-22T05:59:59.999Z',now)).toBe('archive');
  expect(newsAge('2026-11-30T06:00:00Z',now)).toBe('archive');
});
it('does not put missing dates or scheduled stories on either shelf',()=>{
  for(const value of [null,undefined,'invalid','2026-12-24T06:00:01Z']){
    expect(newsAge(value,now)).toBe('unpublished');
  }
});
