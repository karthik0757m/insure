# Progress Log

## Session: 2026-12-18

### Current Status
- **Phase:** 1 - Requirements & Discovery
- **Started:** 2026-12-18

### Actions Taken
-

### Test Results
| Test | Expected | Actual | Status |
|------|----------|--------|--------|

### Errors
| Error | Resolution |
|-------|------------|

## 2026-12-18 — Phase 1 (engine) complete
- backend/: data, pricing (§6.1/§6.2), eligibility (§6.3 basket), person (+ validation), needs (Net Needs, HLV, curve), recommend, whatif, advisors, api.
- 48 pytest pass (incl. ₹1,045, ₹49L vs ₹50L, rider caps, single pay, non-earners, NRI, all 200 profiles). 200 profiles: 147 recommend, 53 already covered, 0 refused.
- Personas: Arjun CUS-Y8WBE7QA, Homemaker CUS-2AA1GQGY, NRI CUS-3JJY2T5A, High earner CUS-Q1WAGVQR, Gig CUS-3IOFW82O, Over-insured CUS-G4UO4Z9N, Over-age CUS-Q4TOPNS6.
- Preloader re-verified via uvicorn at 1440×900 (48,21,30) and 375×812 (20,20,25).

## Phase 2 — front-end shell + questionnaire (2026-12-19)
- Story removed from the page; Stage 5 files archived in `archive/stage5-story/` (index, css, cinema/policy/chart/scroll/tour/engine-bridge).
- Preloader markup byte-identical to Stage 5 (diffed); preloader + header CSS (lines 1–549) unchanged except the contents comment.
- New: js/saffron-format.js (+ tests/format.test.mjs, 3 tests), saffron-i18n.js (t() layer for Phase 5), saffron-api.js (in-flight dedupe + abort lanes),
  saffron-form.js (schema-built questionnaire, 32 fields), saffron-app.js (stages, personas, submit), saffron-parallax.js, saffron-shield.js (revo's three.js shield, ported).
- js/vendor/three.module.min.js copied from ../revo (MIT, licence alongside). assets/parallax: trimmed .png + .webp for the 4 renders, coin-front.webp rendered from the Stage 1 coin.
- Bug: my `.stage` class collided with the preloader's `.stage` (coin stage) → hairline across the hero. Renamed mine to `.jstage`.
- Bug: "Use this" EMI button swallowed — `change` on blur re-rendered the hint mid-click. Hint now re-renders only when the estimate changes.
- Verified 1440×900 + 375×812: dock [48,21,30] / [20,20,25]; no horizontal overflow (13 depths); 7 personas load with busy state; double-click submit = 1 request;
  tour 5 steps; Replay intro + ?inspect (16 slices); no console errors. pytest 48 pass, node 20 pass, revo clean.

## Phase 3 — cover breakdown, sandbox, what-ifs (2026-12-19)
- Engine: backend/plan_options.py + POST /api/plan-options (terms per payment option at this age, modes, cover/premium limits, riders with limits, funds); tests/engine/test_plan_options.py (6). What-if text now Indian grouping (+test). Term-plan reason rewritten (it repeated the product summary). 55 engine tests pass.
- Front: js/saffron-ui.js (rolling numbers with sr-only final value + one announcement, Plain ⇄ Bank Speak terms, engine notes by code), saffron-cover.js (headline, Net Needs breakdown, not-counted list, HLV, D3 timeline + age scrubber + milestone chips; follows the chosen plan), saffron-sandbox.js (plan list, sliders from plan-options, riders, banners, refund, ULIP projection, exclusions, compare ≤3), saffron-whatif.js (6 presets + free text, Before/After, "make this my situation").
- Verified: CI rider capped to ₹31.5 L with banner, price still shown; ULIP 23,000 → 24,000 banner; Kesaro Return refund ₹6.69 L at 60; compare table; Bank Speak; what-if presets/text/apply; no console errors; no overflow at 375 (19 depths).

## Phase 4 — advisors, library, demo purchase (2026-12-19)
- js/saffron-advisor.js: filters (language from profile, need inferred from plan/person, mode), ranked list, day/time radios (only bookable slots), named validation, nothing pre-ticked (share-my-answers off), one booking request, 409 → message + slots reload, confirmation, case summary download.
- js/saffron-library.js: 14 plans searchable + type filter + benefits/exclusions + "Try this plan" (explains ineligibility, e.g. child plan not for NRIs); glossary from /api/glossary, searchable, IRDAI tags; claims checklist (IRDAI 15/45 days, Section 45, grace) with ticks on device.
- js/saffron-account.js: demo account (localStorage), demo purchase (review → nominee → unticked declarations → pay demo), policies + bookings in account.
- Engine: case summary prints the sandbox choice readably (+ test). 56 engine / 20 front tests pass.
- Verified 1440 + 375: double booking caught, summary downloads, purchase validation named, no overflow, no console errors, dock [48,21,30] / [20,20,25].

## 2026-12-19 Phase 5 (languages) - in progress
- All 12 languages ship: en; hi + ur (319 strings, Urdu RTL); mr, te, ta, ml, kn, bn, gu, pa, or (252 main-path strings each). All _meta status "draft"; keys and {placeholders} verified against tier2-en.json.
- Header language picker + "Other language" form + status note; RTL rules (logo stays LTR, numbers isolated LTR, props move left); script-specific font stacks.
- saffron:lang re-render hooks in form, cover, sandbox, what-if, personas, advisor.
- /api/health reports machine_translation; the page skips /api/translate when no model is configured (no more 503 noise).
- Browser check (1440): Hindi and Urdu render, Urdu sets dir=rtl, choice persists across reload, no horizontal overflow.
- Tests: 60 pytest, 20 node; revo untouched.
- PENDING: re-check at 375 and the final dock check after the RTL fixes; the server was stopped by Claude Code for low memory.
- Second string batch (field hints, loan/goal rows, cover notes, riders, number words, language notes) for all 11 languages.
- Fixed: phone header overflow (icon buttons shrank; Urdu actions off-screen) via logical margins + fixed 34px buttons; :not([lang="en"]) rules were hitting en-IN; Devanagari/Bengali headline line overlap; English fallback punctuation flipped in RTL (unicode-bidi: plaintext).
- Verified 375 + 1440 in en/ur/hi/te/bn/ta: header within 20px margins both directions, no overflow; 60 pytest + 20 node pass; revo clean.

## Phase 6 (2026-12-19)
- Phase 5 final dock check passed: [48,21,30] 1440 en, [20,20,25] 375 en, [1281,21,30] 1440 ur; no console errors.
- backend/assistant.py + /api/assistant; js/saffron-assistant.js; section 11f in the CSS; tools/i18n_assistant.py (47 keys × 12 languages, glossary terms applied; i18n_build keeps them).
- Fixed on the way: ₹ shown twice in small amounts; unknown plan id crashed a tool; claims answer reworded to the pack's "15 days of intimation"; advisor specialisations replaced with the pack's real list; prices under ₹1,000 lost ₹; Urdu dates in Eastern Arabic digits.
- Verified 1440 en/hi/ur and 375 en/ur: answers use engine numbers (Arjun gap ₹1.04 Cr, ₹992/mo), buttons scroll/run what-if/pick advisor, Escape closes, launcher hidden during intro, dock unchanged, no overflow, no console errors.
- Tests: 68 pytest, 20 node.

## Phase 7 (2026-12-19)
- js/saffron-terms.js (glossary tooltips) + CSS 11g; input focus ring strengthened; Firefox slider focus ring.
- Audits at 1440: 92/92 terms tipped; 783 text elements pass AA; 139 tab stops with visible rings, no traps.
- Final QA 1440 + 375: intro dock [48,21,30] / [20,20,25]; all 7 personas; no overflow at 17 depths; console clean after fixing the covered-family curve.
- Tests: 69 pytest, 20 node; revo 0 changes; server stopped; bookings reset.
