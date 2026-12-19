"""The Saffron assistant: grounded answers about the visitor's own numbers, in their language.

Two paths, same contract  ->  {"parts" or "reply", "actions", "mode"}:

* model:   Gemini (free tier) or Claude, each with a manual tool loop. Every rupee figure in a reply must come from an engine tool
           (assess_family, quote_plan, check_plans, what_if, find_advisors); the system prompt carries the
           data pack (14 plans, 5 riders, the glossary with its IRDAI facts, the claims rules) so the model
           has nothing to invent. Buttons come from the add_action tool and are executed by the page.
* offline: no model key (or the call fails): an intent matcher answers from the same engine and the
           glossary. Replies are translation keys + values, so the page renders them in its language.
"""
from __future__ import annotations

import json
import re
import sys

from . import advisors, eligibility, gemini, groq, llm, pricing, whatif
from .data import DATA
from .needs import assess
from .person import person_from_request
from .recommend import recommend

MAX_TURNS = 6
PRODUCT_IDS = {p["product_id"] for p in DATA.products}
ACTION_KINDS = ("open_plan", "set_cover", "set_term", "add_rider", "run_whatif", "book_advisor", "open_section")
SECTIONS = ("stage-1", "stage-2", "stage-3", "stage-4", "plans", "learn", "claims")


# ---------------- money, the way the page writes it ----------------

def short(n) -> str:
    n = int(n)
    if n >= 10_000_000:
        return f"₹{n / 10_000_000:.2f}".rstrip("0").rstrip(".") + " Cr"
    if n >= 100_000:
        return f"₹{n / 100_000:.2f}".rstrip("0").rstrip(".") + " L"
    return pricing.inr(n)


# ---------------- grounding: the data pack, compact ----------------

def grounding() -> str:
    lines = ["# Saffron Life catalogue (fictional, from the ZENITH '26 data pack)", ""]
    for p in DATA.products:
        lines.append(f"- {p['product_name']} [{p['product_id']}], {p['product_type']}: {p['plain_language_summary']} "
                     f"Entry age {p['min_entry_age']}-{p['max_entry_age']}. NRIs: {'yes' if str(p.get('nri_eligible')).lower() in ('true', '1', 'yes') else 'no'}. "
                     f"Features: {p.get('key_features') or '-'} Exclusions: {p.get('key_exclusions') or '-'}")
    lines += ["", "# Riders"]
    for r in DATA.riders.values():
        lines.append(f"- {r['rider_name']} [{r['rider_id']}]: {r['benefit']}")
    lines += ["", "# Glossary ([IRDAI] marks real Indian regulatory facts; everything about Saffron is fictional)"]
    for g in DATA.glossary:
        lines.append(f"- {g['term']}: {'[IRDAI] ' if g['irdai'] else ''}{plain(g['definition'])}")
    return "\n".join(lines)


def grounding_compact() -> str:
    """A shorter catalogue for free tiers with small per-minute token limits (Groq): plan summaries and ages,
    rider names, and the first sentence of each glossary entry. Prices and eligibility still come from tools."""
    lines = ["# Saffron Life catalogue (fictional)", ""]
    for p in DATA.products:
        lines.append(f"- {p['product_name']} [{p['product_id']}], {p['product_type']}, ages {p['min_entry_age']}-{p['max_entry_age']}: "
                     f"{p['plain_language_summary']}")
    lines += ["", "# Riders"] + [f"- {r['rider_name']} [{r['rider_id']}]" for r in DATA.riders.values()]
    lines += ["", "# Glossary ([IRDAI] = real Indian regulatory fact)"]
    for g in DATA.glossary:
        first = re.split(r"(?<=[.;])\s", plain(g["definition"]), maxsplit=1)[0][:160]
        lines.append(f"- {g['term']}: {'[IRDAI] ' if g['irdai'] else ''}{first}")
    return "\n".join(lines)


_GROUNDING = {}


def _ground(compact: bool = False):
    if compact not in _GROUNDING:
        _GROUNDING[compact] = grounding_compact() if compact else grounding()
    return _GROUNDING[compact]


RULES = """You are the Saffron assistant on "insure by saffron", a life-cover needs finder. You help one visitor
understand their own numbers and choices, warmly and plainly, like a patient friend who knows insurance.

Rules:
- Language: reply in the language AND script of the visitor's latest message, whether typed or spoken. If they
  mix languages (Hinglish, Tenglish, Tanglish: an Indian language written in Latin letters, or mixed with
  English), reply in that same natural mix and script. Only if the latest message gives no clue (just a number,
  a plan name, "ok") reply in {language}, the language the site is set to.
- Answer what they actually asked, directly, in your first sentence, using their own numbers from the tools.
  Don't repeat a summary you already gave earlier in the conversation unless they ask for it again; build on
  what was said instead (compare, explain why, suggest the next step). A follow-up like "and for 20 years?"
  refers to the plan and numbers already being discussed.
- Replies may be read aloud: plain sentences, no markdown, bullets, symbols or emoji.
- Keep plan names, rider names and rupee amounts exactly as the tools give them; write
  amounts in Indian style (lakh/crore, e.g. "₹1.05 Cr", "₹28 L", "₹992"). Never convert to other currencies.
- Every rupee figure, age limit or premium you state must come from a tool result in this conversation or
  from the catalogue below. If you don't have it, call the tool. Never estimate or round a price yourself.
- Use tools for the visitor's own situation: assess_family for cover needed, quote_plan for prices,
  check_plans for what they can buy, what_if for life changes, find_advisors for people to talk to.
- Offer at most two next steps as buttons with add_action (e.g. open a plan, set the cover slider, run a
  what-if, book an advisor). Don't describe the buttons in the text.
- Keep replies under 120 words, no headings, no tables. One short paragraph or a few short lines.
- Greetings and thanks get one warm short line and an offer to help, not a summary of their cover.
- Saffron Life and its plans are fictional and prices are illustrative; say so when you quote a price.
- You are not a licensed advisor. For medical underwriting, tax or claims decisions, suggest booking an
  advisor. Don't give investment advice beyond what the catalogue says.
- If the visitor hasn't filled in their details yet, say so kindly and offer to open Step 1.
- Answer any general question directly, even one that isn't about their own numbers: what a word means
  ("what is jargon", "what is a rider"), how a plan works ("explain Kesaro Return"), how claims or the free-look
  period work. Use the glossary and catalogue below for these; call a tool only when the answer depends on
  the visitor's own details, prices, eligibility, a life change or advisors. Never answer "I didn't catch
  that": if a question is unclear, give your best helpful reading of it and ask one short follow-up.
"""

