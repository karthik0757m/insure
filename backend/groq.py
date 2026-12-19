"""Groq (OpenAI-compatible chat completions) over plain REST, standard library only: the assistant's backup.

Free key at https://console.groq.com/keys; set GROQ_API_KEY (Render environment or a local .env). GROQ_MODEL picks
the model (default llama-3.3-70b-versatile, which supports tool calling). Used when Gemini is unset or fails,
before the offline answers. Like Gemini's free tier, only the journey summary and the question are sent.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

from . import envfile

envfile.load()

DEFAULT_MODEL = "llama-3.3-70b-versatile"
# Tried when the main model is rate limited (429), the request is too large for its per-minute token limit (413),
# or the model fails (400 tool_use_failed, 404, 5xx). Each model has its own quota. GROQ_FALLBACK_MODEL=none: off.
DEFAULT_FALLBACK = "llama-3.1-8b-instant"
RETRY_ON = {400, 404, 413, 429, 500, 502, 503}
LABELS = {"llama-3.3-70b-versatile": "Groq (Llama 3.3 70B)", "llama-3.1-8b-instant": "Groq (Llama 3.1 8B)"}
BASE_URL = "https://api.groq.com/openai/v1"   # GROQ_BASE_URL overrides it (tests, proxies)


class GroqError(RuntimeError):
    """HTTP failure. status 429 means the rate limit was hit."""

    def __init__(self, status: int, message: str, model: str = ""):
        super().__init__(f"Groq {status}: {message}")
        self.status = status
        self.message = message
        self.model = model

    def reason(self) -> dict:
        return {"provider": "groq", "status": self.status, "model": self.model, "message": self.message}


def key() -> str:
    return (os.environ.get("GROQ_API_KEY") or "").strip()


def model() -> str:
    return (os.environ.get("GROQ_MODEL") or DEFAULT_MODEL).strip()


def fallback_models() -> list[str]:
    m = (os.environ.get("GROQ_FALLBACK_MODEL") or DEFAULT_FALLBACK).strip()
    return [] if m.lower() == "none" else [x.strip() for x in m.split(",") if x.strip()]


def label(name: str) -> str:
    return LABELS.get(name, f"Groq ({name})")


def log(msg: str) -> None:
    k = key()
    if k:
        msg = msg.replace(k, "<key>")
    print(f"[saffron.groq] {msg}", file=sys.stderr, flush=True)


def functions(tools: list[dict]) -> list[dict]:
    """Claude-style tool list → OpenAI-style function tools."""
    out = []
    for t in tools:
        params = dict(t.get("input_schema") or {})
        params.setdefault("type", "object")
        params.setdefault("properties", {})
        out.append({"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": params}})
    return out


def chat(messages: list[dict], tools: list[dict] | None = None, max_tokens: int = 1024, timeout: float = 60.0,
         _open=urllib.request.urlopen, models: list[str] | None = None) -> dict:
    """Chat-completions call → the first choice's message ({"role", "content", "tool_calls"?}) plus
    "finish_reason" and "model". On a model-level failure the fallback models are tried in turn (a bad key
    stops at once). Raises the last GroqError."""
    chain = list(dict.fromkeys(models or ([model()] + fallback_models())))
    for i, name in enumerate(chain):
        try:
            return _call(name, messages, tools, max_tokens, timeout, _open)
        except GroqError as e:
            if i == len(chain) - 1 or e.status not in RETRY_ON:
                raise
            log(f"retrying on {chain[i + 1]} after {name} returned {e.status}")


def _call(name, messages, tools, max_tokens, timeout, _open) -> dict:
    k = key()
    if not k:
        raise GroqError(401, "no GROQ_API_KEY", name)
    body = {"model": name, "messages": messages, "max_tokens": max_tokens, "temperature": 0.3}
    if tools:
        body["tools"] = functions(tools)
        body["tool_choice"] = "auto"
    url = (os.environ.get("GROQ_BASE_URL") or BASE_URL).rstrip("/") + "/chat/completions"
    req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                                 headers={"Content-Type": "application/json", "Authorization": f"Bearer {k}"}, method="POST")
    try:
        with _open(req, timeout=timeout) as r:
            data = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            err = json.loads(e.read().decode("utf-8")).get("error", {})
            msg = err.get("message", "") if isinstance(err, dict) else str(err)
        except Exception:
            msg = ""
        msg = (msg or str(e.reason))[:300]
        log(f"{name} HTTP {e.code}: {msg}")
        raise GroqError(e.code, msg, name) from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        log(f"{name} network error: {type(e).__name__}: {str(e)[:200]}")
        raise GroqError(0, f"network error ({type(e).__name__})", name) from None
    choice = (data.get("choices") or [{}])[0]
    msg = dict(choice.get("message") or {})
    msg["finish_reason"] = choice.get("finish_reason")
    msg["model"] = data.get("model") or name
    return msg
