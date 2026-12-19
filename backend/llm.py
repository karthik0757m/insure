"""Which model the assistant and machine translation use, if any.

Two providers, chosen by the key that is set (SAFFRON_PROVIDER=gemini|claude forces one):
* Gemini (free tier): GEMINI_API_KEY from https://aistudio.google.com/apikey. See backend/gemini.py.
* Claude (paid): ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile.
With neither, available() is False and callers fall back: the page keeps English for untranslated
strings, and the assistant answers from the offline FAQ and glossary.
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


def provider() -> str | None:
    """'gemini', 'claude' or None (offline)."""
    if os.environ.get("SAFFRON_OFFLINE"):
        return None
    from . import gemini
    forced = (os.environ.get("SAFFRON_PROVIDER") or "").strip().lower()
    if forced == "gemini":
        return "gemini" if gemini.key() else None
    if forced == "claude":
        return "claude" if _claude_ready() else None
    if gemini.key():
        return "gemini"
    return "claude" if _claude_ready() else None


def name() -> str | None:
    """Shown on the page under model-written replies."""
    return {"gemini": "Gemini", "claude": "Claude"}.get(provider())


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
