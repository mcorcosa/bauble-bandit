# Bauble Bandit art provenance

The [Art Director handoff](../handoff/art.md) records the approved direction, representative exploratory concepts, and the declined hand-inked treatment. The selected mockups and transparent masters are ImageGen PNGs from the original rework.

- **Visual references.** [Approved cream-board soft 3D mockup](references/approved-cream-board.png) · [Approved tone-on-tone baubles](references/approved-tonal-baubles.png) · [Early Bauble Bandit theme](concepts/theme-bauble-bandit.png)
- **Transparent masters.** [Original coral cat](sources/cat-original.png) · [Original teal tree](sources/tree-original.png) · [Local tonal edit to the cat’s spare ornament](sources/cat-tonal-ornament-edit.png)
- **Runtime rasters.** `public/assets/bauble-bandit/cat.webp`, `tree.webp`, `stacked.png`, `horizontal.png`, and `favicon.png` under that directory. The runtime cat carries the tonal ornament edit. The original cat and tree PNGs are the source masters. The raster wordmarks used Bookman Old Style Bold. Bundled Fredoka accompanies its OFL license under `public/assets/fonts/`.
- **Procedural art.** `src/presentation/BaubleBanditArt.ts` paints the nine baubles, fitted frost locks, and tile shadows. `BrandArt.ts` supplies brand loading. `BaubleWardrobe.ts` paints and positions the bow tie at runtime.

The tonal edit was composited into the original sprite. The alpha was identical and pixels outside the ornament region were preserved. The approved runtime fingerprints are:

- `cat.webp` · `80111fb7d6be9de08c59a9247d087b58f3486cd1e1f4ea3b8807f122bf17ea8e`
- `tree.webp` · `0b823d2af37899ccf8ef518a785370f9cb2b1cf8cdd22889b4e63290d9463a33`
- `BaubleBanditArt.ts` · `276f5d3ad49870bce9641f68c341a7747a455c8d94701152d4e5efbb9a9ed166`

[Original generation and implementation evidence](../handoff/evidence/visual-implementation/verification.json) · [Tonal edit evidence](../handoff/evidence/tonal-baubles/cat-edit.json)

## Recorded ImageGen prompts

### Original transparent cat

Make one new isolated game sprite, using the supplied Bauble Bandit mockup strictly as art direction. Match the cozy, mischievous coral #FF6845 full-body striped kitten on the upper right, in a low asymmetric crouch looking down-left at a single spare brick-coral satin ceramic ornament with bold cream concentric rings. The leftmost small cream paw visibly rests on top of that ornament, near the ground. Keep the raised curled tail on the right, big sculpted expressive eyes with one tilted brow, cream muzzle and paws, pink ears, whiskers and one little cheek fang. Tight 5:4 framing with complete silhouette and small transparent margins. Warm upper-left lighting and soft 3D sculpted matte finish. Real transparent background. No text, tree, floor plane, background, or other objects.

### Original transparent tree

Make one new isolated game background decor sprite using the supplied Bauble Bandit mockup strictly as art direction. Match the small teal #17645F stylized Christmas tree in the top-right of the reference. Simple softly rounded layers like matte painted ceramic with soft upper-left lighting, a small ivory star on top and just three small warm ivory baubles. Upright complete silhouette, simple cozy soft-focus detail, tight tall framing, a genuine transparent background. No cat, floor, text, interface, border, or other objects.

### Tonal edit to the spare ornament

Edit target is the first reference, the isolated transparent cat sprite. The second image is the approved direction for the spare ornament ONLY. Perform an extremely local edit to the round ornament immediately below the kitten's front-left paw. Keep the first image's entire cat pose, expression, whiskers, fur, paw overhang, tail, silhouette, framing, and transparent background exactly as-is. Keep the spare ornament's exact finished silhouette, position, lighting orientation and overlap with the paw. Repaint its body as warm cherry red matte ceramic (body approx #cb3834; soft top left #ef6664) and replace all ivory decoration with one thin light cherry-red ring and a small centered light cherry-red dot (tonal marking #f47773). The ring centerline diameter is about 50% of the body diameter and its stroke is about 6% of body diameter. The central dot diameter is about 14% of body diameter. The marks are matte paint, soft and flat against the sculpted round body. Preserve the existing clear alpha. Return one sprite in the same compact framing, with no background, tree, floor, border, text, or extra objects.
