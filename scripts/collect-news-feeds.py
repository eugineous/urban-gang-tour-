"""Capture public chart facts and attributed RSS headline metadata for the reader fallback."""
import concurrent.futures
import json
import os
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from runpy import run_path

blocked = run_path(str(Path(__file__).with_name('news-policy.py')))['blocked']

MEDIA = '{http://search.yahoo.com/mrss/}'

MARKETS = 'ke ug tz so gb us se nl kz in ng za gh rw'.split()
PRESS = {
    'KE': 'https://www.standardmedia.co.ke/rss/entertainment.php',
    'KE_SPORT': 'https://www.standardmedia.co.ke/rss/sports.php',
    'UG': 'https://www.matookerepublic.com/category/entertainment/feed/',
    'NG': 'https://notjustok.com/feed/',
    'GB': 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',
    'TZ': 'https://feeds.bbci.co.uk/swahili/rss.xml',
    'SO': 'https://feeds.bbci.co.uk/somali/rss.xml',
}
# Release 2 news engine: allowlisted public feeds keyed by engine feed id. Keep in
# step with ENGINE_FEEDS in lib/server/urban-news-market-sources.ts (a Vitest test
# checks both lists). Every URL answered 200 with RSS, without redirects, on
# 3 December 2026. Only headline, link, date (and licensed media metadata) are kept.
ENGINE_FEEDS = {
    'standard-entertainment': 'https://www.standardmedia.co.ke/rss/entertainment.php',
    'standard-sport': 'https://www.standardmedia.co.ke/rss/sports.php',
    'nation-kenya': 'https://nation.africa/kenya/rss.xml',
    'tuko-entertainment': 'https://www.tuko.co.ke/rss/entertainment.rss',
    'tuko-sport': 'https://www.tuko.co.ke/rss/sports.rss',
    'capitalfm-entertainment': 'https://capitalfm.africa/lifestyle/category/entertainment/feed/',
    'kenyans-news': 'https://www.kenyans.co.ke/feeds/news',
    'ghafla-kenya': 'https://www.ghafla.co.ke/feed/',
    'matooke-entertainment': 'https://www.matookerepublic.com/category/entertainment/feed/',
    'nilepost': 'https://nilepost.co.ug/feed',
    'softpower-ug': 'https://softpower.ug/feed/',
    'bigeye-ug': 'https://bigeye.ug/feed/',
    'independent-ug': 'https://www.independent.co.ug/feed/',
    'bbc-swahili': 'https://feeds.bbci.co.uk/swahili/rss.xml',
    'dailynews-tz': 'https://dailynews.co.tz/feed/',
    'global-publishers-tz': 'https://globalpublishers.co.tz/feed/',
    'ktpress-rw': 'https://www.ktpress.rw/feed/',
    'iwacu-bi': 'https://www.iwacu-burundi.org/englishnews/feed/',
    'radio-tamazuj': 'https://www.radiotamazuj.org/en/feed',
    'eye-radio': 'https://eyeradio.org/feed/',
    'sntv-so': 'https://sntv.so/feed/',
    'bbc-somali': 'https://feeds.bbci.co.uk/somali/rss.xml',
    'ethiopia-observer': 'https://www.ethiopiaobserver.com/feed/',
    'bbc-entertainment': 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',
    'bbc-sport': 'https://feeds.bbci.co.uk/sport/rss.xml',
    'guardian-music': 'https://www.theguardian.com/music/rss',
    'guardian-film': 'https://www.theguardian.com/uk/film/rss',
    'guardian-culture': 'https://www.theguardian.com/uk/culture/rss',
    'guardian-tv': 'https://www.theguardian.com/uk/tv-and-radio/rss',
    'guardian-fashion': 'https://www.theguardian.com/fashion/rss',
    'nme': 'https://www.nme.com/feed',
    'variety': 'https://variety.com/feed/',
    'billboard': 'https://www.billboard.com/feed/',
    'rolling-stone': 'https://www.rollingstone.com/feed/',
    'hollywood-reporter': 'https://www.hollywoodreporter.com/feed/',
    'deadline': 'https://deadline.com/feed/',
    'vibe': 'https://www.vibe.com/feed/',
    'pitchfork': 'https://pitchfork.com/feed/feed-news/rss',
    'notjustok': 'https://notjustok.com/feed/',
    'native-mag': 'https://thenativemag.com/feed/',
    'nairobi-wire': 'https://nairobiwire.com/feed',
    'tuko-celebrities': 'https://www.tuko.co.ke/rss/celebrities.rss',
    'tuko-people': 'https://www.tuko.co.ke/rss/people.rss',
    'capitalfm-lifestyle': 'https://www.capitalfm.co.ke/lifestyle/feed/',
    'capitalfm-sport': 'https://www.capitalfm.co.ke/sports/feed/',
    'standard-evewoman': 'https://www.standardmedia.co.ke/rss/evewoman.php',
    'kbc-kenya': 'https://www.kbc.co.ke/feed/',
    'ntv-kenya': 'https://ntvkenya.co.ke/feed/',
    'kahawa-tungu': 'https://kahawatungu.com/feed/',
    'mwakilishi': 'https://www.mwakilishi.com/rss.xml',
    'nairobi-leo': 'https://nairobileo.co.ke/feed',
    'hapa-kenya': 'https://hapakenya.com/feed/',
    'mbu-ug': 'https://www.mbu.ug/feed/',
    'sqoop-ug': 'https://www.sqoop.co.ug/feed',
    'thecitizen-tz': 'https://www.thecitizen.co.tz/tanzania/rss.xml',
    'pulse-kenya': 'https://www.pulse.co.ke/sitemap-news.xml',
    'citizen-digital': 'https://citizen.digital/sitemap-news.xml',
}
FIELDS = ('id', 'artistName', 'name', 'kind', 'url')

