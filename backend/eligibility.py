"""README §6.3 — who may buy what, checked per product and on the whole basket a customer buys."""
from __future__ import annotations

from .data import DATA
from .pricing import inr, note, term_errors

NON_TERM = ("Whole Life", "Endowment", "ULIP")


def is_non_earner(person) -> bool:
    return (person.get("annual_income_inr") or 0) == 0


def income_multiple(age: int) -> int:
    for b in DATA.products[0]["income_multiple_limits"]:   # the same table on every product
        if b["min_age"] <= age <= b["max_age"]:
            return b["max_multiple_of_annual_income"]
    return 0


def product_eligible(person, product, term=None, ppo=None) -> dict:
    p, errs, age = product, [], person["age"]
    if age < p["min_entry_age"]:
        errs.append(note("age_below_min_entry", f"{p['product_name']} starts at age {p['min_entry_age']}.", "age", min=p["min_entry_age"]))
    if age > p["max_entry_age"]:
        errs.append(note("age_above_max_entry", f"{p['product_name']} can be bought only up to age {p['max_entry_age']}.", "age", max=p["max_entry_age"]))
    if person.get("residency_status") == "nri" and not p["nri_eligible"]:
        errs.append(note("not_for_nri", f"{p['product_name']} isn't sold to non-resident Indians.", "residency_status"))
    if is_non_earner(person):
        if not p["non_earning_applicant_allowed"]:
            errs.append(note("non_earner_not_allowed", f"{p['product_name']} needs your own income.", "annual_income_inr"))
        elif not (person.get("spouse_annual_income_inr") or 0) > 0:
            errs.append(note("non_earner_needs_earning_spouse", "Without your own income, Saffron can cover you only when your spouse works and earns.",
                             "spouse_annual_income_inr"))
    elif person["annual_income_inr"] < p["min_annual_income_inr"]:
        errs.append(note("income_below_min", f"{p['product_name']} needs a yearly income of at least {inr(p['min_annual_income_inr'])}.",
                         "annual_income_inr", min=p["min_annual_income_inr"]))
    extra = p.get("extra_rules") or {}
    if "child_age_min" in extra:
        lo, hi = extra["child_age_min"], extra["child_age_max"]
        if not any(lo <= a <= hi for a in person.get("children_ages") or []):
            errs.append(note("child_plan_needs_child", f"{p['product_name']} is for parents of a child aged {lo} to {hi}.", "children_ages", min=lo, max=hi))
    if term is not None and ppo is not None and not errs:
        errs += term_errors(p, age, term, ppo)
    return {"ok": not errs, "errors": errs, "product_id": p["product_id"], "product_name": p["product_name"]}


def basket_caps(person, products=None) -> dict:
    """How much new cover the whole basket may add (§6.3 cover caps / people with no income)."""
    existing = person.get("individual_life_cover_inr") or 0
    if is_non_earner(person):
        prods = products or [p for p in DATA.products if p["non_earning_applicant_allowed"]]
        spouse_inc = person.get("spouse_annual_income_inr") or 0
        caps = []
        for p in prods:
            c = p["non_earning_max_cover_inr"] or 0
            if p["non_earning_max_multiple_of_spouse_income"]:
                c = min(c, p["non_earning_max_multiple_of_spouse_income"] * spouse_inc)
            caps.append(c)
        overall = (min(caps) if products else max(caps, default=0)) if spouse_inc > 0 else 0
        return {"non_earner": True, "overall_cap": overall, "existing": existing,
                "new_cover_room": max(overall - existing, 0), "non_term_room": max(overall - existing, 0), "multiple": None}
    inc, mult = person["annual_income_inr"], income_multiple(person["age"])
    overall = mult * inc
    return {"non_earner": False, "overall_cap": overall, "existing": existing, "multiple": mult,
            "new_cover_room": max(overall - existing, 0), "non_term_room": 10 * inc}


def check_basket(person, items) -> dict:
    """items: [{product_id, sum_assured, term?, ppo?}] — every rule on each product, then the caps on the whole basket."""
    errors = []
    prods = [DATA.product(i["product_id"]) for i in items]
    for item, p in zip(items, prods):
        res = product_eligible(person, p, item.get("term"), item.get("ppo"))
        errors += res["errors"]
    caps = basket_caps(person, prods if is_non_earner(person) else None)
    new_total = sum(int(i["sum_assured"]) for i in items)
    non_term = sum(int(i["sum_assured"]) for i, p in zip(items, prods) if p["product_type"] in NON_TERM)
    if caps["non_earner"]:
        if new_total + caps["existing"] > caps["overall_cap"]:
            errors.append(note("basket_over_non_earner_cap",
                               f"Without your own income, total cover can be at most {inr(caps['overall_cap'])} (you already hold {inr(caps['existing'])}).",
                               "sum_assured", cap=caps["overall_cap"], room=caps["new_cover_room"]))
    else:
        if new_total + caps["existing"] > caps["overall_cap"]:
            errors.append(note("basket_over_income_multiple",
                               f"At age {person['age']}, total cover can be at most {caps['multiple']}× income = {inr(caps['overall_cap'])}; "
                               f"with {inr(caps['existing'])} already held, up to {inr(caps['new_cover_room'])} more is allowed.",
                               "sum_assured", cap=caps["overall_cap"], room=caps["new_cover_room"], multiple=caps["multiple"]))
        if non_term > caps["non_term_room"]:
            errors.append(note("basket_non_term_over_10x",
                               f"Whole life, endowment and ULIP cover bought together can be at most 10× income = {inr(caps['non_term_room'])}.",
                               "sum_assured", cap=caps["non_term_room"]))
    return {"ok": not errors, "errors": errors, "caps": caps, "new_total": new_total, "non_term_total": non_term}


def eligible_products(person) -> list[dict]:
    return [product_eligible(person, p) for p in DATA.products]
