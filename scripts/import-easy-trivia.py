"""Convert an Open Trivia DB API snapshot into a CC BY-SA 4.0 question bank."""
from collections import defaultdict
from html import unescape
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote

buckets = defaultdict(list)
seen = set()
excluded = re.compile(r"\b(porn\w*|nud\w*|erotic\w*|rape|casino|gambl\w*|suicid\w*|murder\w*|terrorist|serial killer)\b", re.I)
unstable = re.compile(r"\b(currently|latest|most recent|at the moment|as of|to date)\b", re.I)

def clean(value):
    return " ".join(unescape(unquote(value)).split())

def topic(value):
    if "Music" in value:
        return "Music"
    if value.startswith("Entertainment:"):
        return "Entertainment"
    if value.startswith("Science") or value in ("Animals", "Gadgets", "Vehicles"):
        return "Science & nature"
    return value

for row in json.loads(Path(sys.argv[1]).read_text()):
    category = clean(row["category"])
    if row["type"] != "multiple" or row["difficulty"] != "easy" or category in (
        "Politics", "Mythology", "Celebrities", "Entertainment: Video Games", "Entertainment: Japanese Anime & Manga"
    ):
        continue
    question = clean(row["question"])
    options = [clean(row["correct_answer"]), *[clean(option) for option in row["incorrect_answers"]]]
    if "Californication" in question and "Under the Bridge" in question:
        question = '''Which band released "Californication", "Can't Stop" and "Under the Bridge"?'''
        options = ["Red Hot Chili Peppers" if option == "Red Hot Chilli Peppers" else option for option in options]
    key = re.sub(r"\W+", "", question.casefold())
    joined = " ".join([question, *options])
    if (key in seen or not 12 <= len(question) <= 150 or any(not 2 <= len(option) <= 76 for option in options)
            or len(set(option.casefold() for option in options)) != len(options)
            or excluded.search(joined) or unstable.search(question) or re.search(r"<[^>]+>", joined)
            or re.search(r"(?:all|none) of the above", joined, re.I)):
        continue
    seen.add(key)
    buckets[topic(category)].append([topic(category), question, *options[:3]])

bank = []
while len(bank) < 630 and any(buckets.values()):
    for category in sorted(buckets):
        if len(bank) < 630 and buckets[category]:
            bank.append(buckets[category].pop(0))
if len(bank) != 630:
    raise SystemExit(f"Only {len(bank)} eligible questions")
header = "// Open Trivia DB contributors. Filtered and reduced to three options.\n// Source https://opentdb.com/ License https://creativecommons.org/licenses/by-sa/4.0/\n"
Path(sys.argv[2]).write_text(header + "export default [\n" + ",\n".join("  " + json.dumps(row, ensure_ascii=False) for row in bank) + "\n];\n")
