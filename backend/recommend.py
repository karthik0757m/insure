"""Turns a coverage gap, budget, risk appetite and life stage into a Saffron basket.

Protection comes first: the basket holds one term plan sized to the gap, within the §6.3 caps. Savings and
investment products are suggested separately ("also consider"), never bundled in. No rider is pre-selected:
riders are offered in the sandbox, where their price is visible before anything is added.
"""
from __future__ import annotations

from . import pricing
from .data import DATA
from .eligibility import basket_caps, check_basket, product_eligible
from .needs import assess, curve, dependants, retirement_age

TERM_ORDER = ("PRD-X4CBUF", "PRD-VDIJSF", "PRD-KPBXLP", "PRD-02YUOF")


def _snap_down(sa, p):
    step = p["sum_assured_step_inr"]
    return sa // step * step


def pick_term(person, p) -> int | None:
    age = person["age"]
    terms = [t for t in pricing.allowed_terms(p, age) if age + t <= p["max_maturity_age"]]
    if not terms:
        return None
    pref = person.get("preferred_policy_term_years")
    if pref:
        want = pref
    else:
        kids = dependants(person)["kids"]
        want = max([25 - a for a in kids] + [retirement_age(person) - age, 10])
    return min(terms, key=lambda t: (abs(t - want), -t))


def _quote(person, pid, sa, term, ppo="regular", mode="monthly", riders=()):
    return pricing.quote(pid, person["age"], person["gender"], person["smoker_status"], sum_assured=sa, term=term,
                         ppo=ppo, mode=mode, riders=list(riders))


def fit_budget(person, pid, term, budget, lo, hi) -> dict | None:
    """Largest cover in [lo, hi] whose monthly instalment fits the budget (premium rises with cover)."""
    p = DATA.product(pid)
    step = p["sum_assured_step_inr"]
    q = _quote(person, pid, lo, term)
    if not q["ok"] or q["total_instalment"] > budget:
        return None
    a, b = lo // step, hi // step
    while a < b:
        m = (a + b + 1) // 2
        if _quote(person, pid, m * step, term)["total_instalment"] <= budget:
            a = m
        else:
            b = m - 1
    return _quote(person, pid, a * step, term)


def recommend(person) -> dict:
    n = assess(person)
    caps = basket_caps(person)
    elig = {p["product_id"]: product_eligible(person, p) for p in DATA.products}
    budget = person.get("monthly_premium_budget_inr") or 0
    out = {"needs_gap": n["gap"], "recommended_cover": n["recommended_cover"], "basket": [], "budget_fit": None,
           "also_consider": [], "reasons": [], "notes": [], "caps": caps,
           "eligible": [pid for pid, e in elig.items() if e["ok"]],
           "ineligible": [{"product_id": pid, "product_name": e["product_name"], "errors": e["errors"]} for pid, e in elig.items() if not e["ok"]]}

    if n["gap"] == 0:
        out["status"] = "covered"
        out["notes"].append({"code": "already_covered", "message": "Your savings and existing cover already meet your family's needs. No new cover is needed today."})
        out["curve"] = curve(person, 0)            # no new plan: the timeline still shows the need
        return out
    if caps["new_cover_room"] <= 0:
        out["status"] = "not_eligible"
        out["reasons"].append({"code": "no_cover_room",
                               "message": "Saffron's income-based limit is already used up by the cover you hold." if not caps["non_earner"]
                               else "Without your own income, Saffron can add cover only when your spouse works and earns."})
        out["curve"] = curve(person, 0)            # no new plan: the timeline still shows the need
        return out

    chosen = None
    order = TERM_ORDER if n["recommended_cover"] >= 2_500_000 else ("PRD-02YUOF",) + tuple(x for x in TERM_ORDER if x != "PRD-02YUOF")
    for pid in order:
        if not elig[pid]["ok"]:
            continue
        p = DATA.product(pid)
        term = pick_term(person, p)
        if term is None:
            continue
        cap = min(caps["new_cover_room"], p["max_sum_assured_inr"])
        if caps["non_earner"]:
            pcaps = basket_caps(person, [p])
            cap = min(cap, pcaps["new_cover_room"])
        sa = _snap_down(min(n["recommended_cover"], cap), p)
        if sa < p["min_sum_assured_inr"]:
            if p["min_sum_assured_inr"] > cap:
                continue
            sa = p["min_sum_assured_inr"]   # the gap is smaller than this plan sells: offer its minimum, and say so
            out["notes"].append({"code": "raised_to_plan_minimum", "message": f"Your gap is {pricing.inr(n['gap'])}; the smallest cover "
                                 f"{p['product_name']} sells is {pricing.inr(sa)}.", "params": {"gap": n["gap"], "min": sa}})
        q = _quote(person, pid, sa, term)
        if not q["ok"]:
            continue
        chosen = (p, term, sa, q)
        break

    if chosen is None:
        out["status"] = "not_eligible"
        reasons = {}
        for pid in order:
            for e in elig[pid]["errors"]:
                reasons.setdefault(e["code"], e)
        out["reasons"] = list(reasons.values()) or [{"code": "no_term_fits", "message": "No term plan fits your age and the cover allowed."}]
        out["curve"] = curve(person, 0)            # no new plan: the timeline still shows the need
        return out

    p, term, sa, q = chosen
    item = {"product_id": p["product_id"], "product_name": p["product_name"], "role": "protection", "sum_assured": sa,
            "term": term, "ppo": "regular", "mode": "monthly", "quote": q,
            "why": "Pure protection pays the most cover per rupee: nothing is paid back if you outlive the term, which keeps the price low."}
    out["basket"].append(item)
    out["status"] = "recommend"
    if sa < n["recommended_cover"]:
        out["notes"].append({"code": "capped_by_rules", "message": f"Your family needs {pricing.inr(n['recommended_cover'])}, but Saffron can add at most "
                             f"{pricing.inr(sa)} for you. An advisor can help with the rest.", "params": {"need": n["recommended_cover"], "cover": sa}})
    if budget and q["total_instalment"] > budget:
        fit = fit_budget(person, p["product_id"], term, budget, p["min_sum_assured_inr"], sa)
        out["budget_fit"] = fit and {"sum_assured": fit["sum_assured"], "total_instalment": fit["total_instalment"], "term": term,
                                     "product_id": p["product_id"], "quote": fit}
        if not fit:
            smallest = _quote(person, p["product_id"], p["min_sum_assured_inr"], term)
            out["notes"].append({"code": "budget_too_small", "message": f"Even the smallest cover costs {pricing.inr(smallest['total_instalment'])} a month, "
                                 f"above your {pricing.inr(budget)} budget.", "params": {"smallest": smallest["total_instalment"], "budget": budget}})
    out["also_consider"] = also_consider(person, elig, n, caps, sa)
    # timeline for the scrubber
    refund = q.get("return_of_premium")
    out["curve"] = curve(person, sa, person["age"] + term, refund)
    return out


