# Task Plan: Stage 6 — the complete Insure by Saffron platform (ZENITH '26 BFSI-02)

## Goal
A working four-stage life-insurance advisory platform on the B2 data pack: a Decimal-exact FastAPI engine (README §6 pricing, §6.3 basket eligibility, Net Needs, HLV, recommendations, what-ifs, advisor booking), a calm static front end (Stage 1 coin preloader kept, animated story removed, parallax props), 12-language i18n with Urdu RTL, and a grounded text + voice assistant.

## Current Phase
All 7 phases complete

## Decisions (user approved everything, 2026-12-18)
- Data pack lives at `B2_Life_Insurance_Needs_Finder/B2_Life_Insurance_Needs_Finder/` (nested); README there is the source of truth. `../revo` read-only.
- Engine in `backend/` (stdlib csv/json + Decimal, no pandas: Python 3.15 here). Tests in `tests/engine/`.
- Rupee rounding: `Decimal.quantize(1, ROUND_HALF_UP)` on every instalment line, base and each rider separately.
- "Never hide the price": over-limit inputs are capped to the nearest allowed value and returned with an `adjustments[]` banner, not an error.
- Phases run back to back (user: "approve everything"); results reported after each.

### Phase 1: Engine + API, tests first
- [x] Data loader (rate index, riders, products, ULIP funds/mortality, profiles, advisors, slots, assumptions)
- [x] Pricing §6.1 (rate, band, riders + limits, modal, Decimal rounding, single pay) and §6.2 ULIP (premium bounds, SA multiples, ADB rider, fund projection)
- [x] Eligibility §6.3 per product and on the whole basket (income caps, non-term 10×, non-earners, NRI, payment rules, child plan)
- [x] Net Needs + HLV with named, non-negative line items; recommendation basket within budget and caps
- [x] What-if scenarios (presets + custom patches), advisor ranking and booking (DEMO_DATE 2026-10-26)
- [x] FastAPI routes with field-named validation errors; pytest: ₹1,045, ₹49L vs ₹50L, rider caps, single pay, non-earners, NRI, all 200 profiles
**Status:** complete

### Phase 2: Front-end shell + Stage 1 questionnaire
- [x] Remove the animated story; keep preloader + #logoSlot dock; app shell with the four stages
- [x] Questionnaire with live named validation, lakh/crore formatting as typed, spouse/loan/employment/health/city inputs
- [x] 7 persona quick-load pills with loading states; parallax props (assets/parallax, revo shield, coin)
**Status:** complete

### Phase 3: Stage 2 cover + Stage 3 sandbox + what-ifs
- [x] Net Needs + HLV breakdown, timeline scrubber; sliders, comparison, exclusions, auto-cap banners, aria-live totals
- [x] What-if presets + custom text, Before/After cards
**Status:** complete

### Phase 4: Stage 4 advisors + catalogue, glossary, claims, demo purchase
- [x] Advisor ranking, slots, booking with 409 retry, case summary download
- [x] 14-plan catalogue, searchable glossary, claims checklist, demo account + purchase
**Status:** complete

### Phase 5: 12-language i18n + Urdu RTL + cached machine translation
- [x] 12 language files (draft, glossary-consistent); hi/ur 375+ strings, nine others 323; placeholders verified by tools/i18n_extra.py
- [x] Header picker (globe button on phones), "Other language" via cached /api/translate, status note, persistence
- [x] Urdu RTL with logical header margins, per-paragraph bidi, LTR logo and numbers; number words follow the language
- [x] Live re-render of every module on language change
**Status:** complete

### Phase 6: Grounded text + voice assistant with offline fallback
- [x] /api/assistant: Claude (claude-opus-5-5, refusal fallbacks on) with a manual tool loop over engine tools; catalogue, riders and glossary in a cached system prompt; live journey state per question
- [x] Offline fallback (no key, refusal or error): intent matcher on the engine + glossary, replies as translation keys + numbers
- [x] Action buttons: open plan, set cover/term, add rider, run what-if, book advisor, open section
- [x] Panel: text, mic (speech-to-text), read-aloud (text-to-speech), Stop, live captions, text-only note; 47 strings in 12 languages
- [x] Tests: 8 assistant tests (offline intents, tool guards, scripted model loop, refusal/error fallback, every key translated)
**Status:** complete

### Phase 7: Accessibility, tooltips, disclaimers, final QA at 1440×900 and 375×812
- [x] Glossary tooltip on every insurance word (92/92 [data-term]): hover, keyboard focus, tap; aria-describedby; labels describe their control
- [x] WCAG AA: 783 text elements pass contrast; 139 keyboard stops all show a focus ring; stronger input ring; Firefox slider ring
- [x] Fictional-products disclaimer beside every price (cover, sandbox, compare, what-if, buy flow, assistant, case summary)
- [x] Final QA at both sizes: intro docks [48,21,30] / [20,20,25]; 7 personas load; no overflow at 17 depths; no console errors
- [x] Fixed: covered/ineligible families had no timeline curve (Step 2 crashed); regression test over all 200 profiles
**Status:** complete

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| tests/py clashed with the `py` package | 1 | Renamed to tests/engine |
| 61-year-old refused: gap below Kesaro Term's ₹25 L minimum | 1 | Offer the plan minimum with a note; Mini first for gaps under ₹25 L; regression test |
| Static mount exposed backend/ and state/ | 1 | Serve only css/js/assets/i18n + index.html |
| Covered family: recommendation had no curve, Step 2 timeline threw | 1 | Every recommendation returns a curve (cover 0 when no plan); test over 200 profiles |
