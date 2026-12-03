"""Git brief lane: one event, one brief. Run: python -I -m unittest discover -s __tests__/python -t .
(__tests__/briefs-python.test.ts runs this under Vitest when a Python 3.11+ interpreter is available.)"""
import json
import tempfile
import unittest
from datetime import datetime, timedelta
from email.utils import format_datetime
from pathlib import Path
from runpy import run_path
from datetime import timezone

ROOT = Path(__file__).resolve().parents[2]
keys = run_path(str(ROOT / 'scripts/news-event-key.py'))
edition = run_path(str(ROOT / 'scripts/publish-news-edition.py'), run_name='news_edition_under_test')
NOW = datetime(2026, 12, 3, 14, 0, tzinfo=timezone(timedelta(hours=3)))  # Nairobi, no DST
PHOTO = {'url': 'https://example.test/photo.jpg', 'alt': 'Fixture photograph'}


def rss(items):
    body = ''.join(f'<item><title>{title}</title><link>{link}</link><pubDate>{format_datetime(when)}</pubDate></item>'
                   for title, link, when in items)
    return f'<rss><channel>{body}</channel></rss>'


class FakeMedia(dict):
    def __init__(self):
        super().__init__(licensed_image=lambda entry, hosts: PHOTO,
                         store_photo=lambda photo, story_id, root: {'source': 'https://example.test/', 'alt': 'Fixture'})


def report_for(album_ids):
    """A catalogue lookup stub that answers with the next album id for every headline."""
    calls = []

    def release_report(title, country):
        album = album_ids[min(len(calls), len(album_ids) - 1)]
        calls.append(title)
        return (f'Fixture releases “{album}”', 'Fixture body text for the release.', ['One paragraph.', 'Two paragraph.'],
                f'https://music.apple.com/{country.lower()}/album/fixture/{album}', 'Apple Music · fixture')
    release_report.calls = calls
    return release_report


def run(press, release_report, editions=None, limit=10):
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        (root / 'feeds.json').write_text(json.dumps({'charts': {}, 'press': press}), encoding='utf-8')
        (root / 'editions').mkdir()
        for day, stories in (editions or {}).items():
            (root / 'editions' / f'{day}.json').write_text(json.dumps({'day': day, 'stories': stories}), encoding='utf-8')
        stories = edition['publish'](root, NOW, release_report, FakeMedia(), limit)
        latest = json.loads((root / 'latest-briefs.json').read_text(encoding='utf-8'))
        return stories, latest


class EventKeys(unittest.TestCase):
    def test_normalized_urls_merge_bbc_hosts_and_drop_tracking(self):
        a = keys['normalize_news_url']('https://www.bbc.co.uk/news/articles/cm0jx92d07n5o?utm_source=x#top')
        b = keys['normalize_news_url']('https://www.bbc.com/news/articles/cm0jx92d07n5o')
        self.assertEqual(a, b)
        self.assertEqual(a, 'https://bbc.com/news/articles/cm0jx92d07n5o')
        self.assertEqual(keys['normalize_news_url']('https://WWW.Tuko.co.ke/a?fbclid=1&p=2'), 'https://tuko.co.ke/a?p=2')

    def test_apple_track_and_album_ids(self):
        self.assertEqual(keys['apple_ids'](['https://music.apple.com/tz/album/usela/6824504050?i=6824504051']), {'tracks': ['6824504051'], 'albums': []})
        self.assertEqual(keys['apple_ids'](['https://music.apple.com/ke/song/ill-be-okay/6816237760']), {'tracks': ['6816237760'], 'albums': []})
        self.assertEqual(keys['apple_ids'](['https://music.apple.com/ng/album/oldest-young-man/6832381363?uo=4']), {'tracks': [], 'albums': ['6832381363']})
        self.assertEqual(keys['apple_ids'](['https://example.test/album/x/1']), {'tracks': [], 'albums': []})

    def test_event_keys_lead_with_the_catalogue_id(self):
        found = keys['event_keys']('Ibraah’s “Usela” tops Apple Music’s Tanzania chart',
                                   ['https://music.apple.com/tz/album/usela/6824504050?i=6824504051'], '2026-11-27T17:21:00+03:00', 'TZ')
        self.assertEqual(found[0], 'chart|6824504051')
        self.assertIn('url|https://music.apple.com/tz/album/usela/6824504050?i=6824504051', found)
        self.assertTrue(any(key.startswith('ent|ibraah usela|') for key in found))

    def test_same_news_event(self):
        same = keys['same_news_event']
        album = 'https://music.apple.com/ng/album/oldest-young-man/6832381363'
        self.assertTrue(same({'headline': 'Permit Me', 'urls': [album], 'publishedAt': '2026-11-29T00:00:00Z'},
                             {'headline': 'Loyal', 'urls': [album + '?uo=4'], 'publishedAt': '2026-12-02T00:00:00Z'}))
        self.assertFalse(same({'headline': 'Diamond Platnumz wins award', 'urls': [], 'publishedAt': '2026-11-29T00:00:00Z'},
                              {'headline': 'Diamond Platnumz releases single', 'urls': [], 'publishedAt': '2026-11-29T01:00:00Z'}))

    def test_shared_fixture_when_present(self):
        """The C1 fixture (owned by lib/shared/news-event-key.ts) must hold for Python too."""
        fixture = ROOT / '__tests__/fixtures/news-event-keys.json'
        if not fixture.exists():
            self.skipTest('C1 fixture not landed yet')
        data = json.loads(fixture.read_text(encoding='utf-8'))
        checked = 0
        for case in data.get('normalizeNewsUrl', []) if isinstance(data, dict) else []:
            self.assertEqual(keys['normalize_news_url'](case['input']), case['expected'], case)
            checked += 1
        for case in data.get('appleIds', []) if isinstance(data, dict) else []:
            self.assertEqual(keys['apple_ids'](case['input']), case['expected'], case)
            checked += 1
        for case in data.get('eventKeys', []) if isinstance(data, dict) else []:
            item = case['input']
            self.assertEqual(keys['event_keys'](item['headline'], item.get('urls', []), item['publishedAt'], item.get('newsCountry')),
                             case['expected'], case)
            checked += 1
        for case in data.get('sameNewsEvent', []) if isinstance(data, dict) else []:
            self.assertEqual(keys['same_news_event'](case['a'], case['b']), case['expected'], case)
            checked += 1
        if not checked:
            self.skipTest('C1 fixture has an unrecognised layout')


