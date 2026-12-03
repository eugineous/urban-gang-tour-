"""Build album coverage from an exact merchandise-free catalogue match."""
import json
import re
from datetime import date
from functools import lru_cache
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

APPLE_API = 'https://itunes.apple.com/'
RELEASE = re.compile(r'''^(.+?) (?:ends .+? album wait with|(?:releases|unveils|drops) (?:a |the )?(?:new |debut )?(?:album|EP)) [‘“'"](.+?)[’”'"]$''', re.I)
GENRE = re.compile(r'^[A-Za-z][A-Za-z /&-]{0,39}$')


# Two catalogue calls per candidate, 24 candidates per run (publish-news-edition.py LOOKUPS_PER_RUN).
@lru_cache(maxsize=48)
def catalogue(endpoint, parameters):
    url = APPLE_API + endpoint + '?' + urlencode(parameters)
    with urlopen(Request(url, headers={'User-Agent': 'UrbanNewsCatalogue/1.0'}), timeout=4) as response:
        if response.geturl() != url:
            return []
        data = response.read(250_001)
    if len(data) > 250_000:
        return []
    return json.loads(data).get('results', [])


def line(value, limit=90):
    return isinstance(value, str) and 0 < len(value) <= limit and all(c.isprintable() and c not in '<>' for c in value)


def release_report(source_title, country):
    match = RELEASE.fullmatch(source_title)
    if not match:
        return None
    artist, title = match.groups()
    if not all(line(field) for field in (artist, title)):
        return None
    market = country.lower()
    try:
        results = catalogue('search', (('term', f'{artist} {title}'), ('country', market),
                                       ('entity', 'album'), ('limit', 8)))
        matches = [row for row in results if isinstance(row, dict)
                   and str(row.get('artistName', '')).casefold() == artist.casefold()
                   and str(row.get('collectionName', '')).casefold() == title.casefold()]
        ids = {row.get('collectionId') for row in matches}
        if len(ids) != 1 or not all(isinstance(i, int) and i > 0 for i in ids):
            return None
        release_id = ids.pop()
        rows = catalogue('lookup', (('id', release_id), ('entity', 'song'), ('country', market)))
        album = next(row for row in rows if row.get('wrapperType') == 'collection' and row.get('collectionId') == release_id)
        name, genre = album.get('collectionName'), album.get('primaryGenreName', '')
        if not line(name) or not GENRE.fullmatch(genre):
            return None
        released = date.fromisoformat(album['releaseDate'][:10])
        link = urlsplit(album['collectionViewUrl'])
        if link.scheme != 'https' or link.netloc != 'music.apple.com' or str(release_id) != link.path.split('/')[-1]:
            return None
        tracks = sorted((row for row in rows if row.get('wrapperType') == 'track' and row.get('collectionId') == release_id
                         and line(row.get('trackName')) and isinstance(row.get('trackNumber'), int)),
                        key=lambda row: (row.get('discNumber', 1), row['trackNumber']))
        total = album.get('trackCount')
        lengths = [row.get('trackTimeMillis') for row in tracks]
        if not isinstance(total, int) or total < 4 or len(tracks) != total or not all(isinstance(ms, int) and 0 < ms < 3600000 for ms in lengths):
            return None
        # Individual catalogue rows have little editorial value. Require release-level facts:
        # verified joint credits in addition to a complete sequence and precise timings.
        joint = [row for row in tracks if line(row.get('artistName'), 180)
                 and row['artistName'].casefold().startswith(artist.casefold() + ' & ')]
        copyright_notice = album.get('copyright', '').lstrip('℗© ')
        notice = re.fullmatch(r'(20\d{2})\s+(.{2,100})', copyright_notice)
        if not joint or not notice or not line(notice[2], 100):
            return None

        date_text = released.strftime('%d %B %Y').lstrip('0')
        runtime = sum(lengths)//60000
        longest = tracks[lengths.index(max(lengths))]
        count_text = 'one song has' if len(joint) == 1 else str(len(joint)) + ' songs have'
        return (
            f'{artist} releases “{name}”',
            f'{artist} released “{name}” on {date_text}. Apple Music classifies the {total}-song release as {genre} and lists about {runtime} minutes of music.',
            [
                f'In Apple Music’s catalogue, {count_text} a joint performer credit with {artist} listed first. The track “{joint[0]["trackName"]}” is listed under {joint[0]["artistName"]}.',
                f'The release opens with “{tracks[0]["trackName"]}” and closes with “{tracks[-1]["trackName"]}”. “{longest["trackName"]}” is the longest recording in the listed sequence.',
                f'Apple Music lists {notice[2]} in the recording copyright line for {notice[1]}. The release date and credits refer to the edition listed in that catalogue.',
            ],
            link.geturl(), f'Apple Music · {name} tracklist and release information',
        )
    except (OSError, ValueError, TypeError, KeyError, StopIteration):
        return None
