"""Advisor booking (DEMO_DATE 2026-10-26) and the HTTP API — written before the engine."""
import pytest
from fastapi.testclient import TestClient

from backend import advisors
from backend.api import app

client = TestClient(app)


def test_language_first_ranking():
    ranked = advisors.rank(language="Urdu", specialisation="term_protection")
    assert ranked and all("Urdu" in a["languages"] for a in ranked[: sum("Urdu" in a["languages"] for a in ranked)])
    assert "Urdu" in ranked[0]["languages"]


def test_slots_are_working_day_non_lunch_available_and_after_demo_date():
    adv = advisors.rank(language="English")[0]
    slots = advisors.open_slots(adv["advisor_id"])
    assert slots
    for s in slots:
        assert s["status"] == "available"
        assert s["slot_start"] >= "2026-10-26T"
        assert not advisors.in_lunch(adv, s["slot_start"])
        assert advisors.works_on(adv, s["slot_start"])


def test_no_double_booking():
    advisors.reset_bookings()
    adv = advisors.rank(language="Hindi")[0]
    slot = advisors.open_slots(adv["advisor_id"])[0]
    first = advisors.book(slot["slot_id"], name="Test", mode="video")
    assert first["ok"]
    again = advisors.book(slot["slot_id"], name="Other", mode="video")
    assert not again["ok"] and again["errors"][0]["code"] == "slot_taken"
    assert slot["slot_id"] not in {s["slot_id"] for s in advisors.open_slots(adv["advisor_id"])}


def test_booking_rejects_unsupported_mode():
    advisors.reset_bookings()
    adv = next(a for a in advisors.rank(language="English") if "phone" not in a["consultation_modes"])
    slot = advisors.open_slots(adv["advisor_id"])[0]
    r = advisors.book(slot["slot_id"], name="Test", mode="phone")
    assert not r["ok"] and r["errors"][0]["code"] == "mode_not_offered"


# ---------- API ----------

def test_api_quote_benchmark():
    r = client.post("/api/quote", json={"product_id": "PRD-X4CBUF", "age": 30, "gender": "male",
                                        "smoker_status": "non_smoker", "sum_assured": 10_000_000, "term": 30,
                                        "ppo": "regular", "mode": "monthly",
                                        "riders": [{"rider_id": "RDR-LUR23D", "sum_assured": 5_000_000}]})
    assert r.status_code == 200 and r.json()["total_instalment"] == 1045


def test_api_validation_names_the_field_in_plain_language():
    r = client.post("/api/assess", json={"person": {"age": 12, "annual_income_inr": -5}})
    assert r.status_code == 422
    errs = r.json()["errors"]
    fields = {e["field"] for e in errs}
    assert {"age", "annual_income_inr"} <= fields
    assert all(e["message"] and "value_error" not in e["message"] for e in errs)


def test_api_assess_profile_and_personas():
    personas = client.get("/api/personas").json()
    assert len(personas) == 7
    for p in personas:
        r = client.post("/api/assess", json={"profile_id": p["profile_id"]})
        assert r.status_code == 200, p
        body = r.json()
        assert {"needs", "recommendation", "person"} <= body.keys()


def test_api_catalogue_and_glossary():
    assert len(client.get("/api/products").json()) == 14
    g = client.get("/api/glossary").json()
    assert any(t["term"].lower().startswith("sum assured") for t in g)


def test_api_whatif_and_book():
    advisors.reset_bookings()
    pid = client.get("/api/personas").json()[0]["profile_id"]
    r = client.post("/api/whatif", json={"profile_id": pid, "preset": "second_child"})
    assert r.status_code == 200 and "delta" in r.json()
    adv = client.get("/api/advisors", params={"language": "Tamil"}).json()[0]
    slot = client.get(f"/api/advisors/{adv['advisor_id']}/slots").json()[0]
    ok = client.post("/api/book", json={"slot_id": slot["slot_id"], "name": "Asha", "mode": adv["consultation_modes"][0]})
    assert ok.status_code == 200 and ok.json()["ok"]
    dup = client.post("/api/book", json={"slot_id": slot["slot_id"], "name": "Ravi", "mode": adv["consultation_modes"][0]})
    assert dup.status_code == 409


def test_case_summary_lists_the_sandbox_choice_readably():
    sel = {"product_name": "Saffron Kesaro Term", "quote": {"sum_assured": 10500000, "term": 29, "ppo": "regular", "total_instalment": 1984,
           "mode": "monthly", "riders": [{"name": "Critical Illness Rider", "sum_assured": 3150000, "instalment": 992}],
           "adjustments": [{"message": "Rider lowered to ₹31,50,000."}]}}
    r = client.post("/api/case-summary", json={"profile_id": "CUS-Y8WBE7QA", "selection": sel})
    assert r.status_code == 200
    t = r.text
    assert "Saffron Kesaro Term: ₹1,05,00,000 for 29 years, paying regular · ₹1,984 monthly" in t
    assert "+ Critical Illness Rider: ₹31,50,000 · ₹992" in t and "Adjusted by the engine: Rider lowered" in t
    assert "{" not in t


def test_bookings_start_from_today_on_the_same_weekdays(monkeypatch):
    from datetime import date, datetime
    from backend import advisors
    from backend.data import DATA
    monkeypatch.setenv("SAFFRON_TODAY", "2026-12-19")                  # a Saturday, after the pack's two weeks
    assert advisors.shift_days() == 56 and advisors.start_date() == "2026-12-21"
    adv = DATA.advisors[0]
    slots = advisors.open_slots(adv["advisor_id"])
    assert slots and all(s["slot_start"] >= "2026-12-21T" for s in slots)
    pack = {s["slot_id"]: s for s in DATA.slots}
    for s in slots:                                                     # same weekday and time as in the pack
        a, b = datetime.fromisoformat(s["slot_start"]), datetime.fromisoformat(pack[s["slot_id"]]["slot_start"])
        assert a.weekday() == b.weekday() and a.time() == b.time() and (a - b).days == 56
    r = advisors.book(slots[0]["slot_id"], "Test Visitor", adv["consultation_modes"][0])
    assert r["ok"] and r["booking"]["slot_start"] == slots[0]["slot_start"]
    advisors.reset_bookings()
    monkeypatch.setenv("SAFFRON_TODAY", "2026-10-01")                  # before the pack starts: no shift
    assert advisors.shift_days() == 0 and advisors.start_date() == "2026-10-26"
