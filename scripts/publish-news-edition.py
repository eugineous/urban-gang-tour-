"""Publish full attributed reports from the collected, allowlisted entertainment feeds.

One event becomes one brief. A brief's id stays sha256(url)[:24] (readers validate it), but
whether a candidate is new is decided by its event keys (scripts/news-event-key.py, the
Python mirror of lib/shared/news-event-key.ts): the same album, song or article (bbc.co.uk
and bbc.com, www. or not) from any outlet within 30 days is never published twice.
"""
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
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
blocked = run_path(str(HERE / 'news-policy.py'))['blocked']
event_key = run_path(str(HERE / 'news-event-key.py'))

OUTLETS = {
    'KE': ('The Standard Entertainment', {'www.standardmedia.co.ke', 'www.tnx.africa'}),
    'KE_SPORT': ('The Standard Sport', {'www.standardmedia.co.ke'}),
    'UG': ('Matooke Republic', {'www.matookerepublic.com'}),
    'NG': ('NotJustOk', {'notjustok.com'}),
    'GB': ('BBC News', {'www.bbc.co.uk', 'www.bbc.com'}),
    'TZ': ('BBC News Swahili', {'www.bbc.co.uk', 'www.bbc.com'}),
    'SO': ('BBC News Somali', {'www.bbc.co.uk', 'www.bbc.com'}),
    # Kenya and East Africa engine feeds (keyed by feed id in feeds.json, the same list as
    # ENGINE_FEEDS in lib/server/urban-news-market-sources.ts). The market is the part
    # before the first '_'. Publisher names and hosts must match `outlets` in
    # lib/server/urban-news-briefs.ts or readers drop the story.
    'KE_TUKO': ('Tuko', {'www.tuko.co.ke'}),
    'KE_CAPITAL': ('Capital FM', {'capitalfm.africa'}),
    'KE_GHAFLA': ('Ghafla Kenya', {'www.ghafla.co.ke'}),
    'KE_NATION': ('Nation', {'nation.africa'}),
    'KE_KENYANS': ('Kenyans.co.ke', {'www.kenyans.co.ke'}),
    'UG_BIGEYE': ('Bigeye', {'bigeye.ug'}),
    'UG_NILEPOST': ('Nile Post', {'nilepost.co.ug'}),
    'UG_SOFTPOWER': ('SoftPower', {'softpower.ug'}),
    'UG_INDEPENDENT': ('The Independent Uganda', {'www.independent.co.ug'}),
    'TZ_DAILYNEWS': ('Daily News Tanzania', {'dailynews.co.tz'}),
    'TZ_GLOBAL': ('Global Publishers', {'globalpublishers.co.tz'}),
}
# Map the edition's market keys onto collector feed ids for the engine feeds above.
FEED_KEYS = {
    'KE_TUKO': 'tuko-entertainment', 'KE_CAPITAL': 'capitalfm-entertainment', 'KE_GHAFLA': 'ghafla-kenya',
    'KE_NATION': 'nation-kenya', 'KE_KENYANS': 'kenyans-news', 'UG_BIGEYE': 'bigeye-ug', 'UG_NILEPOST': 'nilepost',
    'UG_SOFTPOWER': 'softpower-ug', 'UG_INDEPENDENT': 'independent-ug', 'TZ_DAILYNEWS': 'dailynews-tz',
    'TZ_GLOBAL': 'global-publishers-tz',
}
# Kenya, Uganda and Tanzania candidates get the catalogue lookups first.
PRIORITY_MARKETS = ('KE', 'UG', 'TZ')
LOOKUPS_PER_RUN = 24
SEEN_DAYS = 30
SENSITIVE = re.compile(
    r'\b(arrest\w*|accus\w*|alleg\w*|arbitrat\w*|charged|crime\w*|police|lawsuit\w*|died|dies|death|murder\w*|'
    r'shooting\w*|guns|protest\w*|scandal\w*|controvers\w*|rumou?r\w*|assault\w*|trag\w*|minor\w*|children|suicid\w*|leak\w*|'
    r'politic\w*|president\w*|minister\w*|campaign\w*|election\w*|state house)\b', re.I
)
portraits = json.loads((HERE.parent / 'data/urban-news-press-portraits.json').read_text(encoding='utf-8'))
subject_patterns = [re.compile(pattern, re.I) for pattern in portraits['subjectPatterns']]
APPLE_ALBUM = re.compile(r'^https://music\.apple\.com/[a-z]{2}/album/[^/?#]+/(\d+)')


