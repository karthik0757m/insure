"""Fill every missing translation in i18n/<lang>.json for the 11 non-English advisor languages.

1. Collects the full English source: i18n/en.json, every literal T('key', vars, 'English') in js/saffron-*.js,
   index.html (data-i18n), and the data-pack keys the plan library builds at run time
   (plan.<death|maturity|survival|features|excl>.<PRODUCT_ID>[.<n>], split on ';' exactly like
   js/saffron-library.js). New English keys are added to i18n/en.json.
2. Translates only the keys a language is missing, in batches, protecting {placeholders}, plan and rider names,
   "Saffron Life", ₹ amounts and acronyms, and using the fixed insurance words in i18n/terms.json.
   A string whose protected parts don't come back intact is skipped (left for review), never written half-right.
3. Writes after every batch, so a stopped run resumes where it left off. Existing translations are never changed.

Engines:
  --engine google              deep-translator's GoogleTranslator (unofficial web endpoint; Google may answer 429)
  --engine server --url URL    your own deployed site's /api/translate (uses the server's GEMINI_API_KEY quota)
Other flags: --langs hi,kn   --collect-only (just update en.json and report what is missing)   --limit N

Run:  python tools/build_all_i18n.py --collect-only
      python tools/build_all_i18n.py --engine google --langs hi,kn
      python tools/build_all_i18n.py --engine server --url https://your-app.onrender.com
Machine translations are drafts: each file's _meta.machine_keys lists them for native review.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
I18N = ROOT / "i18n"
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))

LANGS = {"hi": "Hindi", "ur": "Urdu", "mr": "Marathi", "te": "Telugu", "ml": "Malayalam", "ta": "Tamil",
         "or": "Odia", "pa": "Punjabi", "bn": "Bengali", "kn": "Kannada", "gu": "Gujarati"}
GOOGLE_CODE = {"or": "or"}   # deep-translator uses the same ISO codes for all 11

# keys whose English lives in code paths the literal scan can't see
EXTRA = {
    "f.annual_income_inr.hint_none": "Enter 0 if you have no income of your own. A pension counts.",
    "tour.progress": "{current} of {total}",
}
FIELDS = [("death", "death_benefit"), ("maturity", "maturity_benefit"), ("survival", "survival_benefits"),
          ("features", "key_features"), ("excl", "key_exclusions")]
ACRONYMS = r"\b(?:IRDAI|ULIP|ULIPs|NRI|NRIs|HLV|ROP|CIS|NAV|FMC|PPT|EMI|EMIs|GST|FIR|BMI|EPF|PPF|NPS|PAN|KYC|ZENITH '26|ZENITH)\b"


# ---------------- 1. the English source ----------------

def literal_keys() -> dict[str, str]:
    """T('key', null|{...}, 'English') in the page scripts: literal keys with a literal English fallback."""
    rx = re.compile(r"""\b(?:T|t|SaffronI18n\.t)\(\s*'([\w.\-]+)'\s*,\s*(?:null|\{[^{}]*\})\s*,\s*(['"])((?:\\.|(?!\2).)*?)\2\s*\)""")
    out = {}
    for f in sorted((ROOT / "js").glob("saffron-*.js")):
        for key, _q, en in rx.findall(f.read_text(encoding="utf-8")):
            if key.endswith(".") or "${" in en:
                continue
            out.setdefault(key, en.replace("\\'", "'").replace('\\"', '"'))
    return out


def html_keys() -> dict[str, str]:
    from i18n_build import Static
    p = Static()
    p.feed((ROOT / "index.html").read_text(encoding="utf-8"))
    return p.out


def datapack_keys() -> dict[str, str]:
    """Mirror of js/saffron-library.js: one key per plan field, or per ';' item when a field lists several."""
    from backend.data import DATA
    out = {}
    for p in DATA.products:
        pid = p["product_id"]
        out.setdefault("plan.summary." + pid, p["plain_language_summary"])
        for short, field in FIELDS:
            text = (p.get(field) or "").strip()
            items = [x.strip() for x in text.split(";") if x.strip()]
            items = [x[:1].upper() + x[1:] for x in items]
            if len(items) > 1:
                for i, x in enumerate(items):
                    out[f"plan.{short}.{pid}.{i}"] = x
            elif short != "survival" or text:
                out[f"plan.{short}.{pid}"] = text or "—"
    return out


def collect() -> dict[str, str]:
    en_path = I18N / "en.json"
    en = json.loads(en_path.read_text(encoding="utf-8"))
    added = 0
    for src in (html_keys(), literal_keys(), datapack_keys(), EXTRA):
        for k, v in src.items():
            if k not in en and v and v.strip():
                en[k] = v
                added += 1
    en_path.write_text(json.dumps(en, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"en.json: {len(en) - 1} strings ({added} new)")
    return en


# ---------------- 2. protecting what must not change ----------------

def protected_names() -> list[str]:
    from backend.data import DATA
    names = [p["product_name"] for p in DATA.products] + [r["rider_name"] for r in DATA.riders.values()]
    names += ["Saffron Life", "insure by saffron", "Saffron"]
    return sorted(set(names), key=len, reverse=True)


NAMES = None
MONEY = r"₹\s?[\d,]+(?:\.\d+)?(?:\s?(?:Cr|L|lakh|crore))?"


def protect(text: str) -> tuple[str, list[str]]:
    """Swap parts that must survive unchanged for [[n]] tokens."""
    global NAMES
    NAMES = NAMES or protected_names()
    kept: list[str] = []

    def hold(m):
        kept.append(m.group(0))
        return f"[[{len(kept) - 1}]]"
    pattern = "|".join([r"\{\w+\}", r"\{\{\w+\}\}", MONEY, ACRONYMS] + [re.escape(n) for n in NAMES])
    return re.sub(pattern, hold, text), kept


def restore(text: str, kept: list[str]) -> str | None:
    """Put the protected parts back; None if any token went missing or got duplicated."""
    out = re.sub(r"\[\s*\[\s*(\d+)\s*\]\s*\]", lambda m: f"[[{m.group(1)}]]", text)
    for i, v in enumerate(kept):
        if out.count(f"[[{i}]]") != 1:
            return None
        out = out.replace(f"[[{i}]]", v)
    if re.search(r"\[\[\d+\]\]", out):
        return None
    return out


def glossary_terms(code: str) -> list[tuple[re.Pattern, str]]:
    """i18n/terms.json: 'cover (sum assured)' → sum assured; 'rider (add-on)' → rider. Longest first."""
    terms = json.loads((I18N / "terms.json").read_text(encoding="utf-8"))["terms"]
    pairs = []
    for en, per in terms.items():
        word = per.get(code)
        if not word:
            continue
        m = re.match(r"(.+?)\s*\((.+)\)$", en)
        phrases = [m.group(2)] if m and en.startswith("cover") else ([m.group(1)] if m else [en])
        for ph in phrases:
            pairs.append((re.compile(r"\b" + re.escape(ph) + r"s?\b", re.I), word))
    pairs.sort(key=lambda x: -len(x[0].pattern))
    return pairs


def prepare(text: str, code: str) -> tuple[str, list[str]]:
    text, kept = protect(text)
    for rx, word in glossary_terms(code):            # the fixed insurance word, so one idea has one word
        text = rx.sub(word, text)
    return text, kept


# ---------------- 3. engines ----------------

class Google:
    def __init__(self, code):
        from deep_translator import GoogleTranslator
        self.t = GoogleTranslator(source="en", target=GOOGLE_CODE.get(code, code))

    def batch(self, texts: list[str]) -> list[str | None]:
        joined = "\n".join(texts)
        for wait in (2, 8, 30, 90):
            try:
                out = self.t.translate(joined)
                lines = (out or "").split("\n")
                if len(lines) == len(texts):
                    return lines
                return [self.one(t) for t in texts]           # line count changed: one by one
            except Exception as e:
                if type(e).__name__ != "TooManyRequests":
                    raise
                print(f"  Google says too many requests; waiting {wait}s")
                time.sleep(wait)
        raise RuntimeError("Google keeps refusing (429). Try later, or use --engine server.")

    def one(self, text):
        time.sleep(0.4)
        try:
            return self.t.translate(text)
        except Exception:
            return None


class Server:
    def __init__(self, code, url):
        self.code, self.url = code, url.rstrip("/") + "/api/translate"

    def batch(self, texts: list[str]) -> list[str | None]:
        body = json.dumps({"lang": self.code, "language_name": LANGS[self.code],
                           "strings": {str(i): t for i, t in enumerate(texts)}}, ensure_ascii=False).encode()
        req = urllib.request.Request(self.url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        for wait in (5, 20, 60):
            try:
                with urllib.request.urlopen(req, timeout=180) as r:
                    got = json.loads(r.read().decode())["strings"]
                return [got.get(str(i)) for i in range(len(texts))]
            except urllib.error.HTTPError as e:
                detail = e.read().decode()[:300]
                print(f"  server {e.code}: {detail}; waiting {wait}s")
                time.sleep(wait)
        raise RuntimeError("The server keeps failing; see the messages above.")


def chunks(items, max_n, max_chars):
    cur, n = [], 0
    for k, v in items:
        if cur and (len(cur) >= max_n or n + len(v) > max_chars):
            yield cur
            cur, n = [], 0
        cur.append((k, v))
        n += len(v)
    if cur:
        yield cur


def translate_lang(code: str, en: dict, engine: str, url: str | None, limit: int | None) -> tuple[int, int]:
    path = I18N / f"{code}.json"
    d = json.loads(path.read_text(encoding="utf-8"))
    todo = [(k, v) for k, v in en.items() if not k.startswith("_") and k not in d and re.search(r"[A-Za-z]", v)]
    if limit:
        todo = todo[:limit]
    if not todo:
        print(f"{code}: nothing missing")
        return 0, 0
    eng = Google(code) if engine == "google" else Server(code, url)
    meta = d.setdefault("_meta", {})
    machine = set(meta.get("machine_keys", []))
    done = skipped = 0
    print(f"{code}: {len(todo)} to translate")
    # the server protects names itself and checks {placeholders}; Google gets the [[n]] treatment
    max_n, max_chars = (40, 4500) if engine == "google" else (40, 6000)
    for part in chunks(todo, max_n, max_chars):
        if engine == "google":
            prepped = [prepare(v, code) for _, v in part]
            out = eng.batch([p[0] for p in prepped])
            results = [restore(o, p[1]) if o else None for o, p in zip(out, prepped)]
        else:
            results = eng.batch([v for _, v in part])
        for (k, v), r in zip(part, results):
            if r and r.strip() and sorted(re.findall(r"\{\w+\}", v)) == sorted(re.findall(r"\{\w+\}", r)):
                d[k] = r.strip()
                machine.add(k)
                done += 1
            else:
                skipped += 1
        meta["machine_keys"] = sorted(machine)
        meta["machine_note"] = "Keys in machine_keys were machine-translated by tools/build_all_i18n.py: review them."
        path.write_text(json.dumps(d, ensure_ascii=False, indent=0), encoding="utf-8")   # resume point
        print(f"  {done} written, {skipped} skipped")
        if engine == "google":
            time.sleep(1.0)
    return done, skipped


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", choices=["google", "server"], default="google")
    ap.add_argument("--url")
    ap.add_argument("--langs", default=",".join(LANGS))
    ap.add_argument("--collect-only", action="store_true")
    ap.add_argument("--limit", type=int)
    a = ap.parse_args()
    en = collect()
    codes = [c.strip() for c in a.langs.split(",") if c.strip() in LANGS]
    if a.collect_only:
        for c in codes:
            d = json.loads((I18N / f"{c}.json").read_text(encoding="utf-8"))
            miss = [k for k, v in en.items() if not k.startswith("_") and k not in d and re.search(r"[A-Za-z]", v)]
            print(f"{c}: {len(miss)} missing")
        return
    if a.engine == "server" and not a.url:
        sys.exit("--engine server needs --url https://your-app.onrender.com")
    for c in codes:
        translate_lang(c, en, a.engine, a.url, a.limit)


if __name__ == "__main__":
    main()
