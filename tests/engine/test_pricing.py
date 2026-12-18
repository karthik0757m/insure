"""README §6 pricing — written before the engine."""
from decimal import Decimal

import pytest

from backend import pricing
from backend.data import DATA

MALE30 = dict(age=30, gender="male", smoker_status="non_smoker")


def test_hour_zero_rate():
    assert DATA.rate("PRD-X4CBUF", "regular", 30, 30, "male", "non_smoker") == Decimal("1.044")


def test_worked_example_1045_per_month():
    q = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=10_000_000, term=30, ppo="regular", mode="monthly",
                      riders=[{"rider_id": "RDR-LUR23D", "sum_assured": 5_000_000}])
    assert q["ok"]
    assert q["base"]["annual"] == Decimal("10440")
    assert q["base"]["instalment"] == 914
    r = q["riders"][0]
    assert r["annual"] == Decimal("1500") and r["instalment"] == 131
    assert q["total_instalment"] == 1045
    assert q["adjustments"] == []


def test_half_rupee_rounds_up_with_decimal():
    # 10,440 x 0.0875 = 913.5 exactly; float would give 913.4999... and round down
    assert pricing.round_rupee(Decimal("10440") * Decimal("0.0875")) == 914


def test_band_edge_49L_costs_more_than_50L():
    a = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=4_900_000, term=30, ppo="regular", mode="annual")
    b = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=5_000_000, term=30, ppo="regular", mode="annual")
    assert a["base"]["band_factor"] == Decimal("1.1") and b["base"]["band_factor"] == Decimal("1.05")
    assert a["total_instalment"] > b["total_instalment"]


def test_missing_rate_row_is_a_named_refusal():
    q = pricing.quote("PRD-X4CBUF", age=60, gender="male", smoker_status="non_smoker",
                      sum_assured=5_000_000, term=30, ppo="regular", mode="monthly")   # 60 + 30 > 85
    assert not q["ok"]
    assert q["errors"][0]["code"] == "term_past_max_maturity"


def test_single_pay_has_no_modal_factor_and_refuses_riders():
    q = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=10_000_000, term=20, ppo="single", mode="monthly",
                      riders=[{"rider_id": "RDR-LUR23D", "sum_assured": 1_000_000}])
    assert q["ok"]
    assert q["mode"] == "single"
    rate = DATA.rate("PRD-X4CBUF", "single", 30, 20, "male", "non_smoker")
    assert q["total_instalment"] == pricing.round_rupee(rate * 10_000)
    assert q["riders"] == []
    assert any(a["code"] == "rider_not_with_single_pay" for a in q["adjustments"])


def test_critical_illness_capped_at_50_lakh_with_banner():
    q = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=10_000_000, term=30, ppo="regular", mode="monthly",
                      riders=[{"rider_id": "RDR-GRH8AS", "sum_assured": 7_500_000}])
    assert q["ok"]
    codes = [a["code"] for a in q["adjustments"]]
    # first capped at the ₹50L rider maximum ...
    assert "rider_sa_above_max" in codes
    # ... then ₹50L of CI (₹11,000/yr at 2.2 per ₹1,000) is more than the ₹10,440 base premium,
    # so the 100% health-rider cap lowers it again, in ₹10,000 steps, and says so
    assert "rider_category_cap" in codes
    ci = q["riders"][0]
    assert ci["sum_assured"] == 4_740_000 and ci["annual"] <= q["base"]["annual"]


def test_rider_cannot_exceed_base_cover():
    q = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=2_500_000, term=30, ppo="regular", mode="monthly",
                      riders=[{"rider_id": "RDR-LUR23D", "sum_assured": 5_000_000}])
    assert q["riders"][0]["sum_assured"] == 2_500_000
    assert any(a["code"] == "rider_sa_above_base" for a in q["adjustments"])


def test_health_rider_premium_capped_at_100pct_of_base():
    # an older smoker: CI rate is high relative to a small base, so the 100% health cap bites
    q = pricing.quote("PRD-VDIJSF", age=50, gender="female", smoker_status="smoker", sum_assured=5_000_000,
                      term=20, ppo="regular", mode="annual", riders=[{"rider_id": "RDR-GRH8AS", "sum_assured": 5_000_000}])
    assert q["ok"]
    ci = q["riders"][0]
    assert ci["annual"] <= q["base"]["annual"]
    if ci["sum_assured"] < 5_000_000:
        assert any(a["code"] == "rider_category_cap" for a in q["adjustments"])


