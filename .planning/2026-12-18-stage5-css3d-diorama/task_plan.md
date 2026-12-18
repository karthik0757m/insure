# Task Plan: Stage 5 — lock the Stage 1 preloader, CSS 3D diorama story

## Goal
Re-verify and lock the exact Stage 1 coin-to-logo preloader, then replace the canvas story with a full-bleed CSS 3D (`preserve-3d`, `perspective: 1200px`) camera fly-through in four acts, scrubbed by GSAP ScrollTrigger (`scrub: 0.6`) across a 400vh track, with frosted foreground beats whose pills pulse the world and pre-fill SaffronEngine.

## Current Phase
Complete

### Phase 1: Phase A — verify and lock the Stage 1 preloader
- [x] Not a git repo: compared against the Stage 1 snapshot instead of `git diff`
- [x] Touchdown frame: dot width = stem width, gap = half a stem, `by saffron` un-tracked
- [x] Dock: wordmark box = `#logoSlot` box at 1440×900 (48,21,30) and 375×812 (20,20,25), also with reduced motion
- [x] `?inspect` (16 slices, 60 facets, spinning) and Replay intro present; no duplicate ids
**Status:** complete

### Phase 2: 3D world markup + materials
- [x] Story stage replaced with `.world` layers: sky, sun, glow, rig, rain, flash, scrim, grain (0.035, multiply), vignette
- [x] Floor plane (world rotateX 90° under a 12° camera pitch = 78° on screen), golden grid + ribbon, depth fog via mask-image
- [x] Frosted glass monoliths (blur 18px, 1px rgba(255,255,255,.55) bevel, layered shadows), frosted beat cards
**Status:** complete

### Phase 3: Camera fly-through + pulses (`js/saffron-cinema.js`)
- [x] Camera travel keyed per act; every object depth-faded and culled before the lens
- [x] Act I portal (9 stacked slabs), Act II rising monoliths, Act III 13-strip canopy + rain ripples, Act IV brushed-gold ₹/♥ emblem (12 slices)
- [x] Pointer/touch rig tilt ±4° with gsap.quickTo; reduced motion skips tilt and scrubs directly
- [x] `SaffronCinema.triggerPulse(type)`: floor shockwave ring + flash, canopy flash, emblem glint; pills keep the engine wiring
**Status:** complete

### Phase 4: Verify at 1440×900 and 375×812
- [x] Acts I–IV screenshots at both sizes; no human figures anywhere
- [x] `scrollWidth <= innerWidth` at 9 desktop and 8 mobile depths
- [x] Pills: need ₹1.39 Cr → ₹1.49 Cr, CI rider premium ₹2,434, Kesaro scrub to age 60
- [x] Tour (5 steps), video modal, console clean apart from the known missing reaction-ad clip, 17/17 tests, ../revo clean
**Status:** complete

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| Browser served the old canvas script | 1 | Added `?v=5` cache-busting to local CSS/JS links |
| Canopy lay flat on the floor | 1 | Strips need `transform-origin: 0 0` (JS centres them) |
| Monoliths visible sunk below the floor | 1 | Fade them in with their rise |
| Mobile scene hidden behind beat cards; floor seam | 1 | Horizon at 14% on phones; floor near edge at 0.8·P |
| Pulse ring invisible (depth-sorted under the floor) | 2 | Ring drawn inside the floor plane |
