# Endless progression - 10 November 2026

Status: implementation complete; focused verification complete; human appearance/balance acceptance pending. No build/full suite/commit.

## Authorization and scope

Progression lead delegated endless numeric progression only. Tuning is PM-selected, not a verbatim user-number request. No checkpoint trail, terminal redesign, assets, platform or save-schema changes. Shared dirty changes were inspected first and preserved. Animation/companion owners continued editing presentation concurrently; their motion, diagnostics and art were retained.

## Decision and outcome

Existing CURRENT L1-9 thresholds remain 3,4,5,6,6,6,6,6,6. Costs to ENTER attained L11-15:7,8,9,10,11; L16-25:11,12,12,13,13,14,14,15,15,16. L26-28:16; L29:17; L33:18; L37:19; L41:20; L45:21; L53:22; L61:23. Interval doubles after every five increases, with attained boundaries15,25,45,85,... . starsRequired(current) is always cost to enter current+1.

Threshold helpers use logarithmic BigInt bands. collectStars uses exact cumulative costs and bounded binary search, not a promotion loop proportional to level/count. Search upper bound uses minimum cost3; safe-integer overflow throws explicitly. Internal BigInt never enters state/events. No arbitrary numeric cap; Number.MAX_SAFE_INTEGER is the representability boundary.

Effective gameplay level=min(numeric,10): stage9, nine colors, cap8, same L10 target bands/pressure, score x3. Every promotion preserves existing once-per-collection target sampling, pressure clamp, two-following-move grace, cooldown and charge. Star cadence remains 6 at L10 and beyond; refill-only provenance, two-star cap and at most one successful allocation per accepted move are unchanged. Numeric HUD/replay/celebrations continue past10 with L10 appearance and actual current/required counts. Badge labels of 3+ digits scale conservatively inside48px; L1-10 label geometry is preserved. Ordinary level achievement copy replaces terminal MAX copy. Legal-move exhaustion remains the only gameplay terminal rule.

## Files changed by this implementation

- src/domain/director.ts: thresholds, cumulative arithmetic, carry, plateau helpers and cadence.
- src/domain/index.ts: helper export, canonical endless state validation, remove null cadence stop.
- src/application/ProgressionPlayback.ts: unlimited threshold replay and denominator.
- src/application/PlaySession.ts and src/presentation/playProjection.ts: numeric collection/progress text.
- src/presentation/ProgressionHud.ts: capped art/color/style, growing fitted labels, denominator (preserves concurrent artist changes).
- src/presentation/LevelUpCelebration.ts: capped palette indices only; artist-owned vivid rays/choreography retained.
- src/presentation/WarmMorningHud.ts: capped promotion color index, ordinary level copy only; concurrent companion work retained.
- src/presentation/WarmCompanionCopy.ts: remove unused terminal max pool.
- tests/domain/star-levels.test.ts: updated cadence/carry and new boundary, large-count, plateau, deterministic replay, scoring/spawn/grace checks.
- tests/progression-playback.test.ts, tests/star-presentation.test.ts, tests/level-number.test.ts, tests/level-up.test.ts, tests/warm-companion-copy.test.ts: endless denominator/achievement/appearance/fit coverage.
- tests/game-sound.test.ts: renamed obsolete MAX gating test description only; no audio expectations changed.
- src/domain/README.md, docs/DECISIONS.md, this handoff: exact tuning/semantics/outcome. Historical 8 November simulation schedule remains null at L10, explicitly then-current.

## Verification evidence

Final six-file focused progression run:54/55 passed, with only the existing 130-move serialization test exceeding its default5s timeout under concurrent load (5304ms). Isolated rerun of that exact test with --testTimeout=60000 passed in1.80s, so all55 assertions/tests in those six files have green evidence against this final progression implementation. Files: domain/star-levels, progression-playback, star-presentation, level-number, level-up, warm-companion-copy. Coverage includes attained boundaries10/15/25/45/85/101, sequential independent threshold accumulation through180, split huge safe count carry, last safe level overflow, L1000 difficulty/scoring/RNG/refill/replay plateau, post10 transition grace/cooldown/charge, reduced-motion settled L10-to11 achievement and long labels.

Classic regressions:17/18 passed in combined run; long deterministic Classic test hit default5s timeout. Isolated exact-test rerun with --testTimeout=60000 passed in17.98s. Earlier domain/star-levels lower-level tests also retain L1-9 costs/cascade/carry/scoring/star provenance checks.

npm run typecheck passed after final shared scan. No full suite/build/browser/device matrix/commit.

Initial seven-file run including game-sound:27/30 sound tests passed, including both reduced-motion variants of settled L10 achievement gating. Three unrelated failures remain: supplied-voice fetch expects WAV but runtime fetches M4A; legacy mix test reads absent public level-up-penguin-icy.wav; decay test reads absent public star-collect.wav. No audio files or audio assertions were modified to hide these failures. Existing Vite extensionless config-loader warning remains.

## Compatibility and risks

Save owner: new canonical validation permits safe positive numeric levels beyond10 and requires stars<starsRequired(level), difficultyStage=min(level,10)-1. Previously capped L10 banked stars>=7 need explicit normalization/migration via collectStars before validation, with deliberate target-RNG/grace policy. Numeric state fields and event shape are unchanged; this implementer did not touch platform/schema. Existing live sessions with old capped state are not silently migrated.

Human later-level balance and visual acceptance remain open. Extreme safe-integer labels necessarily shrink within the existing compact badge. Concurrent animation/companion edits are shared integration risks; unrelated .rej artifacts and artist changes were not removed. Final source scan found no runtime MAX branch/maxLevel semantics; .rej patch evidence may still contain old source strings.
