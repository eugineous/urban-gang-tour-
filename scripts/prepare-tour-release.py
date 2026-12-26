"""Stage a copy of the retained production bundle. No uploads or credentials.
Usage: python scripts/prepare-tour-release.py CURRENT_DIR NEW_DIR
Use only on the December 22 membership build. Other versions require review.
"""
import json
from pathlib import Path
import shutil
import sys

source, target = map(Path, sys.argv[1:])
worker = (source / "worker.js").read_text()
begin = "import {wireTick,wireResponse} from './news-wire.mjs';"
end = "var worker_default2 = withNewsWire("
issue = 'let c3 = (0, h.GG)(a3), d2 = "not_due", e2;'
for marker in [begin, end, issue, "(0, i.deliverPendingMagazineEmails)(10)", "LiveHub,\n  SharedRateLimiter,"]:
    if worker.count(marker) != 1:
        raise SystemExit("Production bundle changed. Recheck scheduler and order handling.")
# Stop issue creation while keeping paid fulfilment. Replace only the scheduled
# entry point and the obsolete wire wrapper. Leave all application code intact.
worker = worker.replace(issue, 'let c3 = null, d2 = "not_due", e2;')
worker = worker[:worker.index(begin)] + (
    'import {tourPublic} from "./tour-public.mjs";\n'
    'const withTour = live => tourPublic(live,recoveryAssets["/manifest.json"]);\n'
    'var worker_default2 = withTour('
) + worker[worker.index(end)+len(end):]
assets = ["/sw.js", "/release-client.js", "/manifest.json", "installed-app-entry.js",
          "installed-app-navigation.js", "installed-app.css"]
files = {key: (Path("public") / key.lstrip("/")).read_text() for key in assets}
shutil.copytree(source, target)
(target / "worker.js").write_text(worker)
(target / "installed-app-assets.mjs").write_text("export default "+json.dumps(files)+";")
for module in ["installed-app-bridge.mjs", "front-routing.mjs", "tour-public.mjs", "scheduler.mjs"]:
    shutil.copyfile(module, target / module)
