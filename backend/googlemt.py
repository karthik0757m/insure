"""Free Google machine translation (deep-translator's GoogleTranslator) for page text. No key, no model quota.

Used by /api/translate (backend/translate.py) and by tools/build_all_i18n.py. Never called for the assistant.
Before sending, the parts that must not change are swapped for [[n]] tokens: {placeholders}, HTML tags, ₹ amounts,
acronyms and plan / rider names. Insurance words are replaced with the fixed word from i18n/terms.json, so one idea
keeps one word. A result whose tokens don't come back exactly once is dropped (left in English), never half-right.
Google's free endpoint has no key but does rate-limit; a refusal raises MTError(429).
"""
from __future__ import annotations

import json
import re
from functools import lru_cache

from .data import DATA, ROOT

TERMS = ROOT / "i18n" / "terms.json"
CHUNK_CHARS = 4500                 # deep-translator refuses more than 5000 characters a request
ACRONYMS = r"\b(?:IRDAI|ULIPs?|NRIs?|HLV|ROP|CIS|NAV|FMC|PPT|EMIs?|GST|FIR|BMI|EPF|PPF|NPS|PAN|KYC|IST)\b"
MONEY = r"₹\s?[\d,]+(?:\.\d+)?(?:\s?(?:Cr|L|lakh|crore)\b)?"


class MTError(RuntimeError):
    def __init__(self, status: int, message: str):
        super().__init__(f"Google translate {status}: {message}")
        self.status = status
        self.message = message

    def reason(self) -> dict:
        return {"provider": "google-translate", "status": self.status, "message": self.message}


def ready() -> bool:
    try:
        import deep_translator  # noqa: F401
    except ImportError:
        return False
    return True


@lru_cache(maxsize=1)
def supported() -> frozenset:
    from deep_translator import GoogleTranslator
    return frozenset(GoogleTranslator().get_supported_languages(as_dict=True).values())


@lru_cache(maxsize=1)
def _keep_pattern() -> re.Pattern:
    names = [p["product_name"] for p in DATA.products] + [r["rider_name"] for r in DATA.riders.values()]
    names += ["Saffron Life", "insure by saffron", "Saffron"]
    names = sorted(set(names), key=len, reverse=True)
    return re.compile("|".join([r"\{\{?\w+\}?\}", r"</?\w+[^>]*>", MONEY, ACRONYMS] + [re.escape(n) for n in names]))


def protect(text: str) -> tuple[str, list[str]]:
    kept: list[str] = []

    def hold(m):
        kept.append(m.group(0))
        return f"[[{len(kept) - 1}]]"
    return _keep_pattern().sub(hold, text), kept


def restore(text: str, kept: list[str]) -> str | None:
    """Put the protected parts back; None if any token went missing, doubled, or a stray one appeared."""
    out = re.sub(r"\[\s*\[\s*(\d+)\s*\]\s*\]", lambda m: f"[[{m.group(1)}]]", text or "")
    for i, v in enumerate(kept):
        if out.count(f"[[{i}]]") != 1:
            return None
        out = out.replace(f"[[{i}]]", v)
    if re.search(r"\[\[\d+\]\]", out):
        return None
    return out.strip()


@lru_cache(maxsize=32)
def glossary(code: str) -> tuple:
    """i18n/terms.json → ((pattern, word), …), longest first. 'cover (sum assured)' matches 'sum assured'."""
    try:
        terms = json.loads(TERMS.read_text(encoding="utf-8")).get("terms", {})
    except (OSError, ValueError):
        return ()
    pairs = []
    for en, per in terms.items():
        word = per.get(code)
        if not word:
            continue
        m = re.match(r"(.+?)\s*\((.+)\)$", en)
        phrases = [m.group(2)] if (m and en.startswith("cover")) else ([m.group(1)] if m else [en])
        for ph in phrases:
            pairs.append((re.compile(r"\b" + re.escape(ph) + r"s?\b", re.I), word))
    pairs.sort(key=lambda x: -len(x[0].pattern))
    return tuple(pairs)


def prepare(text: str, code: str) -> tuple[str, list[str]]:
    text, kept = protect(" ".join(text.split()))          # one line each: lines are how a batch is split back
    for rx, word in glossary(code):
        text = rx.sub(word, text)
    return text, kept


def _chunks(items: list[str]):
    cur, n = [], 0
    for i, t in enumerate(items):
        if cur and n + len(t) + 1 > CHUNK_CHARS:
            yield cur
            cur, n = [], 0
        cur.append(i)
        n += len(t) + 1
    if cur:
        yield cur


def translate_texts(code: str, texts: list[str], _translator=None) -> list[str | None]:
    """English texts → translations in the same order; None where a result failed the checks."""
    if _translator is None:
        from deep_translator import GoogleTranslator
        _translator = GoogleTranslator(source="en", target=code)
    prepped = [prepare(t, code) for t in texts]
    out: list[str | None] = [None] * len(texts)
    for idx in _chunks([p[0] for p in prepped]):
        try:
            joined = _translator.translate("\n".join(prepped[i][0] for i in idx)) or ""
        except Exception as e:
            name = type(e).__name__
            raise MTError(429 if name == "TooManyRequests" else 502, name) from None
        lines = joined.split("\n")
        if len(lines) != len(idx):                     # Google merged or split lines: one by one instead
            lines = []
            for i in idx:
                try:
                    lines.append(_translator.translate(prepped[i][0]) or "")
                except Exception as e:
                    name = type(e).__name__
                    raise MTError(429 if name == "TooManyRequests" else 502, name) from None
        for i, line in zip(idx, lines):
            out[i] = restore(line, prepped[i][1])
    return out
