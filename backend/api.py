"""Insure by Saffron — HTTP API (FastAPI). Run:  python -m uvicorn backend.api:app --port 8000

Serves the site too, so one process is the whole demo. Every error is {field, code, message, params}: the
field it belongs to, a stable code the front end translates, and a plain-English message.
"""
from __future__ import annotations

from datetime import datetime

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles

from . import envfile

envfile.load()   # local .env first (Render's own environment variables still win)

from . import advisors, eligibility, pricing, whatif  # noqa: E402
from .data import DATA, ROOT  # noqa: E402
from .needs import assess
from .plan_options import plan_options
from . import translate as mt
from . import assistant
from .person import PERSONAS, person_from_profile, person_from_request
from .recommend import recommend

app = FastAPI(title="Insure by Saffron API", version="1.0")


def _say_which_model():
    """One startup line in the server log, so Render shows whether the key was found (never the key)."""
    import sys
    from . import gemini, groq, llm
    from . import translate as _mt
    shown = []
    for p in llm.chain():
        if p == "gemini":
            shown.append(f"Gemini ({' → '.join([gemini.model()] + [m for m in gemini.fallback_models() if m != gemini.model()])})")
        elif p == "groq":
            shown.append(f"Groq ({groq.model()})")
        else:
            shown.append(llm.name(p))
    print(f"[saffron] assistant: {' → '.join(shown + ['offline answers']) if shown else 'offline answers (no key found)'}; "
          f"page translation: {'free Google translate' if _mt.available() else 'off'}", file=sys.stderr, flush=True)


_say_which_model()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
J = pricing.jsonable


def bad(errors, status=422):
    return JSONResponse({"ok": False, "errors": errors}, status_code=status)


@app.exception_handler(RequestValidationError)
async def plain_validation(_: Request, exc: RequestValidationError):
    out = []
    for e in exc.errors():
        field = ".".join(str(x) for x in e["loc"] if x not in ("body",)) or "request"
        out.append({"field": field, "code": "invalid", "message": f"Please check {field.replace('_', ' ')}.", "params": {}})
    return bad(out)


async def body_of(req: Request) -> dict | JSONResponse:
    try:
        b = await req.json()
        if not isinstance(b, dict):
            raise ValueError
        return b
    except ValueError:
        return bad([{"field": "request", "code": "bad_json", "message": "The request wasn't readable. Please try again.", "params": {}}], 400)


# ---------------- reference data ----------------

@app.get("/api/health")
def health():
    from . import llm
    chain = llm.chain()
    return {"ok": True, "products": len(DATA.products), "profiles": len(DATA.profiles), "demo_date": advisors.start_date(),
            "machine_translation": mt.available(), "translation_engine": "google" if mt.available() else None,
            "assistant_model": bool(chain), "model_provider": llm.name(), "assistant_chain": [llm.name(p) for p in chain]}


@app.get("/api/products")
def products():
    keep = ("product_id", "product_name", "product_type", "variant", "participation", "plain_language_summary", "min_entry_age",
            "max_entry_age", "max_maturity_age", "min_sum_assured_inr", "max_sum_assured_inr", "sum_assured_step_inr", "policy_term_rule",
            "allowed_policy_terms", "premium_payment_options", "premium_payment_rules", "premium_modes", "min_annual_premium_inr",
            "max_annual_premium_inr", "sa_multiple_of_annual_premium", "min_annual_income_inr", "non_earning_applicant_allowed",
            "riders_allowed", "ulip_fund_ids", "death_benefit", "maturity_benefit", "survival_benefits", "key_features", "key_exclusions",
            "surrender_and_lock_in", "lock_in_years", "medical_underwriting", "nri_eligible", "extra_rules",
            "illustrative_bonus_4pct_scenario_per_1000_sa_pa", "illustrative_bonus_8pct_scenario_per_1000_sa_pa")
    return J([{k: p.get(k) for k in keep} for p in DATA.products])


@app.get("/api/riders")
def riders():
    return J(list(DATA.riders.values()))


