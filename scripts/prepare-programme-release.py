from pathlib import Path
import shutil,json
import subprocess,sys
# Apply to the unpacked membership Worker once, preserving existing compiled
# routes. Require a fresh output directory and fail on changed bundle markers.
active,d=map(Path,sys.argv[1:])
shutil.copytree(active,d)
p=d/'worker.js'
s=p.read_text()
def sub(a,b):
 global s
 if s.count(a)!=1: raise RuntimeError('Incompatible production Worker: '+a[:55])
 s=s.replace(a,b)
sub('var worker_default2 = installAppBridge(serveFanTrivia(attachOfficialShop(createWorker(worker_default),homepageMerchChunk),','''import {withFront} from "./front-routing.mjs";
import {parsePlan} from "./partnership.mjs";
var worker_default2 = installAppBridge(serveFanTrivia(withFront(attachOfficialShop(createWorker(worker_default),homepageMerchChunk)),''')
sub('return { events: c2.filter((a3) => (0, f.fY)(a3.status)', '''return { events: c2.filter((a3) => !(a3.kind==="partner"&&a3.slug==="mku-end-of-year-bash-2026"&&a3.event_date==="2026-12-18") && (0, f.fY)(a3.status)''')
sub('CREATE TABLE IF NOT EXISTS ops_promos (','ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS partnership JSONB;\nCREATE TABLE IF NOT EXISTS ops_promos (')
sub('case "lead.save": {','''case "lead.save": {
                  const plan=parsePlan(e2.partnership);
                  if(e2.partnership!=null&&!plan)return F("invalid_partnership");
                  const payload=plan?JSON.stringify(plan):null;''')
sub('note=$5, updated_at=now() WHERE id=$6 RETURNING *", [...f2, b4]', 'note=$5, partnership=COALESCE($7::jsonb,partnership), updated_at=now() WHERE id=$6 RETURNING *", [...f2, b4,payload]')
sub("""note, stage, lost_reason) VALUES ($1,$2,$3,$4,$5,'new','') RETURNING *", f2""","""note, stage, lost_reason, partnership) VALUES ($1,$2,$3,$4,$5,'new','',$6::jsonb) RETURNING *", [...f2,payload]""")
p.write_text(s)
for name in ['front-routing.mjs','installed-app-bridge.mjs']:shutil.copyfile(name,d/name)
(d/'installed-app-assets.mjs').write_text('export default '+json.dumps({i:Path('public',i.lstrip('/')).read_text() for i in ['/sw.js','/release-client.js','installed-app-entry.js','installed-app-navigation.js','installed-app.css']})+';')

subprocess.run(['node_modules/.bin/esbuild','lib/shared/partnership.ts','--format=esm','--outfile='+str(d/'partnership.mjs')], check=True)
# Keep the live membership pricing chunks while matching the /play link in
# the programme homepage to the TV trivia implementation in this checkout.
for name in ['fan-trivia-bridge.mjs','lib/fan-trivia/rounds.mjs','lib/fan-trivia/question-bank.mjs','lib/fan-trivia/live.mjs','lib/fan-trivia/page.mjs','lib/fan-trivia/storage.mjs','lib/fan-trivia/http.mjs']:
 shutil.copyfile(name,d/name)
fan=d/'fan-trivia-assets.mjs'
assets=json.loads(fan.read_text().removeprefix('export default ').strip().rstrip(';'))
assets['trivia']={k:Path('public',k).read_text() for k in ['fan-trivia.js','live-trivia.js','fan-trivia-invite.js','fan-trivia.css']}
fan.write_text('export default '+json.dumps(assets)+';')
