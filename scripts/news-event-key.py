"""Event identity for the Git brief lane: a Python mirror of lib/shared/news-event-key.ts (C1).

Pure functions, no network. Every lane that publishes news derives the same keys for the
same event, so one event becomes one story:

  chart|<apple track id>    a song (an Apple Music URL with ?i=, or a /song/ URL)
  album|<apple album id>    an album or EP page (an /album/ URL without ?i=)
  url|<normalized url>      the same article (www. stripped, bbc.co.uk = bbc.com, no tracking)
  ent|<entity>|<kind>|<n>   a named subject doing one kind of thing in 48-hour bucket n

The TypeScript module is the reference. __tests__/fixtures/news-event-keys.json is shared by
both implementations (see __tests__/python/test_news_briefs.py).
"""
import html
import re
import unicodedata
from datetime import datetime, timezone
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

BUCKET_MS = 48 * 3600 * 1000
TRACKING = re.compile(r'^(?:utm_.+|fbclid|gclid|dclid|msclkid)$', re.I)
APPLE_HOST = 'music.apple.com'


def normalize_news_url(value):
    """Lower-case host without www., bbc.co.uk as bbc.com, no tracking parameters or hash."""
    try:
        parts = urlsplit(str(value).strip())
    except ValueError:
        return ''
    host = (parts.hostname or '').lower()
    if not host or parts.scheme.lower() not in ('http', 'https'):
        return ''
    if host.startswith('www.'):
        host = host[4:]
    if host == 'bbc.co.uk' or host.endswith('.bbc.co.uk'):
        host = host[:-len('bbc.co.uk')] + 'bbc.com'
    query = sorted(((key, item) for key, item in parse_qsl(parts.query, keep_blank_values=True) if not TRACKING.match(key)),
                   key=lambda pair: pair[0])
    return urlunsplit(('https', host, parts.path or '/', urlencode(query), ''))


def apple_ids(urls):
    """Apple Music track and album ids cited by a story: {'tracks': [...], 'albums': [...]}."""
    tracks, albums = [], []
    for value in urls or []:
        try:
            parts = urlsplit(str(value))
        except ValueError:
            continue
        if (parts.hostname or '').lower() != APPLE_HOST:
            continue
        segments = [segment for segment in parts.path.split('/') if segment]
        track = next((item for key, item in parse_qsl(parts.query) if key == 'i' and item.isdigit()), None)
        kind = segments[1] if len(segments) >= 3 else ''
        last = segments[-1] if segments else ''
        if kind == 'song' and last.isdigit():
            track = track or last
        if track:
            if track not in tracks:
                tracks.append(track)
        elif kind == 'album' and last.isdigit() and last not in albums:
            albums.append(last)
    return {'tracks': tracks, 'albums': albums}


# Chart and listing pages are cited by many unrelated stories, so they never identify an event.
LISTING_HOSTS = {'chartstats.com', 'soundcharts.com', 'kworb.net', 'rss.marketingtools.apple.com', 'rss.applemarketingtools.com'}


def is_listing_url(normalized):
    if not normalized:
        return True
    host = (urlsplit(normalized).hostname or '').lower()
    if host in LISTING_HOSTS:
        return True
    if host == APPLE_HOST:
        ids = apple_ids([normalized])
        return not ids['tracks'] and not ids['albums']
    return False


def event_urls(urls):
    out = []
    for value in urls or []:
        normalized = normalize_news_url(value)
        if normalized and not is_listing_url(normalized) and normalized not in out:
            out.append(normalized)
    return out


# --- Headline subjects and kinds (mirror of lib/server/news-engine/text.ts) ---

STOP = set(('a an and are as at be been but by for from has have he her his i in into is it its of on or our over she so that the their them they this to up was we were what when who will with after before new says said say just more than out about how why your you not off amid via vs vs. latest live watch video photos see here now first back over under year years day days week today tonight '
            'ya na wa kwa ni la za katika the').split())