@app.get("/api/funds")
def funds():
    return J(list(DATA.funds.values()))


@app.get("/api/glossary")
def glossary():
    return DATA.glossary


@app.get("/api/personas")
def personas():
    out = []
    for p in PERSONAS:
        prof = DATA.profile(p["profile_id"])
        out.append({**p, "full_name": prof["full_name"], "age": prof["age"], "city": prof["city"],
                    "annual_income_inr": prof["annual_income_inr"], "preferred_language": prof["preferences"]["preferred_language"]})
    return out


@app.get("/api/profiles/{pid}")
def profile(pid: str):
    prof = DATA.profile(pid)
    if not prof:
        return bad([{"field": "profile_id", "code": "unknown_profile", "message": "That sample customer doesn't exist.", "params": {}}], 404)
    return person_from_profile(prof)


@app.get("/api/whatif/presets")
def presets():
    return [{"key": k, "label": v} for k, v in whatif.PRESETS.items()]


# ---------------- the engine ----------------

@app.post("/api/assess")
async def api_assess(req: Request):
    body = await body_of(req)
    if isinstance(body, JSONResponse):
        return body
    person, errs = person_from_request(body)
    if errs:
        return bad(errs)
    return J({"ok": True, "person": person, "needs": assess(person), "recommendation": recommend(person)})


@app.post("/api/quote")
async def api_quote(req: Request):
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    errs = []
    if b.get("product_id") not in {p["product_id"] for p in DATA.products}:
        errs.append({"field": "product_id", "code": "unknown_product", "message": "Please pick a plan from the catalogue.", "params": {}})
    for f, lo, hi in (("age", 18, 80),):
        if not isinstance(b.get(f), int) or not lo <= b[f] <= hi:
            errs.append({"field": f, "code": "out_of_range", "message": f"Age should be between {lo} and {hi}.", "params": {"min": lo, "max": hi}})
    if b.get("gender") not in ("male", "female"):
        errs.append({"field": "gender", "code": "not_allowed", "message": "Please choose male or female (Saffron's rate tables list these two).", "params": {}})
    if b.get("smoker_status") not in ("smoker", "non_smoker"):
        errs.append({"field": "smoker_status", "code": "not_allowed", "message": "Please say whether you use tobacco.", "params": {}})
    if errs:
        return bad(errs)
    q = pricing.quote(b["product_id"], b["age"], b["gender"], b["smoker_status"], sum_assured=b.get("sum_assured"), term=b.get("term"),
                      ppo=b.get("ppo"), mode=b.get("mode") or "monthly", riders=b.get("riders") or [], annual_premium=b.get("annual_premium"),
                      sa_multiple=b.get("sa_multiple"), fund_id=b.get("fund_id"))
    if b.get("person") or b.get("profile_id"):
        person, perrs = person_from_request(b)
        if person:
            item = {"product_id": b["product_id"], "sum_assured": q.get("sum_assured") or 0, "term": q["term"], "ppo": q["ppo"]}
            q["eligibility"] = eligibility.check_basket(person, [item] + list(b.get("basket_others") or []))
    return J(q)


@app.post("/api/plan-options")
async def api_plan_options(req: Request):
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    if b.get("product_id") not in {p["product_id"] for p in DATA.products}:
        return bad([{"field": "product_id", "code": "unknown_product", "message": "Please pick a plan from the catalogue.", "params": {}}])
    person, errs = person_from_request(b)
    if errs:
        return bad(errs)
    return J(plan_options(person, b["product_id"]))


@app.post("/api/eligibility")
async def api_eligibility(req: Request):
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    person, errs = person_from_request(b)
    if errs:
        return bad(errs)
    return J({"products": eligibility.eligible_products(person), "basket": eligibility.check_basket(person, b.get("basket") or [])})


