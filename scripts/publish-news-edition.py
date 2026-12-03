"""Publish full attributed reports from the collected, allowlisted entertainment feeds."""
import hashlib
import json
import os
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
import re
import sys
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
import xml.etree.ElementTree as ET

from runpy import run_path
media = run_path(str(Path(__file__).with_name('news-media.py')))
blocked = run_path(str(Path(__file__).with_name('news-policy.py')))['blocked']
from zoneinfo import ZoneInfo

OUTLETS = {
    'KE': ('The Standard Entertainment', {'www.standardmedia.co.ke', 'www.tnx.africa'}),
    'KE_SPORT': ('The Standard Sport', {'www.standardmedia.co.ke'}),
    'UG': ('Matooke Republic', {'www.matookerepublic.com'}),
    'NG': ('NotJustOk', {'notjustok.com'}),
    'GB': ('BBC News', {'www.bbc.co.uk', 'www.bbc.com'}),
    'TZ': ('BBC News Swahili', {'www.bbc.co.uk', 'www.bbc.com'}),
    'SO': ('BBC News Somali', {'www.bbc.co.uk', 'www.bbc.com'}),
    # Release 2 engine feeds (keyed by feed id in feeds.json). The market is the
    # part before the first '_' below, so each id maps to a two-letter market.
    'KE_TUKO': ('Tuko', {'www.tuko.co.ke'}),
    'KE_CAPITAL': ('Capital FM', {'capitalfm.africa'}),
    'KE_GHAFLA': ('Ghafla Kenya', {'www.ghafla.co.ke'}),
    'UG_BIGEYE': ('Bigeye', {'bigeye.ug'}),
}
# Map the edition's market keys onto collector feed ids for the engine feeds above.
FEED_KEYS = {'KE_TUKO': 'tuko-entertainment', 'KE_CAPITAL': 'capitalfm-entertainment', 'KE_GHAFLA': 'ghafla-kenya', 'UG_BIGEYE': 'bigeye-ug'}
SENSITIVE = re.compile(
    r'\b(arrest\w*|accus\w*|alleg\w*|arbitrat\w*|charged|crime\w*|police|lawsuit\w*|died|dies|death|murder\w*|'
    r'shooting\w*|guns|protest\w*|scandal\w*|controvers\w*|rumou?r\w*|assault\w*|trag\w*|minor\w*|children|suicid\w*|leak\w*|'
    r'politic\w*|president\w*|minister\w*|campaign\w*|election\w*|state house)\b', re.I
)
portraits = json.loads((Path(__file__).resolve().parent.parent/'data/urban-news-press-portraits.json').read_text())
subject_patterns = [re.compile(pattern, re.I) for pattern in portraits['subjectPatterns']]

def file_portrait(title, country):
    # Only the credited performer can supply a portrait, never a name inside a song title.
    for pattern in subject_patterns:
        subject = pattern.fullmatch(title)
        if subject:
            names = portraits['markets'].get(country, {})
            artists = re.split(r'\s+(?:feat\.?|&|and)\s+|,\s+', subject[1], flags=re.I)
            return next((key for artist in artists for name, key in names.items() if name.casefold() == artist.casefold()), None)
    return None

release_report = run_path(str(Path(__file__).with_name('news-music-evidence.py')))['release_report']
APPLE_ALBUM = re.compile(r'^https://music\.apple\.com/[a-z]{2}/album/[^/?#]+/(\d+)')
covered_albums = set()


def album_id(url):
    match = APPLE_ALBUM.match(url or '')
    return match[1] if match else None


def remember_albums(edition_stories):
    for item in edition_stories:
        for reference in item.get('references') or []:
            found = album_id(reference.get('url') if isinstance(reference, dict) else None)
            if found:
                covered_albums.add(found)


def complete_music_story(story):
    evidence = release_report(story['sourceHeadline'], story['country'])
    if not evidence:
        return False
    headline, body, paragraphs, url, label = evidence
    # One catalogue story per album: later lyric pages for other tracks repeat the same tracklist.
    release = album_id(url)
    if not release or release in covered_albums:
        return False
    if blocked(headline, body, *paragraphs, url) or SENSITIVE.search(' '.join([headline, body, *paragraphs])):
        return False
    covered_albums.add(release)
    story.update(headline=headline, body=body, paragraphs=paragraphs,
                 references=[dict(url=url, label=label)], kind='reported')
    return True


NAIROBI = ZoneInfo('Africa/Nairobi')
now = datetime.now(NAIROBI)
limit = int(os.environ.get('UGT_DAILY_BRIEFS', '10'))
if not 1 <= limit <= 15:
    raise ValueError('Daily target must be 1–15')
