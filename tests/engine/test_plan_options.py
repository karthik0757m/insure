"""/api/plan-options: what the sandbox may offer one person on one plan."""
from fastapi.testclient import TestClient

from backend.api import app
from backend.plan_options import plan_options
from backend.data import DATA
from backend.person import person_from_profile

client = TestClient(app)
ARJUN = person_from_profile(DATA.profile("CUS-Y8WBE7QA"))   # 31


def test_terms_respect_entry_age_and_maturity():
    o = plan_options(ARJUN, "PRD-X4CBUF")
    # Kesaro Term: 10–40 years, cover must end by 85
    assert o["terms"][0] == 10 and o["terms"][-1] == 40
    assert o["sum_assured"] == {"min": 2_500_000, "max": 250_000_000, "step": 100_000}
    assert {p["ppo"] for p in o["ppos"]} == {"regular", "limited_10", "single"}
    assert o["eligible"] is True


def test_terms_shrink_with_age():
    old = person_from_profile(DATA.profile("CUS-Q4TOPNS6"))     # 61
    o = plan_options(old, "PRD-X4CBUF")
    assert max(o["terms"]) <= 85 - 61


def test_riders_listed_with_limits_and_age_gate():
    o = plan_options(ARJUN, "PRD-X4CBUF")
    ci = next(r for r in o["riders"] if r["rider_id"] == "RDR-GRH8AS")
    assert ci["max_sa"] == 5_000_000 and ci["category"] == "health" and ci["available"]
    ti = next(r for r in o["riders"] if r["rider_id"] == "RDR-ZG7SVA")
    assert ti["included_free"]


def test_ulip_options_use_premium_not_cover():
    o = plan_options(ARJUN, "PRD-UPERQ6")
    assert o["linked"] and o["premium"]["min"] == 24_000
    assert o["sa_multiples"] == [10, 15, 20]
    assert o["funds"]


def test_ineligible_plan_says_why():
    o = plan_options(ARJUN, "PRD-7HLWPZ")        # child plan, Arjun has no child
    assert o["eligible"] is False and o["reasons"][0]["code"] == "child_plan_needs_child"


def test_api_route():
    r = client.post("/api/plan-options", json={"profile_id": "CUS-Y8WBE7QA", "product_id": "PRD-X4CBUF"})
    assert r.status_code == 200 and r.json()["product_id"] == "PRD-X4CBUF"
    r = client.post("/api/plan-options", json={"profile_id": "CUS-Y8WBE7QA", "product_id": "nope"})
    assert r.status_code == 422 and r.json()["errors"][0]["field"] == "product_id"
