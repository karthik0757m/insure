"""One flat 'person' shape for both pack profiles and the questionnaire, plus plain-language validation."""
from __future__ import annotations

from .data import DATA

LOAN_TYPES = ("home", "car", "personal", "education")
EMPLOYMENT = ("salaried_private", "salaried_government", "self_employed_professional", "business_owner",
              "gig_or_contract", "homemaker", "retired")
CONDITIONS = ("hypertension", "type2_diabetes", "asthma", "thyroid")
LANGUAGES = ("English", "Hindi", "Urdu", "Marathi", "Telugu", "Malayalam", "Tamil", "Odia", "Punjabi", "Bengali", "Kannada", "Gujarati")

PERSONAS = [
    {"key": "arjun", "label": "Arjun", "profile_id": "CUS-Y8WBE7QA", "blurb": "31, salaried, Delhi"},
    {"key": "homemaker", "label": "Homemaker", "profile_id": "CUS-2AA1GQGY", "blurb": "No own income, spouse earns"},
    {"key": "nri", "label": "NRI", "profile_id": "CUS-3JJY2T5A", "blurb": "Lives abroad"},
    {"key": "high_earner", "label": "High earner", "profile_id": "CUS-Q1WAGVQR", "blurb": "Big income, big family need"},
    {"key": "gig", "label": "Gig worker", "profile_id": "CUS-3IOFW82O", "blurb": "Low, uneven income"},
    {"key": "over_insured", "label": "Over-insured", "profile_id": "CUS-G4UO4Z9N", "blurb": "Already well covered"},
    {"key": "over_age", "label": "Over-age", "profile_id": "CUS-Q4TOPNS6", "blurb": "61, most plans closed"},
]

DEFAULTS = {
    "profile_id": None, "full_name": "", "age": 30, "gender": "male", "city": "", "city_tier": 2,
    "residency_status": "resident", "country_of_residence": "India", "marital_status": "single",
    "employment_type": "salaried_private", "occupation": "", "annual_income_inr": 0, "expected_income_growth_pct": 6.0,
    "monthly_household_expenses_inr": 0, "spouse_age": None, "spouse_working": False, "spouse_annual_income_inr": 0,
    "children_ages": [], "parent_ages": [], "loans": [], "employer_group_life_cover_inr": 0, "individual_life_cover_inr": 0,
    "liquid_savings_inr": 0, "market_investments_inr": 0, "retirement_savings_inr": 0, "goals": [],
    "smoker_status": "non_smoker", "bmi": None, "health_conditions": [], "risk_appetite": "medium",
    "monthly_premium_budget_inr": 0, "preferred_policy_term_years": None, "preferred_language": "English",
    "retirement_age": None,
}


def person_from_profile(p: dict) -> dict:
    sp = p["dependents"]["spouse"] or {}
    return {
        **DEFAULTS,
        **{k: p[k] for k in ("profile_id", "full_name", "age", "gender", "city", "city_tier", "residency_status",
                             "country_of_residence", "marital_status", "employment_type", "occupation", "annual_income_inr",
                             "expected_income_growth_pct", "monthly_household_expenses_inr")},
        "spouse_age": sp.get("age"), "spouse_working": bool(sp.get("working")), "spouse_annual_income_inr": sp.get("annual_income_inr") or 0,
        "children_ages": [c["age"] for c in p["dependents"]["children"]],
        "parent_ages": [c["age"] for c in p["dependents"]["parents"]],
        "loans": [dict(l) for l in p["liabilities"]],
        "employer_group_life_cover_inr": p["existing_life_cover"]["employer_group_inr"],
        "individual_life_cover_inr": p["existing_life_cover"]["individual_inr"],
        **p["savings_and_investments"],
        "goals": [dict(g) for g in p["goals"]],
        "smoker_status": p["health"]["smoker_status"], "bmi": p["health"]["bmi"], "health_conditions": list(p["health"]["conditions"]),
        **p["preferences"],
    }


def has_spouse(person) -> bool:
    return person.get("spouse_age") is not None


# ======================================================================
# validation: every error names its field and says what to do, in plain words
# ======================================================================

def _err(field, code, message, **params):
    return {"field": field, "code": code, "message": message, "params": params}


