# Project Rowshift — static asset production plan

Status: **manager-owned original plan; required static exports generated under CHZ-016**  
Recorded: 7 November 2026  
Authority: CHZ-014 approves the round-penguin character design. CHZ-015 approves the polar-night surroundings and explicitly limits this stage to static-asset planning. Public branding remains open.

## Production contract

**7 November generation update:** the user's CHZ-016 instruction authorizes generation at modest resolution. All18 required P0/P1 PNG exports are in [polar-v1](../../public/assets/polar-v1/README.md), 2.44 MB total. Delivered dimensions are approximately2× rather than the original4× proposals below; the [manifest](../../public/assets/polar-v1/manifest.json) supersedes planned dimensions/registration/slices. Dialog art is a hollow frame over a flat Pixi fill. No optional P2 art, animations or runtime integration were produced. The original planning contract below is historical context, not the delivered specification.

The current Pixi layout is a 390×680 logical portrait scene with a 330×330, 6×6 board and 55×55 cells. Generate masters at 4× logical size in 8-bit sRGB. Character and UI masters use lossless PNG with straight alpha and no baked text. The opaque background uses PNG as the review/master file; runtime packaging may later derive WebP or a GPU texture after visual comparison. Generate individual source files, not a prepacked atlas. The implementation owner may pack approved files deterministically later.

Every penguin variant must share the exact silhouette, camera, light direction, belly placement, feet position, shadow contact point and transparent-canvas registration. Color is semantic gameplay information, so do not change shape or expression by color. Preserve the approved almost-spherical body, tiny flippers/feet, low ivory belly, small eyes/beak and soft dimensional shading from `concepts/2026-11-07-penguins-approved.png`.

Keep all important artwork inside the stated safe area. Transparent padding is deliberate and must not be trimmed differently between variants. Use integer pixel dimensions; no embedded color profiles beyond sRGB, no premultiplied-alpha export, no text, no logos and no animation frames.

## Generate later — required P0 gameplay assets

| Filename / ID | Purpose | Master specification | Registration and reuse | Open design need |
|---|---|---|---|---|
| `bg_polar_night_portrait.png` | Shared background for menu, gameplay and overlays | 1560×2720, opaque PNG; crop-safe central 1320×2200; aurora, stars, distant snowy mountains and dark water; no UI or board | Display at 390×680 logical, center-crop only when aspect ratio differs; anchor 0.5/0.5 | Confirm whether aurora should stay this bright behind long privacy/error copy |
| `board_well_polar.png` | Dark recessed playfield behind the 6×6 grid | 1320×1320, opaque PNG; seamless-looking dark blue well, low contrast and no cell marks | Display at 330×330; top-left registration; may be reused in previews | Final contrast must keep all eight bodies readable, including blue/purple/cyan |
| `board_frame_ice.png` | Fixed ice/snow frame around the playfield | 1536×1536 transparent PNG; inner opening exactly 1320×1320 centered; outer art inside a 1440×1440 safe square | Center on board; fixed square asset, not stretched; frame may overlap well by up to 36 px master | Avoid heavy snow intruding into top-row hit/readability area |
| `tile_shadow_soft.png` | Shared contact shadow beneath every penguin | 256×256 transparent PNG; neutral navy/black oval blur inside x=36–220, y=176–224 | Center anchor 0.5/0.5; same transform as character, rendered below it | Tune opacity against final board well; runtime may tint/alpha |
| `penguin_red.png` | Red semantic tile | 256×256 transparent PNG; body within x=20–236, y=16–232 | Center anchor 0.5/0.5; identical registration across all eight variants | Validate red/pink separation at 45×45 logical display |
| `penguin_orange.png` | Orange semantic tile | Same as red | Same | Validate orange/yellow separation |
| `penguin_yellow.png` | Yellow semantic tile | Same as red | Same | Preserve ivory belly separation from yellow body |
| `penguin_green.png` | Green semantic tile | Same as red | Same | None beyond common color-readability review |
| `penguin_blue.png` | Blue semantic tile | Same as red | Same | Keep highlights from drifting toward cyan |
| `penguin_purple.png` | Purple semantic tile | Same as red | Same | Keep belly neutral rather than pink-tinted |
| `penguin_cyan.png` | Seventh color introduced during play | Same as red; new family derived from approved silhouette | Same; must not look blue/green at 45×45 | Exact cyan hue and shading need side-by-side eight-color approval |
| `penguin_pink.png` | Eighth color introduced during play | Same as red; new family derived from approved silhouette | Same; must not look red/purple at 45×45 | Exact pink hue and shading need side-by-side eight-color approval |
| `lock_overlay_ice.png` | Makes a locked penguin unmistakable while leaving its body color readable | 256×256 transparent PNG; frosted ice/metal restraint inside x=22–234, y=18–236; open center over face and belly; no padlock text | Center anchor 0.5/0.5; render above any color; reuse at notice-icon scale | Choose between ice cage, frozen band or clasp after testing that it communicates “row and column cannot move” |

