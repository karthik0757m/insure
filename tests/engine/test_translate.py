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
