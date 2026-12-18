# Task Plan: Stage 1 — 3D Gold Coin & Kinetic Logo Preloader

## Goal
Build a standalone, high-craft 3D CSS + SVG gold coin (₹ front, ♥ back, reeded edge) spinning on an alabaster screen, approved by the user before the coin→logo morph is wired.

## Next Step
User watches the intro at full frame rate and gives timing/feel notes; then Stage 2 (site).

## Current Phase
Phase 5

## Phases

### Phase 1: Requirements & Discovery
- [x] Inspect `assets/refs/coin-ref.png` (front / back / side views)
- [x] Inspect `assets/refs/Logo-ref.png` (insure / by saffron lockup)
- [x] Record measurements and palette in findings.md
- **Status:** complete

### Phase 2: Coin Architecture
- [x] Decide 3D construction: 2 SVG faces + 16 z-depth body slices + faceted reeded edge band
- [x] Decide lighting: JS per-frame normal·light shading on faces and edge facets
- **Status:** complete

### Phase 3: Build Coin Component
- [x] `css/saffron-theme.css` — tokens, stage, coin geometry
- [x] `index.html` — SVG faces (₹ raised, ♥ raised), slices, edge facets, spin loop, inspect controls
- **Status:** complete

### Phase 4: Visual Review (approval gate)
- [x] Render in browser, screenshot front / back / edge / oblique
- [x] User approves coin craft ("fine for now", 2026-12-18)
- **Status:** complete

### Phase 5: Kinetic Logo Morph
- [x] Build `insure` / `by saffron` lockup matching Logo-ref typography
- [x] Choreograph coin → logo morph (coin lands as dot of the `i`)
- [x] Preloader exit into site (logo docks into header)
- [x] Keep coin inspect mode reachable via `?inspect`
- [x] User reviews the motion in a real browser (approved: "Stage 1 … complete and approved")
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| Faceted cylinder band (60 facets) wraps the 16 slices | Stacked flat slices alone show gaps when edge-on (each slice is 0px thick at 90°). Facets give a continuous reeded edge; slices give a solid body. |
| JS-driven rotation instead of CSS keyframes | Lets each facet/face be lit from its real world-space normal every frame, so the gold catches light as it turns. Also allows drag-to-inspect. |
| Raised symbols via layered SVG (wall, outline, lip, body) | Matches the ref's chunky cartoon-metal relief without fragile SVG lighting filters. |

| Dot stays gold (not ink) | The coin *becomes* the dot — the one brand-coloured mark in a black wordmark. Easy to switch to `--ink`. |
| Dot = stem-wide square, gap = ½ stem | User brief says dot = stem width (ref art measures dot ~1.2× stem; brief wins). |
| `ı` (U+0131) + custom dot element | Lets the coin land as the dot; stem/x-height measured from the real font via canvas metrics. |
| Touchdown awaits `flight.finished`, not a timer | A janky first frame can't let the dot land before the letters rise. |

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| Dot sat on the stem (too low) | 1 | `overflow:hidden` inline-blocks use their bottom edge as baseline; moved baseline marker inside the stem glyph |
| Letters not up at touchdown in headless run | 1 | Headless window throttled to 1 fps (confirmed on an empty page too); made touchdown follow the flight animation |
