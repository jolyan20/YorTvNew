#!/usr/bin/env python3
"""src/screen.html + screen.css + screen.js + assets/shared -> dist/tv.html, the page both TV apps show.

Fonts, the clock's face, logos and photos are URLs that the app answers from its own files (PhotoCache.java); a
browser takes them from GitHub. The style sheet is written in the design's own pixels, 1920 wide, and turned into
vw here, so the page looks the same on every screen.
"""
import base64
import hashlib
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = "https://raw.githubusercontent.com/jolyan20/YorTvNew/master/"
FONTS = {"__F_REGULAR__": "Thmanyah-Regular.woff2", "__F_MEDIUM__": "Thmanyah-Medium.woff2", "__F_DISPLAY__": "ThmanyahDisplay-Bold.woff2"}
IN_APP = ("spa-100008.jpg", "spa-79636.jpg")   # the photos inside the app, by day and by night (android/app/build.gradle)

BASMALA = "بسم الله الرحمن الرحيم"   # compared without harakat: the API orders them its own way


def plain(s):
    return re.sub("[\u064B-\u065F\u0670]", "", s)


def verses_for_screen():
    """assets/shared/verses.json as fetched from the Quran API (.github/tools/fetch_verses.py), made fit for the font:
    the pause marks and ۞ are left out (Thmanyah has no glyph for them); letters and harakat stay as fetched.
    The API puts the basmala in front of the first verse of a surah; it is not part of that verse, so it goes
    (Al-Fatiha's first verse is the basmala itself). Surah names are shown plain, without harakat."""
    path = ROOT / "assets/shared/verses.json"
    if not path.is_file():
        return []
    out = []
    for v in json.loads(path.read_text(encoding="utf-8")):
        text = " ".join(re.sub("[\u06D6-\u06DE\u06E9]", "", v["text"]).split())   # pause marks, ۞ and ۩
        words = text.split()
        if v["ayah"] == 1 and not v["ref"].startswith("1:") and plain(" ".join(words[:4])) == BASMALA:
            text = " ".join(words[4:])
        # NFC first: the API writes آ as ا + madda, which stripping the harakat would turn into ا (ال عمران)
        name = re.sub("[\u064B-\u065F\u0670\u06D6-\u06ED]", "", unicodedata.normalize("NFC", v["surah"]))
        name = name.replace("\u0671", "ا")   # ٱ: no glyph in Thmanyah
        out.append({"text": text, "surah": name, "ayah": v["ayah"]})
    return out


HADITH_MAX_WORDS = 70   # a longer hadith does not fit the card beside the clock; it stays in the data
ISNAD_MAX_WORDS = 35    # nor is one shown whose chain of narrators runs longer (.github/tools/verify_hadith.py)
HARAKAT = "[\u064B-\u0652\u0670]*"
SAW = re.compile(r"\s+".join(HARAKAT.join(w) + HARAKAT for w in "صلى الله عليه وسلم".split()))


def narration_parts(text):
    """A full narration as the book has it -> [["n", narration], ["q", the Prophet's words], ...].

    The books put his words between straight quotes; everything else (the isnad, who asked what, the compiler's
    note) is narration. Only typography changes: direction marks and the tatweel used as a dash go, «صلى الله
    عليه وسلم» becomes ﷺ, {verse} becomes ﴿verse﴾, and no space before a comma or full stop."""
    t = re.sub("[\u200e\u200f]", "", text)
    t = re.sub(r"\s+ـ\s+", " ", t)
    t = SAW.sub("ﷺ", t).replace("{", "﴿").replace("}", "﴾")
    t = re.sub(r"\s+([،,.:؛])", r"\1", t)
    parts = []
    for i, piece in enumerate(t.split('"')):
        piece = " ".join(piece.split()).strip(" .")
        if piece and piece not in ".،:":
            parts.append(["q" if i % 2 else "n", piece])
    return parts


