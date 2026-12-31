"""Check public sitemap pages with GET only. Never follow external URLs."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import re
import subprocess
from urllib.parse import urlsplit
from xml.etree import ElementTree

ORIGIN = "https://urbangangtour.co.ke"
RETIRED = re.compile(r'href="/(?:news|urban-news|newsroom|jobs|careers|blog|editorial-policy|corrections|ownership|for-you|news-preferences)(?:[/?#]|")')


def read(path):
    result = subprocess.run(
        ["curl", "-fsS", "--max-time", "22", "--globoff", "-H", "Accept: text/html",
         "-w", "%{http_code}", ORIGIN + path],
        capture_output=True, check=True,
    )
    return result.stdout[:-3].decode("utf-8"), int(result.stdout[-3:])


def check(path):
    try:
        html, status = read(path)
    except (subprocess.CalledProcessError, UnicodeError):
        return path, "unreadable"
    if status != 200:
        return path, str(status)
    if RETIRED.search(html):
        return path, "retired target"
    if re.search(r">Try that again|>Page unavailable", html):
        return path, "error page"
    if path.startswith("/author/") and "data-author-stories=" in html and not re.search(
        r'<section [^>]*data-author-stories=[^>]* hidden', html
    ):
        return path, "host stories visible"
    return path, "ok"


if __name__ == "__main__":
    root = ElementTree.fromstring(read("/sitemap.xml")[0])
    paths = []
    for node in root.findall("{*}url/{*}loc"):
        url = urlsplit(node.text)
        if url.scheme != "https" or url.netloc != "urbangangtour.co.ke" or url.path.startswith("/api/"):
            raise ValueError("Review unexpected sitemap destination")
        paths.append(url.path or "/")
    if not paths:
        raise ValueError("Empty sitemap")
    with ThreadPoolExecutor(3) as pool:
        results = list(pool.map(check, paths))
    print(Counter(status for _, status in results))
    for page, status in results:
        if status != "ok":
            print(page, status)
    raise SystemExit(any(status != "ok" for _, status in results))
