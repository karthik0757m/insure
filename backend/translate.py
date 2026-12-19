"""Machine translation of interface strings, cached on disk.

Only used for strings a language file doesn't have yet, and for languages that have no file.
Rules given to the model: keep placeholders like {amt} and any ₹ amounts, numbers, plan names
(Saffron …) and HTML tags exactly; use the fixed insurance glossary for the target language
when there is one; plain, warm, short wording.
"""
from __future__ import annotations

import hashlib
import json
import re
import threading
from pathlib import Path

from . import gemini, llm
from .data import ROOT

CACHE = ROOT / "state" / "mt-cache"
TERMS = ROOT / "i18n" / "terms.json"
_lock = threading.Lock()
MAX_STRINGS, MAX_CHARS = 400, 60_000

SCHEMA = {
    "type": "object",
    "properties": {"items": {"type": "array", "items": {
        "type": "object",
        "properties": {"key": {"type": "string"}, "text": {"type": "string"}},
        "required": ["key", "text"], "additionalProperties": False}}},
    "required": ["items"], "additionalProperties": False,
}

SYSTEM = """You translate the interface of "insure by saffron", a life-insurance needs finder for families in India, from English.
Write the way a kind, plain-spoken advisor talks to a family: short, warm, clear. Never alarming.
Hard rules:
- Keep every placeholder in curly braces exactly, e.g. {amt}, {n}, {name}.
- Keep ₹ amounts, numbers, percentages, ages and years exactly as written, in Western digits.
- Keep plan and rider names that start with "Saffron" unchanged, and keep "IRDAI", "ULIP", "NRI", "EMI", "BMI", "HLV" as written.
- Keep any HTML tags exactly as they are.
- Use the glossary below for insurance words, every time, so the same idea always has the same word.
- Return every key you were given, once, with its translation."""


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


def _glossary(code: str) -> str:
    try:
        terms = json.loads(TERMS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    rows = [f"- {en}: {by.get(code)}" for en, by in terms.get("terms", {}).items() if by.get(code)]
    return "Glossary (English: target):\n" + "\n".join(rows) if rows else ""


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
    if not llm.available():
        return {"ok": False, "status": 503, "strings": out, "errors": [{"code": "mt_unavailable", "field": None,
                "message": "Machine translation needs a model key on the server.", "params": {}}]}
    name = (language_name or code).strip()[:40]
    batch = json.dumps([{"key": k, "text": v} for k, v in todo.items()], ensure_ascii=False)
    system = SYSTEM + "\n\n" + _glossary(code)
    prompt = f"Target language: {name} (code {code}).\nTranslate each item's text:\n{batch}"
    failed = {"ok": False, "status": 502, "strings": out, "errors": [{"code": "mt_failed", "field": None,
              "message": "Translation was not completed.", "params": {}}]}
    try:
        if llm.provider() == "gemini":
            content, status = gemini.candidate(gemini.generate(system, [{"role": "user", "parts": [{"text": prompt}]}],
                                                               json_schema=SCHEMA, max_tokens=32000))
            if status != "ok":
                return failed
            raw = gemini.text_of(content)
        else:
            resp = llm.create(
                max_tokens=32000,
                output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
                system=system,
                messages=[{"role": "user", "content": prompt}],
            )
            if resp.stop_reason in ("refusal", "max_tokens"):
                return failed
            raw = llm.first_text(resp)
    except Exception as e:  # network, auth or rate limit: the page keeps English and says why
        if not isinstance(e, gemini.GeminiError):
            import sys
            print(f"[saffron.translate] model error: {type(e).__name__}: {str(e)[:200]}", file=sys.stderr, flush=True)
        why = e.reason() if isinstance(e, gemini.GeminiError) else {"provider": llm.provider(), "message": type(e).__name__}
        return {"ok": False, "status": 502, "strings": out, "fallback_reason": why, "errors": [{"code": "mt_failed", "field": None,
                "message": f"Translation failed ({type(e).__name__}).", "params": {}}]}
    try:
        items = json.loads(raw).get("items", [])
    except (ValueError, AttributeError):
        items = []
    new = {}
    for it in items:
        k, txt = it.get("key"), it.get("text")
        if k in todo and isinstance(txt, str) and txt.strip() and _placeholders_kept(todo[k], txt):
            new[k] = txt.strip()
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