@app.post("/api/whatif")
async def api_whatif(req: Request):
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    person, errs = person_from_request(b)
    if errs:
        return bad(errs)
    if b.get("preset") and b["preset"] not in whatif.PRESETS:
        return bad([{"field": "preset", "code": "unknown_preset", "message": "Please pick one of the listed what-ifs.", "params": {}}])
    if not b.get("preset") and not (b.get("text") or "").strip():
        return bad([{"field": "text", "code": "required", "message": "Pick a what-if or describe a change in your life.", "params": {}}])
    r = whatif.run(person, preset=b.get("preset"), text=b.get("text"))
    return J(r) if r["ok"] else bad(r["errors"])


# ---------------- advisors ----------------

@app.get("/api/advisors")
def api_advisors(language: str | None = None, specialisation: str | None = None, mode: str | None = None):
    return advisors.rank(language, specialisation, mode)


@app.get("/api/advisors/{aid}/slots")
def api_slots(aid: str, day: str | None = None):
    if not advisors.advisor(aid):
        return bad([{"field": "advisor_id", "code": "unknown_advisor", "message": "That advisor doesn't exist.", "params": {}}], 404)
    return advisors.open_slots(aid, day)


@app.post("/api/book")
async def api_book(req: Request):
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    r = advisors.book(b.get("slot_id"), b.get("name"), b.get("mode"), b.get("contact"), b.get("language"), b.get("case"))
    if r["ok"]:
        return r
    return bad(r["errors"], 409 if r["errors"][0]["code"] == "slot_taken" else 422)


@app.post("/api/translate")
async def api_translate(req: Request):
    """Interface strings the language file doesn't have yet → machine translation (cached)."""
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    r = await run_in_threadpool(mt.translate, str(b.get("lang") or ""), str(b.get("language_name") or ""), b.get("strings") or {})
    if r["ok"]:
        return {"strings": r["strings"], "machine": True}
    return JSONResponse({"errors": r["errors"], "strings": r.get("strings", {}), **({"fallback_reason": r["fallback_reason"]} if r.get("fallback_reason") else {})},
                        status_code=r["status"])


@app.post("/api/assistant")
async def api_assistant(req: Request):
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    q = (b.get("question") or "").strip() if isinstance(b.get("question"), str) else ""
    if not q:
        return bad([{"field": "question", "code": "required", "message": "Question: please type or say something to ask.", "params": {}}])
    if len(q) > 600:
        return bad([{"field": "question", "code": "too_long", "message": "Question: please keep it under 600 characters.", "params": {"max": 600}}])
    history = b.get("history") if isinstance(b.get("history"), list) else []
    lang = b.get("language_name") if isinstance(b.get("language_name"), str) and len(b.get("language_name")) <= 40 else "English"
    state = b.get("state") if isinstance(b.get("state"), dict) else {}
    # the model call blocks on the network: run it off the event loop so other requests (audio) keep flowing
    return J(await run_in_threadpool(assistant.answer, q, state, lang, history))


@app.post("/api/tts")
async def api_tts(req: Request):
    """Reply text → MP3 in the visitor's language (cached). Errors are named so the page can fall back."""
    from . import tts
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    text = b.get("text") if isinstance(b.get("text"), str) else ""
    lang = b.get("lang") if isinstance(b.get("lang"), str) and len(b.get("lang")) <= 12 else ""
    if not text.strip():
        return bad([{"field": "text", "code": "required", "message": "Nothing to read aloud.", "params": {}}])
    if len(text) > tts.MAX_CHARS:
        return bad([{"field": "text", "code": "too_long", "message": f"Text: please keep it under {tts.MAX_CHARS} characters.", "params": {"max": tts.MAX_CHARS}}])
    try:
        audio, cached = await tts.synthesize(text, lang)
    except tts.TTSError as e:
        return bad([{"field": "lang" if e.code in ("bad_language", "no_voice") else None, "code": e.code, "message": str(e), "params": {}}], e.status)
    return Response(audio, media_type="audio/mpeg", headers={"Cache-Control": "private, max-age=86400", "X-TTS-Cache": "hit" if cached else "miss"})