class OneEventOneBrief(unittest.TestCase):
    def test_two_outlets_reporting_the_same_album_produce_one_brief(self):
        when = NOW - timedelta(hours=2)
        press = {
            'KE': rss([('Bien releases new album ‘Alusa Continua’', 'https://www.tnx.africa/entertainment/article/1/bien', when)]),
            'tuko-entertainment': rss([('Sauti Sol star unveils the album ‘Alusa Continua’', 'https://www.tuko.co.ke/entertainment/2/bien', when)]),
        }
        stories, latest = run(press, report_for(['6822409881']))
        self.assertEqual(len(stories), 1)
        self.assertEqual(len(latest), 1)
        self.assertEqual(stories[0]['eventKey'], 'album|6822409881')

    def test_bbc_co_uk_and_com_pair_produces_one_brief(self):
        when = NOW - timedelta(hours=1)
        press = {'GB': rss([
            ('Fixture band releases new album ‘One’', 'https://www.bbc.co.uk/news/articles/cfixture1', when),
            ('Fixture band unveils album ‘One’ at last', 'https://www.bbc.com/news/articles/cfixture1', when),
        ])}
        release_report = report_for(['111', '222'])
        stories, _ = run(press, release_report)
        self.assertEqual(len(stories), 1)
        self.assertEqual(len(release_report.calls), 1, 'the duplicate never costs a catalogue lookup')

    def test_an_event_seen_within_30_days_is_not_published_again(self):
        earlier = (NOW.date() - timedelta(days=20)).isoformat()
        old = {'id': 'a' * 24, 'country': 'GB', 'url': 'https://www.bbc.com/news/articles/cold', 'headline': 'Old story headline',
               'sourceHeadline': 'Old story headline', 'sourceDate': '2026-11-13T10:00:00+00:00', 'publishedAt': '2026-11-13T12:00:00+03:00'}
        press = {'GB': rss([('Fixture band releases new album ‘Two’', 'https://www.bbc.co.uk/news/articles/cold', NOW - timedelta(hours=1))])}
        stories, _ = run(press, report_for(['333']), {earlier: [old]})
        self.assertEqual(stories, [])

    def test_kenya_uganda_and_tanzania_get_the_lookups_first(self):
        when = NOW - timedelta(hours=1)
        nigeria = [(f'Star{chr(97 + i) * 2} releases new album ‘N{i}’', f'https://notjustok.com/songs/{i}', when) for i in range(30)]
        press = {'NG': rss(nigeria), 'UG': rss([('Ugandan act releases new album ‘U1’', 'https://www.matookerepublic.com/e/u1', when)])}
        calls = []

        def release_report(title, country):
            calls.append(title)  # no catalogue match: every candidate costs one lookup
        release_report.calls = calls
        run(press, release_report)
        self.assertEqual(release_report.calls[0], 'Ugandan act releases new album ‘U1’')
        self.assertEqual(len(release_report.calls), edition['LOOKUPS_PER_RUN'])


if __name__ == '__main__':
    unittest.main()
