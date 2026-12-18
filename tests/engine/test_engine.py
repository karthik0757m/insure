"""Eligibility §6.3 on the whole basket, Net Needs, HLV, recommendations, what-ifs — written before the engine."""
from decimal import Decimal

import pytest

from backend import eligibility, needs, recommend, whatif
from backend.data import DATA
from backend.person import person_from_profile

PROFILES = DATA.profiles


def first(pred):
    return next(p for p in PROFILES if pred(p))


# ---------- eligibility ----------

def test_readme_basket_example_34_year_old():
    person = person_from_profile(first(lambda p: p["annual_income_inr"] > 0))
    person.update(age=34, annual_income_inr=1_200_000, individual_life_cover_inr=5_000_000, residency_status="resident")
    caps = eligibility.basket_caps(person)
    assert caps["overall_cap"] == 30_000_000
    assert caps["new_cover_room"] == 25_000_000
    assert caps["non_term_room"] == 12_000_000


def test_basket_over_income_multiple_is_refused_with_name():
    person = person_from_profile(first(lambda p: p["annual_income_inr"] > 0))
    person.update(age=34, annual_income_inr=1_200_000, individual_life_cover_inr=5_000_000)
    res = eligibility.check_basket(person, [{"product_id": "PRD-X4CBUF", "sum_assured": 26_000_000}])
    assert not res["ok"] and res["errors"][0]["code"] == "basket_over_income_multiple"


def test_non_term_10x_cap_on_basket():
    person = person_from_profile(first(lambda p: p["annual_income_inr"] > 0))
    person.update(age=34, annual_income_inr=1_200_000, individual_life_cover_inr=0)
    res = eligibility.check_basket(person, [{"product_id": "PRD-HJG1P7", "sum_assured": 8_000_000},
                                            {"product_id": "PRD-SD9E19", "sum_assured": 5_000_000}])
    assert not res["ok"] and any(e["code"] == "basket_non_term_over_10x" for e in res["errors"])


def test_homemaker_with_earning_spouse_gets_capped_products():
    hm = first(lambda p: p["annual_income_inr"] == 0 and (p["dependents"]["spouse"] or {}).get("annual_income_inr"))
    person = person_from_profile(hm)
    ok = eligibility.product_eligible(person, DATA.product("PRD-X4CBUF"))
    assert ok["ok"]
    refused = eligibility.product_eligible(person, DATA.product("PRD-KPBXLP"))   # not allowed for non-earners
    assert not refused["ok"] and refused["errors"][0]["code"] == "non_earner_not_allowed"
    cap = eligibility.basket_caps(person)["overall_cap"]
    assert cap <= 10_000_000 and cap <= 10 * person["spouse_annual_income_inr"]


def test_non_earner_without_earning_spouse_is_refused():
    person = person_from_profile(first(lambda p: p["annual_income_inr"] > 0))
    person.update(annual_income_inr=0, employment_type="homemaker", spouse_annual_income_inr=0, spouse_working=False)
    res = eligibility.product_eligible(person, DATA.product("PRD-X4CBUF"))
    assert not res["ok"] and res["errors"][0]["code"] == "non_earner_needs_earning_spouse"


def test_nri_only_gets_nri_products():
    nri = person_from_profile(first(lambda p: p["residency_status"] == "nri"))
    res = eligibility.product_eligible(nri, DATA.product("PRD-02YUOF"))
    assert not res["ok"] and res["errors"][0]["code"] == "not_for_nri"
    for item in recommend.recommend(nri)["basket"]:
        assert DATA.product(item["product_id"])["nri_eligible"]


def test_child_plan_needs_child_aged_0_to_15():
    person = person_from_profile(first(lambda p: p["annual_income_inr"] > 300_000))
    person.update(children_ages=[])
    res = eligibility.product_eligible(person, DATA.product("PRD-7HLWPZ"))
    assert not res["ok"] and res["errors"][0]["code"] == "child_plan_needs_child"


def test_over_age_is_told_why():
    person = person_from_profile(first(lambda p: p["annual_income_inr"] > 0))
    person.update(age=67)
    res = eligibility.product_eligible(person, DATA.product("PRD-X4CBUF"))
    assert not res["ok"] and res["errors"][0]["code"] == "age_above_max_entry"