TOOLS = [
    {"name": "assess_family", "description": "The visitor's cover need from the engine: family need, savings counted, existing cover, the gap, recommended cover, suggested plan and its monthly price, and the human-life-value ceiling. Takes no input; uses the visitor's current details.",
     "input_schema": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "quote_plan", "description": "Exact illustrative price for one Saffron plan for this visitor, with any automatic adjustments (caps) the engine made and whether the basket stays within the rules.",
     "input_schema": {"type": "object", "properties": {
         "product_id": {"type": "string", "description": "Plan id from the catalogue, e.g. PRD-X4CBUF"},
         "sum_assured": {"type": "integer", "description": "Cover in rupees; omit to use the recommended cover"},
         "term": {"type": "integer", "description": "Policy term in years; omit for the engine's choice"},
         "riders": {"type": "array", "items": {"type": "string"}, "description": "Rider ids to add"},
         "mode": {"type": "string", "enum": ["monthly", "quarterly", "half_yearly", "annual"]}},
         "required": ["product_id"], "additionalProperties": False}},
    {"name": "check_plans", "description": "Which of the 14 plans this visitor can and cannot buy, with the reason for each one they can't.",
     "input_schema": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "what_if", "description": "Before/after cover gap and price for a life change. Use a preset when one fits, else describe the change in text (e.g. 'my salary becomes 30 lakh').",
     "input_schema": {"type": "object", "properties": {
         "preset": {"type": "string", "enum": list(whatif.PRESETS.keys())},
         "text": {"type": "string"}}, "additionalProperties": False}},
    {"name": "find_advisors", "description": "Advisors ranked language first, with their next free slot.",
     "input_schema": {"type": "object", "properties": {
         "language": {"type": "string", "description": "e.g. Hindi, Tamil, English"},
         "specialisation": {"type": "string", "enum": ["term_protection", "child_planning", "retirement_planning", "ulip_and_investments", "nri_clients", "senior_citizens", "home_loan_protection", "high_net_worth", "women_and_homemakers", "first_time_buyers", "business_owners", "gig_and_self_employed", "endowment_and_savings", "whole_life_and_legacy", "claims_and_policy_servicing"]}},
         "additionalProperties": False}},
    {"name": "add_action", "description": "Attach a button to your reply that the page will run when tapped.",
     "input_schema": {"type": "object", "properties": {
         "kind": {"type": "string", "enum": list(ACTION_KINDS)},
         "label": {"type": "string", "description": "Short button text in the reply language"},
         "product_id": {"type": "string"}, "value": {"type": "integer"}, "rider_id": {"type": "string"},
         "preset": {"type": "string"}, "text": {"type": "string"}, "advisor_id": {"type": "string"},
         "section": {"type": "string", "enum": list(SECTIONS)}},
         "required": ["kind", "label"], "additionalProperties": False}},
]


# ---------------- tools (pure engine calls) ----------------

class Ctx:
    def __init__(self, state: dict):
        self.state = state or {}
        self.person, self.person_errors = (None, [])
        if self.state.get("person") or self.state.get("profile_id"):
            self.person, self.person_errors = person_from_request({k: self.state[k] for k in ("person", "profile_id") if self.state.get(k)})
        self.selection = self.state.get("selection") or {}
        self.actions: list[dict] = []
        self._rec = None

    def rec(self):
        if self._rec is None and self.person:
            self._rec = (assess(self.person), recommend(self.person))
        return self._rec


NO_PERSON = {"error": "no_details", "message": "The visitor hasn't entered their details yet. Offer to open Step 1 (open_section stage-1)."}


def t_assess(ctx: Ctx, _):
    if not ctx.person:
        return NO_PERSON
    a, r = ctx.rec()
    b = r["basket"][0] if r["basket"] else None
    return {"total_need": short(a["total_need"]), "savings_counted": short(a["assets_total"]), "existing_cover": short(a["existing_total"]),
            "gap": short(a["gap"]), "recommended_cover": short(r["recommended_cover"]), "status": r["status"],
            "suggested_plan": b and {"product_id": b["product_id"], "name": b["product_name"], "cover": short(b["sum_assured"]), "term_years": b["term"],
                                     "monthly": short(b["quote"]["total_instalment"])},
            "human_life_value": short(a["hlv"]["value"]) if a.get("hlv", {}).get("value") is not None else None,
            "lines": [{"what": l.get("label") or l.get("key"), "amount": short(l["amount"])} for l in a["lines"] if l.get("amount")],
            "notes": [n.get("message") for n in r.get("notes", []) if isinstance(n, dict)][:3]}