LINK = re.compile(r"(?:^|(?<=[\s،,:]))(?:عن|سمعت|سمع|سمعا|حدثني|حدثنا|أخبرني|أخبرنا|أن|أنه|إن|يحدث|(?<=قال )قال)(?=[\s،,:])")
TRAIL = re.compile(r"(?:[\s،,:.]|\b(?:قال|قالت|يقول|سمعت|سمع|عن|أن|أنه|إن|أخبره|حدثه|لي|لنا)\b)+$")
SECOND_CHAIN = re.compile(r"ﷺ\s*\.\s*و?(?:عن|حدثنا|حدثني)\s")
NOT_A_NAME = {"أبيه", "أبيها", "جده", "أذناى", "أذناي", "أذني", "رجل", "رجلا"}
NOTE = re.compile(r"قال أبو عيسى|وفي الباب|حدثنا|حدثني|أخبرنا|وفي رواية|وفي حديث|وبهذا الإسناد|وزاد|نحوه|قال أبو داود|قال أبو معاوية")
PROPHET = re.compile(r"رسول الله|النبي")


def bare_map(text):
    """text without harakat, and for each of its characters the index in text (to cut the original there)."""
    keep = [(c, i) for i, c in enumerate(text) if not re.match(HARAKAT[:-1], c)]
    return "".join(c for c, _ in keep), [i for _, i in keep] + [len(text)]


# words everyone reads right without a shadda
PLAIN = re.compile("^[وفبلك]?[أا]?[وفبلك]?(?:ان|انما|انه|انها|انهم|انك|اني|انا|ثم|كل|حتى|لكن|الا|مما|عما|اما|كان|كانما|لعل|كلما|الذي|الذين|التي|الله|اللهم|لله|رب|رسول|النبي|لما|هن|هو|هي|اي|ايها|يا)$")


def spell(text, names=False):
    """The words as the book has them with the least marks: of the harakat only the shadda that tells one word from
    another («عدّ») and the tanwin of «ً» stay, and in who narrates it (`names`) no shadda either. A verse of the Quran
    (﴿…﴾) keeps every mark."""
    def word(w):
        w = re.sub("[\u064C-\u0650\u0652\u0670]", "", w)
        w = re.sub("^([وفبك]?ال|[وف]?لل)(\\w)\u0651", r"\1\2", w)   # الشّمس: said so by itself
        bare = re.sub("[\u064B-\u0652]", "", w).strip("،,.:؛!؟«»()")
        return re.sub("\u0651", "", w) if names or PLAIN.match(re.sub("[إأآ]", "ا", bare)) else w
    return "".join(x if x.startswith("﴿") else " ".join(word(w) for w in x.split(" ")) for x in re.split("(﴿[^﴾]*﴾)", text))


def simple_parts(parts):
    """The «Riyad as-Salihin» form: from the companion who narrated it, «عن أبي هريرة …», then the hadith as the book
    has it. The narrators before the companion, and the compiler's notes after the Prophet's last words, go."""
    if not parts or parts[0][0] != "n":
        return parts
    head = parts[0][1]
    bare, at = bare_map(head)
    second = list(SECOND_CHAIN.finditer(bare))   # «… عن النبي ﷺ. وحدثنا …»: the book gives a second chain, use it
    if second:
        head = head[at[second[-1].end()]:]
        bare, at = bare_map(head)
    m = PROPHET.search(bare)
    if not m:
        return None
    pre = TRAIL.sub("", bare[:m.start()].rstrip())
    links = list(LINK.finditer(pre))
    if not links:
        return None
    pick = -1   # «عن أبيه», «عن جده», «سمعت أذناي», «قال رجل»: start a narrator earlier until it says who
    while pre[links[pick].end():].strip(" ،,:").split(" ")[0].strip("،,") in NOT_A_NAME and len(links) > -pick:
        pick -= 1
    start = links[pick].end()
    while start < len(bare) and bare[start] in " ،,:":
        start += 1
    rest = head[at[start]:].strip()
    rest = re.sub("^" + HARAKAT.join("أبا") + "|^" + HARAKAT.join("أبو"), "أبي", rest)   # after «عن»: أبي هريرة
    rest = re.sub(r"\s" + HARAKAT.join("أخبره") + HARAKAT + "(?:" + HARAKAT.join("ما") + "|م)?" + HARAKAT + r"(?=\s)", "", rest)   # «… أخبره أن …»
    rest = re.sub("^([^\\s،,]{3,}?)" + "ا" + "[\u064B\u064E]*" + r"(?=[\s،,])", r"\1", rest)   # «سمعت أنسا» -> «عن أنس»
    out = [["n", "عن " + rest]]
    for k, t in parts[1:]:   # stop at the compiler's notes or a further chain between his words
        if k == "n" and NOTE.search(re.sub(HARAKAT, "", t)):
            break
        out.append([k, t])
    while out and out[-1][0] == "n":
        out.pop()
    return [[k, spell(t, k == "n")] for k, t in out]