def also_consider(person, elig, n, caps, term_sa) -> list[dict]:
    """Optional, never in the basket: matched to goals, loans and risk appetite, each with a real quote."""
    sugg, age = [], person["age"]
    room = caps["new_cover_room"] - term_sa
    home = next((l for l in person.get("loans") or [] if l["loan_type"] == "home"), None)
    if home and elig["PRD-24CQIR"]["ok"]:
        p = DATA.product("PRD-24CQIR")
        years = max(5, min(30, -(-home["remaining_tenure_months"] // 12)))
        sa = _snap_down(min(home["outstanding_principal_inr"], max(room, 0)), p)
        if sa >= p["min_sum_assured_inr"]:
            q = _quote(person, "PRD-24CQIR", sa, years, ppo="limited_5" if years >= 10 else "single", mode="monthly")
            if q["ok"]:
                sugg.append({"product_id": p["product_id"], "product_name": p["product_name"], "type": p["product_type"], "sum_assured": sa,
                             "term": years, "quote": q, "why": "Cover that shrinks with your home loan, so the loan is cleared if you die."})
    kids = [a for a in person.get("children_ages") or [] if a <= 15]
    edu = [g for g in person.get("goals") or [] if g["goal_type"] == "child_education"]
    if kids and edu and elig["PRD-7HLWPZ"]["ok"]:
        p = DATA.product("PRD-7HLWPZ")
        term = max(10, min(25, 18 - min(kids))) if 18 - min(kids) >= 10 else 10
        sa = _snap_down(min(sum(g["target_amount_today_inr"] for g in edu), 10_000_000, caps["non_term_room"]), p)
        if sa >= p["min_sum_assured_inr"]:
            q = _quote(person, p["product_id"], sa, term)
            if q["ok"]:
                sugg.append({"product_id": p["product_id"], "product_name": p["product_name"], "type": p["product_type"], "sum_assured": sa,
                             "term": term, "quote": q, "why": "Savings for your child's education; premiums stop and the plan carries on if you die."})
    risk = person.get("risk_appetite")
    if risk == "high" and elig["PRD-UPERQ6"]["ok"]:
        p = DATA.product("PRD-UPERQ6")
        terms = [t for t in pricing.allowed_terms(p, age) if age + t <= p["max_maturity_age"]]
        if terms:
            q = pricing.quote(p["product_id"], age, person["gender"], person["smoker_status"], annual_premium=p["min_annual_premium_inr"],
                              term=min(max(terms), 20) if 20 in terms or max(terms) < 20 else max(terms), ppo="regular", mode="monthly")
            if q["ok"] and q["sum_assured"] <= caps["non_term_room"]:
                sugg.append({"product_id": p["product_id"], "product_name": p["product_name"], "type": p["product_type"], "sum_assured": q["sum_assured"],
                             "term": q["term"], "quote": q, "why": "Market-linked growth with some life cover; 5-year lock-in, and the value can fall."})
    elif risk == "low" and elig["PRD-SD9E19"]["ok"]:
        p = DATA.product("PRD-SD9E19")
        for term in (20, 15, 12, 10):
            if age + term <= p["max_maturity_age"]:
                sa = _snap_down(min(1_000_000, caps["non_term_room"]), p)
                if sa >= p["min_sum_assured_inr"]:
                    q = _quote(person, p["product_id"], sa, term)
                    if q["ok"]:
                        sugg.append({"product_id": p["product_id"], "product_name": p["product_name"], "type": p["product_type"], "sum_assured": sa,
                                     "term": term, "quote": q, "why": "Guaranteed maturity amount for a low-risk saver."})
                break
    return sugg
