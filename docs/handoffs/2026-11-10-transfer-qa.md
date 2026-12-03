# QA transfer — 10 November 2026

Responsible role: dedicated Quality Assurance Manager for Penguin Pop Party. This handoff is documentation only. Inspected base: `7dd8448` (`Add endless progression and refine companion, motion, and lifecycle feedback`). Other owners are working concurrently; this is not a claim about the eventual transfer commit or a clean checkout.

## Role, authority and working method

- Remain a lead: receive conversational bug reports, inspect evidence/source, triage, set reproduction and acceptance criteria, delegate fixes and review outcomes. Do not implement code/config/assets. Directly writing this owned transfer handoff is an explicitly authorized documentation exception.
- The user authorizes focused local implementation/reproduction sidebar chats using `create_thread`, normally `gpt-6.1-sol` with low thinking. Reuse established owners; do not substitute hidden subagents. Coordinate specialist ownership before overlapping edits. No new chat is needed for this transfer.
- Keep intake lightweight: infer actual/expected behavior, trigger, impact and platform from the report and available evidence. Ask only for missing information necessary to proceed; do not force a template. Separate defects from visual tuning and product decisions.
- A clear requested fix should proceed through narrow delegation. Require a check that exercises the reported behavior, rather than a test that merely mirrors an implementation. Review scope, regression risk and evidence before declaring fixed. Distinguish implemented, technically verified and human/hosted accepted.
- No automatic GitHub issues or external messages. Internal bug/outcome records through implementers are authorized. Overall priorities and feature scope remain with PM. User playtesting is the default visual acceptance gate.
- Inspect `git status` before delegation; preserve shared edits. Focused tests and typecheck are standard for implementation. No broad audit, full suite, builds, device matrix or broad research without explicit authorization. Do not restart a server merely because an old listener check is inconclusive.
- All game-owned UI/notifications/overlays stay in Pixi canvas. Preserve deterministic domain/RNG, score and piece identity, ordered replay, pause/rebuild/teardown and reduced-motion behavior unless explicitly scoped.

Read `docs/PROJECT_MANAGER_HANDOFF.md`, `docs/README.md`, current `docs/DECISIONS.md`, relevant latest outcomes and `src/domain/README.md`. The bootstrap/root README and older questions include superseded claims: current source and dated outcomes take precedence, especially for endless progression and current companion dialogue.

## Bug actually triaged by this QA chat

**Open visual defect: brief black glitch near the score during level-up.**

- User report: “on level up animation, in the score area there is some black glitch. i think this might have to do with avif convertsion”. User confirmed **local browser game**. Browser/device/version and exact affected region are still unknown. The investigator's available game window was Firefox; this does not establish the user's browser.
- Expected: score region stays clean and readable through level-up onset, peak, retirement and subsequent normal score updates. Reported impact is a transient visual artifact; no evidence of scoring/state corruption or a gameplay blocker. No formal severity number was assigned.
- Trigger known only at feature level: attain a level and watch its animation. No exact seed/move/timing or reliable rendered reproduction was established. Do not invent reproducibility or attribute it to AVIF.
- Delegated to Animation Director, which reused its focused implementer and checked Art ownership. No runtime fix was made for this bug. Art confirmed no competing editor on affected seams during that investigation.
- Read-only localhost check initially failed under socket restrictions, then returned HTTP 200 with approved escalation. No server start/restart. Capture stopped before any screenshot: Computer Use reported unsupported browser URL-policy enforcement for the current Windows browser and instructed ending computer use. No retry/bypass was attempted. This is a tooling limitation, not evidence that the game failed to render.
- Initial request for a screenshot/clip and browser remains unanswered in this chat. The later specialist record says the user found the glitch too brief to capture and authorized an offline asset audit. That audit is complete; a screenshot is not a prerequisite to accepting the audit, nor evidence that the runtime defect is resolved.

Authoritative investigation: `docs/handoffs/2026-11-10-level-up-score-glitch.md`. It includes both the original blocked capture and later offline audit. `docs/ANIMATION.md` has the corresponding unresolved note.

