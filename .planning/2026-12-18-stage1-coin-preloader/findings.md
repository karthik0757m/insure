# Findings — Stage 1

## coin-ref.png (1536×1024, three views on near-black)
- **Proportions:** face diameter ≈ 540px; side-view thickness ≈ 100px → thickness ≈ 0.18 × diameter (chunky coin).
- **Outer rim:** thick raised band ≈ 7–8% of diameter; dark amber outline on the outer edge; bright highlight arc at top-left.
- **Recessed inner well:** circle ≈ 0.78 × diameter. Step-down shown by a thin dark line on the top-left inner wall and a lighter line bottom-right (classic inset lighting).
- **Palette:** highlight `#FDE047` → body `#F59E0B` → shadow/outline `#B45309`. Light source top-left.
- **Front ₹:** raised, chunky, slightly left of centre. Two horizontal bars with slanted right ends (parallel to the diagonal leg), a D-shaped bowl closing onto a lower horizontal, a diagonal leg to bottom-right. Brown outline, bevel side-wall visible bottom-right.
- **Back ♥:** plump, rounded lobes, softened bottom point, outlined, specular glint on upper-left lobe, body lighter top-left → amber bottom-right.
- **Side view:** reeded edge = evenly spaced horizontal grooves across the thickness; top & bottom of the edge have rounded chamfers; edge gets darker toward bottom.

## Logo-ref.png (11606×5816, black on white)
- **`insure`:** heavy lowercase geometric sans (Poppins Bold/SemiBold-like). Single-storey forms, terminals cut horizontally, slight corner rounding on stem ends.
- **Dot on `i`:** rounded square (squircle), width = stem width exactly, sitting a clear gap above x-height. → Natural landing spot for the coin in the morph.
- **`by saffron`:** light weight geometric sans (Poppins Light-like), dark grey (#3a3a3a-ish), very wide tracking (~0.3em), centred under `insure`, cap-height ≈ 0.28 × `insure` x-height.
- Lockup width: `by saffron` spans roughly the `n`→`r` range of `insure`.

## Technical notes
- `preserve-3d` must be kept on every ancestor between perspective root and faces; no `overflow:hidden`/`filter`/`opacity<1` on the 3D container (they flatten it).
- Edge facet width for N facets on radius r: `2r·tan(π/N)`; + ~0.6px overlap kills hairline seams.
