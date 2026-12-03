# Warm Morning UI

Latest vertical-spacing follow-up: user rejects the taller layout's large gaps in a live screenshot. Warm now uses390×680 with unchanged360px board raised to y280; upper rows are tightened while the smaller level/bar remain. This supersedes the taller dimensions in the preceding reference implementation recorded below. No bitmap assets change. See CHZ-027/current level-star spec and compact-layout proof.

Latest header authority: `header-spacing-reference.png` archives the user's8November spacing/graphics/bar correction. Code-native Warm layout now uses a390×760 portrait, larger companion/compact bubble and shaded numeral/bar; the unchanged360px board moves to y370. This supersedes the prior current-board-location statement below. Character PNGs remain unchanged; no new raster runtime assets were generated. See `WarmLayout.ts`, CHZ-027 and the latest append in the existing level/star outcome.

Current level treatment: `level-number-approved.png` archives the user's explicit **A/Growing Number** correction. `ProgressionHud.ts` renders large colored numerals with subtle depth/oval shadow, factor beneath and fine MAX underline. Exact count/MAX remains in the adjoining bar. The earlier `level-banner-approved.png` is superseded provenance only; no ribbon/crown is rendered. See CHZ-027 and the level/star handoff for verification.

User-selected mock: `approved-mockup.png` (`exec-da9c6e44-74c4-4aca-a012-093190246b00.png`), approved for implementation in creative chat `01a1b46e-75a5-7792-b577-c5df522359c4` on8November2026. See CHZ-025.

The UI is code-native Pixi in `WarmMorningHud.ts`: cream/peach background with two sparse hill curves, title, menu/sound controls, prominent authoritative score, actual level/progress, and a companion speech bubble. It replaces the surrounding Soft Penguins gameplay UI. Existing board geometry, character textures and current star/score/freeze presentation remain owned by their existing modules. Other skins retain their UI and switching remains available.

`companion-source.png` is the selected built-in ImageGen cutout derived from the mock, not a board-character replacement. Exact prompt: `PROMPTS.json`. `prepare.ps1` performs a direct256px resize with generated alpha preserved, producing the54,112byte runtime `public/assets/warm-morning-v1/companion.png`. No other generated art is required. The original source is retained for provenance.

Companion bob/cheer/nod reactions run from PlaySession's presentation clock, with reduced-motion suppression. Game notices feed its bubble. No domain state/RNG is changed. New sound toggle uses safe device-local `rowshift.sound.v1`; gentle synthesized match chimes unlock only from user gestures, and no music/downloaded sound files are added.

`proof.html` is a development-only synthetic12480-score/level4 feedback state rendered using the real Pixi HUD, board and art. It is not a production entrypoint or naturally earned score/progression evidence.
