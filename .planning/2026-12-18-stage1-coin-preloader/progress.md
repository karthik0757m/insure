# Progress — Stage 1

## 2026-12-18
- Initialized plan `2026-12-18-stage1-coin-preloader`.
- Inspected coin-ref.png and Logo-ref.png; measurements + palette in findings.md.
- Built `css/saffron-theme.css` and `index.html`:
  - 2 SVG faces (shared `#blank` rim/well; raised ₹ and ♥ built from 5 layers: cast shadow, side wall, outline, lip highlight, gradient body).
  - 16 `.coin__slice` discs stacked through the thickness (solid body).
  - 60 `.coin__facet` reeded panels wrapped into a cylinder (2r·tan(π/60) wide).
  - rAF loop: spin + per-frame lighting from world-space normals (diffuse + Blinn spec) on every facet and both faces; moving sheen; ground shadow follows the footprint.
  - Review controls: Spin / Front / Back / Edge, drag-to-inspect with inertia, reduced-motion → holds on front.
- Verified in Chromium (Playwright, served via `python -m http.server 5173`): front, back, edge-on, oblique screenshots. Only console error: favicon 404.
- Tweak after review: edge bottom too brown → ambient 0.20→0.36, shadow tone #7C2D12→#9A4508.
- Waiting on user approval before Phase 5 (logo morph).

## 2026-12-18 — Phase 5 (coin approved: "fine for now")
- Added lockup (Poppins 700 `ınsure` + gold squircle dot; Poppins 300 `by saffron`, 0.32em tracking), header slot, site placeholder, `?inspect` mode.
- Intro: spin while loading (min 1.6s, waits for fonts ≤2.5s + window load) → Hermite spin-up of ≥2 turns ending face-front while the coin swoops (anticipation, then arc) onto the i-dot → letters rise from masks behind it → touchdown squash on the dot → tagline tracking closes 1.1em→0.32em with blur-in → lockup docks into header, site fades up. Reduced motion: crossfade, no flight.
- Fixed: dot baseline bug (overflow:hidden inline-block baseline), tagline gap too loose (margin -0.17em), touchdown now awaits flight.finished, dot re-measured on late font load.
- Verified by seeking WAAPI timelines + screenshots (mid-flight, pre-touchdown, lockup, docked, reduced motion). Real-time playback could not be judged here: the Playwright window was throttled to 1 fps (empty page too).
