"""Google Gemini over plain REST (generateContent), standard library only.

Free tier: create a key at https://aistudio.google.com/apikey and set GEMINI_API_KEY. Free-tier requests are
rate limited, and Google may use free-tier prompts and replies to improve its products, so the assistant sends
only what it needs (the visitor's journey summary and the question), never names typed into the account form.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.6-flash")
URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# finishReason / blockReason values that mean the model declined: answer offline instead
BLOCKED = {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY", "OTHER"}


class GeminiError(RuntimeError):
    """HTTP or quota failure. status 429 means the free-tier rate limit was hit."""

    def __init__(self, status: int, message: str):
        super().__init__(f"Gemini {status}: {message}")
        self.status = status


def key() -> str:
    return (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()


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


def thinking() -> dict:
    """Keep thinking short: the engine does the maths. Gemini 2.5 models take a budget, newer ones a level."""
    if MODEL.startswith("gemini-2"):
        return {}
    return {"thinkingConfig": {"thinkingLevel": "low"}}


def generate(system: str, contents: list[dict], tools: list[dict] | None = None, json_schema: dict | None = None,
             max_tokens: int = 4000, timeout: float = 60.0, _open=urllib.request.urlopen) -> dict:
    """One generateContent call. Returns the parsed JSON response; raises GeminiError on HTTP errors."""
    k = key()
    if not k:
        raise GeminiError(401, "no GEMINI_API_KEY")
    cfg = {"maxOutputTokens": max_tokens, **thinking()}
    if json_schema:   # REST form from Google's structured-output docs
        cfg["responseFormat"] = {"text": {"mimeType": "APPLICATION_JSON", "schema": schema(json_schema)}}
    body = {"systemInstruction": {"parts": [{"text": system}]}, "contents": contents, "generationConfig": cfg}
    if tools:
        body["tools"] = declarations(tools)
    req = urllib.request.Request(URL.format(model=MODEL), data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                                 headers={"Content-Type": "application/json", "x-goog-api-key": k}, method="POST")
    try:
        with _open(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read().decode("utf-8")).get("error", {}).get("message", "")
        except Exception:
            msg = ""
        raise GeminiError(e.code, msg[:200] or e.reason) from None


def candidate(resp: dict) -> tuple[dict | None, str]:
    """→ (content, status) where status is 'ok', 'blocked' or 'empty'."""
    if (resp.get("promptFeedback") or {}).get("blockReason"):
        return None, "blocked"
    cands = resp.get("candidates") or []
    if not cands:
        return None, "empty"
    c = cands[0]
    if c.get("finishReason") in BLOCKED:
        return None, "blocked"
    content = c.get("content") or {}
    if not content.get("parts"):
        return None, "empty"
    return content, "ok"


def text_of(content: dict) -> str:
    """Visible reply text; thought-summary parts are skipped."""
    return "".join(p.get("text", "") for p in content.get("parts", []) if not p.get("thought")).strip()
