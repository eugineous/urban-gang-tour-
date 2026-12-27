"""Stage a copy of the retained production bundle. No uploads or credentials.
Usage: python scripts/prepare-tour-release.py CURRENT_DIR NEW_DIR
Use only on the December 22 membership build. Other versions require review.
"""
import json
from pathlib import Path
import shutil
import sys
import subprocess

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
# The retained handler predates the gallery withdrawal rule. Match its entire
# authorization branch or fail staging. Other media paths must stay unchanged.
old_gallery = """if (await (0, e.XD)(a3) && (0, e.z9)(a3, "gallery")) s2 = true;
                else if (!(0, g.hasDb)() || !(await (0, i.cached)("media-gallery:" + m2, 1e3, () => (0, g.q)("SELECT 1 FROM gallery_photos WHERE url=$1 AND published=true LIMIT 1", [m2]).catch(() => []))).length) return new Response("Not found", { status: 404 });"""
new_gallery = """s2 = true;
                if (!(await (0, e.XD)(a3) && (0, e.z9)(a3, "gallery"))) {
                  if (!(0, g.hasDb)() || !(await (0, g.q)("SELECT 1 FROM gallery_photos WHERE url=$1 AND published=true AND to_jsonb(gallery_photos)->>'removed_at' IS NULL LIMIT 1", [m2]).catch(() => [])).length)
                    return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
                }"""
if ('export const publicGalleryAccess = "' + new_gallery.split('g.q)("')[1].split('"')[0] + '";') not in Path('lib/server/gallery-access.ts').read_text():
    raise SystemExit("Retained gallery access SQL differs from the tested source.")
if worker.count(old_gallery) != 1:
    raise SystemExit("Gallery delivery changed. Review withdrawal checks before staging.")
worker = worker.replace(old_gallery, new_gallery)
assets = ["/sw.js", "/release-client.js", "/manifest.json", "installed-app-entry.js",
          "installed-app-navigation.js", "installed-app.css"]
files = {key: (Path("public") / key.lstrip("/")).read_text() for key in assets}
shutil.copytree(source, target)
(target / "worker.js").write_text(worker)
(target / "installed-app-assets.mjs").write_text("export default "+json.dumps(files)+";")
for module in ["installed-app-bridge.mjs", "front-routing.mjs", "tour-public.mjs", "scheduler.mjs"]:
    shutil.copyfile(module, target / module)

subprocess.run(["node","scripts/build-gate-release.mjs",str(target / "tour-public.mjs")],check=True)