@app.post("/api/case-summary")
async def api_case_summary(req: Request):
    b = await body_of(req)
    if isinstance(b, JSONResponse):
        return b
    person, errs = person_from_request(b)
    if errs:
        return bad(errs)
    text = case_summary(person, b.get("booking"), b.get("selection"))
    name = (person.get("full_name") or "customer").replace(" ", "_")
    return PlainTextResponse(text, headers={"Content-Disposition": f'attachment; filename="saffron-case-{name}.txt"'})


def case_summary(person, booking=None, selection=None) -> str:
    n, rec = assess(person), recommend(person)
    inr = pricing.inr
    L = ["INSURE BY SAFFRON — CASE SUMMARY", f"Prepared {datetime.now():%d %b %Y %H:%M} · advisor calendar from {advisors.start_date()}", "",
         "Saffron Life and its products are fictional (ZENITH '26 hackathon). Illustrative figures only — not a quote or advice.", "",
         "CUSTOMER",
         f"  {person.get('full_name') or 'Customer'}, {person['age']}, {person.get('city') or ''} · {person.get('employment_type', '').replace('_', ' ')}",
         f"  Income {inr(person.get('annual_income_inr') or 0)} a year · household costs {inr(person.get('monthly_household_expenses_inr') or 0)} a month",
         f"  Children {len(person.get('children_ages') or [])} · parents supported {len(person.get('parent_ages') or [])} · "
         f"{'spouse' if person.get('spouse_age') is not None else 'no spouse'}", "",
         "NEEDS (Net Needs approach)"]
    L += [f"  {l['label']:<34}{inr(l['amount']):>16}" for l in n["lines"]]
    L += [f"  {'Total need':<34}{inr(n['total_need']):>16}", f"  {'Less savings and investments':<34}{inr(n['assets_total']):>16}",
          f"  {'Less existing cover':<34}{inr(n['existing_total']):>16}", f"  {'Gap':<34}{inr(n['gap']):>16}",
          f"  {'Recommended new cover':<34}{inr(n['recommended_cover']):>16}",
          f"  Human Life Value cross-check: {inr(n['hlv']['value'])}", ""]
    L.append("RECOMMENDATION")
    for i in rec["basket"]:
        q = i["quote"]
        L.append(f"  {i['product_name']}: {inr(i['sum_assured'])} for {i['term']} years, {inr(q['total_instalment'])} a month")
    if not rec["basket"]:
        L += [f"  {x['message']}" for x in rec["notes"] + rec["reasons"]]
    if selection:
        q = selection.get("quote") or {}
        L += ["", "CUSTOMER'S CHOICE (plan sandbox)",
              f"  {selection.get('product_name') or q.get('product_name', '')}: {inr(q.get('sum_assured') or 0)} for {q.get('term', '?')} years, "
              f"paying {str(q.get('ppo', '')).replace('_', ' ')} · {inr(q.get('total_instalment') or 0)} {q.get('mode', 'monthly').replace('_', '-')}"]
        L += [f"  + {r.get('name', r.get('rider_id'))}: {inr(r.get('sum_assured') or 0)} · {inr(r.get('instalment') or 0)}" for r in q.get("riders") or [] if r.get("instalment")]
        if q.get("return_of_premium"):
            L.append(f"  Base premiums back at {q['return_of_premium']['at_age']}: {inr(q['return_of_premium']['amount'])}")
        L += [f"  Adjusted by the engine: {a['message']}" for a in q.get("adjustments") or []]
    if booking:
        L += ["", "CONSULTATION", f"  {booking.get('advisor_name')} · {booking.get('slot_start', '').replace('T', ' ')} IST · {booking.get('mode')}",
              f"  Booking {booking.get('booking_id')}"]
    L += ["", "Free-look: 30 days from receiving the policy to review and cancel (IRDAI)."]
    return "\n".join(L) + "\n"


# the site itself — only its public folders, never backend/, state/ or the planning files
for _d in ("css", "js", "assets", "i18n"):
    if (ROOT / _d).is_dir():
        app.mount(f"/{_d}", StaticFiles(directory=str(ROOT / _d)), name=_d)


@app.get("/", include_in_schema=False)
@app.get("/index.html", include_in_schema=False)
def site_index():
    return FileResponse(ROOT / "index.html")
