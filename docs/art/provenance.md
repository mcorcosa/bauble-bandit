# X-Mas Bandit art provenance

The [Art Director handoff](../handoff/art.md) records the approved direction, representative exploratory concepts, and the declined hand-inked treatment. The selected mockups and transparent masters are ImageGen PNGs from the original rework.

- **Visual references.** [Approved cream-board soft 3D mockup](references/approved-cream-board.png) · [Approved tone-on-tone baubles](references/approved-tonal-baubles.png) · [Early Bauble Bandit theme](concepts/theme-bauble-bandit.png)
- **Transparent masters.** [Original coral cat](sources/cat-original.png) · [Original teal tree](sources/tree-original.png) · [Local tonal edit to the cat’s spare ornament](sources/cat-tonal-ornament-edit.png)
- **Runtime rasters.** `public/assets/bauble-bandit/` contains the current logos `north-pole-horizontal.webp` and `north-pole-square.webp`. The normal campaign board uses the horizontal mark alongside the interactive cat. The square logo supplies `favicon.png` for the browser and Apple touch icon. The historical `stacked.png` and `horizontal.png` wordmarks used Bookman Old Style Bold. The runtime `cat.webp` carries the tonal ornament edit, and the original cat and tree PNGs are the masters for `cat.webp` and `tree.webp`. Bundled Fredoka accompanies its OFL license under `public/assets/fonts/`.
- **Procedural art.** `src/presentation/BaubleBanditArt.ts` paints the nine baubles, fitted frost locks, and tile shadows. `BrandArt.ts` supplies brand loading. `BaubleWardrobe.ts` paints and positions the bow tie at runtime.

The tonal edit was composited into the original sprite. The alpha was identical and pixels outside the ornament region were preserved. The approved runtime fingerprints are:

- `cat.webp` · `80111fb7d6be9de08c59a9247d087b58f3486cd1e1f4ea3b8807f122bf17ea8e`
- `tree.webp` · `0b823d2af37899ccf8ef518a785370f9cb2b1cf8cdd22889b4e63290d9463a33`
- `BaubleBanditArt.ts` · `276f5d3ad49870bce9641f68c341a7747a455c8d94701152d4e5efbb9a9ed166`

[Original generation and implementation evidence](../handoff/evidence/visual-implementation/verification.json) · [Tonal edit evidence](../handoff/evidence/tonal-baubles/cat-edit.json)

## Current North Pole ribbon masters — 13 December 2026

For the owner's title change, the Logo Concepts artist revised the first word on both ribbon masters in place to read **X-Mas Bandit**. The Art Director verified that all alpha values were identical to the approved 12 December PNGs and that changed pixels stayed within the first-word ribbon region.

- **Horizontal, 1800 × 768 (75:32).** Use the two-line title for wide covers and banners. SHA-256 `cf19fb1e52948c1267b11ec019fcde497778576be996aa1ff1ee512bb3a59b76`. [Horizontal master](../../art/brand/north-pole-ribbon/horizontal.png)
- **Square, 1200 × 1200 (1:1).** Use the one-line ribbon below the paw for icons and other square assets. SHA-256 `410ae5d38e66248eb7359d242da555df699ac7895cb9d12e2630446637269ba4`. [Square master](../../art/brand/north-pole-ribbon/square.png)

Preserve the title, approved colors, and chosen master's aspect ratio in future brand assets. The runtime derivatives use their existing paths and dimensions. `north-pole-horizontal.webp` is 750 × 320, `north-pole-square.webp` is 512 × 512, and `favicon.png` is 180 × 180. Local browser evidence is in `scratch/x-mas-bandit-art-review/after/`. [Owner's title decision](../handoff/status.md#confirmed-decisions)

## Approved North Pole ribbon logos — 12 December 2026

The owner approved both North Pole ribbon logos for Bauble Bandit branding. Both use the approved Busted tabby with its paw on the bauble, a cream **Bauble Bandit** title, and a folded teal ribbon.

- **Horizontal, 1800 × 768 (75:32).** The title ran on two lines on the folded ribbon, for wide covers and banners.
- **Square, 1200 × 1200 (1:1).** The title ran on one line on the ribbon below the paw, for icons and other square assets.

On 12 December, each full-resolution master matched its approved source PNG byte for byte. The historical SHA-256 fingerprints are recorded below.

- `scratch/bauble-3d/logo-concepts/north-pole-ribbon/bauble-bandit-horizontal.png` · `daf246125b92c627d03750d45b8c0e34bbb350e9059b090794feece8ba1e5e40`
- `scratch/bauble-3d/logo-concepts/busted-christmas-lettering/ribbon-square.png` · `b9a33f9264ccb3be41853bdaeb611105f75676ca0bb270a61baf648f59bcdb21`

## Recorded ImageGen prompts

### Original transparent cat

Make one new isolated game sprite, using the supplied Bauble Bandit mockup strictly as art direction. Match the cozy, mischievous coral #FF6845 full-body striped kitten on the upper right, in a low asymmetric crouch looking down-left at a single spare brick-coral satin ceramic ornament with bold cream concentric rings. The leftmost small cream paw visibly rests on top of that ornament, near the ground. Keep the raised curled tail on the right, big sculpted expressive eyes with one tilted brow, cream muzzle and paws, pink ears, whiskers and one little cheek fang. Tight 5:4 framing with complete silhouette and small transparent margins. Warm upper-left lighting and soft 3D sculpted matte finish. Real transparent background. No text, tree, floor plane, background, or other objects.

### Original transparent tree

Make one new isolated game background decor sprite using the supplied Bauble Bandit mockup strictly as art direction. Match the small teal #17645F stylized Christmas tree in the top-right of the reference. Simple softly rounded layers like matte painted ceramic with soft upper-left lighting, a small ivory star on top and just three small warm ivory baubles. Upright complete silhouette, simple cozy soft-focus detail, tight tall framing, a genuine transparent background. No cat, floor, text, interface, border, or other objects.

### Tonal edit to the spare ornament

Edit target is the first reference, the isolated transparent cat sprite. The second image is the approved direction for the spare ornament ONLY. Perform an extremely local edit to the round ornament immediately below the kitten's front-left paw. Keep the first image's entire cat pose, expression, whiskers, fur, paw overhang, tail, silhouette, framing, and transparent background exactly as-is. Keep the spare ornament's exact finished silhouette, position, lighting orientation and overlap with the paw. Repaint its body as warm cherry red matte ceramic (body approx #cb3834; soft top left #ef6664) and replace all ivory decoration with one thin light cherry-red ring and a small centered light cherry-red dot (tonal marking #f47773). The ring centerline diameter is about 50% of the body diameter and its stroke is about 6% of body diameter. The central dot diameter is about 14% of body diameter. The marks are matte paint, soft and flat against the sculpted round body. Preserve the existing clear alpha. Return one sprite in the same compact framing, with no background, tree, floor, border, text, or extra objects.