def t_quote(ctx: Ctx, i):
    if not ctx.person:
        return NO_PERSON
    pid = i.get("product_id")
    if pid not in PRODUCT_IDS:
        return {"error": "unknown_product", "message": "Use a product_id from the catalogue."}
    p = ctx.person
    sa = i.get("sum_assured") or (ctx.rec()[1]["recommended_cover"] or None)
    q = pricing.quote(pid, p["age"], p["gender"], p["smoker_status"], sum_assured=sa, term=i.get("term"), riders=i.get("riders") or [], mode=i.get("mode") or "monthly")
    if not q.get("ok"):
        return {"ok": False, "reasons": [e.get("message") for e in q.get("errors", [])]}
    el = eligibility.check_basket(p, [{"product_id": pid, "sum_assured": q.get("sum_assured") or 0, "term": q["term"], "ppo": q["ppo"]}])
    return {"ok": True, "plan": q["product_name"], "cover": short(q.get("sum_assured") or 0), "term_years": q["term"], "mode": q["mode"],
            "instalment": short(q["total_instalment"]), "riders": [{"name": r.get("rider_name"), "cover": short(r.get("sum_assured") or 0), "instalment": short(r.get("instalment") or 0)} for r in q.get("riders", [])],
            "adjusted": [a.get("message") for a in q.get("adjustments", [])], "within_rules": el.get("ok", True),
            "rule_problems": [e.get("message") for e in el.get("errors", [])], "disclaimer": q.get("disclaimer")}


def t_check(ctx: Ctx, _):
    if not ctx.person:
        return NO_PERSON
    r = ctx.rec()[1]
    names = {p["product_id"]: p["product_name"] for p in DATA.products}
    return {"can_buy": [names[x] for x in r["eligible"]],
            "cannot_buy": [{"plan": x["product_name"], "why": x["errors"][0]["message"]} for x in r["ineligible"]]}


def t_whatif(ctx: Ctx, i):
    if not ctx.person:
        return NO_PERSON
    if not i.get("preset") and not (i.get("text") or "").strip():
        return {"error": "need_change", "message": "Give a preset or a text description."}
    w = whatif.run(ctx.person, preset=i.get("preset"), text=i.get("text"))
    if not w["ok"]:
        return {"ok": False, "reasons": [e.get("message") for e in w["errors"]]}
    side = lambda s: {"gap": short(s["gap"]), "cover": short(s["cover"]), "monthly": short(s["monthly_premium"] or 0), "plan": s.get("product_name")}
    return {"ok": True, "change": w["change"], "before": side(w["before"]), "after": side(w["after"])}


def t_advisors(ctx: Ctx, i):
    lang = i.get("language") or (ctx.person or {}).get("preferred_language") or ctx.state.get("language_name")
    out = []
    for a in advisors.rank(lang, i.get("specialisation"), None)[:3]:
        slots = advisors.open_slots(a["advisor_id"])
        out.append({"advisor_id": a["advisor_id"], "name": a["advisor_name"], "languages": a["languages"], "rating": a.get("rating"),
                    "years": a.get("years_experience"), "next_slot": slots[0]["slot_start"] if slots else None})
    return {"advisors": out, "note": f"Bookable from {advisors.start_date()} onwards."}


def t_action(ctx: Ctx, i):
    kind = i.get("kind")
    if kind not in ACTION_KINDS:
        return {"error": "bad_kind"}
    if kind == "open_plan" and i.get("product_id") not in PRODUCT_IDS:
        return {"error": "unknown_product"}
    if kind == "open_section" and i.get("section") not in SECTIONS:
        return {"error": "bad_section"}
    if len(ctx.actions) >= 3:
        return {"error": "too_many", "message": "Two or three buttons are enough."}
    a = {k: v for k, v in i.items() if v not in (None, "")}
    a["label"] = str(a.get("label", ""))[:48]
    ctx.actions.append(a)
    return {"ok": True}


RUN = {"assess_family": t_assess, "quote_plan": t_quote, "check_plans": t_check, "what_if": t_whatif, "find_advisors": t_advisors, "add_action": t_action}


def state_note(ctx: Ctx) -> str:
    bits = []
    if ctx.person:
        p = ctx.person
        bits.append(f"Visitor: {p.get('full_name') or 'not named'}, age {p['age']}, {p['gender']}, {p.get('city')}, {p['residency_status']}, "
                    f"{p['employment_type']}, income {short(p['annual_income_inr'])}/yr, children {p.get('children_ages') or 'none'}, "
                    f"tobacco: {p['smoker_status']}, budget {short(p['monthly_premium_budget_inr']) + '/month' if p.get('monthly_premium_budget_inr') else 'not given'}.")
    else:
        bits.append("Visitor has not entered details yet.")
    if ctx.selection.get("product_id"):
        s = ctx.selection
        bits.append(f"In the plan sandbox they chose {s.get('product_id')} with cover {short(s.get('sum_assured') or 0)}, term {s.get('term')}, riders {s.get('riders') or 'none'}.")
    if ctx.state.get("stage"):
        bits.append(f"They are on step {ctx.state['stage']} of 4.")
    return " ".join(bits)


# ---------------- model path ----------------

def _blocks(content):
    out = []
    for b in content:
        out.append(b.model_dump() if hasattr(b, "model_dump") else b)
    return out


def ask_model(question: str, ctx: Ctx, language: str, history: list[dict], providers: list[str] | None = None) -> dict:
    """Every configured provider in order (Gemini, then Groq, then Claude). A provider that raises (quota, retired
    model, network) or gives no answer is logged and the next one is tried at once. → the first good reply,
    with "tried" listing the failures before it; or {"ok": False, "tried": [...]} when all of them failed."""
    tried = []
    for p in (llm.chain() if providers is None else providers):
        run = {"gemini": ask_gemini, "groq": ask_groq}.get(p, ask_claude)
        attempt = Ctx(ctx.state)                     # fresh: buttons from a failed attempt are not kept
        try:
            r = run(question, attempt, language, history)
        except Exception as e:
            why = e.reason() if isinstance(e, (gemini.GeminiError, groq.GroqError)) else \
                {"provider": p, "status": getattr(e, "status_code", None), "message": f"{type(e).__name__}: {str(e)[:200]}"}
            tried.append(why)
            print(f"[saffron.assistant] {p} failed, trying the next provider: {json.dumps(why, ensure_ascii=False)}", file=sys.stderr, flush=True)
            continue
        if r.get("ok") and r.get("reply"):
            r["model"] = r.pop("model_label", None) or llm.name(p)
            if tried:
                r["tried"] = tried
                r["fallback_reason"] = tried[0]
            return r
        tried.append({"provider": p, "reason": r.get("reason", "empty")})
        print(f"[saffron.assistant] {p} gave no answer ({r.get('reason', 'empty')}), trying the next provider", file=sys.stderr, flush=True)
    return {"ok": False, "tried": tried}


