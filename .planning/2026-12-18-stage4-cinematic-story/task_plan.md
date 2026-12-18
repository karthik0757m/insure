# Task Plan: Stage 4 — preloader fix + full-bleed cinematic story

## Goal
Restore the exact Stage 1 coin-to-logo preloader, then replace the split-screen SVG story with a 400vh full-bleed canvas story (4 acts, scroll-scrubbed) with editorial beats and pills in front, feeding the calculator below.

## Next Step
All phases done; waiting on user review at full speed in a real browser.

## Current Phase
Done

## Phases

### Phase 1: Restore Stage 1 preloader
- [x] Diff preloader markup/script vs Stage 1 snapshot (markup identical; script only gained the landing hand-off)
- [x] Root cause: Stage 3 SVG reused `#coin` and `#gRim` before the preloader in the DOM, so getElementById('coin') returned the SVG group
- [x] Verified touchdown (dot = stem width 28px, gap 14px = ½ stem, centred ±1px), dock onto #logoSlot (48/21/30), ?inspect (16 slices, 60 facets, spin, views)
- **Status:** complete

### Phase 2: Cinematic canvas (`js/saffron-cinema.js`)
- [x] Sticky 100%×100vh high-DPI canvas in a 400vh section, progress scrubbed by GSAP ScrollTrigger (scrub 0.5)
- [x] Acts I–IV: dawn warmth rings + motes; golden path push-in + home/university silhouettes out of mist; twilight saffron dome turning rain to ripples; Rupee/Heart sun-coin sunrise fading into the calculator
- [x] Grain, parallax depth, `SaffronCinema.triggerPulse(type)`; pause off-screen; reduced motion
- **Status:** complete

### Phase 3: Foreground beats + wiring
- [x] Remove split layout, SVG scene and saffron-story.js; 4 beats over the canvas with pills that pulse the canvas and pre-fill SaffronEngine
- [x] Update scroll entrance, tour step, anchors; calculator/chart/policy/tour/modal unchanged below
- **Status:** complete

### Phase 4: Verification
- [x] Playwright 1440×900 + 375×812: preloader docks, canvas plays across scroll, text readable, scrollWidth <= innerWidth; node tests
- **Status:** complete

## Decisions
- Canvas width is 100% of the layout viewport, not 100vw: 100vw includes the scrollbar on desktop and would cause horizontal scroll.
- Pills keep the `story-pill` class so the existing spring physics in saffron-scroll.js apply.
