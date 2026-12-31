// Exact dry-run only, no write/network/upload; usage: node scripts/stage-urban-news-gallery-retirement.mjs worker.js tour-public.mjs
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const p={
  "worker": {
    "old": "source: \"Watermarked Urban Gang Tour photographs without event records.\" }].filter((a2) => a2.images.length > 0);",
    "next": "source: \"Watermarked Urban Gang Tour photographs without event records.\" }].filter((a2) => a2.images.length > 0 && a2.slug !== \"urban-news\");",
    "base": "c56428dbdc6d93cfef731b1c81859b174e0fbe89976d48781cb33c496832f3a2",
    "expected": "7b5a42a8ce340253fac1083b421d8e295fdbda32e78fe297b4c4cbf250f52630"
  },
  "wrapper": {
    "old": "const archives=/^\\/(?:news|urban-news|newsroom|jobs|careers|blog|for-you|news-preferences|editorial-policy|ownership)(?:\\/|$)|^\\/(?:feed|news-sitemap)\\.xml\\/?$/;",
    "next": "const archives=/^\\/(?:news|urban-news|newsroom|gallery\\/urban-news|jobs|careers|blog|for-you|news-preferences|editorial-policy|ownership)(?:\\/|$)|^\\/(?:feed|news-sitemap)\\.xml\\/?$/;",
    "base": "b6b46e2fe55e928e9bbad71ffaf8af3e9fb7ea1865a6bbaf4f4c5c227de2f0d7",
    "expected": "6b734095a8cd932fde9aa8a69db9987b59004beaed60911613a5d43d5681e2af"
  }
};
const hash=s=>createHash('sha256').update(s).digest('hex');
const [w,t]=process.argv.slice(2);if(!w||!t)throw Error('Expected worker.js and tour-public.mjs');
for(const [file,plan] of [[w,p.worker],[t,p.wrapper]]){const old=readFileSync(file,'utf8');if(hash(old)!==plan.base||old.split(plan.old).length!==2)throw Error('Exact base mismatch');const next=old.replace(plan.old,()=>plan.next);if(hash(next)!==plan.expected||next.split(plan.next).length!==2||next.replace(plan.next,()=>plan.old)!==old)throw Error('Exact output mismatch');console.log(file,hash(next),next.length,'reverse verified');}
