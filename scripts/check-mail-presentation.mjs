import assert from 'node:assert/strict';
import {defaults,renderLetter} from '../mail/letter.mjs';
const input={style:defaults,subject:'School event',body:'Dear team,\n\nThank you for getting in touch.',theme:'classic',from:'admin@urbangangtour.co.ke'};
const v=renderLetter(input);
assert(v.html.includes('background-color:#af235f'),'Original magenta surrounding background');
assert(v.html.includes('max-width:800px'),'Wider reading column');
assert(v.html.includes('prefers-color-scheme: dark'),'Dark mode');
assert(v.html.includes('ON AIR &amp; ON TOUR')&&v.html.includes('Behind the scenes')&&v.html.includes('High school tour'),'Original section design');
assert(v.html.includes('Founder &amp; Executive Producer'));
assert(!v.html.includes('From potential to purpose')&&!v.html.includes('Explore our experiences')&&!v.html.includes('School talent showcases'),'No new promotional paragraphs');
for(const id of ['studio','school']){
 assert(v.html.includes('/mail-media/v4/'+id+'.mp4')&&v.html.includes('/mail-media/v4/'+id+'.gif'),'Full original video + animated preview');
}
assert(v.html.includes('<video')&&v.html.includes('autoplay muted loop playsinline'),'Request muted autoplay where supported');
assert(!v.html.includes('WATCH ·')&&!v.html.includes('aria-label="Watch '));
assert(!renderLetter({...input,from:'euginemicah@gmail.com'}).html.includes('banner.jpg'));
assert(!renderLetter({...input,reply:{}}).html.includes('banner.jpg'));
assert(renderLetter(input,'https://example.org/unsubscribe').html.includes('Unsubscribe'));
console.log('Original design, accessibility and video fallback checks passed');
assert(v.html.includes('class="ugt-frame"')&&v.html.includes('bgcolor="#af235f"'),'Actual magenta background wrapping the letter');
for(const social of ['instagram','tiktok','facebook','x','youtube'])assert(v.html.includes('/mail-media/v5/'+social+'.png'),'Clickable original brand mark: '+social);
for(const id of ['studio','school'])assert(v.html.includes('/mail-media/v4/'+id+'.mp4')&&v.html.includes('/mail-media/v4/'+id+'.gif')&&v.html.includes('/mail-media/v4/'+id+'.jpg'),'New 16:9 clips and previews');
