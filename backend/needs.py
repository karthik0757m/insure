"""How much cover a family needs: Net Needs (the family's needs minus what it already has) and Human Life Value
(income-based cross-check). Every line is named, explained and never negative. Assumptions come from the
pack's reference_assumptions.json and are returned with the answer so the screen can show them.
"""
from __future__ import annotations

from decimal import ROUND_CEILING, Decimal

from .data import DATA
from .eligibility import basket_caps
from .person import has_spouse

D = Decimal
YEAR0 = 2026


def A(key):
    return D(str(DATA.assumptions[key]))


def pv_growing(amount, years, growth_pct, discount_pct) -> D:
    """Present value of `amount` a year for `years` years, paid at the start of each year, growing at growth_pct."""
    if years <= 0 or amount <= 0:
        return D(0)
    q = (1 + D(growth_pct) / 100) / (1 + D(discount_pct) / 100)
    return D(amount) * (years if q == 1 else (1 - q ** years) / (1 - q))


def pv_lump(amount_today, years, inflation_pct, discount_pct) -> D:
    if years <= 0:
        return D(amount_today)
    return D(amount_today) * ((1 + D(inflation_pct) / 100) / (1 + D(discount_pct) / 100)) ** years


def round_up(x, step) -> int:
    return int((D(x) / step).to_integral_value(rounding=ROUND_CEILING) * step) if x > 0 else 0


def retirement_age(person) -> int:
    return int(person.get("retirement_age") or A("retirement_age"))


def dependants(person) -> dict:
    end = int(A("child_dependency_end_age"))
    kids = [a for a in person.get("children_ages") or [] if a < end]
    return {"spouse": has_spouse(person), "kids": kids, "parents": list(person.get("parent_ages") or []),
            "any": has_spouse(person) or bool(kids) or bool(person.get("parent_ages"))}


def support_years(person) -> tuple[int, str]:
    """How many years the family's living costs would need replacing."""
    dep, age, ret = dependants(person), person["age"], retirement_age(person)
    end = int(A("child_dependency_end_age"))
    if not dep["any"]:
        return 0, "no one depends on your income"
    kid_years = max((end - a for a in dep["kids"]), default=0)
    work_years = max(ret - age, 0) if (dep["spouse"] or dep["parents"]) else 0
    if age >= ret and (dep["spouse"] or dep["parents"]):
        work_years = 5   # past working age: a short bridge for a spouse or parents
    years = min(max(kid_years, work_years), 40)
    why = "until your youngest child turns %d" % end if kid_years >= work_years else "until the age you'd stop working (%d)" % ret
    return years, why


def goal_pv(g, person) -> tuple[D, str | None]:
    """Future goal in today's rupees, inflated to its year then discounted back. Own retirement is left out."""
    t = g["goal_type"]
    if t == "retirement":
        return D(0), "Your own retirement isn't added: life cover pays your family, and their living costs are already counted."
    infl = A("education_inflation_pct_pa") if t == "child_education" else A("general_inflation_pct_pa")
    years = max(int(g["target_year"]) - YEAR0, 0)
    return pv_lump(g["target_amount_today_inr"], years, infl, A("post_tax_return_on_payout_pct_pa")), None


GOAL_LABEL = {"child_education": "Children's education", "child_marriage": "Children's weddings",
              "house_purchase": "Buying a home", "parents_care": "Care for parents", "retirement": "Retirement"}


