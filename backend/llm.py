"""Shared Claude client for machine translation and the advisor assistant.

Credentials come from the environment the usual way (ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or an
`ant auth login` profile). When none is present, available() is False and callers fall back: the page
keeps English for untranslated strings, and the assistant answers from the offline FAQ and glossary.
"""
from __future__ import annotations

import os
from pathlib import Path

MODEL = os.environ.get("SAFFRON_MODEL", "claude-opus-5-5")
# Opt in to server-side refusal fallbacks: a declined request is re-run on a fallback model in the same call.
FALLBACK_BETA = "server-side-fallback-2026-07-01"

_client = None


def _profile_exists() -> bool:
    home = Path(os.environ.get("ANTHROPIC_CONFIG_DIR") or (Path.home() / ".config" / "anthropic"))
    return (home / "credentials").is_dir() or (home / "profiles").is_dir()


def available() -> bool:
    if os.environ.get("SAFFRON_OFFLINE"):
        return False
    try:
        import anthropic  # noqa: F401
    except ImportError:
        return False
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")
                or os.environ.get("ANTHROPIC_PROFILE") or _profile_exists())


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
