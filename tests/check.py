#!/usr/bin/env python3
"""Static checks for the whole project: the build, data files, photos, fonts, scripts, leftovers, private data.

    python3 tests/check.py          (needs: pip install fonttools brotli pillow)

Prints one line per check and exits non-zero if any failed. No network.
"""
import hashlib
import datetime
import json
import py_compile
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
failures = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  -> {detail}"))
    if not ok:
        failures.append(name)


def tracked(*globs):
    out = subprocess.run(["git", "ls-files", *globs], cwd=ROOT, capture_output=True, text=True).stdout.split()
    return [ROOT / f for f in out]


# ---- build
before = (ROOT / "dist/tv.html").read_bytes() if (ROOT / "dist/tv.html").is_file() else b""
r = subprocess.run([sys.executable, "src/build.py"], cwd=ROOT, capture_output=True, text=True)
check("src/build.py runs", r.returncode == 0, r.stderr[-400:])
html = (ROOT / "dist/tv.html").read_text(encoding="utf-8")
left = sorted(set(re.findall(r"__[A-Z][A-Z_]+__", html)))
check("the page: every build token replaced", not left, left)
check("the page is light: under 450 KB", len(html.encode()) < 450_000, len(html.encode()))
check("dist/tv.html is a fresh build (run src/build.py after editing src/)", before == (ROOT / "dist/tv.html").read_bytes())

# ---- data files
for f in tracked("*.json"):
    try:
        json.loads(f.read_text(encoding="utf-8"))
        ok, err = True, ""
    except ValueError as e:
        ok, err = False, e
    check(f"valid JSON: {f.relative_to(ROOT)}", ok, err)

# ---- photos: every listed photo exists, is 1920x1080, has a credit; nothing unlisted
index = json.loads((ROOT / "photos/index.json").read_text(encoding="utf-8"))
listed = {p["f"] for p in index}
on_disk = {p.name for p in (ROOT / "photos").glob("*.jpg")}
check("photos: every index entry has a file", listed <= on_disk, sorted(listed - on_disk))
check("photos: no file missing from the index", on_disk <= listed, sorted(on_disk - listed))
bad = [f for f in sorted(on_disk) if Image.open(ROOT / "photos" / f).size != (1920, 1080)]
check("photos: all 1920x1080", not bad, bad)
credits = (ROOT / "docs/PHOTO-CREDITS.md").read_text(encoding="utf-8")
check("photos: every photo credited in docs/PHOTO-CREDITS.md", all(f in credits for f in on_disk),
      [f for f in on_disk if f not in credits])
check("photos: from SPA alone, some of them at night", all(p.name.startswith("spa-") for p in (ROOT / "photos").glob("*.jpg")) and sum(bool(p.get("n")) for p in index) >= 40)
gradle = (ROOT / "android/app/build.gradle").read_text(encoding="utf-8")
inside = re.findall(r"spa-\d+\.jpg", gradle)
from_build = re.findall(r"spa-\d+\.jpg", re.search(r"IN_APP = .*", (ROOT / "src/build.py").read_text(encoding="utf-8")).group(0))
check("photos: the app carries the ones the page starts with", inside == from_build and set(inside) <= listed, [inside, from_build])

# ---- verse and hadith: only checked text, and every character has a glyph
page = (ROOT / "dist/tv.html").read_text(encoding="utf-8")
verses = json.loads(re.search(r"const VERSES = (\[.*?\]);", page, re.S).group(1))
hadith = json.loads(re.search(r"const HADITH = (\[.*?\]);", page, re.S).group(1))
check("verses present", len(verses) >= 200, len(verses))
check("hadith present", len(hadith) >= 200, len(hadith))
check("at least 500 verses and hadith together (a new one every day for over a year)", len(verses) + len(hadith) >= 500, len(verses) + len(hadith))
basmala = [v["surah"] for v in verses if v["surah"] != "سورة الفاتحة"
           and re.sub("[\u064B-\u065F\u0670]", "", v["text"]).startswith("بسم الله الرحمن الرحيم")]
