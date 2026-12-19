"""Build i18n/en.json: every English string the site shows, keyed.

Sources: (1) static markup in index.html (data-i18n / data-i18n-attr), (2) a harvest of the keys the
page used while a script walked every persona through all four stages (tools/harvest.json),
(3) engine message codes with their parameters, gathered by running the engine on all 200 profiles.
Run:  python tools/i18n_build.py [path/to/harvest.json]
"""
from __future__ import annotations

import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class Static(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.stack = {}, []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for pair in (a.get("data-i18n-attr") or "").split(";"):
            if ":" in pair:
                attr, key = pair.split(":", 1)
                if a.get(attr):
                    self.out.setdefault(key, a[attr])
        if tag in ("br", "img", "input", "meta", "link", "source", "hr", "path", "circle", "rect", "line", "polyline", "use"):
            return
        self.stack.append([a.get("data-i18n"), ""])

    def handle_endtag(self, tag):
        if not self.stack:
            return
        key, text = self.stack.pop()
        if self.stack:
            self.stack[-1][1] += text
        if key:
            t = re.sub(r"\s+", " ", text).strip()
            if t:
                self.out.setdefault(key, t)

    def handle_data(self, data):
        if self.stack:
            self.stack[-1][1] += data


def engine_messages() -> dict[str, dict]:
    """code → {'example': message, 'params': sorted param names} from all 200 profiles."""
    from backend.data import DATA
    from backend.person import person_from_profile
    from backend.recommend import recommend
    from backend.eligibility import product_eligible
    from backend.pricing import quote
    seen: dict[str, dict] = {}

    def add(m):
        c = m.get("code")
        if c and c not in seen:
            seen[c] = {"example": m.get("message", ""), "params": sorted((m.get("params") or {}).keys())}

    for prof in DATA.profiles:
        p = person_from_profile(prof)
        r = recommend(p)
        for m in r.get("notes", []) + r.get("reasons", []):
            add(m)
        for x in r.get("ineligible", []):
            for m in x.get("errors", []):
                add(m)
        for i in r.get("basket", []):
            for m in (i.get("quote") or {}).get("adjustments", []) + (i.get("quote") or {}).get("errors", []):
                add(m)
        for prod in DATA.products:
            for m in product_eligible(p, prod).get("errors", []):
                add(m)
    # quote-level adjustments (caps, snapping) on a few deliberately awkward requests
    base = person_from_profile(DATA.profiles[0])
    probes = [dict(product_id="PRD-X4CBUF", sum_assured=2_50_00_001, term=99, riders=[{"rider_id": r["rider_id"], "sum_assured": 9_99_99_999} for r in DATA.riders.values()]),
              dict(product_id="PRD-X4CBUF", sum_assured=1_00_000, term=5, ppo="single", mode="monthly", riders=[{"rider_id": "RDR-GRH8AS", "sum_assured": 1}]),
              dict(product_id="PRD-UPERQ6", annual_premium=1000, term=10, sa_multiple=99),
              dict(product_id="PRD-UPERQ6", annual_premium=9_99_99_999, term=10)]
    for kw in probes:
        try:
            q = quote(age=base["age"], gender=base["gender"], smoker_status=base["smoker_status"], **kw)
        except Exception as e:
            print("probe skipped:", kw["product_id"], e)
            continue
        for m in q.get("adjustments", []) + q.get("errors", []):
            add(m)
    return seen


def main():
    harvest = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "tools" / "harvest.json"
    s = Static()
    s.feed((ROOT / "index.html").read_text(encoding="utf-8"))
    en = dict(s.out)
    if harvest.exists():
        for k, v in json.loads(harvest.read_text(encoding="utf-8")).items():
            if k.startswith("msg."):
                continue          # engine messages come from the engine below, as templates
            en.setdefault(k, v)
    # literal T('key', vars, 'English') calls in the scripts (catches error texts a walk-through may not trigger)
    call = re.compile(r"""\bT\(\s*'([\w.-]+)'\s*,\s*(?:null|\{(?:[^{}]|\{[^{}]*\})*\})\s*,\s*(['"])((?:\\.|(?!\2).)*)\2\s*\)""")
    for js in sorted((ROOT / "js").glob("saffron-*.js")):
        for m in call.finditer(js.read_text(encoding="utf-8")):
            en.setdefault(m.group(1), m.group(3).replace("\\'", "'").replace('\\"', '"'))
    # assistant strings: the offline answers are keyed by the engine, so no script names them literally
    sys.path.insert(0, str(ROOT / "tools"))
    import i18n_assistant, i18n_assistant_more, i18n_library, i18n_voice
    for mod in (i18n_assistant, i18n_assistant_more, i18n_library, i18n_voice):
        for k, v in zip(mod.KEYS, mod.T["en"].split("\n")):
            en.setdefault(k, v)
    try:
        msgs = engine_messages()
    except Exception as e:      # engine helpers renamed: keep the rest of the build working
        print("engine messages skipped:", e)
        msgs = {}
    (ROOT / "i18n" / "engine-messages.json").write_text(json.dumps(dict(sorted(msgs.items())), ensure_ascii=False, indent=1), encoding="utf-8")
    out = dict(sorted(en.items()))
    (ROOT / "i18n" / "en.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(len(out), "strings;", len(msgs), "engine message codes")


if __name__ == "__main__":
    main()