The eight penguins are one production family, not eight independently composed images. Review them as a single contact sheet at native 256×256 and at the actual 180×180 master-equivalent display (45 logical pixels at 4×). Also review in grayscale and with common color-vision simulations; body hue is the rule signal, but a future accessibility layer may add Pixi-drawn glyphs if color alone is insufficient.

## Generate later — required P1 reusable UI assets

| Filename / ID | Purpose | Master specification | Registration and slicing | Used by |
|---|---|---|---|---|
| `panel_frosted_9s.png` | Reusable dialog/HUD panel | 512×512 transparent PNG; quiet translucent navy glass with ice/snow edge; empty center; 96 px protected border on every side | Pixi `NineSliceSprite`, cap insets 96/96/96/96; do not scale below 256×256 master | Loading, error, privacy, pause, game over, future save conflict/failure |
| `button_ice_wide_9s.png` | Primary/secondary wide control background | 512×256 transparent PNG; no label/icon; 72 px horizontal and 64 px vertical protected border | Nine-slice, insets 72/64/72/64; normal art only; pressed = Pixi scale/tint, disabled = Pixi alpha/desaturation | New game, privacy choice, retry, consent choices, resume, restart, menu |
| `button_ice_square.png` | Compact icon-control background | 320×320 transparent PNG; centered frosted rounded-square art; no icon | Center anchor; scale uniformly, never nine-slice; pressed/disabled handled in Pixi | Back/menu, pause and any compact future settings control |
| `score_panel_frosted_9s.png` | Distinct score display matching accepted concept | 768×320 transparent PNG; snow accents confined to 72 px edge; empty high-contrast center | Nine-slice with 96/72/96/72 insets; score title/value remain Pixi text | Gameplay HUD; may be reused for final-score block |
| `toast_frosted_9s.png` | Short gameplay notifications without covering the board | 512×192 transparent PNG; subtle border, no icon or text | Nine-slice with 64/48/64/48 insets; anchor top-center | Score/combo feedback, color introduction, lock placed, locked-line feedback |

Nine-slice art must have a flat, texture-safe stretch region with no stars, cracks, highlights or snow clumps crossing the stretchable center. Supply a marked slicing proof during production, but the proof is documentation rather than a runtime asset.

## Optional P2 decorative assets

These should be generated only after the P0/P1 set works in the real 390×680 layout.

| Filename / ID | Purpose | Specification | Constraint |
|---|---|---|---|
| `deco_ice_floe_left.png` / `deco_ice_floe_right.png` | Foreground depth near the lower screen edge | Each 512×256 transparent PNG; separate silhouettes | Must never overlap controls or reduce touch-target contrast; mirror reuse is acceptable if asymmetry is not obvious |
| `deco_snow_cap_corner.png` | Optional panel/board corner accent | 256×256 transparent PNG | Reuse by rotation only after checking light direction; prefer integrating essential snow into the board frame |
| `loading_penguin_badge.png` | Friendly static post-asset-load loading mark | 384×384 transparent PNG using approved penguin design | Cannot be required for the earliest boot state because it is itself an asset that may not yet be loaded |

## Draw directly in Pixi — do not image-generate

