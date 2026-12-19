"""Machine translation endpoint: cached strings come back without a model; no key → a named error, never a crash."""
import json

from fastapi.testclient import TestClient

from backend import translate as mt
from backend.api import app

client = TestClient(app)


def test_no_model_gives_named_error_and_keeps_cached(tmp_path, monkeypatch):
    monkeypatch.setattr(mt, "CACHE", tmp_path)
    monkeypatch.setenv("SAFFRON_OFFLINE", "1")
    (tmp_path / "fr.json").write_text(json.dumps({mt._h("Cover"): "Couverture"}), encoding="utf-8")
    r = client.post("/api/translate", json={"lang": "fr", "language_name": "French", "strings": {"a": "Cover", "b": "Years of cover"}})
    assert r.status_code == 503
    j = r.json()
    assert j["errors"][0]["code"] == "mt_unavailable"
    assert j["strings"] == {"a": "Couverture"}


def test_all_cached_needs_no_model(tmp_path, monkeypatch):
    monkeypatch.setattr(mt, "CACHE", tmp_path)
    monkeypatch.setenv("SAFFRON_OFFLINE", "1")
    (tmp_path / "fr.json").write_text(json.dumps({mt._h("Cover"): "Couverture"}), encoding="utf-8")
    r = client.post("/api/translate", json={"lang": "fr", "strings": {"a": "Cover"}})
    assert r.status_code == 200 and r.json()["strings"] == {"a": "Couverture"}


def test_bad_language_code_is_rejected():
    r = client.post("/api/translate", json={"lang": "../etc", "strings": {"a": "x"}})
    assert r.status_code == 422 and r.json()["errors"][0]["code"] == "bad_language"


def test_translations_must_keep_placeholders_amounts_and_tags():
    ok = mt._placeholders_kept
    assert ok("{amt} a month for ₹1.05 Cr", "{amt} प्रति माह ₹1.05 Cr के लिए")
    assert not ok("{amt} a month", "प्रति माह")
    assert not ok("costs ₹1,045", "costs ₹1045")
    assert not ok("<strong>{amt}</strong> back", "{amt} back")


# ---------------- free Google translation (no model, no key) ----------------

from backend import googlemt


class FakeGoogle:
    """Stands in for deep-translator: tags each line, or misbehaves on purpose."""
    def __init__(self, fn):
        self.fn, self.calls = fn, []

    def translate(self, text):
        self.calls.append(text)
        return self.fn(text)


def test_protected_parts_survive_and_terms_are_fixed():
    g = FakeGoogle(lambda t: "\n".join("HI:" + line for line in t.split("\n")))
    src = ["Pay {amt} a month for Saffron Kesaro Term", "<strong>₹1.05 Cr</strong> of sum assured, no EMI"]
    out = googlemt.translate_texts("hi", src, _translator=g)
    assert out[0].startswith("HI:") and "{amt}" in out[0] and "Saffron Kesaro Term" in out[0]
    assert "<strong>₹1.05 Cr</strong>" in out[1] and "EMI" in out[1]
    assert len(g.calls) == 1                                    # one request for the batch
    assert "{amt}" not in g.calls[0] and "[[0]]" in g.calls[0]  # protected before sending
    import json as _j
    hi_term = _j.loads(googlemt.TERMS.read_text(encoding="utf-8"))["terms"]
    assert any(v.get("hi") and v["hi"] in g.calls[0] for v in hi_term.values())   # terms.json word used


def test_lost_tokens_are_dropped_not_half_translated():
    g = FakeGoogle(lambda t: t.replace("[[0]]", ""))
    assert googlemt.translate_texts("hi", ["Pay {amt}"], _translator=g) == [None]


def test_rate_limit_becomes_mt_error_and_endpoint_keeps_english(tmp_path, monkeypatch):
    monkeypatch.setattr(mt, "CACHE", tmp_path)
    monkeypatch.delenv("SAFFRON_OFFLINE", raising=False)

    class TooManyRequests(Exception):
        pass

    def refuse(code, texts):
        try:
            raise TooManyRequests()
        except Exception as e:
            raise googlemt.MTError(429, type(e).__name__) from None
    monkeypatch.setattr(googlemt, "translate_texts", refuse)
    r = client.post("/api/translate", json={"lang": "hi", "strings": {"a": "Cover"}})
    assert r.status_code == 503 and r.json()["errors"][0]["code"] == "mt_failed"
    assert r.json()["fallback_reason"]["provider"] == "google-translate"


def test_off_switch(monkeypatch):
    monkeypatch.delenv("SAFFRON_OFFLINE", raising=False)
    monkeypatch.setenv("SAFFRON_MT", "off")
    assert not mt.available()