def test_other_riders_together_capped_at_30pct():
    q = pricing.quote("PRD-X4CBUF", age=55, gender="male", smoker_status="smoker", sum_assured=2_500_000, term=10,
                      ppo="regular", mode="annual",
                      riders=[{"rider_id": "RDR-LUR23D", "sum_assured": 2_500_000},
                              {"rider_id": "RDR-I0Q2E6", "sum_assured": 2_500_000},
                              {"rider_id": "RDR-XBHTE9"}])
    other = sum(r["annual"] for r in q["riders"] if r["category"] == "other")
    assert other <= q["base"]["annual"] * Decimal("0.30")


def test_waiver_needs_age_plus_ppt_at_most_70():
    q = pricing.quote("PRD-X4CBUF", age=45, gender="male", smoker_status="non_smoker", sum_assured=5_000_000,
                      term=30, ppo="regular", mode="annual", riders=[{"rider_id": "RDR-XBHTE9"}])
    assert q["riders"] == []
    assert any(a["code"] == "waiver_past_age_70" for a in q["adjustments"])


def test_rider_unavailable_for_age_band():
    q = pricing.quote("PRD-X4CBUF", age=62, gender="male", smoker_status="non_smoker", sum_assured=5_000_000,
                      term=10, ppo="regular", mode="annual", riders=[{"rider_id": "RDR-I0Q2E6", "sum_assured": 1_000_000}])
    assert q["riders"] == []
    assert any(a["code"] == "rider_age" for a in q["adjustments"])


def test_built_in_terminal_illness_is_free():
    q = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=10_000_000, term=30, ppo="regular", mode="monthly",
                      riders=[{"rider_id": "RDR-ZG7SVA"}])
    assert q["riders"][0]["annual"] == 0 and q["total_instalment"] == 914


def test_sum_assured_snapped_to_step_and_range():
    q = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=1_000_000, term=30, ppo="regular", mode="monthly")
    assert q["sum_assured"] == 2_500_000
    assert any(a["code"] == "sa_below_min" for a in q["adjustments"])
    q = pricing.quote("PRD-X4CBUF", **MALE30, sum_assured=10_050_000, term=30, ppo="regular", mode="monthly")
    assert q["sum_assured"] == 10_000_000   # step 1 lakh, rounded down


def test_ulip_premium_below_minimum_is_raised_with_banner():
    # ₹23,000 is ₹1,000 below Varnex Wealth's ₹24,000 minimum
    q = pricing.quote("PRD-UPERQ6", **MALE30, annual_premium=23_000, term=20, ppo="regular", mode="monthly")
    assert q["ok"]
    assert q["annual_premium"] == 24_000
    assert any(a["code"] == "ulip_premium_below_min" for a in q["adjustments"])
    assert q["sum_assured"] in {24_000 * m for m in (10, 15, 20)}
    assert q["total_instalment"] == 2_000


def test_ulip_instalment_has_no_loading():
    q = pricing.quote("PRD-UPERQ6", **MALE30, annual_premium=120_000, term=20, ppo="regular", mode="monthly")
    assert q["total_instalment"] == 10_000


def test_ulip_projection_is_positive_and_lock_in_noted():
    q = pricing.quote("PRD-UPERQ6", **MALE30, annual_premium=120_000, term=20, ppo="regular", mode="annual",
                      fund_id="FND-VNJ5TV")
    p = q["projection"]
    assert p["at_4pct"]["maturity_value"] > 0 and p["at_8pct"]["maturity_value"] > p["at_4pct"]["maturity_value"]
    assert q["lock_in_years"] == 5


def test_whole_life_term_is_cover_to_age():
    q = pricing.quote("PRD-4V0ZZ7", **MALE30, sum_assured=2_000_000, ppo="limited_15", mode="annual")
    assert q["ok"] and q["term"] == 70
