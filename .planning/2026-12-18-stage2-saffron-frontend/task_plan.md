# Task Plan: Stage 2 — "insure by saffron" front-end experience

## Goal
A single landing experience that follows the Stage 1 preloader: playable life-protection timeline hero (D3), scroll choreography (Lenis + GSAP), What-If rider pills, Driver.js tour and explainer modal — with every number routed through `window.SaffronEngine` so revo's engine drops in later.

## Next Step
Stage 2 built and verified. Next: user review in a real browser; drop rendered explainer into assets/videos/explainer-20s.mp4; merge revo via SaffronEngine.use('revo').

## Current Phase
Complete (all 8 phases)

## Phases

### Phase 1: Discovery
- [x] Inspect `../revo` read-only: API, data shapes, journey, riders, constants
- [x] Record in findings.md
- **Status:** complete

### Phase 2: Architecture sign-off (gate)
- [x] Propose module layout, engine contract, section map
- [x] User sign-off + answers to open questions
- **Status:** complete

### Phase 3: Foundation
- [x] Vendor libraries locally in `js/vendor/` (d3, gsap + ScrollTrigger, lenis, driver.js) so the demo works offline
- [x] Move Stage 1 inline script to `js/saffron-preloader.js` (no behaviour change); preloader hands off to the landing page
- [x] Type + colour tokens (Poppins display, Plus Jakarta Sans text, JetBrains Mono tabular numbers)
- **Status:** complete

### Phase 4: Engine bridge
- [x] `js/engine-bridge.js`: `SaffronEngine` with revo-shaped methods, mock engine, `// TODO: MERGE REVO LOGIC HERE` markers, `data-saffron-*` binder
- [x] Node test script checking mock maths (amortisation, gap rounding, premium bands, rider caps)
- **Status:** complete

### Phase 5: Hero sandbox + chart
- [x] "Your Life Protection Timeline" card: age scrubber (today → 85), income, dependents, rider pills, readouts
- [x] `js/saffron-chart.js`: D3 area chart (cover vs need) with milestone pins, morphing on input
- **Status:** complete

### Phase 6: Scroll choreography
- [x] `js/saffron-scroll.js`: Lenis, word-by-word manifesto, `01 — 04` sticky stacking journey cards, spring rider pills
- **Status:** complete

### Phase 7: Tour + explainer
- [x] `js/saffron-tour.js`: 5-step Driver.js tour (first visit + "Guide me" pill), custom styled
- [x] Explainer modal (`<dialog>`) with styled placeholder until `assets/videos/*.mp4` exist
- **Status:** complete

### Phase 8: Quality
- [x] `/unslop` pass
- [x] Playwright 1440×900 and 375×812: no horizontal scroll, preloader → landing handoff, tour, modal, reduced motion
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| `SaffronEngine` mirrors revo's API request/response shapes exactly | Merge = point the adapter at revo's FastAPI; UI never changes. Matches revo's "no maths in the browser" rule. |
| Mock engine reproduces revo's formulas in simplified JS | Realistic numbers now; every result tagged `source: "mock"` so the UI can label it "illustrative". |

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