def _run_tool(ctx: Ctx, name: str, args: dict):
    fn = RUN.get(name)
    try:
        return fn(ctx, args or {}) if fn else {"error": "unknown_tool"}
    except Exception as e:  # an engine bug must not break the chat; the model is told and can recover
        return {"error": "engine_error", "message": str(e)[:200]}


def ask_gemini(question: str, ctx: Ctx, language: str, history: list[dict]) -> dict:
    system = RULES.format(language=language) + "\n\n" + _ground() + "\n\nCurrent journey: " + state_note(ctx)
    contents = []
    turns = [("model" if m["role"] == "assistant" else "user", str(m["text"]).strip()[:1200])
             for m in history[-8:] if m.get("role") in ("user", "assistant") and str(m.get("text") or "").strip()]
    for role, text in turns + [("user", question.strip())]:
        if not contents and role != "user":
            continue                                   # Google wants the conversation to open with the visitor
        if contents and contents[-1]["role"] == role:  # and turns to alternate: merge back-to-back turns
            if contents[-1]["parts"][0]["text"] != text:
                contents[-1]["parts"][0]["text"] += "\n" + text
            continue
        contents.append({"role": role, "parts": [{"text": text}]})
    for _ in range(MAX_TURNS):
        content, status = gemini.candidate(gemini.generate(system, contents, tools=TOOLS))
        if status == "blocked":
            return {"ok": False, "reason": "refusal"}
        if status != "ok":
            return {"ok": False, "reason": "empty"}
        contents.append({"role": "model", "parts": content["parts"]})   # unchanged: keeps thought signatures
        calls = [p["functionCall"] for p in content["parts"] if p.get("functionCall")]
        if not calls:
            return {"ok": True, "reply": gemini.text_of(content), "actions": ctx.actions, "mode": "model"}
        parts = []
        for c in calls:
            res = _run_tool(ctx, c.get("name"), c.get("args"))
            fr = {"name": c.get("name"), "response": {"result": json.loads(json.dumps(res, ensure_ascii=False, default=str))}}
            if c.get("id"):
                fr["id"] = c["id"]
            parts.append({"functionResponse": fr})
        contents.append({"role": "user", "parts": parts})
    return {"ok": False, "reason": "too_many_steps"}


def ask_groq(question: str, ctx: Ctx, language: str, history: list[dict]) -> dict:
    # compact catalogue: Groq's free tier counts tokens per minute, and the tool loop resends the prompt each step
    system = RULES.format(language=language) + "\n\n" + _ground(compact=True) + "\n\nCurrent journey: " + state_note(ctx)
    messages = [{"role": "system", "content": system}]
    messages += [{"role": m["role"], "content": str(m["text"]).strip()[:1200]} for m in history[-8:]
                 if m.get("role") in ("user", "assistant") and str(m.get("text") or "").strip()]
    messages.append({"role": "user", "content": question.strip()})
    models = None
    for _ in range(MAX_TURNS):
        msg = groq.chat(messages, tools=TOOLS, models=models)
        models = [msg.get("model")] if msg.get("model") else None    # stay on the model that answered
        calls = msg.get("tool_calls") or []
        if not calls:
            text = (msg.get("content") or "").strip()
            if not text:
                return {"ok": False, "reason": "empty"}
            return {"ok": True, "reply": text, "actions": ctx.actions, "mode": "model", "model_label": groq.label(msg.get("model") or groq.model())}
        messages.append({"role": "assistant", "content": msg.get("content") or "", "tool_calls": calls})
        for c in calls:
            fn = c.get("function") or {}
            try:
                args = json.loads(fn.get("arguments") or "{}") or {}
            except ValueError:
                args = None
            res = _run_tool(ctx, fn.get("name"), args) if isinstance(args, dict) else {"error": "invalid_json", "message": "Arguments were not valid JSON."}
            messages.append({"role": "tool", "tool_call_id": c.get("id"), "name": fn.get("name"),
                             "content": json.dumps(res, ensure_ascii=False, default=str)})
    return {"ok": False, "reason": "too_many_steps"}


def ask_claude(question: str, ctx: Ctx, language: str, history: list[dict]) -> dict:
    system = [{"type": "text", "text": RULES.format(language=language) + "\n\n" + _ground(), "cache_control": {"type": "ephemeral"}},
              {"type": "text", "text": "Current journey: " + state_note(ctx)}]
    messages = [{"role": m["role"], "content": str(m["text"])[:1200]} for m in history[-8:] if m.get("role") in ("user", "assistant") and m.get("text")]
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    messages.append({"role": "user", "content": question})
    for _ in range(MAX_TURNS):
        resp = llm.create(max_tokens=4000, system=system, tools=TOOLS, messages=messages, output_config={"effort": "low"})
        if resp.stop_reason == "refusal":
            return {"ok": False, "reason": "refusal"}
        messages.append({"role": "assistant", "content": _blocks(resp.content)})
        uses = [b for b in resp.content if getattr(b, "type", None) == "tool_use"]
        if resp.stop_reason != "tool_use" or not uses:
            text = "\n".join(b.text for b in resp.content if getattr(b, "type", None) == "text").strip()
            return {"ok": True, "reply": text, "actions": ctx.actions, "mode": "model"}
        results = []
        for u in uses:
            res = _run_tool(ctx, u.name, u.input)
            results.append({"type": "tool_result", "tool_use_id": u.id, "content": json.dumps(res, ensure_ascii=False, default=str),
                            **({"is_error": True} if isinstance(res, dict) and res.get("error") else {})})
        messages.append({"role": "user", "content": results})
    return {"ok": False, "reason": "too_many_steps"}


