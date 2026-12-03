# Soft Penguins v1

Approved direction: the user selected `approved-mockup.png` in creative chat `01a1b46e-75a5-7792-b577-c5df522359c4` on 8 November 2026 and requested a new skin including UI. See CHZ-021.

`source-sheet.png` is the selected built-in ImageGen output. The exact production prompt is in `PROMPTS.json`. Two earlier transparency attempts had background artifacts and are not used. The selected source uses a flat chroma background; `prepare.ps1` performs deterministic grid splitting, chroma keying and technical resizing, without repainting characters. Run it from PowerShell to reproduce the nine packed PNGs and SHA-256 manifest.

Runtime characters are nine transparent128×128 PNGs in `public/assets/soft-penguins-v1`, fitted within110×116px with baseline122. Red round, blue squircle, yellow hexagon, green jar/spectacles, purple triangle, orange diamond, turquoise star and pink heart preserve semantic IDs. CHZ-022 promotes the gray oval reserve byte-for-byte into runtime as domain `gray`/texture `piece_grey`; `reserve/` remains preserved provenance. Packing now emits all nine runtime PNGs; the other eight are unchanged.

The rest of this skin is code-native Pixi/cached canvas art in `src/presentation/SoftPenguinArt.ts`: ivory background, pale grid, quiet panels, outlined controls, shadow and understated whole-character lock. PixiShell supplies charcoal type and text Menu/Pause controls in this skin, including retry, consent, menu, pause, score feedback and game-over surfaces. Existing skins and PNGs remain available.

`proof.html` is a development-only actual Pixi render with synthetic eight-color/locked state. It is not a production entrypoint, natural progression proof or physical-device acceptance.

8 November refinement: the user requests a more minimalist ice block for this skin's locked status. The initial centered padlock is superseded by a transparent whole-character cube with subtle blue outline, top/right bevels and two highlights. This is a small cached procedural texture in SoftPenguinArt, not a new generated PNG. Body art, common overlay sizing/application and other skins remain unchanged.
