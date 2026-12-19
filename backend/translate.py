"""Machine translation of interface strings, cached on disk.

Only used for strings a language file doesn't have yet, and for languages that have no file. It uses free
Google translation (backend/googlemt.py) and never a chat model, so the assistant's GEMINI_API_KEY / GROQ_API_KEY
quota is never spent on page text. Placeholders, ₹ amounts, plan names and HTML tags are protected, and the fixed
insurance words in i18n/terms.json are used. SAFFRON_MT=off (or SAFFRON_OFFLINE=1) turns it off: the page keeps English.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import threading
from pathlib import Path

from . import googlemt
from .data import ROOT

CACHE = ROOT / "state" / "mt-cache"
_lock = threading.Lock()
MAX_STRINGS, MAX_CHARS = 400, 60_000


def available() -> bool:
    if os.environ.get("SAFFRON_OFFLINE") or (os.environ.get("SAFFRON_MT") or "").strip().lower() == "off":
        return False
    return googlemt.ready()


def _code_ok(code: str) -> bool:
    return bool(re.fullmatch(r"[a-z][a-z-]{1,40}", code or ""))


def _cache_file(code: str) -> Path:
    return CACHE / f"{code}.json"


def _h(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:16]


def _load(code: str) -> dict:
    try:
        return json.loads(_cache_file(code).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _placeholders_kept(src: str, out: str) -> bool:
    ph = lambda s: sorted(re.findall(r"\{\w+\}", s))
    tags = lambda s: sorted(re.findall(r"</?\w+[^>]*>", s))
    amounts = lambda s: sorted(re.findall(r"₹[\d,.]+(?:\s?(?:L|Cr))?", s))
    return ph(src) == ph(out) and tags(src) == tags(out) and amounts(src) == amounts(out)


def translate(code: str, language_name: str, strings: dict[str, str]) -> dict:
    """→ {"ok": True, "strings": {key: text}, "cached": n} or {"ok": False, "errors": [...]}."""
    if not _code_ok(code) or code == "en":
        return {"ok": False, "status": 422, "errors": [{"code": "bad_language", "field": "lang", "message": "Please pick a language.", "params": {}}]}
    strings = {str(k)[:120]: str(v) for k, v in list((strings or {}).items())[:MAX_STRINGS] if isinstance(v, str) and v.strip()}
    if sum(len(v) for v in strings.values()) > MAX_CHARS:
        return {"ok": False, "status": 413, "errors": [{"code": "too_much", "field": "strings", "message": "Too much text in one request.", "params": {}}]}
    cache = _load(code)
    out, todo = {}, {}
    for k, v in strings.items():
        hit = cache.get(_h(v))
        if hit is not None:
            out[k] = hit
        else:
            todo[k] = v
    if not todo:
        return {"ok": True, "strings": out, "cached": len(out)}
    if not available():
        return {"ok": False, "status": 503, "strings": out, "errors": [{"code": "mt_unavailable", "field": None,
                "message": "Machine translation is turned off on this server.", "params": {}}]}
    if code not in googlemt.supported():
        return {"ok": False, "status": 422, "strings": out, "errors": [{"code": "bad_language", "field": "lang",
                "message": "This language can't be machine-translated.", "params": {}}]}
    keys = list(todo)
    try:
        got = googlemt.translate_texts(code, [todo[k] for k in keys])
    except googlemt.MTError as e:     # rate limited or unreachable: the page keeps English and retries later
        print(f"[saffron.translate] {json.dumps(e.reason())}", file=sys.stderr, flush=True)
        return {"ok": False, "status": 503 if e.status == 429 else 502, "strings": out, "fallback_reason": e.reason(),
                "errors": [{"code": "mt_failed", "field": None, "message": "Translation could not be reached. It will try again.", "params": {}}]}
    new = {k: v for k, v in zip(keys, got) if v and _placeholders_kept(todo[k], v)}
    with _lock:
        cache = _load(code)
        cache.update({_h(todo[k]): v for k, v in new.items()})
        try:
            CACHE.mkdir(parents=True, exist_ok=True)
            _cache_file(code).write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
        except OSError:
            pass
    out.update(new)
    return {"ok": True, "strings": out, "cached": len(out) - len(new), "translated": len(new)}