# ---------------- offline path ----------------

WHATIF_WORDS = [
    ("job_loss", r"\b(lose|lost|losing)\b.*\bjob|job loss|laid off|unemploy"),
    ("second_child", r"second child|another (child|baby)|new baby|have a baby"),
    ("salary_jump", r"salary|pay rise|raise|hike|promotion"),
    ("loan_prepaid", r"prepa|pay off|paid off|close (my|the) loan"),
    ("spouse_starts_working", r"(wife|husband|spouse|partner).*(start|begin|join).*(work|job)"),
    ("retire_at_55", r"retire (at|by) 55|retire early|early retirement"),
]


def P(key, en, **vars):
    return {"key": "as." + key, "en": en, "vars": vars}


def _norm(s):
    return re.sub(r"[^a-z0-9 ]+", " ", s.lower())


STOP = {"what", "is", "a", "an", "the", "does", "do", "mean", "means", "meaning", "of", "explain", "tell", "me", "about",
        "how", "my", "in", "to", "and", "for", "on", "it", "this", "that", "i", "you", "can", "please", "word", "term",
        "kya", "hai", "hota", "matlab", "ka", "ki", "ke", "with", "are", "was", "be", "its"}
# Everyday words people use for glossary terms (term names as in docs/glossary.md)
SYNONYMS = {
    "tenure": "Policy term", "duration": "Policy term", "beneficiary": "Nominee", "sum insured": "Sum assured (SA), or cover",
    "cover amount": "Sum assured (SA), or cover", "lapse": "Lapse and revival", "lapsed": "Lapse and revival",
    "revive": "Lapse and revival", "cooling off": "Free-look period", "cancel": "Free-look period", "money back": "Survival benefit",
    "refund": "Return of premium (ROP) term", "premium back": "Return of premium (ROP) term",
    "return of premium": "Return of premium (ROP) term", "rop": "Return of premium (ROP) term", "nav": "Fund / NAV",
    "hlv": "Human Life Value (HLV)", "add on": "Rider", "addon": "Rider", "csr": "Claim settlement ratio",
    "employer cover": "Group term life (employer cover)", "office insurance": "Group term life (employer cover)",
    "funeral": "Final expenses", "contestable": "Policy cannot be contested after 3 years", "section 45": "Policy cannot be contested after 3 years",
    "bonus": "Bonus", "medical test": "Underwriting", "medicals": "Underwriting",
}
DEFINE = r"\bwhat('s| is| are| does)\b|\bwhats\b|\bmean(s|ing)?\b|\bexplain\b|\bdefine\b|kya (hai|hota)|matlab"
PERSONAL = r"\b(my|mine|me|i|our|we|mera|meri|mujhe)\b"
GENERIC = {"plan", "cover", "insurance", "life", "term", "policy", "benefit", "period", "charge", "value", "rate"}
JARGON = r"\bjargon\b|insurance (words|terms|language)|\bglossary\b|difficult words|technical words|hard words"


def _stem(w: str) -> str:
    for suf in ("ies", "ing", "ed", "es", "s"):
        if len(w) > 4 and w.endswith(suf):
            return w[: -len(suf)] + ("y" if suf == "ies" else "")
    return w


def _words(text: str) -> set[str]:
    """Content words of a question (filler like "what is the term for" dropped)."""
    return {_stem(w) for w in _norm(text).split() if w not in STOP and len(w) > 1}


def _term_words(text: str) -> set[str]:
    """Every word of a glossary name counts, so "cover" alone doesn't match "Increasing cover term"."""
    return {_stem(w) for w in _norm(text).split() if w not in {"a", "an", "the", "of", "or", "and"} and len(w) > 1}


def _term(name: str):
    return next((g for g in DATA.glossary if g["term"].lower() == name.lower()), None)


def _close(word: str, vocab: set[str]) -> bool:
    import difflib
    return word in vocab or (len(word) >= 5 and bool(difflib.get_close_matches(word, vocab, n=1, cutoff=0.84)))


def _glossary_hit(q: str):
    """The glossary entry the question is about: everyday synonyms first, then term words (typos forgiven)."""
    nq = " " + _norm(q) + " "
    for phrase, name in SYNONYMS.items():
        if f" {phrase} " in nq:
            g = _term(name)
            if g:
                return g
    qw = _words(q)
    best, score = None, 0.0
    for g in DATA.glossary:
        tw = _term_words(g["term"])
        if not tw:
            continue
        hits = [w for w in tw if _close(w, qw)]
        s = len(hits) / len(tw) if any(w not in GENERIC for w in hits) else 0.0   # "plan" alone isn't "Endowment plan"
        if _norm(g["term"]).strip() in nq:
            s += 1
        if s > score:
            best, score = g, s
    return best if score >= 0.5 else None


def _nearest_terms(q: str, n: int = 3) -> list[dict]:
    """Glossary entries whose name or definition shares the most words with the question."""
    qw = _words(q)
    if not qw:
        return []
    scored = []
    for g in DATA.glossary:
        tw, dw = _term_words(g["term"]), _words(g["definition"])
        s = 2 * sum(1 for w in qw if _close(w, tw)) + sum(1 for w in qw if w in dw)
        if s:
            scored.append((s, g))
    scored.sort(key=lambda x: -x[0])
    return [g for _, g in scored[:n]]


