# Runtime art — good-v1

The user supplied the sheets in `rowshift/good graphics` and requested that they
be cropped and replace the current art. CHZ-018 subsequently approved eight
generatively revised rounded characters in `docs/art/rounded-shapes-v1/assets`.
Those approved PNGs are copied byte-for-byte into good-v1; this integration
performs no generation/repainting. Other art remains deterministic sheet crops
or retained supporting art. Original sheets, approved source/archive and polar-v1
are untouched. Runtime uses the historical `src/presentation/PolarArt.ts` API.

Rebuild from the project root with Python 3 + Pillow + numpy:

`python scripts/extract-good-art.py`

The versioned manifest records every input SHA256, source rectangle (exclusive
right/bottom), output SHA256/dimensions, alpha counts, visible bounds (exclusive
right/bottom), anchors, semantic IDs, nine-slice caps and frame region map.
Scripts use no clock or random input. Pillow versions can affect resampling or
PNG compression; tested with Pillow 12.0.0 and numpy 2.2.5.
Output hashes identify the delivered build exactly.

## Pieces and registration

The required approved override stage copies the eight `rounded-shapes-v1/assets`
PNGs without resizing or re-encoding. Before writing any output, extraction checks
the exact eight IDs, input hashes, 128px RGBA dimensions, bounds and baseline.
Missing/changed approved sources fail extraction; there is **no sheet fallback**.
Manifest `characterOverride` pins approval CHZ-018 and metadata/archive hashes;
each sprite records approved source, shape and superseded sheet-crop provenance.
The runtime build consumes checked-in good-v1, independent of generator paths.

Mappings remain red round, blue square, yellow hexagon, green jar/glasses,
purple triangle, orange diamond, cyan star and pink heart. Historical source
sheet `1000098292(1).png` is preserved. CHZ-022 promotes its existing grey shield crop into preload/runtime as domain `gray` and texture `piece_grey`, alongside the eight approved rounded bodies. The reserve PNG is unchanged; extraction now marks it runtime.
All use transparent 128×128 canvases, center anchors, at most 116px visible extent,
and baseline y122. Runtime canvas is60px in60px cells. Intentional
silhouette/aspect differences are preserved. `pieces-logical-proof.png` shows
actual60px pieces/cells (grey shown only for crop review).

For the historical grey/UI crops, the largest connected alpha>=24 component selects each object; its 2px dilated
fringe retains original alpha with values <=3 removed. This trims detached
speckles and faint hidden-background residue without changing foreground RGB.
The UI sheet has **real supplied alpha** (background samples 0–1; control interior
~253); its hidden RGB backdrop is not an opaque runtime background. No opaque
background extraction, generative editing or painted fill is used.

## Environment and UI

`1000098296.png` is center-cropped to portrait 390:680 and resized to 780×1360.
Landscape `1000098295.png` is preserved as source/provenance, not loaded.
The portrait output uses 78% saturation and a 12% pale blue-grey blend
([226,235,237]) at the user's request for a slightly paler, less saturated
background. These deterministic adjustments are recorded in the manifest;
the supplied original remains untouched.
`1000098291.png` supplies the ornate board frame. Its byte-identical `(1)` copy
is recorded and unused. Nine-region resampling compresses the thick borders to
fit the390px foreground frame with a360px opening. Output master geometry is
780×780 with30px border regions and a720×720 transparent opening. Ornament proportions in
the caps change with this layout registration; the source remains intact.
`1000098299.png` supplies the hollow dialog nine-slice, over flat Pixi fill.

The blank ice banner from `1000098294.png` supplies wide controls, score plaque
and toast. Its supplied pause/home/retry icons supply current control textures;
all labels remain scale-aware Pixi text. No additional modes, power-ups, stars,
currency, trophies, hearts or gifts are introduced by unused sheet imagery.

The complete original `1000098291.png` supplies the lock overlay. Its
complete 1254px canvas is resized to128px with its supplied alpha untouched:
no cleanup, interior cutout, retrimming, recoloring or repainting. This supersedes
the earlier8299 frame and rejected UI-sheet cutouts. Locked bodies stay exactly
the same60px size/position as unlocked. The body alone interpolates to85%
saturation through15 cached nonzero Pixi color-matrix grades (plus normal).
Centered64px ice stays above the unchanged60px body/shadow. There is no snowflake
layer. The240ms application step blocks input; ice fades/scales73.6→64px
(1.15→1 of final size). No per-tick filters, textures or graphics are created.
`locked-logical-proof.png` shows all eight enclosed characters at gameplay size.
Existing lock fade, piece identity, rules and pooling remain unchanged.

## Pre-rendered frosted board glass

`board_glass_ice.png` is a780px RGBA sprite displayed at390px, centered at the
same [195,415] scene point as the frame. It derives from the current portrait's
exact2x crop[0,440,780,1220] (logical bounds[0,220,390,610]). Offline treatment:
Gaussian blur10px, saturation45%, then78% blend toward navy RGB[32,49,105],
retaining22% blurred-background variation. Interior alpha is scaled to92%, rounded
to the nearest byte (full interior235/255), leaving the same feather topology.
The manifest records the base-mask hash and scaled-mask hash. Navy was sampled deterministically as
the whole-image per-channel median of the user's37×50 reference
`codex-clipboard-1ae90fce-e047-4216-85f8-828d78a2e297.png` (mean was approximately
[31.84,50.76,106.54]). Manifest records the fixed median/method so rebuilds never
depend on an ephemeral clipboard path. This supersedes the earlier pale-ice blend.
The current frame alpha defines a center-connected interior with barrier alpha24;
an inward0.8px feather stays inside that topology. All exterior pixels are
transparent. The manifest pins source/frame hashes, geometry, treatment and
decoded mask hash. Original background/frame outputs remain unchanged.

Runtime depth is glass-1, tile pool0, tile mask1, foreground frame2. Glass is
non-interactive and uses no runtime blur/filter. The input/mask is360×360 at
[15,235], with6×60px cells. Frame touches both screen edges; restart begins
at620 and ends674, clear of frame bottom610. Instructions164..187 and notice
190..216 remain above frame top220. Locked bodies remain60px under64px ice;
the selected foreground ice may overlap body edges without shrinking the body.
Source PNGs and their alpha registration remain unchanged.
`board-glass-proof.png` is an offline scene composite, not a gameplay screenshot.

The shared shadow retains polar-v1 provenance. The old blue board well remains
as an archived provenance PNG but is marked runtime:false, excluded from preload
and no longer rendered. The portrait backdrop shows through the open board.
