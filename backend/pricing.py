"""Saffron Life premiums, exactly as README §6.1 (non-linked) and §6.2 (ULIP) describe them.

Every amount is Decimal until the instalment is rounded to whole rupees (ROUND_HALF_UP), base and each
rider separately. Nothing is hidden: when an input breaks a rule that has a nearest allowed value
(a rider above its cap, a ULIP premium below its minimum ...), the value is capped and the quote carries an
`adjustments` entry that says what changed and why. Rules with no nearest value return `errors`.
Every message has a stable `code` + `params`, so the front end can translate it.
"""
from __future__ import annotations

import re
from decimal import ROUND_FLOOR, ROUND_HALF_UP, Decimal

from .data import DATA

D = Decimal
THOUSAND = D(1000)
DISCLAIMER = "Saffron Life and its products are fictional. Illustrative prices only — not a real quote or advice."
MODES = ("annual", "half_yearly", "quarterly", "monthly")
PER_YEAR = {"annual": 1, "half_yearly": 2, "quarterly": 4, "monthly": 12, "single": 1}
RIDER_BANDS = ((18, 30), (31, 40), (41, 50), (51, 60), (61, 65))


def round_rupee(x) -> int:
    return int(D(x).quantize(D(1), rounding=ROUND_HALF_UP))


def inr(n) -> str:
    """Indian grouping: 1,00,00,000."""
    n = int(n)
    s, neg = str(abs(n)), n < 0
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        head = ",".join(re.findall(r"\d{1,2}", head[::-1]))[::-1]
        s = f"{head},{tail}"
    return f"{'-' if neg else ''}₹{s}"


def _names():
    names = [(p["product_name"], "product") for p in DATA.products] + [(r["rider_name"], "rider") for r in DATA.riders.values()]
    return sorted(names, key=lambda n: -len(n[0]))


def note(code, message, field=None, **params):
    """An engine message: English text plus a code and parameters, so the page can show it in any language.
    Plan and rider names found in the text are added as {product} / {rider} for translated templates."""
    params = {k: (int(v) if isinstance(v, D) else v) for k, v in params.items()}
    for name, kind in _names():
        if kind not in params and name in message:
            params[kind] = name
    return {"code": code, "field": field, "message": message, "params": params}


def _floor_to(x, step) -> int:
    return int((D(x) / D(step)).to_integral_value(rounding=ROUND_FLOOR) * D(step))


# ======================================================================
# product rules shared with eligibility
# ======================================================================

def allowed_terms(product, age=None) -> list[int]:
    spec = product["allowed_policy_terms"]
    if spec.startswith("to_age_"):
        return [product["max_maturity_age"] - age] if age is not None else []
    if "-" in spec:
        a, b = map(int, spec.split("-"))
        return list(range(a, b + 1))
    return [int(x) for x in spec.split(";")]


def ppo_options(product) -> list[str]:
    return product["premium_payment_options"].split(";")


def ppt_of(ppo: str, term: int) -> int:
    if ppo == "regular":
        return term
    if ppo == "single":
        return 1
    return int(ppo.split("_")[1])