def _plan_hit(q: str):
    """A plan named in the question, also by its distinctive words alone ("varnex single", "nanhika")."""
    nq = _norm(q)
    exact = [p for p in DATA.products if _norm(p["product_name"].replace("Saffron ", "")).strip() in nq]
    if exact:
        return max(exact, key=lambda p: len(p["product_name"]))     # "Varnex Wealth Limited Pay" over "Varnex Wealth"
    common = {"saffron", "cover", "plan", "par", "guaranteed", "term"}
    qw = set(nq.split())
    brands = {_norm(p["product_name"]).split()[1] for p in DATA.products}   # kesaro, amarvel, nanhika, sanvela, varnex
    if not qw & brands:
        return None                                    # "return of premium" is a word to explain, not a plan
    scored = []
    for p in DATA.products:
        words = [w for w in _norm(p["product_name"]).split() if w not in common]
        hit = sum(1 for w in words if w in qw)
        if hit:
            scored.append((hit, -len(words), p))
    scored.sort(key=lambda x: (-x[0], x[1]))
    if scored and (len(scored) == 1 or scored[0][0] > scored[1][0]):
        return scored[0][2]
    return None


def _define(g: dict) -> dict:
    return done([{"key": "gdef." + _slug(g["term"]), "en": plain(g["definition"]), "vars": {}, "head": g["term"],
                  "head_key": "gterm." + _slug(g["term"]), "irdai": g["irdai"]}],
                [{"kind": "open_section", "section": "learn", "label_key": "as.btn_learn", "label": "More words"}])


def _ask_buttons(terms: list[dict]) -> list[dict]:
    return [{"kind": "ask", "question": g["term"], "label_key": "gterm." + _slug(g["term"]), "label": g["term"]} for g in terms]


GREET = r"^\s*(hi|hello|hey|hii+|namaste|namaskar|vanakkam|sat sri akal|salaam|good (morning|afternoon|evening))\b[\s!.?,]*(there|saffron)?[\s!.?]*$"
THANKS = r"\b(thanks|thank you|thx|ty|dhanyavad|dhanyawad|shukriya|great,? thanks)\b"
COMPARE = r"compar|differen|\bvs\b|versus|which plan is (best|better|cheap)|best plan|cheapest|other (plans|options)|kaunsa plan|options"
ELIGIBLE = r"eligib|qualif|which plans can|what plans can|plans? (can|could) i (buy|get|take)|open to me|available (to|for) me|am i allowed"
RIDERS = r"\briders?\b|add-?ons?|extra (cover|benefit)"
# "walk me through the calculation", "how did you calculate my cover", "step by step" (not a price question)
WALK = r"walk (me )?through|step[- ]by[- ]step|calculation|how (do|did|does) (you|it|this) (work|calculate|get|arrive|come)|how (was|is) (it|this|that|my cover|my need) (worked|calculated|calculat)|(show|explain) (me )?(the|your) (maths|math|working|method|formula)|\bcalculate[ds]?\b.*\b(cover|need|gap)\b"
GAP_WHY = r"\bgap\b.*(why|how|explain|work|calculat)|(why|how) .*(gap|need)\b.*(big|high|so|calculat|work)|breakdown|explain (my|the) (gap|cover|need)|how (is|was|did) (my|the) (gap|cover|need)"


def _short_rider(name: str) -> str:
    return name.replace("Saffron Life ", "").replace(" Rider", "")


def _compare(ctx: Ctx):
    a, r = ctx.rec()
    cover = r["recommended_cover"]
    if not cover:
        return [P("covered", "Your savings and existing cover already meet your family's needs, so you don't need new cover today.")], []
    p, rows = ctx.person, []
    for pid in r["eligible"]:
        prod = DATA.product(pid)
        if prod["product_type"] != "Term Life":
            continue
        q = pricing.quote(pid, p["age"], p["gender"], p["smoker_status"], sum_assured=cover, mode="monthly")
        if q.get("ok"):
            rows.append((q["total_instalment"], q["product_name"]))
    rows.sort()
    if not rows:
        return [P("help2", "I didn’t quite catch that. I can compare plans for you, show which plans you can buy, explain how your gap is worked out, or tell you what a rider pays for.")], []
    parts = [P("compare_head", "For {cover} of cover, here is what each term plan open to you costs a month:", cover=cover)]
    parts += [P("compare_line", "{plan}: {price} a month", plan=name, price=price) for price, name in rows[:4]]
    return parts, [{"kind": "open_section", "section": "stage-3", "label_key": "as.btn_compare", "label": "Compare in the sandbox"}]


def _gap(ctx: Ctx):
    a, r = ctx.rec()
    parts = [P("gap", "Here is how your gap is worked out. Your family would need {need}. Your savings count for {assets} and you already have {existing} of cover, which leaves {gap}.",
               need=a["total_need"], assets=a["assets_total"], existing=a["existing_total"], gap=a["gap"])]
    return parts, [{"kind": "open_section", "section": "stage-2", "label_key": "as.btn_breakdown", "label": "Show the breakdown"}]


def _walk(ctx: Ctx):
    """The whole calculation in order: what the family would need, line by line, minus usable savings and
    cover already held, rounded to the cover we suggest; human life value as the cross-check."""
    a, r = ctx.rec()
    parts = [P("walk_intro", "Here is the calculation, step by step.")]
    parts.append(P("walk_needs", "1. What your family would need: {need} in all.", need=a["total_need"]))
    parts += [dict(P("walk_line", "{label}: {amt}", label=x["label"], amt=x["amount"]), label_key="line." + x["key"])
              for x in a["lines"] if x.get("amount")]
    parts.append(P("walk_assets", "2. Savings your family could use: {assets}. Retirement savings are left out, because they are kept for later.", assets=a["assets_total"]))
    parts.append(P("walk_existing", "3. Life cover you already have, including cover from your employer: {existing}.", existing=a["existing_total"]))
    if a["gap"] > 0:
        parts.append(P("walk_gap", "4. {need} − {assets} − {existing} = {gap} still short. Rounded up, that is {rec} of new cover.",
                       need=a["total_need"], assets=a["assets_total"], existing=a["existing_total"], gap=a["gap"], rec=a["recommended_cover"]))
    else:
        parts.append(P("walk_none", "4. Your savings and cover already meet what your family would need, so no new cover is needed today."))
    hlv = (a.get("hlv") or {}).get("value")
    if hlv:
        parts.append(P("walk_hlv", "As a cross-check, your human life value, the income your family would lose, is {hlv}.", hlv=hlv))
    return parts, [{"kind": "open_section", "section": "stage-2", "label_key": "as.btn_breakdown", "label": "Show the breakdown"}]


