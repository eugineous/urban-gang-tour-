"""Read public HTML without cookies, JS, real orders or personal information."""
from concurrent.futures import ThreadPoolExecutor
import subprocess

PAGES = [
    "/", "/events", "/shop", "/gallery", "/about", "/book", "/experiences/schools",
    "/cart", "/checkout", "/orders/track", "/account", "/my-tickets", "/admin", "/admin?signin=1", "/book/status", "/membership"
]


def check(path):
    raw = subprocess.check_output([
        "curl", "-fsS", "--max-time", "25", "-D", "-", "-H", "Accept: text/html",
        "https://urbangangtour.co.ke" + path,
    ]).decode("utf-8")
    headers, sep, body = raw.partition("<")
    if not sep or "text/html" not in headers.lower():
        raise ValueError(path + " missing HTML")
    if "no-transform" not in headers.lower() or "static.cloudflareinsights.com/beacon.min.js" in body:
        raise ValueError(path + " failed automatic analytics exclusion")
    return path


if __name__ == "__main__":
    with ThreadPoolExecutor(3) as pool:
        print(len(list(pool.map(check, PAGES))), "HTML responses passed automatic beacon checks")
