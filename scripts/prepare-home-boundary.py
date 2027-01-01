"""Stage the retained main from the audited module inventory. No deployment."""
import hashlib, json, shutil, sys
from pathlib import Path

base, destination, manifest = map(Path, sys.argv[1:])
expected = json.loads(manifest.read_text())['modules']
actual = {str(p.relative_to(base)): hashlib.sha256(p.read_bytes()).hexdigest()
          for p in base.rglob('*') if p.is_file()}
if actual != expected or destination.exists():
    raise ValueError('Unexpected base or existing destination')
worker = (base / 'worker.js').read_text()
old = """            try {
              a2 = await b2();
            } catch (d2) {
              let c2 = k(d2);
              if (c2 !== "42P01" && c2 !== "42703") throw d2;
              await (0, e.YM)(), a2 = await b2();
            }"""
if worker.count(old) != 1 or 'FROM products p' not in worker.split(old)[0][-670:]:
    raise ValueError('Unexpected product reader')
boundary = (base / 'tour-public.mjs').read_text()
anchor = 'live=withProgrammeRenderer(live);'
if boundary.count(anchor) != 1 or 'withHomeRenderer' in boundary:
    raise ValueError('Unexpected main routing')
shutil.copytree(base, destination)
(destination / 'worker.js').write_text(worker.replace(old, '            a2 = await b2();'))
(destination / 'tour-public.mjs').write_text(
    "import {withHomeRenderer} from './home-renderer-routing.mjs';\n" +
    boundary.replace(anchor, 'live=withHomeRenderer(withProgrammeRenderer(live));'))
for name in ('home-renderer-routing.mjs','home-projection.mjs'):
    if name in actual:
        raise ValueError('Module collision')
    shutil.copyfile(name,destination / name)