WEAK = re.compile(r"da.?if|weak|munkar|mawdu|fabricat|shadh|mudtarib", re.I)   # as .github/tools/verify_hadith.py
GRADE_AR = {"sahih": "صحيح", "hasan": "حسن", "hasan sahih": "حسن صحيح", "sahih lighairihi": "صحيح لغيره",
            "hasan lighairihi": "حسن لغيره"}


def scholars(grades):
    """The four Sunan: Al-Albani's grade decides when the scholars differ; with no Al-Albani, all of them."""
    albani = [g for g in grades or [] if "albani" in g.get("name", "").lower()]
    return albani or grades or []


def weak_by_scholars(grades):
    return any(WEAK.search(g.get("grade", "")) for g in scholars(grades))


def albani_grade(grades):
    for g in grades or []:
        if "albani" in g.get("name", "").lower():
            ar = GRADE_AR.get(re.sub(r"[^a-z ]", "", g.get("grade", "").lower()).strip())
            return f"{ar} عند الألباني" if ar else ""
    return ""


def tirmidhi_grade(text):
    bare = re.sub(HARAKAT, "", text)
    if "قال أبو عيسى" not in bare:
        return ""
    g = re.search("حسن صحيح|صحيح حسن|حسن غريب|صحيح غريب|حسن|صحيح", bare[bare.index("قال أبو عيسى"):])
    return g.group(0) if g else ""


def weak_in_tirmidhi(text):
    """al-Tirmidhi grades each hadith after it («قال أبو عيسى …»). Not shown: one he grades only غريب or ضعيف,
    or says is more correctly a companion's own words (موقوف, «ولم يرفعه»)."""
    bare = re.sub(HARAKAT, "", text)
    if "قال أبو عيسى" not in bare:
        return False
    note = bare[bare.index("قال أبو عيسى"):]
    return not re.search("حديث حسن|حديث صحيح|حسن صحيح", note) or "ولم يرفعه" in bare or "موقوفا" in bare


def hadith_for_screen():
    """assets/shared/hadith.json -> each hadith from its companion on (simple_parts) if it fits the card, with the
    book, its number and a grade: al-Tirmidhi's own, or for the other Sunan Al-Albani's. One a scholar grades weak
    (or al-Tirmidhi does not grade حسن or صحيح) is not shown."""
    digits = str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩")
    out = []
    for h in json.loads((ROOT / "assets/shared/hadith.json").read_text(encoding="utf-8")):
        full = h.get("full")
        if not (h.get("found") and full):
            continue
        whole = narration_parts(full["text"])
        if whole and whole[0][0] == "n" and len(whole[0][1].split()) > ISNAD_MAX_WORDS:
            continue
        parts = simple_parts(whole)
        if not parts:
            continue
        words = sum(len(p[1].split()) for p in parts)
        if weak_in_tirmidhi(full["text"]) or weak_by_scholars(full.get("grades")):
            continue
        if any(k == "q" for k, _ in parts) and words <= HADITH_MAX_WORDS:
            grade = tirmidhi_grade(full["text"]) or albani_grade(full.get("grades"))
            source = f"{full['book']} · {str(full['number']).translate(digits)}" + (f" · {grade}" if grade else "")
            out.append({"parts": parts, "source": source})
    return out