def _eligible(ctx: Ctx):
    r = ctx.rec()[1]
    if not r["ineligible"]:
        return [P("eligible_all", "You can buy all 14 Saffron plans.")], []
    parts = [P("eligible", "You can buy {n} of the 14 Saffron plans. The ones closed to you, and why:", n=len(r["eligible"]))]
    parts += [{"msg": x["errors"][0]} for x in r["ineligible"][:3]]
    return parts, []


def _riders(ctx: Ctx):
    sel = ctx.selection.get("product_id")
    r = ctx.rec()[1]
    pid = sel if sel in PRODUCT_IDS else (r["basket"][0]["product_id"] if r["basket"] else None)
    if not pid:
        return None
    prod = DATA.product(pid)
    names = [_short_rider(DATA.riders[x]["rider_name"]) for x in (prod.get("riders_allowed") or []) if x in DATA.riders]
    if not names:
        return None
    return [P("riders", "With {plan} you can add these riders: {riders}. Ask about any one to hear what it pays for.",
              plan=prod["product_name"], riders=", ".join(names))], [{"kind": "open_plan", "product_id": pid, "label_key": "as.btn_plan", "label": "Open this plan"}]


def offline(question: str, ctx: Ctx) -> dict:
    q = question.lower().strip()
    parts, acts = [], []

    if re.search(GREET, q):
        return done([P("greet", "Hello. Ask me how much cover your family needs, what a plan costs, or what an insurance word means.")], [])
    if re.search(THANKS, q) and len(q) < 40:
        return done([P("thanks", "You’re welcome. Ask me anything else about your cover, plans or advisors.")], [])

    if re.search(WALK, q) and not re.search(r"premium|price|per month|a month|monthly|emi", q):
        if not ctx.person:
            return no_person()
        return done(*_walk(ctx))

    # "what is X" about a word (not about "my" own numbers or a plan by name) goes straight to the glossary
    if re.search(DEFINE, q) and not re.search(PERSONAL, q) and not _plan_hit(q):
        g = _glossary_hit(question)
        if g:
            return _define(g)

    for preset, rx in WHATIF_WORDS:
        if re.search(rx, q):
            if not ctx.person:
                break
            w = whatif.run(ctx.person, preset=preset)
            if w["ok"]:
                b, a = w["before"], w["after"]
                parts.append(P("whatif", "{change}. Your cover gap goes from {gap_before} to {gap_after}, and the suggested plan from {price_before} to {price_after} a month.",
                               change=w["change"][0], gap_before=b["gap"], gap_after=a["gap"], price_before=b["monthly_premium"] or 0, price_after=a["monthly_premium"] or 0))
                parts[-1]["preset"] = preset
                acts.append({"kind": "run_whatif", "preset": preset, "label_key": "as.btn_whatif", "label": "See it side by side"})
                return done(parts, acts)

    hit = _plan_hit(q)
    named = [hit] if hit else []
    if re.search(COMPARE, q) and len(named) != 1:
        if not ctx.person:
            return no_person()
        return done(*_compare(ctx))
    if re.search(ELIGIBLE, q) and not named:
        if not ctx.person:
            return no_person()
        return done(*_eligible(ctx))

    for p in named:
        if True:
            parts.append({"key": "plan.summary." + p["product_id"], "en": p["plain_language_summary"], "vars": {}, "head": p["product_name"]})
            if ctx.person:
                el = next((x for x in ctx.rec()[1]["ineligible"] if x["product_id"] == p["product_id"]), None)
                if el:
                    parts.append({"msg": el["errors"][0]})
            acts.append({"kind": "open_plan", "product_id": p["product_id"], "label_key": "as.btn_plan", "label": "Open this plan"})
            return done(parts, acts)

    for r in DATA.riders.values():
        name = r["rider_name"].lower().replace(" rider", "")
        if name in q or (("critical" in q and "critical" in name) or ("waiver" in q and "waiver" in name) or ("accident" in q and "accidental death" in name)):
            parts.append({"key": "rider.benefit." + r["rider_id"], "en": r["benefit"], "vars": {}, "head": r["rider_name"], "head_key": "rider.name." + r["rider_id"]})
            return done(parts, acts)

    if re.search(RIDERS, q) and ctx.person:
        got = _riders(ctx)
        if got:
            return done(*got)

    if re.search(r"advis|book|talk to|speak to|call|human|agent", q):
        lang = (ctx.person or {}).get("preferred_language") or ctx.state.get("language_name")
        top = advisors.rank(lang, None, None)[:1]
        if top:
            a = top[0]
            slots = advisors.open_slots(a["advisor_id"])
            parts.append(P("advisor", "{name} speaks {langs} and has {years} years' experience. The next free time is {slot}.",
                           name=a["advisor_name"], langs=", ".join(a["languages"]), years=a.get("years_experience"), slot=(slots[0]["slot_start"] if slots else "-")))
            acts.append({"kind": "book_advisor", "advisor_id": a["advisor_id"], "label_key": "as.btn_book", "label": "Book this advisor"})
            return done(parts, acts)

    if re.search(r"claim|die|death|nominee", q) and not re.search(r"how much|cover|need", q):
        parts.append(P("claim", "Your nominee tells the insurer and sends the papers on the claims checklist. Under IRDAI rules, a death claim must be settled within 15 days of being reported, or within 45 days if it needs investigation."))
        acts.append({"kind": "open_section", "section": "claims", "label_key": "as.btn_claims", "label": "Open the claims checklist"})
        return done(parts, acts)

    if re.search(GAP_WHY, q):
        if not ctx.person:
            return no_person()
        return done(*_gap(ctx))

    if re.search(r"how much|cover|enough|need|sum assured|gap|kitna|kitni", q) and not _glossary_hit(q):
        if not ctx.person:
            return no_person()
        a, r = ctx.rec()
        b = r["basket"][0] if r["basket"] else None
        if r["status"] == "covered" or not b:
            parts.append(P("covered", "Your savings and existing cover already meet your family's needs, so you don't need new cover today."))
        else:
            parts.append(P("cover", "Your family would need {need} in all. After your savings and the {existing} cover you already have, the gap is {gap}. We suggest {plan} for {cover} at {price} a month.",
                           need=a["total_need"], existing=a["existing_total"], gap=a["gap"], plan=b["product_name"], cover=b["sum_assured"], price=b["quote"]["total_instalment"]))
            acts.append({"kind": "open_section", "section": "stage-2", "label_key": "as.btn_breakdown", "label": "Show the breakdown"})
        return {**done(parts, acts), "_generic": True}

    if re.search(r"price|premium|cost|cheap|expens|afford|pay", q) and not (re.search(DEFINE, q) and not re.search(PERSONAL, q) and _glossary_hit(q)):
        if not ctx.person:
            return no_person()
        b = ctx.rec()[1]["basket"]
        if b:
            parts.append(P("price", "{plan} for {cover} over {term} years costs {price} a month. Prices are illustrative; Saffron Life is fictional.",
                           plan=b[0]["product_name"], cover=b[0]["sum_assured"], term=b[0]["term"], price=b[0]["quote"]["total_instalment"]))
            acts.append({"kind": "open_section", "section": "stage-3", "label_key": "as.btn_sandbox", "label": "Try other prices"})
            return {**done(parts, acts), "_generic": True}

    if re.search(JARGON, q):
        parts.append(P("jargon", "Jargon is the special wording insurers use, like sum assured, rider or free-look period. The Learn section explains 54 of these words in plain language, and you can ask me about any of them."))
        acts += _ask_buttons([g for g in (_term("Sum assured (SA), or cover"), _term("Rider")) if g])
        acts.append({"kind": "open_section", "section": "learn", "label_key": "as.btn_learn", "label": "More words"})
        return done(parts, acts)

    g = _glossary_hit(question)
    if g:
        return _define(g)

    near = _nearest_terms(question)
    if near:   # never a dead end: offer the closest words it does know
        parts.append(P("suggest", "I'm answering offline right now, so I can't cover that exactly. These are the closest topics I know; tap one, or ask about your cover, a plan's price or any plan by name."))
        return done(parts, _ask_buttons(near))
    parts.append(P("help", "I can explain your cover, prices, plans and insurance words, try a life change, or find an advisor in your language. Try: “How much cover do I need?”"))
    return {**done(parts, acts), "_generic": True}