check("no basmala in front of a verse (it is not part of the verse)", not basmala, basmala)
check("surah names keep آ (آل عمران)", all("سورة ال " not in v["surah"] for v in verses), sorted({v["surah"] for v in verses if "سورة ال " in v["surah"]}))
shown = [json.dumps(h["parts"], ensure_ascii=False) for h in hadith]
check("no verse or hadith twice", len({v["text"] for v in verses}) == len(verses) and len(set(shown)) == len(shown))
raw = json.loads((ROOT / "assets/shared/hadith.json").read_text(encoding="utf-8"))
sys.path.insert(0, str(ROOT / "src"))
from build import narration_parts, simple_parts, weak_in_tirmidhi, weak_by_scholars, HADITH_MAX_WORDS, ISNAD_MAX_WORDS   # noqa: E402
sys.path.insert(0, str(ROOT / ".github/tools"))
from verify_hadith import norm as plain   # noqa: E402  (the six-book check's own matching)
form = lambda h: json.dumps(simple_parts(narration_parts(h["full"]["text"])), ensure_ascii=False)
found = {form(h) for h in raw if h.get("found") and h.get("full")}
check("hadith on screen come from narrations found in the six books", set(shown) <= found, len(set(shown) - found))
full_text = {plain(h["full"]["text"]) for h in raw if h.get("full")}
spelled = lambda t: plain(t.replace("ﷺ", " صلى الله عليه وسلم "))   # ﷺ on screen is the book's «صلى الله عليه وسلم»
cut = [t[:40] for h in hadith for k, t in h["parts"] if k == "q" and not any(spelled(t) in f for f in full_text)]
check("his words on screen are the book's words, uncut", not cut, cut)
opener = lambda h: plain(h["parts"][0][1]).split()[1:2]
not_a_name = [plain(h["parts"][0][1])[:30] for h in hadith if h["parts"][0][0] != "n" or not h["parts"][0][1].startswith("عن ")
              or opener(h)[0] in ("رسول", "النبي", "لي", "لنا", "قال", "سمع", "يقول", "ابا", "ابو", "ابيه", "جده", "اذناي", "رجل", "انسا", "سعدا")]
check("each hadith starts from the companion («عن أبي هريرة …»)", not not_a_name, not_a_name)
check("each full narration holds the words it was found by",
      all(plain(h["text"]) in plain(h["full"]["text"]) for h in raw if h.get("full")),
      [h["text"] for h in raw if h.get("full") and plain(h["text"]) not in plain(h["full"]["text"])])
weak = {form(h) for h in raw if h.get("full") and weak_in_tirmidhi(h["full"]["text"])}
check("no hadith al-Tirmidhi grades only غريب/ضعيف, or as a companion's words, is shown", weak and not (weak & set(shown)), len(weak & set(shown)))
long_chain = {form(h) for h in raw if h.get("full") and (lambda w: w and w[0][0] == "n" and len(w[0][1].split()) > ISNAD_MAX_WORDS)(narration_parts(h["full"]["text"]))}
check(f"no hadith with an isnad over {ISNAD_MAX_WORDS} words is shown", not (long_chain & set(shown)), len(long_chain & set(shown)))
graded_weak = {form(h) for h in raw if h.get("full") and weak_by_scholars(h["full"].get("grades"))}
check("no hadith the scholars grade weak (Al-Albani first) is shown", graded_weak and not (graded_weak & set(shown)), len(graded_weak & set(shown)))
sunan = [h for h in raw if h.get("full") and h["full"]["book"] not in ("صحيح البخاري", "صحيح مسلم")]
check("every narration from the four Sunan carries the scholars' grades", all(h["full"].get("grades") for h in sunan),
      [h["text"][:30] for h in sunan if not h["full"].get("grades")])
check("every hadith on screen has the Prophet's words and fits the card",
      all(any(k == "q" for k, _ in h["parts"]) and sum(len(t.split()) for _, t in h["parts"]) <= HADITH_MAX_WORDS for h in hadith))
