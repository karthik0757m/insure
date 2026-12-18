"""What the plan sandbox may offer one person on one plan: terms, payment options, modes, cover or premium
limits, riders and funds. The sandbox builds its sliders from this, so it never offers a value the
pricing engine would refuse; anything the user still pushes past a limit is capped by quote() with a banner."""
from __future__ import annotations

from .data import DATA
from .eligibility import product_eligible
from .pricing import allowed_terms, ppo_options, ppt_of, term_errors, ulip_multiples

PPO_ORDER = {"regular": 0, "single": 99}


def _ppo_key(p: str) -> int:
    return PPO_ORDER.get(p, int(p.split("_")[1]) if "_" in p else 50)


def plan_options(person: dict, product_id: str) -> dict | None:
    p = next((x for x in DATA.products if x["product_id"] == product_id), None)
    if not p:
        return None
    age = person["age"]
    elig = product_eligible(person, p)
    linked = p["product_type"] == "ULIP"

    # every (term, ppo) pair the rules allow at this age
    pairs = {}
    for ppo in sorted(ppo_options(p), key=_ppo_key):
        terms = [t for t in allowed_terms(p, age) if t > 0 and not term_errors(p, age, t, ppo)]
        if terms:
            pairs[ppo] = terms
    terms = sorted({t for ts in pairs.values() for t in ts})

    modes = (p.get("premium_modes") or "annual").split(";")
    out = {
        "product_id": p["product_id"], "product_name": p["product_name"], "product_type": p["product_type"],
        "eligible": elig["ok"] and bool(terms), "reasons": elig["errors"] or ([] if terms else [{
            "code": "no_term_fits", "field": "age", "params": {"age": age},
            "message": f"No policy term of {p['product_name']} fits age {age}."}]),
        "linked": linked, "terms": terms,
        "ppos": [{"ppo": k, "terms": v, "ppt": {t: ppt_of(k, t) for t in (v[0], v[-1])}} for k, v in pairs.items()],
        "modes": modes,
        "summary": p.get("plain_language_summary"),
        "key_exclusions": p.get("key_exclusions"),
        "death_benefit": p.get("death_benefit"), "maturity_benefit": p.get("maturity_benefit"),
        "survival_benefits": p.get("survival_benefits"),
    }
    if linked:
        out["premium"] = {"min": p["min_annual_premium_inr"], "max": p["max_annual_premium_inr"]}
        out["sa_multiples"] = [int(x) if x == int(x) else float(x) for x in ulip_multiples(p, age)]
        out["funds"] = [{"fund_id": f["fund_id"], "fund_name": f["fund_name"], "risk_level": f["risk_level"], "fmc_pct_pa": f["fmc_pct_pa"],
                         "objective": f["objective"]}
                        for f in DATA.funds.values() if p["product_id"] in f["available_on_product_ids"]]
        out["lock_in_years"] = p.get("lock_in_years")
    else:
        out["sum_assured"] = {"min": p["min_sum_assured_inr"], "max": p["max_sum_assured_inr"], "step": p["sum_assured_step_inr"] or 100_000}

    riders = []
    for rid in p.get("riders_allowed") or []:
        r = DATA.riders.get(rid)
        if not r:
            continue
        free = r["rate_basis"] == "included_free"
        lo, hi = r.get("min_entry_age"), r.get("max_entry_age")
        ok_age = (lo is None or age >= lo) and (hi is None or age <= hi)
        riders.append({
            "rider_id": rid, "name": r["rider_name"], "category": r["rider_category"], "benefit": r["benefit"],
            "included_free": free, "rate_basis": r["rate_basis"],
            "min_sa": r.get("min_rider_sa_inr"), "max_sa": r.get("max_rider_sa_inr"),
            "max_pct_of_base": r.get("max_rider_sa_pct_of_base_sa"),
            "available": ok_age, "why_not": None if ok_age else f"{r['rider_name']} is for ages {lo} to {hi}.",
            "key_exclusions": r.get("key_exclusions"), "term_rule": r.get("rider_term_rule"),
        })
    out["riders"] = riders
    return out