def term_errors(product, age, term, ppo) -> list[dict]:
    """Age, term, payment-option and payment-rule checks (README §6.3 + premium_payment_rules)."""
    p, errs = product, []
    if age < p["min_entry_age"]:
        errs.append(note("age_below_min_entry", f"{p['product_name']} starts at age {p['min_entry_age']}.", "age", min=p["min_entry_age"]))
    if age > p["max_entry_age"]:
        errs.append(note("age_above_max_entry", f"{p['product_name']} can be bought only up to age {p['max_entry_age']}.", "age", max=p["max_entry_age"]))
    if ppo not in ppo_options(p):
        errs.append(note("ppo_not_offered", f"{p['product_name']} offers {', '.join(ppo_options(p))} payment only.", "ppo", options=ppo_options(p)))
        return errs
    if term not in allowed_terms(p, age):
        errs.append(note("term_not_offered", f"{p['product_name']} policy terms: {p['policy_term_rule']}.", "term", rule=p["policy_term_rule"]))
    if age + term > p["max_maturity_age"]:
        errs.append(note("term_past_max_maturity", f"Cover must end by age {p['max_maturity_age']}; age {age} + {term} years goes past it.",
                         "term", max_maturity_age=p["max_maturity_age"], longest=max(p["max_maturity_age"] - age, 0)))
    rules = p.get("premium_payment_rules") or ""
    for opt, need in re.findall(r"(limited_\d+) needs policy term >= (\d+)", rules):
        if ppo == opt and term < int(need):
            errs.append(note("ppo_needs_longer_term", f"{opt.replace('_', ' ')} pay needs a policy term of at least {need} years.", "term", min_term=int(need)))
    m = re.search(r"premium payments must end by age (\d+)", rules)
    if m and age + ppt_of(ppo, term) > int(m.group(1)):
        errs.append(note("premium_end_age", f"Premiums must stop by age {m.group(1)}.", "ppo", age=int(m.group(1))))
    for t, opt in re.findall(r"policy term (\d+) uses (limited_\d+)", rules):
        if term == int(t) and ppo != opt:
            errs.append(note("ppo_term_pair", f"A {t}-year term is paid with {opt.replace('_', ' ')} pay.", "ppo", term=int(t), ppo=opt))
    return errs


def band_factor(product, sa) -> D:
    for b in product["sa_band_factors"]:
        if sa >= b["min_sa_inr"] and (b["max_sa_inr"] is None or sa <= b["max_sa_inr"]):
            return D(str(b["factor"]))
    raise ValueError("no band")


def modal_factor(product, mode) -> D:
    v = product.get(f"modal_factor_{mode}")
    return D(str(v)) if v is not None else D(1)


def snap_sum_assured(product, sa, adjustments) -> int:
    lo, hi, step = product["min_sum_assured_inr"], product["max_sum_assured_inr"], product["sum_assured_step_inr"]
    out = int(sa)
    if out < lo:
        adjustments.append(note("sa_below_min", f"Cover raised to the {inr(lo)} minimum for this plan.", "sum_assured", min=lo, asked=sa))
        out = lo
    if out > hi:
        adjustments.append(note("sa_above_max", f"Cover lowered to the {inr(hi)} maximum for this plan.", "sum_assured", max=hi, asked=sa))
        out = hi
    snapped = _floor_to(out, step)
    if snapped != out:
        adjustments.append(note("sa_step", f"Cover rounded down to a multiple of {inr(step)}.", "sum_assured", step=step))
    return max(snapped, lo)


# ======================================================================
# riders (README §6.1 step 3)
# ======================================================================

def rider_rate(rider, age):
    for (a, b) in RIDER_BANDS:
        if a <= age <= b:
            return rider[f"rate_entry_age_{a}_{b}"]
    return None