def _int(v):
    if isinstance(v, bool):
        raise ValueError
    if isinstance(v, (int, float)) and float(v).is_integer():
        return int(v)
    if isinstance(v, str) and v.strip().replace(",", "").lstrip("-").isdigit():
        return int(v.strip().replace(",", ""))
    raise ValueError


def _cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def _range(errs, out, src, field, label, lo, hi, *, required=False, integer=True, unit=""):
    if field not in src or src[field] in (None, ""):
        if required:
            errs.append(_err(field, "required", f"Please enter {label}."))
        return
    try:
        v = _int(src[field]) if integer else float(src[field])
    except (TypeError, ValueError):
        errs.append(_err(field, "not_a_number", f"{_cap(label)} should be a {'whole ' if integer else ''}number."))
        return
    if v < lo or v > hi:
        if field.endswith("_inr"):
            from .pricing import inr
            span = f"{inr(lo)} and {inr(hi)}" if v > hi else None
            msg = f"{_cap(label)} can't be below {inr(lo)}." if v < lo else f"{_cap(label)} should be between {span}."
        else:
            msg = f"{_cap(label)} should be between {lo:g} and {hi:g}{unit}."
        errs.append(_err(field, "out_of_range", msg, min=lo, max=hi))
        return
    out[field] = v