outside_verses = "".join(re.sub("﴿[^﴾]*﴾", "", t) for h in hadith for _, t in h["parts"])
harakat = sorted(set(re.findall("[\u064B-\u065F\u0670]", outside_verses)) - {"\u064B", "\u0651"})
check("hadith: of the marks only the shadda and «ً», and none in who narrates it", not harakat
      and not any(re.search("[\u064C-\u065F\u0670]", re.sub("﴿[^﴾]*﴾", "", t)) for h in hadith for k, t in h["parts"] if k == "n"), harakat)
font = set(TTFont(ROOT / "assets/fonts/Thmanyah-Regular.woff2").getBestCmap())
marks = set(TTFont(ROOT / "assets/fonts/NotoNaskhArabic-Marks.woff2").getBestCmap())
text = "".join(v["text"] + v["surah"] for v in verses) + "".join(t for h in hadith for _, t in h["parts"]) \
    + "".join(h["source"] for h in hadith)
missing = sorted({c for c in text if not c.isspace() and ord(c) not in font and c not in "ﷺ﴿﴾"})   # those: NotoMarks
check("verse/hadith text: every character in Thmanyah", not missing, missing)
check("NotoMarks has ﷺ ﴿ ﴾", {0xFDFA, 0xFD3E, 0xFD3F} <= marks)
# ---- the picks: whose, and from where; the seasons' weathers; a cup's page
wisdom = json.loads((ROOT / "assets/shared/wisdom-ar.json").read_text(encoding="utf-8"))
kinds = {"proverb", "folk", "verse", "nabati", "saying"}
bare = [w["text"] for w in wisdom if w["k"] not in kinds or not (w.get("note") or w.get("bio")) or (w["k"] != "folk" and not w.get("src"))
        or (w["k"] in ("verse", "nabati", "saying") and not w.get("who"))]
check(f"picks: {len(wisdom)}, each with its source, and its poet or sayer", len(wisdom) >= 60 and not bare and len({w["text"] for w in wisdom}) == len(wisdom), bare)
display = set(TTFont(ROOT / "assets/fonts/ThmanyahDisplay-Bold.woff2").getBestCmap())
missing = sorted({c for w in wisdom for c in w["text"] if not c.isspace() and ord(c) not in display}
                 | {c for w in wisdom for k in ("who", "bio", "note", "src") for c in w.get(k, "") if not c.isspace() and ord(c) not in font})
check("picks: every character in Thmanyah", not missing, missing)
seasons = json.loads((ROOT / "assets/shared/seasons.json").read_text(encoding="utf-8"))
check("seasons: a weather for each of the farmers' seasons", {f[1] for f in seasons["farmers"]} == set(seasons["weather"])
      and set(seasons["weather"].values()) == {"cold", "spring", "hot", "rain"})
points = json.loads((ROOT / "assets/shared/ncm-points.json").read_text(encoding="utf-8"))
ours = {n: (float(a), float(b)) for n, a, b in re.findall(r'\{"([^"]+)",\s*"([\d.]+)",\s*"([\d.]+)"\}',
        (ROOT / "android/app/src/main/java/sa/yourtv/v2/screensaver/Cities.java").read_text(encoding="utf-8"))}
far = [n for n, (a, b) in points.items() if n not in ours or max(abs(a - ours[n][0]), abs(b - ours[n][1])) > .15]
check("the Center's points: each beside our own for the same city", len(points) > 90 and not far, far)
from fetch_fixtures import wiki_games   # noqa: E402
box = "{{صندوق كرة قدم\n|تاريخ = %s\n|وقت = %s\n|فريق1 = [[نادي أ|أ]]\n|نتيجة = %s\n|فريق2 = [[ب]]\n}}\n"
cup = "== نصف النهائي ==\n" + box % ("19 ديسمبر 2026", "19:00", "0–2") + "== النهائي ==\n" + box % ("23 ديسمبر 2026", "19:00", "") + box % ("", "", "")
games = wiki_games(cup, "5650", 2026, {"أ": {"name": "A"}, "ب": {"name": "B"}}, datetime.datetime(2026, 12, 23, 12, tzinfo=datetime.timezone.utc))
check("a cup's page: its games, rounds and results; one without a day is left out",
      [(g["strTimestamp"], g["intRound"], g["intHomeScore"], g["intAwayScore"], g["strStatus"]) for g in games]
      == [("2026-12-19T16:00:00", "150", "0", "2", "FT"), ("2026-12-23T16:00:00", "200", None, None, "NS")], games)
