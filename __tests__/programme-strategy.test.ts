import {describe,expect,it} from 'vitest';
import {programmes,programmePaths,enquiry} from '@/lib/programmes';
import {bookingTypeForIntent} from '@/lib/booking-intent';
import {parsePlan,milestones} from '@/lib/shared/partnership';

describe('programme routes and private plans',()=>{
  it('maps each selection to one recognised booking intent',()=>{
    expect(new Set(programmePaths).size).toBe(13);
    for(const item of programmes){
      const url=new URL(enquiry(item),'https://example.org');
      expect(url.pathname).toBe('/book');
      expect(url.hash).toBe('#booking-enquiry');
      expect(bookingTypeForIntent(url.searchParams.get('type')!)).toBeTruthy();
      expect(programmes.filter(p=>p[0]===url.searchParams.get('programme'))).toEqual([item]);
    }
  });
  it('accepts planning milestones without accepting financial or contract fields',()=>{
    const plan={programme:'Young Voices',milestone:milestones[0]};
    for(const milestone of milestones) expect(parsePlan({...plan,milestone})?.milestone).toBe(milestone);
    for(const invalid of [{stage:'contracted'},{paid:true},{programme:' '},{milestone:'other'},{budget:12},{roles:'x'.repeat(501)}]){
      expect(parsePlan({...plan,...invalid})).toBeNull();
    }
  });
});