## Offline audit: established facts and limits

- All twelve relevant runtime Warm companion, nine board-body and two logo rasters have genuine RGBA PNG signatures, transparent corners and no substantial visible black exterior matte. This is not an AVIF-to-transparent-overlay load path.
- Dark facial details are intentional. Very faint alpha 1–3 source residue exists in companion/logos; do not describe every exterior pixel as perfectly empty. Near-black pixels with meaningful opacity were distinguished from invisible RGB zero at alpha zero.
- Score, level-up, stars and approved medallion use runtime Pixi Text/Graphics/GraphicsContext. Generated canvas/text/GPU output was not pixel-rendered by this audit. The Warm score path does not display the historical Polar score plaque.
- The globally preloaded Polar background AVIF is not displayed by Warm; the other inspected Polar AVIF is runtime-excluded. Their AVIF pixels were not independently decoded. No blanket AVIF decoder/alpha claim is justified.
- `python scripts/audit-level-up-alpha.py` previously decoded fourteen supported RGBA8, noninterlaced runtime/reference PNGs using standard-library code. Full hashes, alpha histograms and dark component bounds are retained in `docs/handoffs/assets/2026-11-10-level-up-alpha-audit.json`. The command regenerates that report, not the source images. Pillow was unavailable; no installation was performed.
- Native relevant PNG previews were inspected by the specialist. No source/asset edit, format replacement, runtime test or before/after fix evidence resulted. The runtime-generated rendering path is a next investigation area, not an established cause.

**Status: unresolved.** AVIF causation remains unsupported by the inspected Warm load mapping. There is no rendered red-capable reproduction, diagnosis or verified fix. The subsequent artist patch is explicitly a separate task and must not be reported as fixing this bug.

## Current product context and decisions to preserve

These are cross-owner regression constraints, not additional bugs accepted by this QA chat. Details belong to the linked specialist outcomes.

- Warm Morning remains default with skin selection hidden; preserve Pearl & Ice branding, rounded penguins and the approved blue/yellow bulb Hint control. Progression uses the approved procedural medallion and current artist ambient treatment; no checkpoint-trail proposal was implemented.
- **Current progression is endless**, superseding capped level-10/MAX descriptions. Numeric levels continue beyond 10 while effective difficulty, nine colors, lock cap and ×3 scoring plateau at 10. Stars continue spawning at cadence six beyond 10 and the HUD retains a denominator. See exact tuning, numeric safety and migration cautions in `2026-11-10-endless-progression.md` and current domain contract. Human later-level balance/appearance is pending.
- Ordinary tab switching preserves the game view without automatically opening Pause. Manual menu pause and SDK/ad interruption safety remain. Hosted behavior is not established by local fixtures.
- Current companion source has pending settled-result aggregation (`resultDone`/`pending`), not the older first-clear/neutral-fallback policy. Move-local replies retire and expiry becomes blank. Preserve the exact blue animated pre-hint “Press for a hint!” prompt and priority/reduced-motion rules. The artist outcome records that current dialogue superseded its older patch context; do not restore an archived HUD snapshot. HUD is frozen for user testing pending owner coordination.
- Artist motion/level-up brightness is implemented; visual acceptance remains pending. Final recoil refinement is gain `.25` over the existing 420ms envelope, triggered by combo magnitude >=3 **or** a single matched scoring group of >=5 pieces. Large-single-group exclusion and combo-only restriction were intermediate superseded choices. Ice alone, 2× combos and groups of 3/4 do not independently trigger recoil.
- Sound timing choice is confirmed: “Overlap, timed to each cascade.” Same-clear groups start together; later cascades start at their own clear onset. Latest concurrency scheduling has focused technical evidence, but no human audible-improvement acceptance. Cartoon-v1/v2 audio remains audition-only.
- Earlier silence-only companion behavior, stale combo holds and persistent greeting fallback are superseded user corrections, not desired behavior to restore. Rejected card/dimmer/MAX-era level celebration layouts are history, not new work.