- All words and numerals: project title, screen titles, instructions, score, final score, dialog copy, button labels and notifications. This preserves localization, accessibility scaling and the corrected scale-aware text resolution.
- Back arrow, pause bars, restart arrow, play triangle, retry arrow, privacy/info mark and simple lock/score notification glyphs. Use Pixi `Graphics` or reviewed SVG paths so icons stay crisp and can inherit state colors.
- Full-screen dimmer, button hit areas, focus/selection rings, drag highlight, legal/blocked feedback outline, progress bar/spinner fallback and debug geometry.
- Pressed/hover/focus/disabled button states: apply Pixi tint, alpha, scale and outline to the normal texture. Do not generate separate raster copies unless device testing proves the treatment inadequate.
- Penguin selected/dragged, clearing and refill states: reuse the same character texture with Pixi position, scale, alpha, mask and highlight. Current scope explicitly excludes animation-frame generation.
- Color-accessibility symbols, if adopted later: draw consistent glyph overlays in Pixi rather than baking them into the character artwork.

## Screen/state coverage

| Runtime screen or state | Static art composition | Dynamic Pixi content |
|---|---|---|
| Earliest boot/loading | Solid polar-night fallback color; optional background only after it loads | “Getting ready”, boot detail and simple vector progress mark |
| Main menu | Background + optional frosted panel + wide buttons | Internal/project title, “Room to shift”, instructions, New game and Privacy choice labels |
| Privacy consent | Background + frosted panel + two wide buttons | Full consent copy and both choice labels; no browser popup |
| Error/retry | Background + frosted panel + wide button | Error title/detail and Retry label/icon |
| Gameplay | Background, board well/frame, score panel, square/wide buttons, shadows, eight penguins, lock overlay | Score, instruction, icons, movement/clear/refill transforms and input states |
| Pause | Background + frosted panel + wide button, or gameplay dimmed beneath panel when implemented | Paused copy and Resume label |
| Game over | Gameplay/background dimmed + frosted panel + two wide buttons | Final score, New Game and Menu labels |
| Toast/notification | Toast nine-slice; optionally reuse penguin or lock art at icon size | Score/combo text, new-color message, lock placed and locked-line message |
| Facebook save failure/conflict (planned MVP need, not current runtime) | Background/gameplay dimmer + frosted panel + wide buttons | Copy and decisions must be specified with the future save contract; no game-owned HTML |

## Production batches and acceptance gates

1. **Character proof:** generate one neutral red penguin plus shared shadow and lock-overlay alternatives. Approve silhouette, registration, face/belly visibility and the lock concept before recoloring.
2. **Eight-color family:** derive all eight from the approved master, produce a contact sheet, and validate at actual gameplay size over the final board well. Do not accept isolated color previews.
3. **Environment proof:** background, board well and board frame composited at 390×680 with current HUD/control bounds. Confirm the board remains the visual priority and that no art enters touch targets.
4. **UI kit:** panel and button textures with nine-slice proof, then score/toast panels. Verify stretching at every runtime size before optional decoration.
5. **Runtime optimization:** only after visual approval, pack atlases and compare PNG-derived runtime formats on target devices. Keep the approved individual PNG masters.

Acceptance requires: clean alpha edges on dark and light test backgrounds; no visible seams under nine-slice stretching; identical penguin registration; eight-color recognition at gameplay size; readable locked state on every color; safe 44×44 logical touch targets; no baked copy/icons; and no unapproved change to board geometry or gameplay rules.

## Outstanding decisions before generation

1. Lock art: ice cage, frozen band or mechanical clasp. Recommendation: test an open-center frosted band first because it preserves face and body hue.
2. Penguin expression policy. Recommendation: one consistent neutral/happy face for rule clarity; expression variation should be a later cosmetic system, not color-dependent.
3. Whether menu/dialog screens show the same full gameplay background or a calmer crop/variant. Recommendation: one background for MVP, using Pixi dimming behind copy.
4. Final public name/logo. Keep title as Pixi text until branding is decided; do not generate a logo now.
5. Accessibility layer: whether color-identifying glyphs are required at launch. This needs user/device testing after the eight-color proof.
6. Final runtime texture budget and target-device tier. The 4× masters are source quality, not permission to upload every master uncompressed.

## Explicit exclusions

No asset generation, animation frames, skeletal rigs, particles, sound, music, public logo, store/promotional art, Facebook dashboard graphics, runtime integration or layout rewrite is authorized by this plan. The accepted concept establishes direction, not pixel-perfect production geometry.