def vw(css):
    """12px -> .625vw: the design's pixels (1920 wide) to the screen's width."""
    def one(m):
        n = re.sub(r"^(-?)0\.", r"\1.", f"{float(m[1]) / 19.2:.4f}".rstrip("0").rstrip(".")) or "0"
        return n + ("vw" if n != "0" else "")
    return re.sub(r"(?<![\w.#])(-?\d*\.?\d+)px", one, css)


def light(css):
    """without comments and line indents"""
    return re.sub(r"\n\s*", "\n", re.sub(r"/\*.*?\*/", "", css, flags=re.S)).strip()


# where the page asks for its data; nothing else is asked, whatever ends up in the page
DATA = """raw.githubusercontent.com umqserv.kacst.gov.sa api.aladhan.com api.open-meteo.com air-quality-api.open-meteo.com www.ncm.gov.sa
    site.api.espn.com www.thesportsdb.com api.tvmaze.com api.themoviedb.org www.wikidata.org api.alquran.cloud""".split()


def policy(page):
    """The page may read this TV's files and the household's data, so no script runs in it but its own, known by its
    hash: a film's name or a match's from a site that turned bad stays text. ('unsafe-inline' is for a WebView too old
    to know a hash; one that knows it ignores the word.)"""
    scripts = re.findall(r"<script>(.*?)</script>", page, re.S)
    assert len(scripts) == 1, "one script in the page"
    own = base64.b64encode(hashlib.sha256(scripts[0].encode("utf-8")).digest()).decode("ascii")
    tv = "http://127.0.0.1:8766"
    return "; ".join(["default-src 'none'", f"script-src 'sha256-{own}' 'unsafe-inline'", "style-src 'unsafe-inline'",
                      "font-src https://raw.githubusercontent.com data:", f"img-src https: data: {tv}", f"media-src https: {tv}",
                      f"connect-src {tv} " + " ".join("https://" + h for h in DATA), "base-uri 'none'", "form-action 'none'"])


def main():
    read = lambda f: (ROOT / f).read_text(encoding="utf-8").strip()
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    marks = base64.b64encode((ROOT / "assets/fonts/NotoNaskhArabic-Marks.woff2").read_bytes()).decode("ascii")   # 2 KB, so inlined
    photos = {p["f"]: p for p in json.loads(read("photos/index.json"))}
    values = {
        "__CSS__": vw(light(read("src/screen.css"))),
        "__JS__": read("src/screen.js"),
        "__F_MARKS__": "data:font/woff2;base64," + marks,
        "__BG_SET__": dump([photos[f] for f in IN_APP]),
        "__VERSES__": dump(verses_for_screen()),
        "__HADITH__": dump(hadith_for_screen()),   # checked by CI
        "__WATCH_DAY__": REPO + "assets/watch/makkah-day.jpg",
        "__WATCH_NIGHT__": REPO + "assets/watch/makkah-night.jpg",
        "__LOGO_FOUNDING__": REPO + "assets/logos/founding-day.svg",
        "__LOGO_NATIONAL__": REPO + "assets/logos/saudi-emblem.svg",
    }
    for token, f in (("__TEAMS_AR__", "teams-ar"), ("__WISDOM__", "wisdom-ar"), ("__ADHKAR__", "adhkar"),
                     ("__UMQ_OCC__", "umq-occasions"), ("__SCHOOL__", "school-holidays"), ("__SEASONS__", "seasons"), ("__NCM_POINTS__", "ncm-points"), ("__FACES__", "faces")):
        values[token] = dump(json.loads(read(f"assets/shared/{f}.json")))
    values.update({t: REPO + "assets/fonts/" + f for t, f in FONTS.items()})
    page = read("src/screen.html")
    for token, value in values.items():
        assert token in page, f"{token} is not in the page"
        page = page.replace(token, value)
    page = page.replace("__CSP__", policy(page))
    out = ROOT / "dist/tv.html"
    out.parent.mkdir(exist_ok=True)
    out.write_text(page + "\n", encoding="utf-8", newline="\n")
    print(f"wrote dist/tv.html ({out.stat().st_size / 1000:.0f} KB)")


if __name__ == "__main__":
    main()