def price_riders(product, age, smoker, ppo, ppt, base_sa, base_annual, requests, adjustments) -> list[dict]:
    if not requests:
        return []
    if ppo == "single":
        adjustments.append(note("rider_not_with_single_pay", "Riders can't be added to single-pay plans, so they were left out.", "riders"))
        return []
    smoker_on = smoker == "smoker"
    priced = []
    for req in requests:
        rid = req["rider_id"]
        r = DATA.riders.get(rid)
        if r is None or rid not in (product.get("riders_allowed") or []):
            adjustments.append(note("rider_not_on_product", f"That rider isn't offered on {product['product_name']}.", "riders", rider_id=rid))
            continue
        name = r["rider_name"]
        rate = rider_rate(r, age)
        if not (r["min_entry_age"] <= age <= r["max_entry_age"]) or rate is None:
            adjustments.append(note("rider_age", f"{name} is available from age {r['min_entry_age']} to {r['max_entry_age']}.", "riders",
                                    rider_id=rid, min=r["min_entry_age"], max=r["max_entry_age"]))
            continue
        cover_until = min(age + ppt, r["max_cover_age"])
        if cover_until <= age:
            adjustments.append(note("rider_cover_age", f"{name} cover stops at age {r['max_cover_age']}.", "riders", rider_id=rid))
            continue
        mult = r["smoker_multiplier"] if smoker_on else D(1)
        item = {"rider_id": rid, "name": name, "category": r["rider_category"], "cover_until_age": cover_until,
                "premium_years": cover_until - age}
        if r["rate_basis"] == "included_free":
            item.update(sum_assured=None, annual=D(0))
            priced.append(item)
            continue
        if r["rate_basis"] == "pct_of_base_annual_premium":
            if age + ppt > 70:
                adjustments.append(note("waiver_past_age_70", "Waiver of premium needs premiums to end by age 70, so it was left out.", "riders", rider_id=rid))
                continue
            item.update(sum_assured=None, annual=D(rate) / 100 * base_annual * mult)
            priced.append(item)
            continue
        # per_1000_rider_sa
        asked = int(req.get("sum_assured") or min(base_sa, r["max_rider_sa_inr"]))
        sa = asked
        if sa > r["max_rider_sa_inr"]:
            sa = r["max_rider_sa_inr"]
            adjustments.append(note("rider_sa_above_max", f"{name} is capped at {inr(sa)}.", "riders", rider_id=rid, max=sa, asked=asked))
        pct_cap = _floor_to(D(base_sa) * D(r["max_rider_sa_pct_of_base_sa"]) / 100, 1)
        if sa > pct_cap:
            sa = pct_cap
            adjustments.append(note("rider_sa_above_base", f"{name} can't be more than the base cover, so it is {inr(sa)}.", "riders", rider_id=rid, max=sa, asked=asked))
        if sa < r["min_rider_sa_inr"]:
            if base_sa * D(r["max_rider_sa_pct_of_base_sa"]) / 100 < r["min_rider_sa_inr"]:
                adjustments.append(note("rider_sa_below_min", f"{name} needs at least {inr(r['min_rider_sa_inr'])} of cover, more than this plan allows.", "riders", rider_id=rid))
                continue
            sa = r["min_rider_sa_inr"]
            adjustments.append(note("rider_sa_below_min", f"{name} raised to its {inr(sa)} minimum.", "riders", rider_id=rid, min=sa))
        per = D(rate) * mult / THOUSAND
        item.update(sum_assured=sa, annual=per * sa, _per=per, _min=r["min_rider_sa_inr"])
        priced.append(item)

    # category caps: health riders ≤ 100% of base annual premium, all "other" riders together ≤ 30%
    for cat in ("health", "other"):
        rows = [x for x in priced if x["category"] == cat]
        if not rows:
            continue
        pct = D(next(DATA.riders[x["rider_id"]]["max_premium_pct_of_base_premium"] for x in rows))
        room = base_annual * pct / 100
        for x in rows:
            if x["annual"] <= room:
                room -= x["annual"]
                continue
            if x.get("_per"):
                fit = _floor_to(room / x["_per"], 10_000)
                if fit >= x["_min"]:
                    adjustments.append(note("rider_category_cap",
                                            f"{x['name']} lowered to {inr(fit)} so {'health' if cat == 'health' else 'add-on'} riders stay within {pct}% of the base premium.",
                                            "riders", rider_id=x["rider_id"], pct=int(pct), sa=fit))
                    x["sum_assured"], x["annual"] = fit, x["_per"] * fit
                    room -= x["annual"]
                    continue
            adjustments.append(note("rider_category_cap", f"{x['name']} left out: {'health' if cat == 'health' else 'add-on'} riders must stay within {pct}% of the base premium.",
                                    "riders", rider_id=x["rider_id"], pct=int(pct)))
            x["_drop"] = True
    out = [x for x in priced if not x.get("_drop")]
    for x in out:
        x.pop("_per", None), x.pop("_min", None)
    return out


# ======================================================================
# quotes
# ======================================================================

