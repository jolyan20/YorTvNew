#!/usr/bin/env python3
"""The screen's photos: from the Saudi Photos Hub (cc.spa.gov.sa, Saudi Press Agency, CC BY-SA 4.0), nothing else.

  pip install pillow
  python .github/tools/photos.py 8          add up to 8 new ones, spread over the regions
  python .github/tools/photos.py 79640 ...  add these (the hub's media ids)
  python .github/tools/photos.py            only write photos/index.json and docs/PHOTO-CREDITS.md again

photos/index.json, one line a photo: f file, t caption, src its page, v veil, n 1 for the night (Maghrib to sunrise).
The veil is how dark the screen's black layer over the photo is, so the text beside the cards stays readable.
"""
import io
import json
import re
import sys
import time
import urllib.request
from collections import defaultdict
from pathlib import Path

from PIL import Image, ImageStat

ROOT = Path(__file__).resolve().parents[2]
PHOTOS, CREDITS = ROOT / "photos", ROOT / "docs/PHOTO-CREDITS.md"
SITE, CDN = "https://cc.spa.gov.sa", "https://cc-cdn.spa.gov.sa/mashaa"
SECTION = "4642/1058"   # مناطق ومعالم
UA = {"User-Agent": "screensaver photo picker"}

SKIP = re.compile(r"مقر|هيئة|وزارة|مستشفى|جامعة|مطار|محطة|مؤتمر|معرض|اجتماع|زيارة|حفل|فعالية|مبنى|إدارة|"
                  r"شركة|مصنع|مشروع|استقبال|توقيع|ملتقى|منتدى|افتتاح|مركز|مدرسة|طلاب|أمير|وزير|سمو")
NIGHT = re.compile(r"غروب|ليل|قمر|القمر|البدر|نجوم|النجوم|مساء|الغسق")
REGIONS = ["الرياض", "جدة", "مكة", "المدينة", "الشرقية", "الدمام", "الخبر", "الأحساء", "القطيف", "الجبيل",
           "عسير", "أبها", "الباحة", "جازان", "نجران", "الطائف", "تبوك", "العلا", "حائل", "الجوف",
           "الحدود الشمالية", "القصيم", "ينبع", "أملج", "الوجه", "فرسان", "الدرعية", "رجال ألمع", "السودة"]
# the board's cards (docs/home-design.md), in 1920x1080: the veil is worked out from what is seen around them
CARDS = [(1408, 36, 456, 740), (792, 36, 592, 740), (56, 36, 712, 740), (56, 800, 1808, 244)]


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return r.read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(3 * (i + 1))


def listing():
    items, page = [], 0
    while page < 60:
        batch = json.loads(get(f"{SITE}/Utility/GetMoreNewList/{SECTION}/{page}"))
        if not batch:
            break
        items += batch
        page += 1
        if len(items) >= int(batch[0].get("total") or 0):
            break
    return [x for x in items if x.get("mediaId")]


def caption(title):
    t = re.sub(r"\s*\(\d{4}\)\s*$", "", title).strip()
    t = re.sub(r"\s+(?:في|ب)?(?:جنوب|شمال|شرق|غرب)(?:\s+|ي\s+)?(?:غربي|شرقي)?\s*(?:ب|في\s+)?السعودية$", "", t)
    return re.sub(r"\s+(?:في\s+|ب)?السعودية$", "", t).strip()


def region(title):
    return next((r for r in REGIONS if r in title), "أخرى")


def prepare(raw):
    """1920x1080 JPEG, or None: portrait, small, or with a black side (broken on a TV)"""
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    w, h = im.size
    if w / h < 1.3 or w < 1600:
        return None
    if w * 9 > h * 16:
        tw = round(h * 16 / 9)
        im = im.crop(((w - tw) // 2, 0, (w - tw) // 2 + tw, h))
    else:
        th = round(w * 9 / 16)
        im = im.crop((0, (h - th) // 2, w, (h - th) // 2 + th))
    im = im.resize((1920, 1080), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, "JPEG", quality=80, optimize=True)   # baseline: a weak TV decodes it faster than a progressive one
    return out.getvalue()


def veil(path, night):
    im = Image.open(path).convert("L").resize((480, 270))
    mask = Image.new("L", im.size, 255)
    for x, y, w, h in CARDS:
        mask.paste(0, (x // 4, y // 4, (x + w) // 4, (y + h) // 4))
    s = ImageStat.Stat(im, mask)
    return round(1 - min(.95, (54 if night else 112) / max(1, s.mean[0] + s.stddev[0])), 2)


def save(index):
    rows = ",\n".join(json.dumps(p, ensure_ascii=False, separators=(",", ":")) for p in index)
    (PHOTOS / "index.json").write_text(f"[\n{rows}\n]\n", encoding="utf-8", newline="\n")
    head = CREDITS.read_text(encoding="utf-8").split("\n| File |")[0].rstrip()
    CREDITS.write_text(head + "\n\n| File | Caption | Source |\n|---|---|---|\n" + "".join(
        f"| `{p['f']}` | {p['t']} | [واس]({p['src']}) |\n" for p in index), encoding="utf-8", newline="\n")
    print(f"{len(index)} photos, {sum(1 for p in index if p.get('n'))} for the night")


def main():
    index = json.loads((PHOTOS / "index.json").read_text(encoding="utf-8"))
    have, ids = {p["f"] for p in index}, [a for a in sys.argv[1:] if len(a) > 3]
    want = len(ids) or (int(sys.argv[1]) if len(sys.argv) > 1 else 0)
    if not want:
        return save(index)
    pool = [x for x in listing() if f"spa-{x['mediaId']}.jpg" not in have]
    if ids:
        order = [x for x in pool if x["mediaId"] in ids]
    else:   # one from each region in turn, so no place fills the set
        by, order = defaultdict(list), []
        for x in pool:
            if not SKIP.search(x["title"]):
                by[region(x["title"])].append(x)
        while any(by.values()):
            order += [v.pop(0) for v in by.values() if v]
    added = 0
    for x in order:
        if added >= want:
            break
        name = f"spa-{x['mediaId']}.jpg"
        try:
            jpg = prepare(get(CDN + json.loads(get(f"{SITE}/Utility/GetOneImage/{x['mediaId']}/0"))["umbracoFile"]))
        except Exception as e:
            print("skip", name, e)
            continue
        if not jpg:
            print("skip", name, "shape or size")
            continue
        (PHOTOS / name).write_bytes(jpg)
        lum = ImageStat.Stat(Image.open(PHOTOS / name).convert("L").resize((192, 108))).mean[0]
        night = bool(NIGHT.search(x["title"])) or lum < 55
        p = {"f": name, "t": caption(x["title"]), "src": f"{SITE}/ar/news/{x['id']}", "v": veil(PHOTOS / name, night)}
        if night:
            p["n"] = 1
        index.append(p)
        added += 1
        print(added, name, p["t"])
    save(index)


if __name__ == "__main__":
    main()
