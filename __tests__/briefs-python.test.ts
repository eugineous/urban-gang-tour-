import {spawnSync} from 'node:child_process';
import {expect,it} from 'vitest';

/**
 * Runs the Git brief lane's Python tests (__tests__/python/test_news_briefs.py):
 * one event, one brief; the BBC .co.uk/.com pair; 30-day event memory; Kenya,
 * Uganda and Tanzania first; and the shared C1 fixture. UGT_PYTHON picks the
 * interpreter; without Python 3.9+ on the machine the check is skipped.
 */
const candidates=[process.env.UGT_PYTHON,'python3','python'].filter((value):value is string=>Boolean(value));
const python=candidates.find(command=>{
 const probe=spawnSync(command,['-I','-c','import sys;sys.exit(0 if sys.version_info>=(3,9) else 1)'],{encoding:'utf8'});
 return probe.status===0;
});

it.skipIf(!python)('the Python brief lane passes its tests',()=>{
 const run=spawnSync(python!,['-I','__tests__/python/test_news_briefs.py'],{encoding:'utf8',timeout:60_000});
 expect(run.stderr).toMatch(/\nOK/);
 expect(run.status).toBe(0);
},70_000);