def quote(product_id, age, gender, smoker_status, sum_assured=None, term=None, ppo=None, mode="monthly",
          riders=(), annual_premium=None, sa_multiple=None, fund_id=None) -> dict:
    p = DATA.product(product_id)
    ppo = ppo or ppo_options(p)[0]
    if p["product_type"] == "Whole Life":
        term = p["max_maturity_age"] - age
    if term is None:
        terms = [t for t in allowed_terms(p, age) if age + t <= p["max_maturity_age"]]
        term = max(terms) if terms else min(allowed_terms(p, age) or [10])
    head = {"product_id": product_id, "product_name": p["product_name"], "product_type": p["product_type"],
            "term": term, "ppo": ppo, "ppt": ppt_of(ppo, term), "disclaimer": DISCLAIMER}
    errs = term_errors(p, age, term, ppo)
    if errs:
        return {**head, "ok": False, "errors": errs, "adjustments": []}
    if p["product_type"] == "ULIP":
        return _quote_ulip(p, head, age, gender, smoker_status, term, ppo, mode, riders, annual_premium, sa_multiple, fund_id)
    return _quote_nonlinked(p, head, age, gender, smoker_status, sum_assured, term, ppo, mode, riders)


def _resolve_mode(p, ppo, mode, adjustments):
    if ppo == "single":
        return "single"
    allowed = p["premium_modes"].split(";")
    if mode not in allowed:
        adjustments.append(note("mode_not_offered", f"{p['product_name']} can be paid {', '.join(m.replace('_', '-') for m in allowed)}; using annual.", "mode"))
        return "annual"
    return mode


def _quote_nonlinked(p, head, age, gender, smoker, sum_assured, term, ppo, mode, riders):
    adj = []
    row = DATA.rate_row(p["product_id"], ppo, age, term, gender, smoker)
    if row is None:
        return {**head, "ok": False, "adjustments": [],
                "errors": [note("combination_not_offered", f"{p['product_name']} isn't sold for this age, term and payment option.", "term")]}
    rate, ppt = row
    sa = snap_sum_assured(p, sum_assured or p["min_sum_assured_inr"], adj)
    band = band_factor(p, sa)
    base_annual = rate * (D(sa) / THOUSAND) * band
    mode = _resolve_mode(p, ppo, mode, adj)
    mf = D(1) if mode == "single" else modal_factor(p, mode)
    rider_rows = price_riders(p, age, smoker, ppo, ppt, sa, base_annual, list(riders or []), adj)
    base_inst = round_rupee(base_annual * mf)
    for r in rider_rows:
        r["instalment"] = round_rupee(r["annual"] * mf)
    total = base_inst + sum(r["instalment"] for r in rider_rows)
    out = {**head, "ok": True, "errors": [], "adjustments": adj, "ppt": ppt, "mode": mode, "sum_assured": sa,
           "base": {"rate_per_1000": rate, "band_factor": band, "annual": base_annual, "instalment": base_inst, "modal_factor": mf},
           "riders": rider_rows, "total_instalment": total, "instalments_per_year": PER_YEAR[mode],
           "yearly_cost": total * PER_YEAR[mode], "total_paid": total * PER_YEAR[mode] * ppt if mode != "single" else total}
    if (p.get("extra_rules") or {}).get("cover_schedule") == "loan_amortisation":
        v = 1 / (1 + D(p["extra_rules"]["cover_schedule_interest_rate_pct"]) / 100)
        out["cover_schedule"] = [{"year": t, "cover": round_rupee(D(sa) * (1 - v ** (term - t + 1)) / (1 - v ** term))} for t in range(1, term + 1)]
    if p["product_id"] == "PRD-VDIJSF":
        out["return_of_premium"] = {"at_age": age + term, "amount": round_rupee(base_annual * ppt)}
    return out


def ulip_multiples(p, age) -> list:
    m = p["sa_multiple_of_annual_premium"]
    return [D(str(x)) for x in (m["entry_age_upto_44"] if age <= 44 else m["entry_age_45_plus"])]


