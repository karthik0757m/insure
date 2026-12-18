# Task Plan: Stage 3 — scrollytelling homepage

## Goal
Redesign the homepage into an editorial, scroll-driven story (4 pinned chapters with interactive SVG scenes) that flows into the live policy sandbox, keeping the Stage 1 preloader and the `engine-bridge.js` contract intact.

## Next Step
All phases done; waiting on user review of the scroll story at full speed.

## Current Phase
Done

## Phases

### Phase 1: Engine extension
- [x] `buildPerson` accepts optional `household {partner, kids, parents}` and `milestones {home, university, business: {on, age}}` mapped to revo shapes (liabilities / child_education / wealth_creation goals); defaults still equal Arjun
- [x] Binder: `data-saffron-household`, `data-saffron-goal`, goal ages; dependents stepper stays in sync
- [x] Tests for the new mapping
- **Status:** complete

### Phase 2: Markup + CSS
- [x] Story section: intro + chapters 01–04 left, sticky canvas right (stacked on top at 375), chapter pills + progress thread
- [x] Sandbox: plain-English story calculator, chart, snap-on policy card, Human ⇄ Bank toggle; `#watch-story` modal
- **Status:** complete

### Phase 3: Story module (`js/saffron-story.js`)
- [x] Scene morphs per chapter (GSAP), ch1 halos, ch2 draggable pins + canopy, ch3 rainy-day umbrella, ch4 coin + refund badge
- **Status:** complete

### Phase 4: Policy card + speak toggle + tour (`js/saffron-policy.js`, `js/saffron-tour.js`)
- **Status:** complete

### Phase 5: Quality
- [x] /unslop; Playwright 1440×900 + 375×812: pinning, SVG taps, no horizontal overflow, preloader handoff; node tests
- **Status:** complete

## Decisions
- Sticky canvas (CSS `position: sticky`) + ScrollTrigger for chapter activation and the thread: survives Lenis and resizes better than a JS pin.
- Home Keys = the home-loan liability (drag = payoff age); University = `child_education` goal (needs kids); Business = `wealth_creation` goal (revo has no business type; TODO marker).
- #C2620A, #FDE047, #10B981 are illustration colours only (none pass 4.5:1 under white text); buttons stay #C2410C.
- Old hero, manifesto, journey stack and what-if grid are replaced by the story chapters + policy card.