team_ar = json.loads((ROOT / "assets/shared/teams-ar.json").read_text(encoding="utf-8"))
names = "".join(v for v in (team_ar.values() if isinstance(team_ar, dict) else []) if isinstance(v, str))
missing = sorted({c for c in names if not c.isspace() and ord(c) not in font})
check("Arabic team names: every character in Thmanyah", not missing, missing)

# ---- launcher config
cfg = ET.parse(ROOT / "android/launcher/src/main/res/values/config.xml").getroot()
arr = {a.get("name"): [i.text for i in a] for a in cfg.findall("string-array")}
check("launcher: no dock app is also hidden", not set(arr["dock_apps"]) & set(arr["hidden_apps"]))
check("launcher: screensaver app not hidden", "sa.yourtv.v2.screensaver" not in arr["hidden_apps"])

# ---- nothing left over: every file in assets/ and every drawing is used, and no file is very large
code = "".join(f.read_text(encoding="utf-8", errors="ignore") for f in tracked() if f.suffix in {".java", ".xml", ".gradle", ".py", ".js", ".css", ".html"} and "dist" not in f.parts)
idle = [str(f.relative_to(ROOT)) for f in tracked("assets/*") if f.name not in code and f.suffix != ".txt"]
idle += [str(f.relative_to(ROOT)) for f in tracked("android/*/src/main/res/*") if "values" not in f.parent.name
         and not re.search(rf"(?:R\.\w+\.|@\w+/){f.stem}\b", code)]
check("no file in assets/ or the apps' drawings that nothing uses", not idle, idle)
ADHAN = ROOT / "assets/adhan/haram.webm"   # the one large file: outside the apps, downloaded once by a TV without an adhan of its own
big = [str(f.relative_to(ROOT)) for f in tracked() if f.stat().st_size > 1_000_000 and f != ADHAN]
check("no file over 1 MB but the adhan's video", not big and ADHAN.stat().st_size < 20_000_000, big)
uploads = (ROOT / "android/app/src/main/java/sa/yourtv/v2/screensaver/Uploads.java").read_text(encoding="utf-8")
check("the adhan's video is the one the app expects", hashlib.sha256(ADHAN.read_bytes()).hexdigest() in uploads)
check("the adhan's video stays outside the apps", "adhan" not in (ROOT / "android/app/build.gradle").read_text(encoding="utf-8"))

# ---- scripts
for f in tracked("*.py"):
    try:
        py_compile.compile(str(f), doraise=True)
        ok, err = True, ""
    except py_compile.PyCompileError as e:
        ok, err = False, e
    check(f"python compiles: {f.relative_to(ROOT)}", ok, err)
for f in tracked("*.sh"):
    r = subprocess.run(["bash", "-n", str(f)], capture_output=True, text=True)
    check(f"bash syntax: {f.relative_to(ROOT)}", r.returncode == 0, r.stderr)

# ---- nothing private or secret in the repo
texts = [f for f in tracked() if f.suffix in {".md", ".py", ".sh", ".java", ".xml", ".json", ".yml", ".html", ".txt", ".gradle"}]
ip = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
allowed_ip = {"0.0.0.0", "127.0.0.1", "100.64.0.0"}   # 100.64.0.0/10: the Tailscale range, not an address
phone_page_code = {ROOT / "android/app/src/main/java/sa/yourtv/v2/screensaver" / f
                   for f in ("ControlServer.java", "ControlStore.java", "ControlService.java", "ControlSync.java")} \
    | {ROOT / "android/app/src/main/AndroidManifest.xml", ROOT / "README.md"}   # they name the VPN as a product