def _quote_ulip(p, head, age, gender, smoker, term, ppo, mode, riders, annual_premium, sa_multiple, fund_id):
    adj = []
    lo, hi = p["min_annual_premium_inr"], p["max_annual_premium_inr"]
    ap = int(annual_premium or lo)
    if ap < lo:
        adj.append(note("ulip_premium_below_min", f"Premium raised to the {inr(lo)} yearly minimum for {p['product_name']}.", "annual_premium", min=lo, asked=ap))
        ap = lo
    if ap > hi:
        adj.append(note("ulip_premium_above_max", f"Premium lowered to the {inr(hi)} yearly maximum.", "annual_premium", max=hi, asked=ap))
        ap = hi
    mults = ulip_multiples(p, age)
    m = D(str(sa_multiple)) if sa_multiple is not None else mults[0]
    if m not in mults:
        adj.append(note("ulip_multiple", f"Cover multiple set to {mults[0]}× (allowed at this age: {', '.join(str(x) for x in mults)}).", "sa_multiple", allowed=[str(x) for x in mults]))
        m = mults[0]
    sa = round_rupee(D(ap) * m)
    mode = _resolve_mode(p, ppo, mode, adj)
    mf = D(1) if mode == "single" else modal_factor(p, mode)
    ppt = ppt_of(ppo, term)
    # an accidental death rider on a ULIP: priced as §6.1, 30% cap measured against the annualised ULIP premium
    rider_rows = price_riders(p, age, smoker, ppo, ppt, sa, D(ap), list(riders or []), adj)
    base_inst = round_rupee(D(ap) * mf)
    for r in rider_rows:
        r["instalment"] = round_rupee(r["annual"] * mf)
    total = base_inst + sum(r["instalment"] for r in rider_rows)
    fid = fund_id if fund_id in (p["ulip_fund_ids"] or []) else p["ulip_fund_ids"][0]
    return {**head, "ok": True, "errors": [], "adjustments": adj, "ppt": ppt, "mode": mode, "sum_assured": sa,
            "annual_premium": ap, "sa_multiple": str(m), "allowed_multiples": [str(x) for x in mults],
            "base": {"annual": D(ap), "instalment": base_inst, "modal_factor": mf},
            "riders": rider_rows, "total_instalment": total, "instalments_per_year": PER_YEAR[mode],
            "yearly_cost": total * PER_YEAR[mode], "total_paid": total * PER_YEAR[mode] * ppt if mode != "single" else total,
            "lock_in_years": p["lock_in_years"], "fund_id": fid, "fund_name": DATA.funds[fid]["fund_name"],
            "projection": {f"at_{g}pct": project_ulip(p, age, gender, smoker, term, ppt, ap, sa, fid, g) for g in (4, 8)}}


def _band_value(schedule, year, key):
    for b in schedule:
        if b["from_year"] <= year and (b["to_year"] is None or year <= b["to_year"]):
            return D(str(b[key]))
    return D(0)


def project_ulip(p, age, gender, smoker, term, ppt, ap, sa, fund_id, gross_pct) -> dict:
    """README §6.2 'one common simplification': allocation charge, monthly admin + mortality, growth net of FMC."""
    ch = p["ulip_charges"]
    fmc = DATA.funds[fund_id]["fmc_pct_pa"]
    monthly_growth = float((1 + D(gross_pct) / 100 - fmc / 100)) ** (1 / 12) - 1
    fund, paid, charges = 0.0, 0.0, 0.0
    by_year = []
    for year in range(1, term + 1):
        if year <= ppt:
            alloc = float(_band_value(ch["premium_allocation_charge_pct"], year, "pct")) / 100
            fund += ap * (1 - alloc)
            charges += ap * alloc
            paid += ap
        admin = float(_band_value(ch["policy_admin_charge_inr_per_month"], year, "inr"))
        rate = float(DATA.mortality(age + year - 1, gender, smoker))
        for _ in range(12):
            death = max(sa, fund, 1.05 * paid)
            mort = rate / 12 * max(death - fund, 0) / 1000
            fund -= admin + mort
            charges += admin + mort
            fund = max(fund, 0) * (1 + monthly_growth)
        by_year.append({"year": year, "age": age + year, "fund_value": round(fund), "death_benefit": round(max(sa, fund, 1.05 * paid))})
    return {"gross_return_pct": gross_pct, "maturity_value": round(fund), "premiums_paid": round(paid),
            "charges": round(charges), "by_year": by_year}


def jsonable(x):
    """Decimals → numbers for the API (strings would break the front end's maths)."""
    if isinstance(x, D):
        return int(x) if x == x.to_integral_value() else float(x)
    if isinstance(x, dict):
        return {k: jsonable(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [jsonable(v) for v in x]
    return x