def _keys(r: dict) -> list[str]:
    return [p.get("key") or (p.get("msg") or {}).get("code", "") for p in r.get("parts", [])]


def vary(r: dict, ctx: Ctx, history: list) -> dict:
    """Offline answers don't repeat themselves: an answer given in either of the last two replies turns to a new
    angle on the same question (cover → how the gap is worked out → the plans compared; help → a second line)."""
    recent = [m["keys"] for m in [m for m in (history or []) if m.get("role") == "assistant"][-2:] if isinstance(m.get("keys"), list)]
    # only generic questions rotate; an explicit request (compare, why the gap, a plan, a word) is always answered
    if r.pop("_generic", False) is False or _keys(r) not in recent:
        return r
    first = (r.get("parts") or [{}])[0].get("key")
    if first in ("as.cover", "as.price", "as.gap", "as.compare_head") and ctx.person:
        for alt in (done(*_gap(ctx)), done(*_compare(ctx)), offline("how much cover do i need", ctx)):
            alt.pop("_generic", None)
            if _keys(alt) not in recent:
                return alt
    if first in ("as.help", "as.help2"):
        alt = done([P("help2", "I didn’t quite catch that. I can compare plans for you, show which plans you can buy, explain how your gap is worked out, or tell you what a rider pays for.")], [])
        return alt if _keys(alt) not in recent else done([P("help", "I can explain your cover, prices, plans and insurance words, try a life change, or find an advisor in your language. Try: “How much cover do I need?”")], [])
    return r


def plain(md: str) -> str:
    return re.sub(r"\*\*\[IRDAI\]\*\*\s*", "", md).replace("**", "").replace("`", "").strip()


def _slug(term):
    return re.sub(r"[^a-z0-9]+", "-", term.lower()).strip("-")


def no_person():
    return done([P("no_details", "Tell me a little about you first: fill in Step 1, and I'll use your numbers.")],
                [{"kind": "open_section", "section": "stage-1", "label_key": "as.btn_start", "label": "Go to Step 1"}])


def done(parts, actions):
    return {"ok": True, "parts": parts, "actions": actions, "mode": "offline"}


# ---------------- entry point ----------------

def answer(question: str, state: dict | None, language: str = "English", history: list | None = None) -> dict:
    """ask_model over every configured provider; when all fail or none is set, the offline answer.
    fallback_reason is the first failure; tried lists every one (the page logs them all)."""
    ctx = Ctx(state or {})
    tried = []
    if llm.chain():
        r = ask_model(question, ctx, language, history or [])
        if r.get("ok"):
            return r
        tried = r.get("tried", [])
    fallback = vary(offline(question, ctx), ctx, history or [])
    if tried:
        last = tried[-1].get("reason")
        fallback["note"] = last if isinstance(last, str) else "model_error"
        fallback["fallback_reason"] = tried[0]
        fallback["tried"] = tried
        print(f"[saffron.assistant] answered offline after {len(tried)} provider(s): {json.dumps(tried, ensure_ascii=False)}", file=sys.stderr, flush=True)
    return fallback