def collect(job):
    kind, country, url = job
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'UrbanNewsFeedReader/1.0'})
        with urllib.request.urlopen(req, timeout=12) as response:
            if response.geturl() != url:
                raise ValueError('redirect')
            payload = response.read(2_000_001)
        if len(payload) > 2_000_000:
            raise ValueError('size')
        if kind == 'charts':
            feed = json.loads(payload)['feed']
            if feed['id'] != url or feed['country'] != country.lower() or not 1 <= len(feed['results']) <= 10:
                raise ValueError('source identity')
            result = {key: feed[key] for key in ('id', 'country', 'updated')}
            result['results'] = [{key: row.get(key) for key in FIELDS} for row in feed['results']]
            return kind, country, {'feed': result}
        if b'<!DOCTYPE' in payload.upper():
            raise ValueError('DTD')
        channel = ET.SubElement(root := ET.Element('rss'), 'channel')
        for entry in ET.fromstring(payload).findall('./channel/item')[:30]:
            if blocked(entry.findtext('title'), entry.findtext('description'), *[field.text for field in entry.findall('category')]):
                continue
            if len(channel) >= 15:
                break
            item = ET.SubElement(channel, 'item')
            for key in ('title', 'link', 'pubDate'):
                ET.SubElement(item, key).text = (entry.findtext(key) or '')[:900]
            for original in entry.findall(MEDIA+'content')[:3]:
                media = ET.SubElement(item, MEDIA+'content', {key:original.get(key, '')[:1000] for key in ('type','url')})
                for name in ('license','credit','title'):
                    field = original.find(MEDIA+name)
                    if field is not None:
                        field_copy=ET.SubElement(media,MEDIA+name,{'href':field.get('href','')[:1000]})
                        field_copy.text=(field.text or '')[:300]
        if not len(channel):
            raise ValueError('empty feed')
        return kind, country, ET.tostring(root, encoding='unicode')
    except (ValueError, KeyError, TypeError, OSError, ET.ParseError) as error:
        print(f'{kind} {country}: {type(error).__name__}', file=sys.stderr)
        return kind, country, None

def merge_intake(data, results):
    refreshed_press = set()
    for kind, country, value in results:
        if value:
            data[kind][country] = value
            if kind == 'press':
                refreshed_press.add(country)
    if not refreshed_press:
        raise RuntimeError('Every publisher feed failed this run. The last published edition is still available.')
    expected = PRESS.keys() | ENGINE_FEEDS.keys()
    if missing := sorted(expected - refreshed_press):
        print('::warning::Publisher feeds unavailable this run: ' + ', '.join(missing))
    print(f'{len(refreshed_press)} of {len(expected)} publisher feeds responded.')


if __name__ == '__main__':
    jobs = [('charts', country.upper(), f'https://rss.marketingtools.apple.com/api/v2/{country}/music/most-played/10/songs.json') for country in MARKETS]
    if os.environ.get('UGT_PRESS_ONLY') == 'true':
        jobs=[]
    jobs.extend(('press', country, url) for country, url in PRESS.items())
    jobs.extend(('press', feed, url) for feed, url in ENGINE_FEEDS.items())
    try:
        with open(sys.argv[1]) as previous:
            data = json.load(previous)
    except FileNotFoundError:
        data = {'charts': {}, 'press': {}}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        merge_intake(data, pool.map(collect, jobs))
    if not data['charts'].get('KE') or not data['press']:
        raise RuntimeError('No Kenya chart or publisher headlines available')
    with open(sys.argv[1], 'w') as out:
        json.dump(data, out, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