ENTITY_STOP = set('The A An How Why What When Who Watch Video Photos Breaking Exclusive Review Live New Kenya Kenyan Kenyans Uganda Ugandan Tanzania Tanzanian Rwanda Nigeria Nigerian Africa African East West South North Global World UK US USA BBC Netflix I He She They We It His Her Their My Our After Before Amid As In On At For From To Of And But Inside Meet Top Best Here This That These Those Musician Musicians Singer Rapper Actor Actress Artist Artiste Comedian Producer Director Ugandan Tanzanian Rwandan Somali Ethiopian Burundian American British Ghanaian Mr Mrs Ms Dr Sir January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split())
COMMON = set('backs back supports support sponsors sponsor names leads beats signs joins hails slams blasts reacts responds speaks opens opened a about after again against ahead album albums all also amid an and announces anniversary apologises are as at award awards back be becomes before behind best breaks bring brings but by can celebrates celebration chart christmas city club comeback concert confirms could country crowd cup dance date day days dead death debut details dies director documentary does down drops early emerges emotional end ends era event every exclusive fails family fans father festival film final first for free friday from full gets gives goes guide has have he heads her here hit his history home honours host hosts how icon if in inside interview into is it its join joins just last latest launch launches league legend life like line list live looks major makes meet mother mourns movie music must my named new news next night no not now of off on one online open or our out over party passes pays people photos plans play plays record release released releases reveals review role says season see series set sets share shares she show shows single song songs stream streaming sudden takes talks than that the their them then these they this three thursday time to today tonight top tour tribute tributes tuesday two up us video was watch way we wednesday week weekend what when where who why will win wins with world year years you your'.split())
MUSIC_WORK = r'(?:single|album|song|ep|video|track|mixtape|visuals|project|collabo\w*|remix)'
EVENT_PATTERNS = (
    ('death', re.compile(r'\b(?:dies|died|death|dead|passes away|passed away|mourn\w*|tributes?|funeral|laid to rest|burial|buried|rip|r\.i\.p|condolences|demise|late (?:mum|mom|mother|father|dad|wife|husband|son|daughter|brother|sister|grandmother|grandfather|grandma|grandpa|friend|manager|colleague))\b', re.I | re.A)),
    ('win', re.compile(r'\b(?:(?:wins?|won|winners?|crowned)\b(?!\s+(?:over|hearts?|fans|praise|the internet|admiration|support|sympathy|custody|case|battle|lawsuit|appeal|bid|contract|deal)\b)|(?:scoops?|scooped|bags?|bagged|clinch(?:es|ed)?|takes? home)\b(?=[^.:;!?]{0,30}\b(?:awards?|title|trophy|prize|gong|plaque|medal|crown|honou?rs?|category|accolade)\b))', re.I | re.A)),
    ('nomination', re.compile(r'\bnomin(?:at\w*|ees?)\b', re.I | re.A)),
    ('cancel', re.compile(r'\b(?:cancel\w*|postpon\w*|call(?:s|ed)? off|scrapp\w*)\b', re.I | re.A)),
    ('release', re.compile(r'\b(?:out now|new (?:single|album|song|ep|music video|video|track|mixtape|visuals|music)|debut (?:single|album|ep)|music video|wimbo mpya)\b|\b(?:releas\w*|drops?|dropped|dropping|unveil\w*|premier\w*|shares?)\b(?!\s+(?:out|from)\b)[^.:;!?]{0,40}?\b' + MUSIC_WORK + r'\b', re.I | re.A)),
    ('announce', re.compile(r'\b(?:announc\w*|unveil\w*|reveal\w*|confirm\w*|launch\w*|signs?|signed)\b', re.I | re.A)),
    ('live', re.compile(r'\b(?:tour\w*|concerts?|festivals?|performs?|performance|headlin\w*|show|gig|lineup|line-up|stage)\b', re.I | re.A)),
    ('screen', re.compile(r'\b(?:film|movie|series|season|netflix|showmax|cast|casting|actor|actress|director|episode|box office|trailer)\b', re.I | re.A)),
    ('sport', re.compile(r'\b(?:beat|beats|defeat\w*|draw|final|champion\w*|marathon|league|cup|match|coach|sack\w*|squad|medal)\b', re.I | re.A)),
)
SPECULATIVE = re.compile(r"\b(?:to|could|will|would|may|might|can|cannot|can't|not|never|fails? to|bid to|hopes? to|eyes?|eyeing|chasing)\s+$", re.I | re.A)
FUTURE = re.compile(r'\b(?:set to|to (?:release|drop|unveil|premiere|share|cancel|postpone)|will|plans? to|upcoming|coming soon|teases?|teased|teasing|next (?:week|month|year)|this (?:friday|saturday|sunday|weekend|month)|in (?:january|february|march|april|may|june|july|august|september|october|november|december)|dropping (?:on )?\w+day|pre-?save|countdown|could|may be|might)\b|\?\s*$', re.I | re.A)
NOMINATION = re.compile(r'\bnomin(?:at\w*|ees?)\b', re.I | re.A)


def clean_text(value):
    text = html.unescape(html.unescape(str(value or '')))
    text = re.sub(r'<[^<>]*>', ' ', text)
    return ' '.join(text.split())


def normalize_title(value):
    text = unicodedata.normalize('NFKD', clean_text(value))
    text = ''.join(ch for ch in text if not unicodedata.combining(ch)).lower()
    text = re.sub(r"[’']s\b", '', text)
    return ' '.join(re.sub(r'[\W_]+', ' ', text).split())


def _stem(word):
    irregular = {'won': 'win', 'wins': 'win', 'winning': 'win', 'dies': 'die', 'died': 'die', 'released': 'release', 'releases': 'release',
                 'releasing': 'release', 'announces': 'announce', 'announced': 'announce', 'announcing': 'announce', 'cancelled': 'cancel',
                 'canceled': 'cancel', 'cancels': 'cancel', 'drops': 'drop', 'dropped': 'drop', 'unveils': 'unveil', 'unveiled': 'unveil'}
    if word in irregular:
        return irregular[word]
    if len(word) > 5 and word.endswith('ing'):
        return word[:-3]
    if len(word) > 5 and word.endswith('ed'):
        return word[:-2]
    if len(word) > 4 and word.endswith('es'):
        return word[:-2]
    if len(word) > 3 and word.endswith('s') and not word.endswith('ss'):
        return word[:-1]
    return word


def title_tokens(value):
    return {_stem(word) for word in normalize_title(value).split(' ') if len(word) > 1 and word not in STOP}


def jaccard(a, b):
    if not a or not b:
        return 0.0
    shared = len(a & b)
    return shared / (len(a) + len(b) - shared)


def _capitalised(word):
    return (word[0].isupper() and bool(re.fullmatch(r'[\w&.]+', word))) or bool(re.fullmatch(r'\d+[^\W\d_]+', word))


def named_entities(value):
    text = re.sub(r"[’']s\b", '', clean_text(value))
    text = re.sub(r'[“”"‘’\']', ' ', text)
    text = re.sub(r'[:|–—\-,.!?;()]', ' , ', text)
    found, run = [], []

    def flush():
        while run and (run[0] in ENTITY_STOP or run[0].isdigit()):
            run.pop(0)
        while run and run[-1] in ENTITY_STOP:
            run.pop()
        if run and (len(run) > 1 or len(run[0]) > 3):
            label = ' '.join(run)
            if label not in found:
                found.append(label)
        run.clear()

    for word in text.split():
        if word == ',' or word.lower() in COMMON:
            flush()
            continue
        upper_acronym = bool(re.fullmatch(r'[A-Z]{2,}', word))
        if (_capitalised(word) and not upper_acronym) or (re.fullmatch(r'[A-Z]{3,}', word) and word not in ENTITY_STOP) or (run and re.fullmatch(r'\d{1,3}', word)):
            run.append(word)
        else:
            flush()
    flush()
    return found


def same_entity(a, b):
    if a == b:
        return True
    short, long = (a, b) if len(a) < len(b) else (b, a)
    return (' ' in short or len(short) >= 6) and (' ' + short + ' ') in (' ' + long + ' ')


def _outcome(text, pattern):
    if re.search(r'\?\s*$', text):
        return False
    return any(not SPECULATIVE.search(text[max(0, match.start() - 20):match.start()]) for match in pattern.finditer(text))


def headline_kinds(title):
    text = clean_text(title)
    kinds = []
    for kind, pattern in EVENT_PATTERNS:
        if kind == 'win' and (NOMINATION.search(text) or not _outcome(text, pattern)):
            continue
        if kind in ('release', 'cancel') and FUTURE.search(text):
            continue
        if pattern.search(text):
            kinds.append(kind)
    return kinds


def _millis(value):
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return int(value)
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace('Z', '+00:00'))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        # Date.parse reads a bare date as UTC midnight; readers and tests run with TZ=UTC.
        parsed = parsed.replace(tzinfo=timezone.utc)
    return int(parsed.timestamp() * 1000)


