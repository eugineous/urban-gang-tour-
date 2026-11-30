"""Build release coverage from exact public catalogue matches and RSS source records."""
import json
import re
from datetime import date
from functools import lru_cache
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

APPLE_API = 'https://itunes.apple.com/'
STORY = re.compile(r'''^(.+?) Lyrics by (.+)$''', re.I)
RELEASE = re.compile(r'''^(.+?) (?:ends .+? album wait with|(?:releases|unveils|drops) (?:a |the )?(?:new |debut )?(?:album|EP|single|song)) [‘“'"](.+?)[’”'"]$''', re.I)
GENRE = re.compile(r'^[A-Za-z][A-Za-z /&-]{0,39}$')


@lru_cache(maxsize=24)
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
    return isinstance(value,str) and 0 < len(value) <= limit and all(c.isprintable() and c not in '<>' for c in value)


def release_report(source_title, country):
    match = RELEASE.fullmatch(source_title)
    track = STORY.fullmatch(source_title)
    if not match and not track:
        return None
    artist, title = match.groups() if match else track.groups()[::-1]
    if not all(line(field) for field in (artist,title)):
        return None
    market = country.lower()
    try:
        results = catalogue('search', (('term',f'{artist} {title}'),('country',market),
                                       ('entity','album' if match else 'song'),('limit',8)))
        field = 'collectionName' if match else 'trackName'
        matches = [row for row in results if isinstance(row,dict) and str(row.get('artistName','')).casefold()==artist.casefold()
                   and str(row.get(field,'')).casefold()==title.casefold()]
        ids = {row.get('collectionId') for row in matches}
        if len(ids)!=1 or not all(isinstance(i,int) and i>0 for i in ids):
            return None
        release_id=ids.pop()
        rows = catalogue('lookup', (('id',release_id),('entity','song'),('country',market)))
        album=next(row for row in rows if row.get('wrapperType')=='collection' and row.get('collectionId')==release_id)
        name, genre = album.get('collectionName'), album.get('primaryGenreName','')
        if not line(name) or not GENRE.fullmatch(genre):
            return None
        released = date.fromisoformat(album['releaseDate'][:10])
        link = urlsplit(album['collectionViewUrl'])
        if link.scheme!='https' or link.netloc!='music.apple.com' or str(release_id)!=link.path.split('/')[-1]:
            return None
        tracks=sorted((row for row in rows if row.get('wrapperType')=='track' and row.get('collectionId')==release_id
                       and line(row.get('trackName')) and isinstance(row.get('trackNumber'),int)), key=lambda row: (row.get('discNumber',1),row['trackNumber']))
        total = album.get('trackCount')
        if not isinstance(total,int) or total < 3 or len(tracks) != total:
            return None
        date_text = released.strftime('%d %B %Y').lstrip('0')
        if track:
            song=next(row for row in tracks if str(row['trackName']).casefold()==title.casefold())
            index=tracks.index(song)
            ms=song.get('trackTimeMillis')
            if not isinstance(ms,int) or not 0<ms<7_200_000:
                return None
            minutes,seconds=divmod(ms//1000,60)
            neighbor = (f'It follows “{tracks[index-1]["trackName"]}” in the running order.'
                        if index else f'The next track is “{tracks[1]["trackName"]}”.')
            return (f'{artist} puts “{title}” on “{name}”',f'“{title}” is track {song["trackNumber"]} on “{name}”, {artist}’s {total}-track {genre} release.',
                [f'The project came out on {date_text}. The recording runs {minutes} minutes and {seconds} seconds. {neighbor}',
                 f'The project opens with “{tracks[0]["trackName"]}” and closes with “{tracks[-1]["trackName"]}”.'],link.geturl(),f'Apple Music · {name} tracklist')
        return (f'{artist} returns with “{name}”',f'{artist} released “{name}” on {date_text}. Apple Music lists {total} tracks and classifies the project as {genre}.',
                [f'The record opens with “{tracks[0]["trackName"]}”. “{tracks[1]["trackName"]}” and “{tracks[2]["trackName"]}” follow it in the running order.',
                 f'“{tracks[-1]["trackName"]}” closes the project. The track list and original release date are available in Apple Music’s catalogue.'],link.geturl(),f'Apple Music · {name} tracklist')
    except (OSError, ValueError, TypeError, KeyError, StopIteration):
        return None
