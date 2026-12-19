"""Google Gemini over plain REST (generateContent), standard library only.

Free tier: create a key at https://aistudio.google.com/apikey and set GEMINI_API_KEY (Render environment
or a local .env). GEMINI_MODEL / GEMINI_FALLBACK_MODEL pick the models. Free-tier requests are
rate limited, and Google may use free-tier prompts and replies to improve its products, so the assistant sends
only what it needs (the visitor's journey summary and the question), never names typed into the account form.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

from . import envfile

envfile.load()   # a local .env counts too; Render's own environment variables always win

# Free-tier cascade. Quotas are per model, so when one is used up (429) or gone (404) the next one is tried;
# after the last, the assistant moves on to Groq. GEMINI_MODEL / GEMINI_FALLBACK_MODEL override the order.
# (gemini-2.0-flash is retired: Google answers 404 "no longer available".)
DEFAULT_MODEL = "gemini-2.5-flash"
DEFAULT_FALLBACK = "gemini-2.5-flash-lite"
# Worth trying another model: bad request for this model, no access to it, missing, rate limited, overloaded.
RETRY_ON = {400, 403, 404, 429, 500, 503}
# ...unless Google says the problem is the account itself: no other model fixes these. (Not applied to 429:
# Google's quota message says "check your plan and billing details", and another model has its own quota.)
import re as _re
ACCOUNT_PROBLEM = _re.compile(r"api[ _]?key|location is not supported|billing|permission_denied|consumer|suspended", _re.I)
BASE_URL = "https://generativelanguage.googleapis.com"   # GEMINI_BASE_URL overrides it (tests, proxies)
URL = "{base}/v1beta/models/{model}:generateContent"
# finishReason / blockReason values that mean the model declined: answer offline instead
BLOCKED = {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY", "OTHER"}


class GeminiError(RuntimeError):
    """HTTP or quota failure. status 429 means the free-tier rate limit was hit."""

    def __init__(self, status: int, message: str, model: str = ""):
        super().__init__(f"Gemini {status}: {message}")
        self.status = status
        self.message = message
        self.model = model

    def reason(self) -> dict:
        """Safe to show: status, model and Google's own message (never the key)."""
        return {"provider": "gemini", "status": self.status, "model": self.model, "message": self.message}


def key() -> str:
    return (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()


def model() -> str:
    return (os.environ.get("GEMINI_MODEL") or DEFAULT_MODEL).strip()


def fallback_models() -> list[str]:
    """GEMINI_FALLBACK_MODEL: comma-separated models to try in order; "none" turns the retry off."""
    m = (os.environ.get("GEMINI_FALLBACK_MODEL") or DEFAULT_FALLBACK).strip()
    if m.lower() == "none":
        return []
    return [x.strip() for x in m.split(",") if x.strip()]


def fallback_model() -> str:
    """The first fallback model ("" when retries are off)."""
    f = fallback_models()
    return f[0] if f else ""


def log(msg: str) -> None:
    """One line on stderr (Render shows it in the service logs). The key is never written."""
    k = key()
    if k:
        msg = msg.replace(k, "<key>")
    print(f"[saffron.gemini] {msg}", file=sys.stderr, flush=True)


def schema(s: dict) -> dict:
    """JSON Schema → Gemini's OpenAPI subset: drop keys it rejects, keep types, enums, items, required."""
    if not isinstance(s, dict):
        return s
    out = {}
    for k, v in s.items():
        if k in ("additionalProperties", "$schema", "title", "default"):
            continue
        if k == "properties":
            out[k] = {name: schema(sub) for name, sub in v.items()}
        elif k == "items":
            out[k] = schema(v)
        else:
            out[k] = v
    return out


def declarations(tools: list[dict]) -> list[dict]:
    """Claude-style tool list → Gemini functionDeclarations. Tools with no inputs carry no parameters."""
    decls = []
    for t in tools:
        d = {"name": t["name"], "description": t["description"]}
        params = t.get("input_schema") or {}
        if params.get("properties"):
            d["parameters"] = schema(params)
        decls.append(d)
    return [{"functionDeclarations": decls}]


def thinking(name: str) -> dict:
    """Keep thinking short: the engine does the maths. 2.5 models keep their defaults (they reject
    thinkingLevel); newer ones take a level."""
    if name.startswith("gemini-2"):
        return {}
    return {"thinkingConfig": {"thinkingLevel": "low"}}


def generate(system: str, contents: list[dict], tools: list[dict] | None = None, json_schema: dict | None = None,
             max_tokens: int = 4000, timeout: float = 60.0, _open=urllib.request.urlopen) -> dict:
    """One generateContent call. On a model-level failure (RETRY_ON) each fallback model is tried in turn;
    account-level failures (bad key, unsupported region) stop at once. Raises the last GeminiError."""
    chain = [model()] + [m for m in fallback_models() if m != model()]
    chain = list(dict.fromkeys(chain))
    for i, name in enumerate(chain):
        try:
            return _call(name, system, contents, tools, json_schema, max_tokens, timeout, _open)
        except GeminiError as e:
            last = i == len(chain) - 1
            if last or e.status not in RETRY_ON or (e.status != 429 and ACCOUNT_PROBLEM.search(e.message or "")):
                raise
            log(f"retrying on {chain[i + 1]} after {name} returned {e.status}")


def _call(name, system, contents, tools, json_schema, max_tokens, timeout, _open) -> dict:
    k = key()
    if not k:
        log("no GEMINI_API_KEY set")
        raise GeminiError(401, "no GEMINI_API_KEY", name)
    cfg = {"maxOutputTokens": max_tokens, **thinking(name)}
    if json_schema:
        cfg["responseMimeType"] = "application/json"
        cfg["responseSchema"] = schema(json_schema)
    body = {"systemInstruction": {"parts": [{"text": system}]}, "contents": contents, "generationConfig": cfg}
    if tools:
        body["tools"] = declarations(tools)
    req = urllib.request.Request(URL.format(base=(os.environ.get("GEMINI_BASE_URL") or BASE_URL).rstrip("/"), model=name), data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                                 headers={"Content-Type": "application/json", "x-goog-api-key": k}, method="POST")
    try:
        with _open(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read().decode("utf-8")).get("error", {}).get("message", "")
        except Exception:
            msg = ""
        msg = (msg or str(e.reason))[:300]
        log(f"{name} HTTP {e.code}: {msg}")
        raise GeminiError(e.code, msg, name) from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:   # DNS, TLS, timeout
        log(f"{name} network error: {type(e).__name__}: {str(e)[:200]}")
        raise GeminiError(0, f"network error ({type(e).__name__})", name) from None


def candidate(resp: dict) -> tuple[dict | None, str]:
    """→ (content, status) where status is 'ok', 'blocked' or 'empty'."""
    block = (resp.get("promptFeedback") or {}).get("blockReason")
    if block:
        log(f"prompt blocked: {block}")
        return None, "blocked"
    cands = resp.get("candidates") or []
    if not cands:
        log("reply had no candidates")
        return None, "empty"
    c = cands[0]
    if c.get("finishReason") in BLOCKED:
        log(f"reply blocked: finishReason {c.get('finishReason')}")
        return None, "blocked"
    content = c.get("content") or {}
    if not content.get("parts"):
        log(f"reply was empty: finishReason {c.get('finishReason')}")
        return None, "empty"
    return content, "ok"


def text_of(content: dict) -> str:
    """Visible reply text; thought-summary parts are skipped."""
    return "".join(p.get("text", "") for p in content.get("parts", []) if not p.get("thought")).strip()
