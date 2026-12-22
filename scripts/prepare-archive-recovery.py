"""Adapt the retained membership renderer until its source can be built from main.
Input is the archive-enabled release only. Never deploy from this script.
"""
import sys
from pathlib import Path

source, target = map(Path, sys.argv[1:])
code = source.read_text()

def replace(old, new, count=1):
    global code
    if code.count(old) != count:
        raise RuntimeError('Unexpected renderer. Recheck the publication paths before rebuilding.')
    code = code.replace(old, new)

# The news desk already enforces retractions, rights, duplicate suppression
# and publication dates. Reuse its existing projection without new queries.
replace('''{ stories: g2, current: j2 } = await (0, f.tK)(c3, 36e5 * k.Zn), l2 =''',
'''recent = await (0, f.tK)(c3, 36e5 * k.Zn),
archive = !recent.current && !recent.stories.length,
{ stories: g2, current: j2 } = archive ? await (0, f.tK)(c3, Infinity) : recent, l2 =''')
replace('''stories: n2, page: b3, pages: l2, now: c3, current: j2''',
'''stories: n2, page: b3, pages: l2, now: c3, current: j2, archive,
heading: archive ? "From the archive" : undefined,
dek: archive ? "Live updates are delayed. Browse earlier reporting from all editions." : undefined''')
# An empty topic must not label stories from another beat as its own.
replace('''stories: u, page: g2, pages: t, now: o2, current: q2.current, heading: c3.title''',
'''stories: u, page: g2, pages: t, now: o2, current: q2.current,
suggestions: !s.length && g2===1 ? q2.stories.filter(story=>Date.parse(story.datePublished)<=o2).slice(0,6) : [],
heading: c3.title''')
replace('''heading: r2, dek: t2, base: w, section: x, empty: y }) {''',
'''heading: r2, dek: t2, base: w, section: x, empty: y, archive=false, suggestions=[] }) {
  const recommended = !a2.length && suggestions.length>0;
  if(recommended) a2 = suggestions;''')
replace('''!w && (0, d.jsx)(q.default, { now: e2 }), !o2 && (0, d.jsx)("p", { role: "status", className: p().status, children: "Some stories are temporarily unavailable." })''',
'''!w && !archive && (0, d.jsx)(q.default, { now: e2 }),
recommended ? (0,d.jsxs)(d.Fragment,{children:[
  (0,d.jsx)("p",{role:"status",children:o2 ? "No stories in this section yet." : "No matching reports in the available archive."}),
  (0,d.jsx)("h2",{children:"Across Urban News"})
]}) : !archive && !o2 && a2.length>0 && (0, d.jsx)("p", { role: "status", className: p().status, children: "Live updates are delayed. Showing published reports." })''')
replace('''(0, d.jsx)(n.oO, { iso: a3.datePublished, now: e2 })''',
'''archive || recommended || !o2 ? (0,d.jsx)("time",{dateTime:a3.datePublished,children:new Date(a3.datePublished).toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium"})}) : (0,d.jsx)(n.oO,{iso:a3.datePublished,now:e2})''')
replace('Some stories are temporarily unavailable.', 'Live updates are delayed. Showing published reports.',2)
replace('Some sources are temporarily unavailable. Available results are shown.', 'Showing indexed results. Live listings may be missing.',2)
with target.open('x') as output:
    output.write(code)