def file_portrait(title, country):
    # Only the credited performer can supply a portrait, never a name inside a song title.
    for pattern in subject_patterns:
        subject = pattern.fullmatch(title)
        if subject:
            names = portraits['markets'].get(country, {})
            artists = re.split(r'\s+(?:feat\.?|&|and)\s+|,\s+', subject[1], flags=re.I)
            return next((key for artist in artists for name, key in names.items() if name.casefold() == artist.casefold()), None)
    return None


def album_id(url):
    match = APPLE_ALBUM.match(url or '')
    return match[1] if match else None


def story_urls(story):
    return [story.get('url', '')] + [ref.get('url', '') for ref in story.get('references') or [] if isinstance(ref, dict)]


def story_event_keys(story):
    """Event keys of a published or candidate brief: its own article, cited catalogue ids and subject."""
    keys = event_key['event_keys'](story.get('sourceHeadline') or story.get('headline', ''), story_urls(story),
                                   story.get('sourceDate') or story.get('publishedAt'), story.get('country'))
    if story.get('headline') and story.get('sourceHeadline'):
        for key in event_key['event_keys'](story['headline'], [], story.get('sourceDate') or story.get('publishedAt')):
            if key not in keys:
                keys.append(key)
    return keys


def dedupe_keys(keys):
    """Keys used to decide 'already published': a song, an album, an article, or a subject doing a named thing.
    A subject with no recognised kind ('news') is too loose to block a story on its own."""
    return {key for key in keys if not (key.startswith('ent|') and key.split('|')[2] == 'news')}


def primary_event_key(keys):
    return next((key for prefix in ('chart|', 'album|', 'ent|', 'url|') for key in keys if key.startswith(prefix)), None)


def canonical_url(link):
    parts = urlsplit(link)
    query = [(key, value) for key, value in parse_qsl(parts.query) if key in ('id', 'p') and value.isdigit()]
    return urlunsplit(('https', parts.hostname, parts.path.rstrip('/'), urlencode(query), ''))


def market_order(drafts_by_market):
    """Every Kenya, Uganda and Tanzania candidate first (round robin across their feeds), then the rest."""
    def round_robin(groups):
        ordered = []
        for offset in range(max((len(group) for group in groups), default=0)):
            ordered.extend(group[offset] for group in groups if offset < len(group))
        return ordered
    priority = [group for market, group in drafts_by_market.items() if market.split('_')[0] in PRIORITY_MARKETS]
    others = [group for market, group in drafts_by_market.items() if market.split('_')[0] not in PRIORITY_MARKETS]
    return round_robin(priority) + round_robin(others)


def candidates_from_feeds(data, now, seen_ids, seen_keys, media):
    drafts_by_market = {}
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
            url = canonical_url(entry.findtext('link', ''))
            story_id = hashlib.sha256(url.encode()).hexdigest()[:24]
            country = market.split('_')[0]
            candidate = dict(id=story_id, country=country, topic='Music', publisher=publisher, url=url,
                             sourceHeadline=reported, sourceDate=date.isoformat(), publishedAt=now.isoformat())
            keys = dedupe_keys(story_event_keys(candidate))
            if story_id in seen_ids or keys & seen_keys:
                continue
            photo = media['licensed_image'](entry, hosts) if media else None
            if photo and blocked(photo['alt'], photo['url']):
                continue
            portrait = file_portrait(reported, country)
            if not photo and not portrait:
                continue
            candidates.append(dict(candidate, imageCandidate=photo, filePortrait=portrait))
            seen_ids.add(story_id)
            # Another outlet's report of the same event in this run is the same story.
            seen_keys.update(keys)
        drafts_by_market[market] = sorted(candidates, key=lambda story: story['sourceDate'], reverse=True)
    return drafts_by_market


