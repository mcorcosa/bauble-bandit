# Polar static assets v1

Generated 7 November 2026 with the built-in image_gen tool using the approved round-penguin and polar-night references. **18 PNGs: 2,444,434 bytes (2.44 MB / 2.33 MiB).** No animation frames or runtime integration are included.

## Delivered dimensions

- Eight penguins, shared shadow and lock overlay: **128×128** each.
- Opaque background: **780×1360**; opaque board well: **660×660**.
- Hollow board frame: **768×768**; hollow dialog frame: **256×256**.
- Wide button: **256×128**; square button: **160×160**.
- Score plaque: **384×160**; toast plaque: **256×96**.

These approximately 2× exports supersede the initial 4× planning sizes in response to the user's request not to overdo resolution. Do not substitute original planning dimensions or slice insets for the delivered manifest.

## Usage

`manifest.json` is the authoritative per-file contract for dimensions, visible bounds, anchors and slice caps. **Nine-slice insets are source pixels.** At nominal 2× display density the displayed caps should be half those numbers; size at master coordinates and scale 0.5 or apply equivalent density handling.

- All eight penguins share visible bounds **[10,15,108,101]** and foot baseline y116 on a 128px canvas. Preserve padding. At a **52×52 logical canvas**, visible body width is about44px inside a55px cell. This does not change board/input geometry. Semantic IDs remain red/orange/yellow/green/blue/purple/cyan/pink.
- Draw the shadow below and lock above using the same canvas size and center anchor. Lock is an open-center frozen band with a small physical clasp, leaving face, most belly and body hue visible. Adjust shadow opacity against the well during integration.
- Center the ice board frame at **384×384 logical** over the **330×330 logical** well. Nominal opening is660px; measured transparent center cross after antialiasing is **[55,54,659,659]**, approximately330×330 logical. The frame may cover a fraction of a logical pixel at the well edge; keep it separate from the gameplay input mask.
- `panel_frosted_9s` is intentionally a **hollow ice frame**. Put a flat rounded **#082C41 Pixi Graphics fill** behind it, avoiding generative shading artifacts when stretching long dialog panels. Insets left/top/right/bottom: **72/64/72/64**.
- Wide-button insets: **56/36/56/36**. Score: **64/40/64/40**. Toast: **32/24/32/24**. Scale the square button uniformly.
- Keep all text/numbers, simple icons, dimmers, focus/drag highlights and pressed/disabled treatments in Pixi. No copy or UI icons are baked into PNGs; the small physical clasp detail is part of lock art.
- Use one center-cropped shared background, dimmed by Pixi behind long copy. Optional P2 decorations were not produced.

## Evidence and provenance

See [`production-v1`](../../../docs/art/production-v1/) for exact prompts and source paths (`PROMPTS-v2.json`), initial prompts (`PROMPTS.json`), rejected panel attempts, export/proof scripts, PNG hashes (`SHA256.json`) and `QA.json`. Working-size generator originals remain at the Codex source paths; the selected modest-size exports are saved here as the portable deliverables. Do not make runtime builds depend on those external source paths.

Proofs: `penguin-family-proof.png` shows native/small-size colors, dark/light alpha and locks; `screen-composition-proof.png` assembles actual exported files at390×680 logical; `ui-slicing-proof.png` exercises actual textures at multiple sizes. These are offline compositions, **not integrated runtime screenshots**. Proof labels/icons are separate from asset pixels.

Export deterministically removes detached alpha specks while retaining the connected antialiased silhouette, resizes/aligns artwork and registers the board opening. It does not repaint or recolor generated artwork. All18 PNGs match manifest dimensions/bytes; intended transparent images contain exterior zero-alpha pixels, background/well are fully opaque, the hollow panel center has zero alpha and all penguins share registration. Normal-color proofs visually separate blue/cyan, red/pink and purple/pink.

Runtime/device, grayscale/color-vision, performance and user production acceptance remain open. Generative editing and aligned bounds are not guarantees of pixel-identical anatomy. No game tests/builds were run because runtime source was unchanged. No animation, sound, public logo, promotional art, optional decorations, atlas or deployment is included.

To reproduce exports on this Windows host, run `rowshift/docs/art/production-v1/build-proofs.ps1`. It uses source paths from `PROMPTS-v2.json`, explicitly rebuilds these exports and creates proofs. Preserve these PNGs independently because external generator paths are not portable.
