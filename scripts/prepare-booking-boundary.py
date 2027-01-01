"""Stage against the exact retained main inventory, without deploying."""
import hashlib, json, shutil, sys
from pathlib import Path

base, destination, manifest = map(Path, sys.argv[1:])
expected = json.loads(manifest.read_text())['modules']
actual = {str(p.relative_to(base)): hashlib.sha256(p.read_bytes()).hexdigest()
          for p in base.rglob('*') if p.is_file()}
if actual != expected or destination.exists() or (
    actual['worker.js'] != '75916c946169c51ac6e8bf7795ee736739bfd533abeae6ab139c2ee19a9dbf9e' or
    actual['tour-public.mjs'] != 'ae78ac6c13c66c7116d0f5b90839ebc22785504734fdff881a82b9c2d8f072ab'):
    raise ValueError('Reaudit changed base or select new destination')


def once(text, old, new):
    if text.count(old) != 1:
        raise ValueError('Ambiguous anchor ' + old[:60])
    return text.replace(old, new)


worker = (base / 'worker.js').read_text()
start = worker.index('}, 66921: (a2, b2, c2) => {')
end = worker.index('__name(q, "q");', start)
old = worker[start:end]
post = once(old, 'let s = /* @__PURE__ */ new Set(["name",', '''const failure = bookingError(a3,b3,i.pf());
            if(failure)return d.NextResponse.json({error:failure},{status:failure==="booking_unavailable"?503:400});
            let s = new Set(["privacyAccepted","name",''')
post = once(post, 'event_brief=$10", [H.id, t, u, v, w, x, y, z, A, G]',
            '''event_brief=$10 AND COALESCE(venue,'')=$11 AND COALESCE(county,'')=$12 AND COALESCE(budget_range,'')=$13", [H.id, t, u, v, w, x, y, z, A, G, C, D?.slug ?? "", F]''')
for dup in ('duplicate: true, ', ''):
    original = 'd.NextResponse.json({ ok: true, id: H.id, '+dup+'...(0, i.pf)() ? { statusToken: (0, i.zF)({ scope: "booking_status", bookingId: H.id }, 30) } : {} })'
    post = once(post, original, '(a3.headers.get("X-Booking-Receipt")==="private"?bookingReceipt(d.NextResponse,i.zF,H.id,'+str(bool(dup)).lower()+'):'+original+')')
post = once(post,'console.log("[booking] accepted", H.id, H.type), ','')
worker = once(worker, old, post)
anchor = 'let b3 = new URL(a3.url).searchParams.get("token"), c3 = (0, e.nr)(b3);'
start = worker.index('}, 51802: (a2, b2, c2) => {')
end = worker.index('__name(h, "h");', start)
worker = once(worker,worker[start:end],once(worker[start:end],anchor,'let c3 = bookingClaim(a3,e.nr);'))
worker = 'import {bookingError,bookingReceipt,bookingClaim} from "./booking-private.mjs";\n'+worker
boundary = (base / 'tour-public.mjs').read_text()
source = Path('tour-public.mjs').read_text()
hook = source[source.index('   if(path.startsWith("/api/bookings")'):source.index("   const head=request.method===")]
boundary = source.splitlines()[0]+'\n'+once(boundary,'   const head=request.method===',hook+'   const head=request.method===')
shutil.copytree(base,destination)
(destination/'worker.js').write_text(worker)
(destination/'tour-public.mjs').write_text(boundary)
shutil.copyfile('booking-private.mjs',destination/'booking-private.mjs')
boundary = source.splitlines()[1]+'\n'+once(boundary,'live=withHomeRenderer(withProgrammeRenderer(live));','live=withBookingRenderer(withHomeRenderer(withProgrammeRenderer(live)));')
(destination/'tour-public.mjs').write_text(boundary)
for module in ('booking-renderer-routing.mjs','home-renderer-routing.mjs'):
    shutil.copyfile(module,destination/module)
