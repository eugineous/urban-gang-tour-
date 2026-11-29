import {expect,it} from 'vitest';
import {selectReadNext} from '@/lib/shared/news-read-next';

const story=(href:string,section:string)=>({href,headline:href,section,image:'photo.webp',datePublished:'2026-11-27'});
it('keeps two topic matches and a different desk, skipping the current story and duplicates',()=>{
 const current=story('current','Music');
 const one=story('One','Music');
 const two={...story('Two','Screen'),categories:['music']};
 const different=story('Sport story','Sport');
 expect(selectReadNext([current,{...one,image:''},one,{...one,href:'duplicate'},two,story('Older','Music'),different],current))
   .toEqual([one,two,different]);
});
it('uses the available pictured stories when an edition has little coverage',()=>{
 const current=story('current','Music');
 expect(selectReadNext([current],current)).toEqual([]);
 expect(selectReadNext([story('Local feature','Culture')],current)).toHaveLength(1);
});
