"""Report the fresh, in-scope stories collected from public newsroom feeds."""
import collections
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import re
from runpy import run_path
import sys
import xml.etree.ElementTree as ET

here = Path(__file__).resolve().parent
terms = json.loads((here.parent/'data/urban-news-topic-terms.json').read_text())
patterns = [(desk, re.compile(r'\b(?:'+'|'.join(map(re.escape, words))+r')\b', re.I))
            for desk, words in terms.items()]
blocked = run_path(str(here/'news-policy.py'))['blocked']


def intake_counts(feeds, now):
    counts = collections.Counter()
    seen = set()
    for market, xml in feeds['press'].items():
        for item in ET.fromstring(xml).findall('./channel/item'):
            title, link = item.findtext('title',''), item.findtext('link','')
            if not title or not link or link in seen or blocked(title, link):
                continue
            try:
                published = parsedate_to_datetime(item.findtext('pubDate', ''))
                age = now-published
            except (TypeError, ValueError):
                continue
            if not timedelta(0) <= age <= timedelta(days=2):
                continue
            desk = 'sport' if market=='KE_SPORT' else next((desk for desk, pattern in patterns if pattern.search(title)),None)
            if desk:
                seen.add(link)
                counts[desk] += 1
    return counts


if __name__=='__main__':
    feeds = json.loads(Path(sys.argv[1]).read_text())
    counts = intake_counts(feeds, datetime.now(timezone.utc))
    print('### Fresh source leads')
    for desk in terms:
        print(f'- {desk.capitalize()}: {counts[desk]}')
