# Rounder character silhouettes — candidate v1

Date: 7 November 2026. Status: **User approved all eight revisions and authorized planner implementation under CHZ-018**: “i like them. report to planner and tell him they can be implemented”. Generated with the built-in image_gen tool. This art/reporting chat has not changed runtime good-v1; implementation is handed to the planner.

User direction in creative chat `01a1b46e-75a5-7792-b577-c5df522359c4`: “i want them the same, but the edges should be a lot rounder. the entire silhouette needs to be a lot rounder for all characters, while keeping the base shape (triangle, hexagon etc)”.

Eight transparent PNGs in `assets/`, each128×128, total221,802 bytes. Preserve center anchor0.5/0.5, at most116px visible extent and foot baseline122, matching the existing good-v1 sizing convention. Manifest records exact bounds, hashes and source-original hashes. No animation or larger runtime resolutions were introduced.

Shape identities remain red round, blue square, yellow hexagon, green jar/glasses, purple triangle, orange diamond, cyan five-point star and pink heart. Revision increases corner radii, outward edge curvature and body fullness; characteristic faces, colors, expressions, feather tufts/accessories and glossy lighting guide each edit. Generative edits can alter small details; they are not pixel-identical face-preserving warps. `comparison.png` presents current/revised pairs at108px and52px canvas sizes for visual review, rather than claiming final production approval.

`PROMPTS.json` contains exact prompts, input paths and generator output paths. `prepare.ps1` uses the shared export helper declaration without running previous exports, removes disconnected alpha specks, resizes/aligns the generated art and builds the comparison. Only the selected128px PNGs are project-bound deliverables; generator working originals remain at the recorded Codex paths. Do not make runtime builds depend on those external paths.

No public runtime files, source sheets, locks, background, UI or gameplay code were changed by the art chat. The planner is now authorized to replace the eight runtime character sprites with this approved set. Keep other art, locks, semantic IDs and gameplay behavior intact, and ensure the extraction/build pipeline preserves these replacements. Grey shield is not a runtime color and is outside this eight-character revision.
