"""What-if scenarios: change one thing about a life, run the engine again, show Before and After side by side."""
from __future__ import annotations

import copy
import re

from .needs import assess
from .pricing import inr
from .recommend import recommend

PRESETS = {
    "job_loss": "Job loss: employer cover ends and six months of costs come out of savings",
    "second_child": "A new baby joins the family",
    "salary_jump": "Your salary rises by 30%",
    "loan_prepaid": "You pay off your loans",
    "spouse_starts_working": "Your spouse starts earning",
    "retire_at_55": "You stop working at 55",
}


def apply_preset(p: dict, key: str) -> dict:
    p = copy.deepcopy(p)
    if key == "job_loss":
        p["employer_group_life_cover_inr"] = 0
        p["liquid_savings_inr"] = max((p.get("liquid_savings_inr") or 0) - 6 * (p.get("monthly_household_expenses_inr") or 0), 0)
    elif key == "second_child":
        p["children_ages"] = list(p.get("children_ages") or []) + [0]
        p["monthly_household_expenses_inr"] = int((p.get("monthly_household_expenses_inr") or 0) * 1.12)
        p["goals"] = list(p.get("goals") or []) + [{"goal_id": "WHATIF-EDU", "goal_type": "child_education", "beneficiary": f"child_{len(p['children_ages'])}",
                                                     "target_amount_today_inr": 1_500_000, "target_year": 2044, "priority": "high"}]
    elif key == "salary_jump":
        p["annual_income_inr"] = int((p.get("annual_income_inr") or 0) * 1.3)
    elif key == "loan_prepaid":
        p["loans"] = []
    elif key == "spouse_starts_working":
        if p.get("spouse_age") is None:
            p["spouse_age"] = p["age"]
        p["spouse_working"] = True
        p["spouse_annual_income_inr"] = max(p.get("spouse_annual_income_inr") or 0, 600_000)
    elif key == "retire_at_55":
        p["retirement_age"] = 55
    else:
        raise KeyError(key)
    return p


AMOUNT = r"(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(crore|cr|lakh|lac|lakhs|l|k|thousand)?"
UNIT = {"crore": 10_000_000, "cr": 10_000_000, "lakh": 100_000, "lakhs": 100_000, "lac": 100_000, "l": 100_000, "k": 1_000, "thousand": 1_000, None: 1}


def money(num: str, unit: str | None) -> int:
    return int(float(num) * UNIT[unit.lower() if unit else None])


def parse(text: str) -> tuple[list[tuple[str, object]], list[str]]:
    """Free text → list of changes. Understands income, children, loans, job, spouse work, retirement age, budget."""
    t = text.lower()
    changes, said = [], []
    m = re.search(r"(salary|income|earn\w*|pay)\D{0,25}?" + AMOUNT, t)
    if m:
        changes.append(("annual_income_inr", money(m.group(2), m.group(3))))
        said.append("income")
    m = re.search(r"retire\w*\D{0,10}(\d{2})", t)
    if m:
        changes.append(("retirement_age", int(m.group(1))))
        said.append("retirement")
    if re.search(r"(second|another|new|third)\s+(child|kid|baby)|having a baby|twins", t):
        changes.append(("preset", "second_child"))
        if "twins" in t:
            changes.append(("preset", "second_child"))
    if re.search(r"(lose|lost|losing)\s+(my\s+)?job|laid off|unemployed|quit", t):
        changes.append(("preset", "job_loss"))
    if re.search(r"(pay|paid|clear\w*|prepa\w*)\s+(off\s+)?(the\s+|my\s+)?(home\s+|car\s+)?loan", t):
        changes.append(("preset", "loan_prepaid"))
    if re.search(r"(wife|husband|spouse|partner)\s+(starts?|begins?|gets?|will)\s+\w*\s*(work|job|earning)", t):
        changes.append(("preset", "spouse_starts_working"))
    m = re.search(r"budget\D{0,15}?" + AMOUNT, t)
    if m:
        changes.append(("monthly_premium_budget_inr", money(m.group(1), m.group(2))))
    m = re.search(r"(home|house|car)\s+loan\D{0,15}?" + AMOUNT, t)
    if m and not any(c == ("preset", "loan_prepaid") for c in changes):
        changes.append(("new_loan", (("home" if m.group(1) in ("home", "house") else "car"), money(m.group(2), m.group(3)))))
    return changes, said


def summary(person) -> dict:
    n = assess(person)
    rec = recommend(person)
    item = rec["basket"][0] if rec["basket"] else None
    return {"total_need": n["total_need"], "gap": n["gap"], "recommended_cover": n["recommended_cover"], "hlv": n["hlv"]["value"],
            "status": rec["status"], "cover": item["sum_assured"] if item else 0,
            "monthly_premium": item["quote"]["total_instalment"] if item else 0,
            "product_name": item["product_name"] if item else None,
            "budget_fit": rec["budget_fit"] and {"sum_assured": rec["budget_fit"]["sum_assured"], "total_instalment": rec["budget_fit"]["total_instalment"]}}


def run(person, preset: str | None = None, text: str | None = None) -> dict:
    after = copy.deepcopy(person)
    described = []
    if preset:
        after = apply_preset(after, preset)
        described.append(PRESETS[preset])
    if text:
        changes, _ = parse(text)
        if not changes:
            return {"ok": False, "errors": [{"code": "whatif_not_understood", "field": "text",
                                            "message": "I couldn't spot a change in that. Try: “my salary goes up to 30 lakh”, “we have a second child”, or “I retire at 55”."}]}
        for k, v in changes:
            if k == "preset":
                after = apply_preset(after, v)
                described.append(PRESETS[v])
            elif k == "new_loan":
                lt, amt = v
                after["loans"] = [l for l in after.get("loans") or [] if l["loan_type"] != lt] + [
                    {"loan_type": lt, "outstanding_principal_inr": amt, "remaining_tenure_months": 240 if lt == "home" else 60,
                     "interest_rate_pct": 8.5 if lt == "home" else 9.5, "emi_inr": int(amt * (0.0087 if lt == "home" else 0.0209))}]
                described.append(f"A new {lt} loan of {inr(amt)}")
            else:
                after[k] = v
                described.append({"annual_income_inr": f"Income becomes {inr(v)} a year", "retirement_age": f"You stop working at {v}",
                                  "monthly_premium_budget_inr": f"Monthly budget becomes {inr(v)}"}[k])
    b, a = summary(person), summary(after)
    delta = {k: a[k] - b[k] for k in ("total_need", "gap", "recommended_cover", "hlv", "cover", "monthly_premium")}
    return {"ok": True, "change": described, "before": b, "after": a, "delta": delta, "after_person": after}