root = Path(sys.argv[1])
data = json.loads((root / 'feeds.json').read_text())
editions = root / 'editions'
editions.mkdir(exist_ok=True)
day = now.date().isoformat()
today = editions / f'{day}.json'
drafts_by_market = {}
seen = set()
stories = []

# Every archived edition counts toward album coverage, not only the last week.
for file in editions.glob('20??-??-??.json'):
    remember_albums(json.loads(file.read_text()).get('stories', []))

# Preserve a story's first edition and URL across repeated imports.
for age in range(7):
    file = editions / f'{now.date() - timedelta(days=age)}.json'
    if file.exists():
        edition = json.loads(file.read_text())
        seen.update(item['id'] for item in edition['stories'])
        if age == 0:
            stories = edition['stories']

# Retract for the Git lane: a listed id is never rebuilt and is dropped from every output,
# so deleting a story from an edition cannot be undone by the next run.
retractions_file = Path(__file__).resolve().parent.parent / 'data/urban-news-retractions.json'
retracted = set(json.loads(retractions_file.read_text())['ids']) if retractions_file.exists() else set()
seen.update(retracted)
stories = [story for story in stories if story['id'] not in retracted]

for market, (publisher, hosts) in OUTLETS.items():
    xml = data['press'].get(FEED_KEYS.get(market, market), '')
    if not xml or '<!DOCTYPE' in xml.upper():
        continue
    candidates = []
    try:
        entries = ET.fromstring(xml).findall('./channel/item')
    except ET.ParseError:
        continue
    for entry in entries:
        reported = ' '.join((entry.findtext('title') or '').split())
        if not 12 <= len(reported) <= 190 or SENSITIVE.search(reported) or blocked(reported, entry.findtext('link')):
            continue
        try:
            date = parsedate_to_datetime(entry.findtext('pubDate', ''))
            parts = urlsplit(entry.findtext('link', ''))
        except (TypeError, ValueError):
            continue
        if not date or date.tzinfo is None or not now - timedelta(days=2) <= date <= now + timedelta(minutes=1):
            continue
        if parts.scheme != 'https' or parts.netloc.lower() not in hosts or parts.path in ('', '/'):
            continue
        query = [(key, value) for key, value in parse_qsl(parts.query) if key in ('id', 'p') and value.isdigit()]
        url = urlunsplit(('https', parts.hostname, parts.path.rstrip('/'), urlencode(query), ''))
        story_id = hashlib.sha256(url.encode()).hexdigest()[:24]
        if story_id in seen:
            continue
        photo = media['licensed_image'](entry, hosts)
        if photo and blocked(photo['alt'], photo['url']):
            continue
        portrait = file_portrait(reported, market.split('_')[0])
        if not photo and not portrait:
            continue
        candidate = dict(imageCandidate=photo, filePortrait=portrait, id=story_id, country=market.split('_')[0],
                         topic='Music', publisher=publisher, url=url, sourceHeadline=reported,
                         sourceDate=date.isoformat(), publishedAt=now.isoformat())
        candidates.append(candidate)
        seen.add(story_id)
    drafts_by_market[market] = sorted(candidates, key=lambda story: story['sourceDate'], reverse=True)

remaining_lookups = 12
for offset in range(max((len(group) for group in drafts_by_market.values()), default=0)):
    for group in drafts_by_market.values():
        if len(stories) < limit and offset < len(group) and remaining_lookups:
            story=group[offset]
            remaining_lookups -= 1
            if not complete_music_story(story):
                continue
            photo=story.pop('imageCandidate',None)
            portrait=story.pop('filePortrait',None)
            image=media['store_photo'](photo,story['id'],root) if photo else None
            if image:
                story['sourcePhoto']=image
            elif portrait:
                story['photo']=portrait
            else:
                continue
            stories.append(story)

if stories or today.exists():
    today.write_text(json.dumps(dict(day=day, stories=stories), ensure_ascii=False, separators=(',', ':')))
recent = []
for age in range(3):
    date = (now.date() - timedelta(days=age)).isoformat()
    file = editions / f'{date}.json'
    if file.exists():
        recent.extend(item for item in json.loads(file.read_text())['stories'] if item['id'] not in retracted)
(root / 'latest-briefs.json').write_text(json.dumps(recent, ensure_ascii=False, separators=(',', ':')))
if len(sys.argv) > 2 and sys.argv[2] != '-':
    Path(sys.argv[2]).write_text(json.dumps(recent, ensure_ascii=False, separators=(',', ':')))


archived = []
for file in sorted(editions.glob('20??-??-??.json'), reverse=True)[:90]:
    archived.extend(item for item in json.loads(file.read_text())['stories'] if item['id'] not in retracted)
(root / 'archive-briefs.json').write_text(json.dumps(archived, ensure_ascii=False, separators=(',', ':')))
