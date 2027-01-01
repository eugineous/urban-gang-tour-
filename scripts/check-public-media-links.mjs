import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=x=>readFileSync(new URL('../'+x,import.meta.url),'utf8');
test('Media landing has meaningful non-retired destinations',()=>{
 const s=read('app/media/page.tsx');
 assert.ok(s.includes('href="/gallery?type=videos"'));
 assert.ok(s.includes("'/book?type=partnership&role=brand#booking-enquiry'"));
 assert.ok(s.includes("'/book?type=partnership&programme=production-media#booking-enquiry'"));
 assert.ok(s.includes("'/magazine'"));
 assert.ok(s.includes("'/podcasts'")&&s.includes("'/webinars'"));
 assert.doesNotMatch(s,/['"]\/(?:news|editorial-policy|advertise|watch)['"]/);
});
test('Magazine empty state avoids retired links and false availability promises',()=>{
 const s=read('app/magazine/page.tsx');
 assert.doesNotMatch(s,/href="\/news"/);
 assert.ok(s.includes('No issue is available here right now'));
 assert.ok(s.includes('href="/gallery?type=videos"'));
 assert.ok(s.includes('href="/magazine/library"'));
 assert.ok(s.includes("'/magazine/'+issue.id"));
 assert.ok(s.includes('publishedIssueList()'));
 assert.ok(s.includes('formatKes(issue.priceKes)'));
});
test('Both presenter profiles retain approved programme facts and real photographs without withdrawn links',()=>{
 const s=read('ui/components/PresenterProfiles.tsx');
 assert.doesNotMatch(s,/\/gallery\/urban-news|presenterRelatedStories|id="related-stories"/);
 assert.ok(s.includes('Urban News · PPP TV Kenya'));
 assert.ok(s.includes('Urban News on PPP TV Kenya'));
 assert.ok(s.includes('id="M204"'));
 assert.ok(s.includes("['M205','M207',profile.portrait]"));
 assert.ok(s.includes('href="/gallery/hosts-commercial"'));
 assert.ok(s.includes('content?.body??WEBSITE_DEFAULTS[profile.path].body'));
 assert.ok(s.includes('presenterEventCredits(events,lucy,initialNow)'));
 assert.ok(read('app/_components/RenderedPage.tsx').includes("((home&&!homeNews)||pathName==='/news')?getBlogPostSummaries()"));
});
