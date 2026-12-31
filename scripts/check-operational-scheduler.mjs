// No external requests. The Worker self-binding is a local double.
import {runScheduledTick, scheduleSlot} from '../scheduler.mjs';
const expected = ['payment-reconcile','ticket-sweeper','email-delivery','magazine','search-console'];
const check = (value,label) => { if (!value) throw Error(label); };
async function simulate(minute,runJobs=true,failJob='') {
  const called = [];
  let failed = false, mirrored = false;
  const env = {
    UGT_CRON_SECRET:'test-only',
    WORKER_SELF_REFERENCE:{fetch: async req => {
      check(req.method==='POST' && req.headers.get('x-ugt-cron')==='test-only','auth');
      const job = req.url.split('/').pop();
      called.push(job);
      return {status:job===failJob?500:200,text:async()=>'{}'};
    }}
  };
  try {
    await runScheduledTick({scheduledTime:minute*60000},env,{},{
      runJobs,mirror:async()=>{mirrored=true;}
    });
  } catch(error) {
    if (error.message!=='scheduled_job_failed') throw error;
    failed=true;
  }
  check(!mirrored,'retired mirror');
  check(failed===Boolean(failJob),'failure signal');
  const due = runJobs && minute%15<5 ? expected.filter(job=>job!=='search-console'||minute%360<5) : [];
  check(called.join()===due.join(),'job selection at '+minute);
}
for (let minute=0;minute<1440;minute++) {
  check(!scheduleSlot(minute*60000).news,'publisher scheduled');
  await simulate(minute);
}
await simulate(0,false);
await simulate(30,true,'payment-reconcile');
await simulate(360,true,'payment-reconcile');
const manual=[];
await runScheduledTick({}, {UGT_CRON_SECRET:'test-only',WORKER_SELF_REFERENCE:{fetch:async req=>{manual.push(req.url.split('/').pop());return new Response('{}')}}}, {});
check(manual.join()===expected.join(),'manual tick must retain all jobs');
console.log('Operational scheduler checks passed.');