def validate_person(src: dict) -> tuple[dict, list[dict]]:
    """Returns (clean person, errors). Missing optional fields fall back to neutral defaults, never to assumptions."""
    errs, out = [], dict(DEFAULTS)
    for k in ("profile_id", "full_name", "city", "occupation", "country_of_residence", "marital_status"):
        if src.get(k) not in (None, ""):
            out[k] = str(src[k])[:120]
    _range(errs, out, src, "age", "your age", 18, 80, required=True, unit=" years")
    _range(errs, out, src, "annual_income_inr", "your yearly income", 0, 1_000_000_000, required=True)
    _range(errs, out, src, "expected_income_growth_pct", "expected income growth", 0, 30, integer=False, unit="%")
    _range(errs, out, src, "monthly_household_expenses_inr", "monthly household costs", 0, 10_000_000)
    _range(errs, out, src, "city_tier", "city tier", 1, 3)
    for f, label in (("employer_group_life_cover_inr", "employer group cover"), ("individual_life_cover_inr", "your existing cover"),
                     ("liquid_savings_inr", "savings and deposits"), ("market_investments_inr", "investments"),
                     ("retirement_savings_inr", "retirement savings"), ("monthly_premium_budget_inr", "your monthly budget")):
        _range(errs, out, src, f, label, 0, 10_000_000_000)
    _range(errs, out, src, "preferred_policy_term_years", "the policy term you'd like", 5, 40, unit=" years")
    _range(errs, out, src, "bmi", "BMI", 12, 60, integer=False)
    _range(errs, out, src, "retirement_age", "the age you plan to retire", 40, 75)

    for f, allowed, label in (("gender", ("male", "female"), "Gender (Saffron's rate tables list male and female)"),
                              ("smoker_status", ("smoker", "non_smoker"), "Tobacco use"),
                              ("residency_status", ("resident", "nri"), "Where you live"),
                              ("employment_type", EMPLOYMENT, "Type of work"),
                              ("risk_appetite", ("low", "medium", "high"), "Comfort with market ups and downs"),
                              ("preferred_language", LANGUAGES, "Language")):
        if f in src and src[f] not in (None, ""):
            if src[f] not in allowed:
                errs.append(_err(f, "not_allowed", f"{label}: please pick one of the options.", options=list(allowed)))
            else:
                out[f] = src[f]
    conds = src.get("health_conditions") or []
    bad = [c for c in conds if c not in CONDITIONS]
    if bad:
        errs.append(_err("health_conditions", "not_allowed", "Please pick health conditions from the list.", options=list(CONDITIONS)))
    else:
        out["health_conditions"] = list(conds)

    # family
    if src.get("spouse_age") not in (None, ""):
        _range(errs, out, src, "spouse_age", "your spouse's age", 18, 100, unit=" years")
        out["spouse_working"] = bool(src.get("spouse_working"))
        _range(errs, out, src, "spouse_annual_income_inr", "your spouse's yearly income", 0, 1_000_000_000)
        if out["spouse_working"] and not out.get("spouse_annual_income_inr"):
            errs.append(_err("spouse_annual_income_inr", "required", "Your spouse works: please enter their yearly income (an estimate is fine)."))
        if not out["spouse_working"]:
            out["spouse_annual_income_inr"] = 0
    for f, label, lo, hi in (("children_ages", "each child's age", 0, 40), ("parent_ages", "each parent's age", 35, 110)):
        vals = src.get(f) or []
        clean = []
        for i, v in enumerate(vals):
            try:
                n = _int(v)
                if not lo <= n <= hi:
                    raise ValueError
                clean.append(n)
            except (TypeError, ValueError):
                errs.append(_err(f"{f}[{i}]", "out_of_range", f"Please enter {label} between {lo} and {hi}.", min=lo, max=hi))
        out[f] = clean
    if len(out["children_ages"]) > 8:
        errs.append(_err("children_ages", "too_many", "Up to 8 children can be added."))

    # loans
    loans = []
    for i, l in enumerate(src.get("loans") or []):
        lt = l.get("loan_type")
        if lt not in LOAN_TYPES:
            errs.append(_err(f"loans[{i}].loan_type", "not_allowed", "Please pick the kind of loan.", options=list(LOAN_TYPES)))
            continue
        clean, sub = {"loan_type": lt}, []
        _range(sub, clean, l, "outstanding_principal_inr", f"the {lt} loan amount still owed", 1, 1_000_000_000, required=True)
        _range(sub, clean, l, "remaining_tenure_months", f"months left on the {lt} loan", 1, 480, required=True)
        _range(sub, clean, l, "interest_rate_pct", f"the {lt} loan interest rate", 0, 36, integer=False, required=True, unit="%")
        _range(sub, clean, l, "emi_inr", f"the {lt} loan EMI", 1, 100_000_000, required=True)
        if not sub and clean["emi_inr"] > clean["outstanding_principal_inr"]:
            sub.append(_err("emi_inr", "emi_above_principal", f"The {lt} loan EMI is more than the amount still owed — please check both."))
        if not sub and clean["emi_inr"] * clean["remaining_tenure_months"] < clean["outstanding_principal_inr"]:
            sub.append(_err("emi_inr", "emi_too_small", f"At this EMI the {lt} loan wouldn't be repaid in the months left — please check the EMI or months."))
        for e in sub:
            e["field"] = f"loans[{i}].{e['field']}"
        errs += sub
        if not sub:
            loans.append(clean)
    out["loans"] = loans

    # goals pass through (pack shape); amounts must be positive
    goals = []
    for i, g in enumerate(src.get("goals") or []):
        try:
            amt, yr = _int(g["target_amount_today_inr"]), _int(g["target_year"])
            if amt <= 0 or not 2026 <= yr <= 2100:
                raise ValueError
            goals.append({**g, "target_amount_today_inr": amt, "target_year": yr})
        except (KeyError, TypeError, ValueError):
            errs.append(_err(f"goals[{i}]", "bad_goal", "Each goal needs an amount above ₹0 and a year from 2026 on."))
    out["goals"] = goals

    # cross-field
    if out.get("employment_type") == "homemaker" and out.get("annual_income_inr", 0) > 0:
        pass  # allowed: e.g. rental income; no assumption made
    income_ok = not any(e["field"] == "annual_income_inr" for e in errs)
    if income_ok and out.get("employment_type") not in (None, "homemaker", "retired") and out.get("annual_income_inr") == 0 and "annual_income_inr" in src:
        errs.append(_err("annual_income_inr", "income_zero_for_worker", "You chose a working role but ₹0 income. Enter your income, or choose homemaker."))
    if out.get("residency_status") == "nri" and out.get("country_of_residence") == "India":
        out["country_of_residence"] = str(src.get("country_of_residence") or "Abroad")
    return out, errs


def person_from_request(body: dict) -> tuple[dict | None, list[dict]]:
    """profile_id → pack person (optionally patched); else validate the questionnaire."""
    pid = body.get("profile_id")
    if pid:
        prof = DATA.profile(pid)
        if not prof:
            return None, [_err("profile_id", "unknown_profile", "That sample customer doesn't exist.")]
        base = person_from_profile(prof)
        if body.get("person"):
            merged, errs = validate_person({**base, **body["person"]})
            return (merged if not errs else None), errs
        return base, []
    clean, errs = validate_person(body.get("person") or {})
    return (clean if not errs else None), errs
