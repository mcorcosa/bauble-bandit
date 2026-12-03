# Artist motion patch integration - 10 November 2026

Status: technical integration complete. Director read-only review confirms current merged HUD motion/settled-dialogue hooks; HUD remains frozen for live user testing. Human visual acceptance pending.

Authority: direct user requests implementing good graphics/changes.patch supplied by their artist. This is separate from the unresolved black score-area glitch; no fix or cause for that glitch is claimed.

## Patch identity and safe integration

Original patch preserved untouched. SHA-256: cecf2fd580d563cb9d6eab0e86e4a10f6c0181d214da22d6b8baac549d166508.

Initial git apply --check --binary failed on LevelUpCelebration.ts, ProgressionHud.ts, WarmMorningHud.ts and playProjection.ts because current shared source had newer edits. Reversible source/test snapshots are retained under scratch/artist-motion-patch-backup (test backups use .backup suffix so Vitest does not discover them). Clean additions/changes applied with git apply --binary excluding conflicts; conflict files then received clean hunks through git apply --reject, with only conflicting context reconciled manually. Reconciled reject records moved into scratch, not left under src. No git index reset, staging, commits or unrelated rollback.

## Supplied scope

- Session-owned BoardImpactPlayback: bounded 420ms recoil, active session clock, pause/reward suspension and disposal reset. Recoil transforms board/masks/effects together about board center; it adds no input gate.
- Clear timing by largest scoring group: 3 ->190ms, 4 ->300ms, 5+ ->460ms, retaining at least360ms clear portion for frozen clears (patch uses max(tierDuration,360)). Existing stress anticipation and authoritative event order remain.
- Tile pop squash, gather/launch/round/disappear poses; accelerating fall/contact/compression/rebound with planted settle. Reduced motion is still/fade as supplied. Drag stretch and small hint-line wiggles are presentation only.
- Nine-slot MatchBurstFx pool, tiered rings/sparks; richer cached blocker crack/frost/streak effects, bounded geometry, no per-frame display allocation.
- Punchier transparent LevelUpCelebration entry, richer brighter hue-matched rays/rings/stars. Existing level-up reading gate unchanged. Current effectiveGameplayLevel palette indexing is retained for attained levels beyond10.
- ProgressionHud ambient glow/sheen/four stars added around the current approved procedural medallion/bar. Artist destroy cleanup clears the shared sheen mask; no checkpoint proposal art was implemented.
- Original-image mesh companion breathing/greeting/speech/joy/dance, feet anchoring, six idle glints and extended level dance beyond the gate without extending input lock. Current blue hint button/prompt/style cache/single guarded text owner and diagnostics preserved. Category and dance are distinct react arguments (fourth MoveReply, fifth boolean); break and level-up request dance.

## Asset/load verification

Embedded public/assets/warm-morning-v1/puppet-v1/parts-atlas.png is a genuine1024x1024 PNG,925,784bytes. git hash-object returns exact supplied OID6cfe01c1d833d0ff282dbaf0e9924080fc5710c0. Original companion.png has no git diff and was not edited. rig.json parses with13parts on256x256 logical canvas. All added textual files are byte-identical to their supplied added-line payloads. Raw git hash-object --no-filters also matches rig/CompanionRig header OIDs; default Git text normalization can produce a different hash for those CRLF files. Binary atlas OID matches with either mode. No supplied asset was regenerated or edited.

