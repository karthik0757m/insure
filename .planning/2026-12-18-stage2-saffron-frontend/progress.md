# Progress — Stage 2

## 2026-12-18
- Closed Stage 1 plan (user approved). Initialized `2026-12-18-stage2-saffron-frontend`.
- Inspected `../revo` read-only (HANDOFF, README, backend/api.py, needs.py, life_timeline.py, personas.py, riders.csv, products) → findings.md. No files in `../revo` were changed.
- Proposed architecture and open questions; waiting for user sign-off before editing code.

## 2026-12-18 — build (user approved all 4 decisions: Kesaro Return exit, #FF6B2C decor-only, local vendor, extra files)
- Vendored d3 7.9, gsap 3.15 + ScrollTrigger, lenis 1.3, driver.js 1.14 into `js/vendor/`; self-hosted Poppins / Plus Jakarta Sans / JetBrains Mono woff2 (latin, latin-ext, Poppins devanagari for ₹) in `assets/fonts/`.
- `tools/extract-revo-rates.py` (read-only on ../revo) → 4 KB rate extract embedded in `js/engine-bridge.js`.
- `js/engine-bridge.js`: mock engine (needs, life timeline, quote, recommend) mirroring revo shapes + RevoEngine fetch adapter + `data-saffron-*` binder. 3 `TODO: MERGE REVO LOGIC HERE` extensions (per-age need, Kesaro Return refund milestone, single-product recommend) + 1 on buildPerson.
- `tests/engine.test.mjs`: 11/11 pass — reproduces revo benchmarks exactly (₹1,077; ₹914+₹131; ₹528→₹514 band edge; Arjun timeline; gap ₹1.1 Cr).

## 2026-12-18 — landing page, motion, quality
- `css/saffron-theme.css` rewritten: self-hosted @font-face, tokens (#FF6B2C decor only, #C2410C under white text), Stage 1 coin/lockup block reused, landing sections, Driver.js theme, responsive, reduced motion.
- `js/saffron-chart.js`: D3 cover area (stepped), rider hatch band, need line, loan dash, milestone pins with label rows, 650 ms morph between states, drag-to-scrub on desktop.
- `js/saffron-scroll.js`: Lenis on the GSAP ticker, hero entrance on `saffron:landing`, manifesto word scrub, 01–04 stacking scale, damped-spring rider pills, explainer `<dialog>` with HEAD check for the mp4.
- `js/saffron-tour.js`: 5-step Driver.js tour, first visit only (`saffron-tour-seen-v1`), `?notour` skips, "Guide me" + footer link restart; pauses Lenis.
- Fixes found in browser: axis label collision, need/loan lines now glide between years, scrub thumb aligned to plot, mono word-spacing, `[hidden]` beaten by `video{display:block}`, mobile modal clipping, GSAP `filter` tween greyed stacked cards (removed), tour step 1 popover covered the chart (now spotlights whole chart).
- /unslop (polish mode): dropped trailing periods on 3 headings, 14 spacing values onto the 4px grid, button presses use ease-out (spring kept only for the rider pills as briefed).
- Playwright: 1440×900 and 375×812 — no horizontal scroll at any scroll depth, preloader docks into header slot and reveals landing, tour 5/5 steps on screen, modal placeholder, reduced motion shows everything with no Lenis. Console clean except the expected 404 HEAD check for the not-yet-rendered explainer mp4 (only when the modal opens).
- `node --test tests/` 11/11 pass.