def assess(person) -> dict:
    r, infl = A("post_tax_return_on_payout_pct_pa"), A("general_inflation_pct_pa")
    monthly = D(person.get("monthly_household_expenses_inr") or 0)
    years, why = support_years(person)
    lines, excluded = [], []

    # 1. the family's living costs
    yearly = monthly * 12 * (1 - A("household_expense_share_of_deceased_pct") / 100)
    spouse_share = min(D(person.get("spouse_annual_income_inr") or 0) / 2, yearly / 2)
    family_yearly = max(yearly - spouse_share, D(0))
    lines.append({"key": "living_costs", "label": "Family living costs",
                  "amount": int(pv_growing(family_yearly, years, infl, r)),
                  "detail": {"years": years, "why": why, "yearly_today": int(family_yearly),
                             "spouse_share": int(spouse_share), "expense_share_removed_pct": int(A("household_expense_share_of_deceased_pct"))}})
    # 2. loans
    for l in person.get("loans") or []:
        lines.append({"key": f"loan_{l['loan_type']}", "label": f"{l['loan_type'].capitalize()} loan still owed",
                      "amount": int(l["outstanding_principal_inr"]),
                      "detail": {"months_left": l["remaining_tenure_months"], "emi": l["emi_inr"], "rate_pct": l.get("interest_rate_pct")}})
    # 3. goals
    by_type: dict[str, D] = {}
    for g in person.get("goals") or []:
        amt, skip = goal_pv(g, person)
        if skip:
            excluded.append({"key": f"goal_{g['goal_type']}", "label": GOAL_LABEL.get(g["goal_type"], g["goal_type"]),
                             "amount_today": g["target_amount_today_inr"], "why": skip})
            continue
        by_type[g["goal_type"]] = by_type.get(g["goal_type"], D(0)) + amt
    for t, amt in by_type.items():
        lines.append({"key": f"goal_{t}", "label": GOAL_LABEL.get(t, t), "amount": int(amt), "detail": {}})
    # 4. one-off costs
    lines.append({"key": "final_expenses", "label": "Final expenses", "amount": int(A("final_expenses_inr")), "detail": {}})
    if dependants(person)["any"]:
        lines.append({"key": "emergency_fund", "label": "Emergency fund", "amount": int(monthly * A("emergency_fund_months")),
                      "detail": {"months": int(A("emergency_fund_months"))}})
    total = sum(l["amount"] for l in lines)

    # what the family already has
    have = [{"key": "liquid_savings", "label": "Savings and deposits", "amount": int(person.get("liquid_savings_inr") or 0)},
            {"key": "market_investments", "label": "Investments", "amount": int(person.get("market_investments_inr") or 0)}]
    if DATA.assumptions["count_retirement_savings_as_available_assets"]:
        have.append({"key": "retirement_savings", "label": "Retirement savings", "amount": int(person.get("retirement_savings_inr") or 0)})
    elif person.get("retirement_savings_inr"):
        excluded.append({"key": "retirement_savings", "label": "Retirement savings (EPF/PPF/NPS)", "amount_today": person["retirement_savings_inr"],
                         "why": "Kept for retirement, so not counted as money the family can use now."})
    cover = [{"key": "individual_cover", "label": "Life cover you already hold", "amount": int(person.get("individual_life_cover_inr") or 0)}]
    if DATA.assumptions["count_employer_group_cover"]:
        cover.append({"key": "employer_cover", "label": "Cover from your employer", "amount": int(person.get("employer_group_life_cover_inr") or 0),
                      "note": "Usually ends if you change jobs."})
    assets, existing = sum(h["amount"] for h in have), sum(c["amount"] for c in cover)
    net_need = max(total - assets, 0)
    gap = max(net_need - existing, 0)
    step = D(DATA.assumptions["cover_rounding_inr"])
    recommended = round_up(gap, step)
    caps = basket_caps(person)
    h = hlv(person)
    return {"lines": lines, "total_need": total, "assets": have, "assets_total": assets, "net_need": net_need,
            "existing_cover": cover, "existing_total": existing, "gap": gap, "recommended_cover": recommended,
            "excluded": excluded, "hlv": h, "caps": caps,
            "within_caps": recommended <= caps["new_cover_room"],
            "assumptions": {k: DATA.assumptions[k] for k in ("general_inflation_pct_pa", "education_inflation_pct_pa",
                                                             "post_tax_return_on_payout_pct_pa", "self_consumption_share_of_income_pct",
                                                             "household_expense_share_of_deceased_pct", "child_dependency_end_age",
                                                             "emergency_fund_months", "final_expenses_inr", "cover_rounding_inr")}
            | {"retirement_age": retirement_age(person)}}