def event_keys(headline, urls, published_at, news_country=None):
    """Every key an item answers to, strongest first (chart, album, url, entity)."""
    ids = apple_ids(urls)
    keys = ['chart|' + track for track in ids['tracks']]
    keys += ['album|' + album for album in ids['albums']]
    for normalized in event_urls(urls):
        if 'url|' + normalized not in keys:
            keys.append('url|' + normalized)
    millis = _millis(published_at)
    if millis is not None:
        bucket = str(millis // BUCKET_MS)
        kinds = headline_kinds(headline) or ['news']
        for entity in named_entities(headline):
            entity_key = normalize_title(entity)
            if len(entity_key) <= 3:
                continue
            for kind in kinds:
                key = '|'.join(('ent', entity_key, kind, bucket))
                if key not in keys:
                    keys.append(key)
    return keys


def strong_keys(keys):
    """Keys that identify one event on their own (a song, an album or one article)."""
    return [key for key in keys if key.startswith(('chart|', 'album|', 'url|'))]


def same_news_event(a, b):
    """True when two items {headline, urls, publishedAt} describe one event."""
    ids_a, ids_b = apple_ids(a.get('urls')), apple_ids(b.get('urls'))
    if set(ids_a['tracks']) & set(ids_b['tracks']) or set(ids_a['albums']) & set(ids_b['albums']):
        return True
    if set(event_urls(a.get('urls'))) & set(event_urls(b.get('urls'))):
        return True
    # Mirror differentWorks in lib/shared/news-event-key.ts. After strong
    # matches, similar chart wording cannot merge distinct tracks or albums.
    if ids_a['tracks'] and ids_b['tracks']:
        return False
    if ids_a['albums'] and ids_b['albums'] and not (ids_a['tracks'] or ids_b['tracks']):
        return False
    when_a, when_b = _millis(a.get('publishedAt')), _millis(b.get('publishedAt'))
    if when_a is None or when_b is None or when_a // BUCKET_MS != when_b // BUCKET_MS:
        return False
    tokens_a, tokens_b = title_tokens(a.get('headline', '')), title_tokens(b.get('headline', ''))
    if jaccard(tokens_a, tokens_b) >= 0.5:
        return True
    names_a = [normalize_title(name) for name in named_entities(a.get('headline', ''))]
    names_b = [normalize_title(name) for name in named_entities(b.get('headline', ''))]
    shared = [name for name in names_a if len(name) > 3 and any(same_entity(name, other) for other in names_b)]
    if not shared:
        return False
    name_tokens = {token for name in shared for token in title_tokens(name)}
    return jaccard(tokens_a - name_tokens, tokens_b - name_tokens) >= 0.35