Remaining QA decisions: identify exact runtime artifact/browser and evidence needed to reproduce; select a narrow verified rendering fix only after reproduction; obtain human visual acceptance. No asset replacement, renderer change, new UI or gameplay retuning is approved as the glitch solution.

## Files, evidence and transfer artifacts

QA bug work changed documentation/evidence only: `docs/handoffs/2026-11-10-level-up-score-glitch.md`, its note in `docs/ANIMATION.md`, `scripts/audit-level-up-alpha.py`, and `docs/handoffs/assets/2026-11-10-level-up-alpha-audit.json`. This transfer adds only this file. No runtime assets were changed by the glitch investigation.

Relevant runtime/repro seams: `src/presentation/ScoreHud.ts`, `LevelUpCelebration.ts`, `ProgressionHud.ts`, `WarmMorningHud.ts`, `WarmMorningArt.ts`, `SoftPenguinArt.ts`, `src/application/ProgressionPlayback.ts`, and `scripts/level-star-proof.html` / `.ts`. Existing harness starting states may be synthetic; label them and exercise the real replay/rendering path. Artist and endless changes touched these seams after initial bug triage; reproduce against the transferred source, not a stale bundle.

At handoff inspection, unrelated working changes included `GameSound.ts`, `docs/DECISIONS.md`, concurrent audio test/outcome, audition directories, `good graphics/changes.patch`, and `scratch/`. Preserve them. The user now authorizes the transfer owner to commit/push **everything**, including audition/patch/scratch archives; older “do not indiscriminately commit” guidance is superseded for this transfer. This QA handoff task itself does not commit/push. Label archives as historical evidence, not runtime integration. In particular, do not restore `scratch/artist-motion-patch-backup` over current source. Supplied puppet atlas/rig files are retained, but current companion loads/deforms original `companion.png`; archive presence does not establish runtime usage.

No critical evidence for this QA glitch is known to exist only outside the repository. The current browser/session/server and a screenshot/clip were not captured for transfer. Old original generated-image references point to the previous machine and were unavailable for exact source comparisons; runtime PNGs and audit report are retained. Related Companion evidence has an important portability exception: ignored `.devserver-companion.log` contains raw user before/after JSONL and needs explicit preservation; normal git add/push does not transfer it. Essential samples are embedded in `2026-11-10-transfer-companion.md`. Browser logs/buffers are machine-local. Art is copying essential proposed references under `docs/art/transfer-art-reference-2026-11-10/`; use its inventory.

Chat IDs are old-machine coordination references, not dependencies for the next machine: PM `01a1c4fc-5d48-7191-aaa6-cc6d49d512f9`, QA `01a1c5d6-5a33-73a2-83e7-8c5869dbba5b`, Animation `01a1c5a8-6ef9-7801-92b2-fbcaead16e21`, Art `01a1c598-d712-7d51-bc3a-082a71d60d70`, Sound `01a1c4ff-3626-73d2-8832-db87a0e6e4d0`, Facebook `01a1c5c1-72a4-7ba1-a626-c22fb48ec62f`.

## Existing verification and known failures

No new tests, broad QA run or build was run by QA for this transfer. The glitch has **no passing runtime regression/fix evidence**. HTTP 200 and offline PNG inspection do not prove correct GPU/text rendering.

Reusable specialist evidence, not rerun here:

