"""/api/tts: named errors, the right voice service per language, disk cache, amounts read in the language.
No network: the two voice services are replaced by fakes."""
import pytest
from fastapi.testclient import TestClient

from backend import tts
from backend.api import app

client = TestClient(app)
MP3 = b"ID3\x04fake-mp3"


@pytest.fixture
def fake(monkeypatch, tmp_path):
    monkeypatch.setattr(tts, "CACHE", tmp_path)
    calls = {"edge": [], "gtts": []}

    async def edge(text, voice):
        calls["edge"].append((text, voice))
        return MP3

    def gtts(text, lang):
        calls["gtts"].append((text, lang))
        return MP3 + b"-g"

    monkeypatch.setattr(tts, "_edge", edge)
    monkeypatch.setattr(tts, "_gtts", gtts)
    return calls


def test_named_errors(fake):
    r = client.post("/api/tts", json={"text": "", "lang": "hi-IN"})
    assert r.status_code == 422 and r.json()["errors"][0] == {"field": "text", "code": "required", "message": "Nothing to read aloud.", "params": {}}
    r = client.post("/api/tts", json={"text": "x" * 1501, "lang": "hi-IN"})
    assert r.json()["errors"][0]["code"] == "too_long"
    r = client.post("/api/tts", json={"text": "Bonjour", "lang": "fr-FR"})
    assert r.status_code == 422 and r.json()["errors"][0]["code"] == "bad_language"
    r = client.post("/api/tts", json={"text": "ନମସ୍କାର", "lang": "or-IN"})        # Odia: no free voice
    assert r.status_code == 501 and r.json()["errors"][0]["code"] == "no_voice"
    assert fake["edge"] == [] and fake["gtts"] == []


@pytest.mark.parametrize("lang,voice", [("en-IN", "en-IN-NeerjaNeural"), ("hi-IN", "hi-IN-SwaraNeural"), ("ur-IN", "ur-IN-GulNeural"),
                                        ("mr-IN", "mr-IN-AarohiNeural"), ("te-IN", "te-IN-ShrutiNeural"), ("ml-IN", "ml-IN-SobhanaNeural"),
                                        ("ta-IN", "ta-IN-PallaviNeural"), ("bn-IN", "bn-IN-TanishaaNeural"), ("kn-IN", "kn-IN-SapnaNeural"),
                                        ("gu-IN", "gu-IN-DhwaniNeural")])
def test_edge_voice_per_language(fake, lang, voice):
    r = client.post("/api/tts", json={"text": "Your cover is ₹1.04 Cr.", "lang": lang})
    assert r.status_code == 200 and r.headers["content-type"] == "audio/mpeg" and r.content == MP3
    assert fake["edge"][0][1] == voice and fake["gtts"] == []


def test_punjabi_uses_google_voice_and_amounts_are_spoken_in_the_language(fake):
    r = client.post("/api/tts", json={"text": "ਤੁਹਾਨੂੰ ₹28 L ਹੋਰ ਚਾਹੀਦਾ ਹੈ।", "lang": "pa-IN"})
    assert r.status_code == 200 and r.content == MP3 + b"-g"
    assert fake["edge"] == [] and fake["gtts"] == [("ਤੁਹਾਨੂੰ ₹28 ਲੱਖ ਹੋਰ ਚਾਹੀਦਾ ਹੈ।", "pa")]
    assert tts.speech_text("Gap **₹1.04 Cr**, cover ₹28 L", "hi") == "Gap ₹1.04 करोड़, cover ₹28 लाख"
    assert tts.speech_text("₹1.05 Cr", "en") == "₹1.05 crore"


def test_cache_by_text_and_language(fake):
    body = {"text": "మీ కుటుంబానికి ₹1.04 Cr అవసరం.", "lang": "te-IN"}
    assert client.post("/api/tts", json=body).headers["x-tts-cache"] == "miss"
    assert client.post("/api/tts", json=body).headers["x-tts-cache"] == "hit"
    assert len(fake["edge"]) == 1                                         # the second one came from disk
    client.post("/api/tts", json={**body, "lang": "ta-IN"})
    assert len(fake["edge"]) == 2                                         # another language is another file


def test_edge_failure_falls_back_to_google_then_names_the_error(fake, monkeypatch, capsys):
    async def broken(text, voice):
        raise ConnectionError("refused")
    monkeypatch.setattr(tts, "_edge", broken)
    r = client.post("/api/tts", json={"text": "नमस्ते", "lang": "hi-IN"})
    assert r.status_code == 200 and r.content == MP3 + b"-g"

    def also_broken(text, lang):
        raise ValueError("429")
    monkeypatch.setattr(tts, "_gtts", also_broken)
    r = client.post("/api/tts", json={"text": "नमस्ते दोस्त", "lang": "hi-IN"})
    assert r.status_code == 502 and r.json()["errors"][0]["code"] == "tts_failed"
    assert "edge-tts ConnectionError" in capsys.readouterr().err
