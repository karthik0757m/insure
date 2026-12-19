"""Which models the assistant can use, in the order it tries them. (Page translation never uses these:
see backend/translate.py.)

* Gemini (free tier): GEMINI_API_KEY from https://aistudio.google.com/apikey. See backend/gemini.py.
* Groq (free tier, backup): GROQ_API_KEY from https://console.groq.com/keys. See backend/groq.py.
* Claude (paid): ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile.
chain() lists the ones with a key, in that order; when one fails the next is tried, and after the last the
assistant answers offline from the engine, the FAQ and the glossary. SAFFRON_PROVIDER=gemini|groq|claude
puts one first; SAFFRON_OFFLINE=1 turns them all off.
"""
from __future__ import annotations

import os
from pathlib import Path

from . import envfile

envfile.load()   # before reading any setting below; real environment variables win

MODEL = os.environ.get("SAFFRON_MODEL", "claude-opus-5-5")
# Opt in to server-side refusal fallbacks: a declined request is re-run on a fallback model in the same call.
FALLBACK_BETA = "server-side-fallback-2026-07-01"

_client = None


def _profile_exists() -> bool:
    home = Path(os.environ.get("ANTHROPIC_CONFIG_DIR") or (Path.home() / ".config" / "anthropic"))
    return (home / "credentials").is_dir() or (home / "profiles").is_dir()


def _claude_ready() -> bool:
    try:
        import anthropic  # noqa: F401
    except ImportError:
        return False
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")
                or os.environ.get("ANTHROPIC_PROFILE") or _profile_exists())


NAMES = {"gemini": "Gemini", "groq": "Groq (Llama 3.3 70B)", "claude": "Claude"}


def chain() -> list[str]:
    """Providers with a key, in the order the assistant tries them."""
    if os.environ.get("SAFFRON_OFFLINE"):
        return []
    from . import gemini, groq
    ready = {"gemini": bool(gemini.key()), "groq": bool(groq.key()), "claude": _claude_ready()}
    order = ["gemini", "groq", "claude"]
    forced = (os.environ.get("SAFFRON_PROVIDER") or "").strip().lower()
    if forced in order:
        order.remove(forced)
        order.insert(0, forced)
    return [p for p in order if ready[p]]


def provider() -> str | None:
    """The first provider tried, or None (offline)."""
    c = chain()
    return c[0] if c else None


def name(p: str | None = None) -> str | None:
    """Shown on the page under model-written replies."""
    return NAMES.get(p or provider())


def available() -> bool:
    return provider() is not None


def client():
    global _client
    if _client is None:
        import anthropic
        _client = anthropic.Anthropic(timeout=60.0)
    return _client


def create(**kw):
    """One Messages request with refusal fallbacks on. Callers check stop_reason before reading content."""
    return client().beta.messages.create(model=MODEL, betas=[FALLBACK_BETA], fallbacks="default", **kw)


def first_text(resp) -> str:
    return next((b.text for b in resp.content if getattr(b, "type", "") == "text"), "")