- Artist integration: seven motion test files 36/36; thirteen playback/presentation files 121/121; finalized companion owner reported 38 focused tests and typecheck. Later recoil refinement: `npm test -- --run tests/expressive-motion.test.ts tests/ice-fall-motion.test.ts` 8/8 and typecheck. Read the outcome for exact versions and reuse boundaries.
- Progression: six focused files 54/55 in combined run; the sole serialization timeout passed isolated with `--testTimeout=60000` in 1.80s. Classic 17/18 combined; the long deterministic test passed isolated with that timeout in 17.98s. All 55 progression and 18 Classic tests have green evidence, but the combined commands were not wholly green. Typecheck passed.
- Platform: `npm test -- --run tests/platform.test.ts tests/boot.test.ts tests/rewarded-hint.test.ts tests/browser-lifecycle.test.ts` 68/68 and typecheck, fixtures only. No remote durability/ad/hosted proof.
- Concurrent audio: `npm test -- --run tests/concurrent-match-audio.test.ts` 8/8; typecheck passed. Audible comparison and encoded onset quantification remain unverified.
- **Known unresolved audio failures:** `tests/game-sound.test.ts` was 27/30. One expects a WAV fetch where runtime requests M4A; two read absent `public` WAV fixtures (`level-up-penguin-icy.wav`, `star-collect.wav`). Supplemental audio/skin evidence reports 45 passed/3 failed. No expectations/assets were changed to conceal them. They are not claimed to be caused by the black glitch or fixed by the current audio scheduling task.
- Known Vite extensionless branding-import warning remains. No clean full-suite, fresh build, device matrix or release-readiness claim follows from these focused results. Existing dist output may be stale.

## Concrete next-machine continuation

1. Read this handoff and the current bootstrap/domain/specialist outcomes; inspect transferred `git status` and actual commit. Do not assume the inspected base is the final transfer SHA. Keep archival files separate in interpretation from runtime integration.
2. Use Node 22.12+ and install locked dependencies with `npm ci` if needed. Python standard library suffices for the retained PNG audit; no Pillow install is needed. Follow current package scripts. Inspect whether a local dev server exists before starting `npm run dev`; the old process does not transfer. Use the actual reported URL, not a presumed port or a stale dist build.
3. Resume the open level-up score glitch with Animation ownership and coordinate Art/companion seams. Ask the user's browser/device/version and which part of the score/header flashes if still necessary. A clip is helpful if practical, but they have reported the flash is too brief to capture.
4. Establish an authorized rendered feedback loop using the real local Pixi path, current progression and loaded font/assets. Existing level-star proof/test fixtures are starting points. Sample onset/peak/retirement and normal score updates. Respect computer-use policy/tool limitations; do not bypass the recorded browser policy stop or infer all next-machine browser tools are unavailable. Stop and report the actual blocker if no supported rendering path exists.
5. Once the exact artifact reproduces, have a focused implementer distinguish raster alpha/decode from procedural text/Graphics/mask/lifecycle behavior and change only the demonstrated cause. Preserve score authority, level gate, replay, pause/rebuild, reduced motion, medallion and current frozen companion work. Do not mass-convert assets based on the original AVIF suspicion.
6. After a relevant implementation change, appropriate focused checks include `npm test -- --run tests/score-hud.test.ts tests/level-up.test.ts tests/progression-playback.test.ts tests/level-number.test.ts` and `npm run typecheck`; adapt only to actual touched seams. A rendered before/after check must catch this visual symptom because mock-based unit tests alone cannot. Add focused lifecycle checks if that is the proven cause. Do not launch a full suite/build/matrix implicitly.
7. Record reproduction, cause, exact changes, focused results and remaining limits through the implementer. Obtain user local visual acceptance before closing; hosted/device acceptance is a separate gate. Route known audio fixture failures to Sound under PM priority instead of silently expanding this fix.

Related outcomes under `docs/handoffs/`: `2026-11-10-level-up-score-glitch.md`, `2026-11-10-artist-motion-patch.md`, `2026-11-10-endless-progression.md`, `2026-11-10-concurrent-match-audio.md`, `2026-11-10-seamless-browser-return.md`, `2026-11-10-facebook-sdk-audit.md`, `2026-11-10-pre-hint-companion-prompt.md`, `2026-11-10-circular-hint-button.md`. Current owner transfer instructions are `2026-11-10-transfer-{companion,animation,art,sound,progression,facebook,endgame}.md`; the bootstrap links the individual files. Companion pacing/move-relevance/contextual outcomes are retained as history and regression context; current settled-result source and newest Companion transfer supersede their intermediate policy. End-game rework and checkpoint trail remain proposal-only under explicit implementation holds; QA must not initiate their implementation as regression fixes.