def hlv(person) -> dict:
    """Human Life Value: today's value of the income the family would lose, after what you spend on yourself."""
    age, ret, r = person["age"], retirement_age(person), A("post_tax_return_on_payout_pct_pa")
    inc = D(person.get("annual_income_inr") or 0)
    if inc > 0:
        years = max(ret - age, 0)
        g = D(str(person.get("expected_income_growth_pct") or DATA.assumptions["default_income_growth_pct_pa"]))
        net = inc * (1 - A("self_consumption_share_of_income_pct") / 100)
        return {"value": int(pv_growing(net, years, g, r)), "method": "income", "years": years, "yearly": int(net), "growth_pct": float(g),
                "note": "Past the age you'd stop working, there's no earned income left to replace." if years == 0 else None}
    if person.get("employment_type") == "homemaker" or has_spouse(person):
        kids = dependants(person)["kids"]
        years = max([int(A("child_dependency_end_age")) - a for a in kids] + [10])
        yearly = A("homemaker_services_value_annual_inr")
        return {"value": int(pv_growing(yearly, years, A("general_inflation_pct_pa"), r)), "method": "homemaker_services",
                "years": years, "yearly": int(yearly), "growth_pct": float(A("general_inflation_pct_pa")),
                "note": "Values the unpaid work a homemaker does (childcare, cooking, running the home)."}
    return {"value": 0, "method": "none", "years": 0, "yearly": 0, "growth_pct": 0.0, "note": "No income to replace."}


def curve(person, cover: int, term_end_age: int | None = None, refund: dict | None = None) -> dict:
    """Need vs cover for each age from today to 85, plus life milestones — drives the timeline scrubber."""
    age0, r, infl = person["age"], A("post_tax_return_on_payout_pct_pa"), A("general_inflation_pct_pa")
    years, _ = support_years(person)
    monthly = D(person.get("monthly_household_expenses_inr") or 0)
    yearly = monthly * 12 * (1 - A("household_expense_share_of_deceased_pct") / 100)
    yearly = max(yearly - min(D(person.get("spouse_annual_income_inr") or 0) / 2, yearly / 2), D(0))
    pts = []
    for age in range(age0, 86):
        k = age - age0
        need = pv_growing(yearly * (1 + infl / 100) ** k, max(years - k, 0), infl, r)
        for l in person.get("loans") or []:
            left = max(l["remaining_tenure_months"] - 12 * k, 0)
            need += D(l["outstanding_principal_inr"]) * D(left) / D(l["remaining_tenure_months"])
        for g in person.get("goals") or []:
            if g["goal_type"] != "retirement" and int(g["target_year"]) >= YEAR0 + k:
                amt, _ = goal_pv(g, person)
                need += amt
        active = term_end_age is None or age < term_end_age
        pts.append({"age": age, "need": int(need), "cover": cover if active else 0})
    ms = []
    for l in person.get("loans") or []:
        ms.append({"kind": "loan_paid", "age": age0 + -(-l["remaining_tenure_months"] // 12), "label": f"{l['loan_type'].capitalize()} loan paid off"})
    for g in person.get("goals") or []:
        if g["goal_type"] != "retirement":
            ms.append({"kind": g["goal_type"], "age": age0 + int(g["target_year"]) - YEAR0, "label": GOAL_LABEL.get(g["goal_type"], g["goal_type"])})
    for i, a in enumerate(sorted(person.get("children_ages") or [], reverse=True)):
        end = int(A("child_dependency_end_age"))
        if a < end:
            ms.append({"kind": "child_independent", "age": age0 + end - a, "label": f"Child {i + 1} turns {end}"})
    ms.append({"kind": "retire", "age": retirement_age(person), "label": "You stop working"})
    if term_end_age:
        ms.append({"kind": "term_end", "age": term_end_age, "label": "Cover ends"})
    if refund:
        ms.append({"kind": "refund", "age": refund["at_age"], "amount": refund["amount"], "label": "Kesaro Return: base premiums back"})
    ms = [m for m in ms if age0 <= m["age"] <= 85]
    return {"points": pts, "milestones": sorted(ms, key=lambda m: m["age"])}