Important supplied discrepancy: README describes an atlas-parts rig, but CompanionPuppet actually creates a33x33 MeshPlane over art.texture('companion_warm'), and WarmMorningArt loads the ORIGINAL companion.png plus existing nine body PNGs. CompanionRig is exported metadata with no runtime importer; rig.json/parts-atlas are not fetched. Its parts/*.png strings are descriptive unused metadata, not missing runtime requests. No atlas/frame loader or replacement artwork was invented. CompanionPuppet tests assert the original load path and shared texture identity.

## Shared changes and ownership

Existing main/platform/PixiShell/vite debug instrumentation untouched. Concurrent level-beyond10 domain/ProgressionPlayback/copy/test edits belong to another task; they are preserved and are not attributed to the artist patch. Palette index cap remains while actual level text is displayed.

A concurrent companion implementer replaced the earlier first-clear/neutral-fallback policy with current resultDone/pending settled-result aggregation, blank expiry and current diagnostics. That CURRENT flow is preserved rather than restoring the artist patch's older dialogue state. Motion is attached to settled reactions; exact combo multiplication copy and fifth-argument break dance were reconciled. Routine reactions retain artist power .4 (match)/.7 (strong); combo/break/level dance remains. Empty dialogue ends speech immediately. The new pending settled-result/blank-expiry policy intentionally supersedes prior per-wave/fallback behavior; no old firstClear/neutral fields were restored. Subsequent explicit ownership hold stopped all HUD/overlapping-test writes. The companion owner finalized settlement/encoding and validated38focused tests plus typecheck. Director and this implementer then inspected current HUD read-only and found all artist motion hooks present; no further HUD merge is required. A concurrent source snapshot is retained in scratch for review; do not restore it over newer shared changes.

## Verification to date

- npm test -- --run tests/ambient-dance.test.ts tests/companion-puppet.test.ts tests/expressive-motion.test.ts tests/ice-fall-motion.test.ts tests/match-burst.test.ts tests/tile-pop-motion.test.ts tests/idle-hint.test.ts:7files,36/36passed.
- npm test -- --run tests/play-session.test.ts tests/level-up.test.ts tests/score-hud.test.ts tests/score-playback.test.ts tests/blocker-break.test.ts tests/blocked-line-feedback.test.ts tests/progression-playback.test.ts tests/star-presentation.test.ts tests/rewarded-hint.test.ts tests/hint-attention.test.ts tests/hint-delivery.test.ts tests/match-scores.test.ts tests/level-number.test.ts:13files,121/121passed.
- npm run typecheck passed after independent reconciliation; reuse companion owner's later passing typecheck for the finalized frozen HUD.
- Supplemental audio/skin run: tests/game-sound.test.ts tests/star-audio.test.ts tests/skin-switch.test.ts:45passed,3failed. Failures are old WAV expectations/missing level-up-penguin-icy.wav and star-collect.wav while current unchanged GameSound requests M4A assets. tests/game-sound.test.ts was already modified before artist integration and is not in artist patch; no audio files/production audio changes were made by this integration. Do not claim this supplemental group fully green.
- Finalized HUD verification reused from the companion owner/director: npm test -- --run tests/companion-move-relevance.test.ts tests/warm-morning.test.ts tests/pre-hint-companion.test.ts tests/warm-companion-copy.test.ts:38/38passed. Interim15dialogue/encoding/test-fixture failures were reported and then resolved by that owner, not hidden or blamed on artist geometry. The combined affected green evidence is195tests (121+36+38), with no redundant rerun during the live HUD freeze.

No full suite, build, install, dev-server restart, browser/CUA or device matrix. Human visual/motion acceptance remains pending. No black-glitch fix claimed.

## Supplied changed paths

- public/assets/warm-morning-v1/puppet-v1/README.txt
- public/assets/warm-morning-v1/puppet-v1/parts-atlas.png
- public/assets/warm-morning-v1/puppet-v1/rig.json
- src/application/BoardImpactPlayback.ts
- src/application/PlaySession.ts
- src/presentation/BlockerBreakFx.ts
- src/presentation/CompanionMotion.ts
- src/presentation/CompanionPuppet.ts
- src/presentation/CompanionRig.ts
- src/presentation/LevelUpCelebration.ts
- src/presentation/MatchBurstFx.ts
- src/presentation/PixiBoard.ts
- src/presentation/ProgressionHud.ts
- src/presentation/TileFallMotion.ts
- src/presentation/TilePopMotion.ts
- src/presentation/WarmMorningArt.ts
- src/presentation/WarmMorningHud.ts
- src/presentation/playProjection.ts
- tests/ambient-dance.test.ts
- tests/companion-puppet.test.ts
- tests/expressive-motion.test.ts
- tests/ice-fall-motion.test.ts
- tests/idle-hint.test.ts
- tests/match-burst.test.ts
- tests/tile-pop-motion.test.ts
- tests/warm-morning.test.ts


10 November user refinement: "the shaking is wayy too powerful. tone it down". BoardImpactPlayback now applies one BOARD_IMPACT_GAIN=.25 uniformly to translation, scale deltas and rotation:75% less recoil amplitude. Existing420ms envelope, triggers and session timing remain. Only recoil amplitude changed; frozen HUD/dialogue and other artist motion untouched. Verification: npm test -- --run tests/expressive-motion.test.ts passed4/4; npm run typecheck passed. No build/browser/server restart/commit. User playtest for feel remains pending.


10 November direct user refinement: board shaking now triggers ONLY for combo magnitude >=3, defined consistently with companion combos as max(cascade depth, simultaneous scoring-group count). A large single group or ice break alone no longer triggers recoil, nor does2x. Reduced .25gain and420ms envelope remain. Updated focused trigger/lifecycle fixtures: expressive-motion + ice-fall-motion8/8passed; typecheck passed. No frozen HUD changes. User visual feel acceptance pending.


10 November user clarification supersedes the combo-only restriction: recoil may also trigger for a single matched scoring group of5+pieces. Final trigger is combo magnitude>=3 OR largest matched group>=5. Groups3/4,2x combos and ice alone do not trigger; .25gain/420ms timing unchanged. Expressive-motion + ice-fall-motion8/8passed; typecheck passed. Human feel acceptance pending.