found = []
for f in texts:
    if f.name.endswith(".html") or f.parent.name == "photos" or f == Path(__file__).resolve():   # not this scan
        continue
    s = f.read_text(encoding="utf-8", errors="ignore")
    found += [f"{f.relative_to(ROOT)}: {m}" for m in set(ip.findall(s)) - allowed_ip
              if all(0 <= int(x) <= 255 for x in m.split(".")) and not m.startswith(("1.", "2.", "3.", "4."))
              and not m.startswith(("192.0.2.", "198.51.100.", "203.0.113."))]   # reserved for examples
    if re.search(r"(?i)(client-id|access_key|api_key)\s*[:=]\s*['\"][A-Za-z0-9_-]{20,}", s):
        found.append(f"{f.relative_to(ROOT)}: looks like a key")
    # the phone page's server names Tailscale as a product (it accepts its address range); a tailnet's own
    # name (*.ts.net) is still private everywhere
    if re.search(r"(?i)\.ts\.net", s) or (re.search(r"(?i)tailscale", s) and f not in phone_page_code):
        found.append(f"{f.relative_to(ROOT)}: tailscale")
check("no private IPs, keys or network names", not found, found[:10])
manifests = [f.read_text(encoding="utf-8") for f in tracked("android/*/src/main/AndroidManifest.xml")]
check("private: Android keeps no copy of the apps' data outside the TV", len(manifests) == 2 and all('android:allowBackup="false"' in m for m in manifests))
hosts = {h for f in tracked("android/*.java") for h in re.findall(r'"https?://([a-z0-9.-]+\.[a-z]+)', f.read_text(encoding="utf-8"))}
public = {"raw.githubusercontent.com", "github.com", "www.ncm.gov.sa", "geocoding-api.open-meteo.com", "www.thesportsdb.com", "api.tvmaze.com", "api.themoviedb.org",
          "www.youtube.com", "image.tmdb.org", "umqserv.kacst.gov.sa", "www.wikidata.org", "aloula.faulio.com",
          "jolyan20.github.io"}   # the last one is only the name the page gives YouTube's player, never opened
window = (ROOT / "android/app/src/main/java/sa/yourtv/v2/screensaver/QuranWindow.java").read_text(encoding="utf-8")
check("the Quran channel comes from its broadcaster only: no YouTube in its place, so no advertisements",
      "/live\"" not in window and "openWeb(" not in window.split("private void openLive()")[1].split("/** YouTube's own player")[0])
check("private: the apps ask public sources only", hosts <= public, sorted(hosts - public))

screen = (ROOT / "src/screen.js").read_text(encoding="utf-8")
policy = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', (ROOT / "dist/tv.html").read_text(encoding="utf-8"))[1]
asked = set(re.findall(r"https://([a-z0-9.-]+\.[a-z]+)/", screen)) - {"cdn.mp3quran.net", "image.tmdb.org"}   # a recitation and posters: not data
check("the page's policy: every source it asks is allowed", asked and all(f"https://{h}" in policy.split("connect-src")[1] for h in asked), sorted(asked))
check("the page's policy: no handler written in the markup, it would not run", not re.search(r"""[\s"']on[a-z]+=\\?["']""", screen + (ROOT / "src/screen.html").read_text(encoding="utf-8")))
server = (ROOT / "android/app/src/main/java/sa/yourtv/v2/screensaver/ControlServer.java").read_text(encoding="utf-8")
check("private: only the page's own key opens the household's data on the TV", server.count("from.isLoopbackAddress()") == 2 and server.count("if (!screen)") == 7, server.count("from.isLoopbackAddress()"))

print()
print(f"{len(failures)} failed" if failures else "all checks passed")
sys.exit(1 if failures else 0)