# ---------- needs ----------

def test_needs_lines_are_named_and_never_negative():
    for prof in PROFILES:
        n = needs.assess(person_from_profile(prof))
        for line in n["lines"]:
            assert line["key"] and line["label"]
            assert line["amount"] >= 0, (prof["profile_id"], line)
        assert n["gap"] >= 0 and n["recommended_cover"] >= 0
        assert n["recommended_cover"] % 500_000 == 0
        assert n["hlv"]["value"] >= 0


def test_hlv_rises_with_income():
    base = person_from_profile(first(lambda p: p["annual_income_inr"] > 500_000 and p["age"] < 50))
    lo = needs.hlv(base)["value"]
    hi = needs.hlv({**base, "annual_income_inr": base["annual_income_inr"] * 2})["value"]
    assert hi > lo


# ---------- recommendation over all 200 profiles ----------

def test_all_200_profiles_get_a_valid_answer():
    assert len(PROFILES) == 200
    for prof in PROFILES:
        person = person_from_profile(prof)
        rec = recommend.recommend(person)
        assert rec["status"] in {"recommend", "covered", "not_eligible"}, prof["profile_id"]
        if rec["basket"]:
            chk = eligibility.check_basket(person, rec["basket"])
            assert chk["ok"], (prof["profile_id"], chk)
            for item in rec["basket"]:
                assert item["quote"]["ok"] and item["quote"]["total_instalment"] > 0
        if rec["status"] == "not_eligible":
            assert rec["reasons"], prof["profile_id"]


def test_over_insured_is_not_sold_more():
    covered = [p for p in PROFILES if needs.assess(person_from_profile(p))["gap"] == 0]
    assert covered, "the pack promises some well-covered people"
    rec = recommend.recommend(person_from_profile(covered[0]))
    assert rec["status"] == "covered"


def test_budget_fit_option_respects_budget():
    for prof in PROFILES[:60]:
        rec = recommend.recommend(person_from_profile(prof))
        fit = rec.get("budget_fit")
        if fit:
            assert fit["total_instalment"] <= prof["preferences"]["monthly_premium_budget_inr"]


# ---------- what-if ----------

@pytest.mark.parametrize("preset", ["job_loss", "second_child", "salary_jump", "loan_prepaid", "spouse_starts_working", "retire_at_55"])
def test_whatif_presets_return_before_and_after(preset):
    person = person_from_profile(first(lambda p: p["annual_income_inr"] > 600_000 and p["dependents"]["spouse"]))
    r = whatif.run(person, preset=preset)
    assert {"before", "after", "delta"} <= r.keys()
    assert r["before"]["gap"] >= 0 and r["after"]["gap"] >= 0


def test_whatif_custom_text_is_parsed():
    person = person_from_profile(first(lambda p: p["annual_income_inr"] > 600_000))
    r = whatif.run(person, text="my salary goes up to 30 lakh")
    assert r["after_person"]["annual_income_inr"] == 3_000_000


def test_small_gap_offers_plan_minimum_instead_of_refusing():
    # regression: a 61-year-old with a ₹9 L gap was refused because Kesaro Term starts at ₹25 L
    person = person_from_profile(DATA.profile("CUS-Q4TOPNS6"))
    rec = recommend.recommend(person)
    assert rec["status"] == "recommend"
    assert rec["basket"][0]["sum_assured"] == 2_500_000
    assert any(n["code"] == "raised_to_plan_minimum" for n in rec["notes"])


def test_whatif_text_uses_indian_grouping():
    from backend import whatif
    r = whatif.run(person_from_profile(DATA.profile("CUS-Y8WBE7QA")), None, "my salary goes up to 30 lakh")
    assert r["change"] == ["Income becomes ₹30,00,000 a year"]


def test_every_profile_gets_a_timeline_even_when_covered():
    from backend.data import DATA
    from backend.person import person_from_profile
    from backend.recommend import recommend
    statuses = set()
    for prof in DATA.profiles:
        r = recommend(person_from_profile(prof))
        statuses.add(r["status"])
        pts = r["curve"]["points"]
        assert pts and pts[0]["age"] == prof["age"] and pts[-1]["age"] == 85, prof["customer_id"]
    assert "covered" in statuses
