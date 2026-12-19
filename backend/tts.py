"""Text to speech for the assistant, in the advisor languages, cached on disk.

Free services, no key:
* edge-tts (Microsoft Edge's read-aloud neural voices): English, Hindi, Urdu, Marathi, Telugu, Malayalam, Tamil,
  Bengali, Kannada, Gujarati.
* gTTS (Google Translate's voice): Punjabi, and the backup when edge-tts fails.
Odia has no free voice in either, so it returns a named "no voice" error and the page uses the device's voice.
Both are unofficial endpoints: they can be slow or refuse, and then the page falls back the same way.
The reply text is sent to the service, so the page only speaks the assistant's replies.
"""
from __future__ import annotations

import asyncio
import hashlib
import io
import json
import re
import sys
from pathlib import Path

from .data import ROOT

CACHE = ROOT / "state" / "tts-cache"
MAX_CHARS = 1500
MAX_FILES = 400
TIMEOUT = 25.0

EDGE_VOICE = {
    "en": "en-IN-NeerjaNeural", "hi": "hi-IN-SwaraNeural", "ur": "ur-IN-GulNeural", "mr": "mr-IN-AarohiNeural",
    "te": "te-IN-ShrutiNeural", "ml": "ml-IN-SobhanaNeural", "ta": "ta-IN-PallaviNeural", "bn": "bn-IN-TanishaaNeural",
    "kn": "kn-IN-SapnaNeural", "gu": "gu-IN-DhwaniNeural",
}
GTTS_LANG = {"pa": "pa", "en": "en", "hi": "hi", "ur": "ur", "mr": "mr", "te": "te", "ml": "ml", "ta": "ta",
             "bn": "bn", "kn": "kn", "gu": "gu"}
LANGS = ("en", "hi", "ur", "mr", "te", "ml", "ta", "or", "pa", "bn", "kn", "gu")


class TTSError(RuntimeError):
    def __init__(self, code: str, message: str, status: int):
        super().__init__(message)
        self.code, self.status = code, status


def base(lang: str) -> str:
    return (lang or "").strip().lower().replace("_", "-").split("-")[0]


def supported(lang: str) -> bool:
    b = base(lang)
    return b in EDGE_VOICE or b in GTTS_LANG


_words: dict[str, tuple[str, str]] = {}


def _unit_words(lang: str) -> tuple[str, str]:
    """(lakh, crore) in the language, from the site's own translation files."""
    if lang not in _words:
        lakh, crore = "lakh", "crore"
        try:
            d = json.loads((ROOT / "i18n" / f"{lang}.json").read_text(encoding="utf-8"))
            lakh, crore = d.get("num.lakh") or lakh, d.get("num.crore") or crore
        except (OSError, ValueError):
            pass
        _words[lang] = (lakh, crore)
    return _words[lang]


def speech_text(text: str, lang: str) -> str:
    """What the voice should say: '₹1.04 Cr' → '₹1.04 crore', '₹28 L' → '₹28 lakh' (in the language), no markdown."""
    lakh, crore = _unit_words(base(lang))
    t = re.sub(r"[*_`#>]+", "", text or "")
    t = re.sub(r"(\d)\s?Cr\b", rf"\1 {crore}", t)
    t = re.sub(r"(\d)\s?L\b", rf"\1 {lakh}", t)
    return re.sub(r"\s+", " ", t).strip()[:MAX_CHARS]


def _key(lang: str, text: str) -> str:
    return hashlib.sha256(f"{base(lang)}|{EDGE_VOICE.get(base(lang), '')}|{text}".encode("utf-8")).hexdigest()[:40]


async def _edge(text: str, voice: str) -> bytes:
    import edge_tts
    buf = bytearray()
    async for chunk in edge_tts.Communicate(text, voice).stream():
        if chunk.get("type") == "audio":
            buf += chunk["data"]
    return bytes(buf)


def _gtts(text: str, lang: str) -> bytes:
    from gtts import gTTS
    out = io.BytesIO()
    gTTS(text=text, lang=lang).write_to_fp(out)
    return out.getvalue()


def _prune() -> None:
    try:
        files = sorted(CACHE.glob("*.mp3"), key=lambda p: p.stat().st_mtime)
        for p in files[:-MAX_FILES]:
            p.unlink(missing_ok=True)
    except OSError:
        pass


def _log(msg: str) -> None:
    print(f"[saffron.tts] {msg}", file=sys.stderr, flush=True)


async def synthesize(text: str, lang: str) -> tuple[bytes, bool]:
    """→ (mp3 bytes, from_cache). Raises TTSError with a code the page translates."""
    b = base(lang)
    if b not in LANGS:
        raise TTSError("bad_language", "Please pick one of the site's languages.", 422)
    if not supported(b):
        raise TTSError("no_voice", "There is no free voice for this language yet, so the answer is shown as text.", 501)
    said = speech_text(text, b)
    if not said:
        raise TTSError("empty", "Nothing to read aloud.", 422)
    f = CACHE / f"{_key(b, said)}.mp3"
    if f.is_file():
        return f.read_bytes(), True
    audio, errors = b"", []
    if b in EDGE_VOICE:
        try:
            audio = await asyncio.wait_for(_edge(said, EDGE_VOICE[b]), TIMEOUT)
        except Exception as e:
            errors.append(f"edge-tts {type(e).__name__}: {str(e)[:120]}")
    if not audio and b in GTTS_LANG:
        try:
            audio = await asyncio.wait_for(asyncio.to_thread(_gtts, said, GTTS_LANG[b]), TIMEOUT)
        except Exception as e:
            errors.append(f"gTTS {type(e).__name__}: {str(e)[:120]}")
    if not audio:
        _log(f"{b}: no audio ({'; '.join(errors) or 'empty reply'})")
        raise TTSError("tts_failed", "The voice service didn't answer, so the answer is shown as text.", 502)
    try:
        CACHE.mkdir(parents=True, exist_ok=True)
        f.write_bytes(audio)
        _prune()
    except OSError:
        pass
    return audio, False