def complete_music_story(story, release_report, seen_keys, covered_albums):
    evidence = release_report(story['sourceHeadline'], story['country'])
    if not evidence:
        return False
    headline, body, paragraphs, url, label = evidence
    # One catalogue story per album: later lyric pages for other tracks repeat the same tracklist,
    # and a second outlet's report of the same release is the same event.
    release = album_id(url)
    if not release or release in covered_albums or 'album|' + release in seen_keys:
        return False
    if blocked(headline, body, *paragraphs, url) or SENSITIVE.search(' '.join([headline, body, *paragraphs])):
        return False
    covered_albums.add(release)
    story.update(headline=headline, body=body, paragraphs=paragraphs,
                 references=[dict(url=url, label=label)], kind='reported')
    return True


def read_edition(file):
    return json.loads(file.read_text(encoding='utf-8'))


def write_json(file, value):
    Path(file).write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


def publish(root, now, release_report, media, limit=10, retracted=frozenset(), out=None):
    root = Path(root)
    data = json.loads((root / 'feeds.json').read_text(encoding='utf-8'))
    editions = root / 'editions'
    editions.mkdir(exist_ok=True)
    day = now.date().isoformat()
    today = editions / f'{day}.json'
    seen_ids, seen_keys, covered_albums = set(retracted), set(), set()
    stories = []

    # Every archived edition counts toward album coverage, not only the last month.
    for file in editions.glob('20??-??-??.json'):
        for item in read_edition(file).get('stories', []):
            for reference in item.get('references') or []:
                found = album_id(reference.get('url') if isinstance(reference, dict) else None)
                if found:
                    covered_albums.add(found)

    # An event published in the last 30 days is never published again, from any outlet.
    for age in range(SEEN_DAYS):
        file = editions / f'{now.date() - timedelta(days=age)}.json'
        if file.exists():
            edition = read_edition(file)
            for item in edition['stories']:
                seen_ids.add(item['id'])
                seen_keys.update(dedupe_keys(story_event_keys(item)))
            if age == 0:
                stories = edition['stories']

    # Retract for the Git lane: a listed id is never rebuilt and is dropped from every output,
    # so deleting a story from an edition cannot be undone by the next run.
    stories = [story for story in stories if story['id'] not in retracted]

    drafts_by_market = candidates_from_feeds(data, now, seen_ids, seen_keys, media)
    remaining_lookups = LOOKUPS_PER_RUN
    for story in market_order(drafts_by_market):
        if len(stories) >= limit or not remaining_lookups:
            break
        remaining_lookups -= 1
        if not complete_music_story(story, release_report, seen_keys, covered_albums):
            continue
        photo = story.pop('imageCandidate', None)
        portrait = story.pop('filePortrait', None)
        image = media['store_photo'](photo, story['id'], root) if photo and media else None
        if image:
            story['sourcePhoto'] = image
        elif portrait:
            story['photo'] = portrait
        else:
            continue
        keys = story_event_keys(story)
        story['eventKey'] = primary_event_key(keys)
        seen_keys.update(dedupe_keys(keys))
        stories.append(story)

    if stories or today.exists():
        write_json(today, dict(day=day, stories=stories))
    recent = []
    for age in range(3):
        file = editions / f'{(now.date() - timedelta(days=age)).isoformat()}.json'
        if file.exists():
            recent.extend(item for item in read_edition(file)['stories'] if item['id'] not in retracted)
    write_json(root / 'latest-briefs.json', recent)
    if out and out != '-':
        write_json(out, recent)

    archived = []
    for file in sorted(editions.glob('20??-??-??.json'), reverse=True)[:90]:
        archived.extend(item for item in read_edition(file)['stories'] if item['id'] not in retracted)
    write_json(root / 'archive-briefs.json', archived)
    return stories


def main(argv):
    limit = int(os.environ.get('UGT_DAILY_BRIEFS', '10'))
    if not 1 <= limit <= 15:
        raise ValueError('Daily target must be 1–15')
    retractions_file = HERE.parent / 'data/urban-news-retractions.json'
    retracted = frozenset(json.loads(retractions_file.read_text(encoding='utf-8'))['ids']) if retractions_file.exists() else frozenset()
    media = run_path(str(HERE / 'news-media.py'))
    release_report = run_path(str(HERE / 'news-music-evidence.py'))['release_report']
    publish(argv[1], datetime.now(ZoneInfo('Africa/Nairobi')), release_report, media, limit, retracted,
            argv[2] if len(argv) > 2 else None)


if __name__ == '__main__':
    main(sys.argv)
