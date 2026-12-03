# Progression transfer — 10 November 2026

## Ownership and transfer state

Responsible role: progression product/design lead. Decide and explain progression contracts, delegate implementation to one focused **visible Sol Low chat**, then review the shared result and focused evidence. Do not implement source personally or start hidden subagents. New implementation chats require user authorization; do not spawn tasks just to resume brainstorming. This owned handoff is directly authorized documentation work.

Inspected HEAD: `7dd8448` (endless progression and related presentation work are committed there). Concurrent audio work and archival files are dirty/untracked at this inspection. User now authorizes committing/pushing everything, including audition, patch and scratch archives; that is repository preservation, not runtime approval of those archives. This handoff performs no commit/push and claims no later hash. Preserve concurrent owners' changes.

## Implemented progression

Source of truth: `src/domain/director.ts`, `src/domain/index.ts`, `src/domain/README.md`. Numeric levels continue beyond 10; `starsRequired(currentLevel)` is the cost to ENTER currentLevel+1. Existing current L1–9 costs remain `3,4,5,6,6,6,6,6,6`.

Exact costs to ENTER attained levels:

- L10=6; L11=7; L12=8; L13=9; L14=10; L15=11.
- L16=11; L17–18=12; L19–20=13; L21–22=14; L23–24=15; L25=16.
- L26–28=16; L29–32=17; L33–36=18; L37–40=19; L41–44=20; L45=21.
- L46–52=21; L53–60=22; L61–68=23; L69–76=24; L77–84=25; L85=26; L86–100=26; L101=27.

The interval doubles after every five increases: attained band boundaries 15,25,45,85,…; intervals 2,4,8,16,… . For current level C in a band beginning B, interval I, base threshold T: cost is `T + floor((C-B+1)/I)`, for C from B through B+5I−1. Next band begins B+5I with base T+5 and interval 2I. These exact numbers are **PM-selected tuning under the user's slowing-growth direction**, not numbers dictated verbatim by the user.

Thresholds use logarithmic BigInt arithmetic; collection uses exact cumulative costs and bounded binary search. State/events stay JSON numeric values. Positive safe-integer levels have no arbitrary cap; overflow throws at the numeric representability boundary. Multi-level star excess carries.

Effective gameplay level is min(visible level,10): nine colors, lock cap8, difficultyStage9, unchanged L10 pressure coefficients/target bands and score multiplier x3. Post10 does not introduce score inflation or increasing difficulty. Each collection promotion retains prior target-RNG sampling policy, pressure clamp, two following accepted moves of grace, cooldown and charge carry. Stars continue at cadence6 accepted moves after10, refill-only, cap2 present, at most one successful allocation per accepted move including cascades. Lower cadences remain L1–2=3, L3–4=4, L5–6=5, L7+=6.

HUD, star replay and level celebrations show actual numeric level/current-next requirement instead of MAX. Higher levels reuse L10 style/colors; long badge labels shrink inside existing geometry. Existing artist motion/companion behavior was preserved. Game over remains no legal moves, no automatic reshuffle, and level completion never resets the board. All game UI remains Pixi.

## User decisions versus proposals

Approved/implemented: continue beyond10; freeze difficulty at10; reuse L10 appearance; slow threshold increases after15. PM retained x3 scoring and selected the precise doubling schedule above. No new persistence/platform feature was implemented by this work unit.

Approved direction, **not implemented**: mixed progression approach with checkpoint trail variants proposed by Art Director; user reserves a better end-game popup showing maximum level reached for a later task. No trail variant or popup redesign is approved for implementation here.

Latest brainstorming direction: user prefers companion swag that becomes increasingly ridiculous and over the top, with party equipment/disco ball. **No swag or unlock schedule is approved or implemented.** Latest concrete suggestion, awaiting discussion: L1 crooked paper party hat; L2 star sunglasses; L3 giant glitter bow tie; L4 two-balloon backpack; L5 sequin jacket; L6 party crown replacing hat; L7 glitter microphone; L8 overhead mini disco ball; L9 rainbow balloon bouquet replacing two balloons; L10 extravagant feather cape. Mostly cumulative, keeping face readable and board clear. Reveal poses and next-unlock preview are also proposals only. Party art, size, motion, speech-bubble clearance, post10 reward policy and exact unlock levels remain decisions.

Earlier generic route/collection/scenery/ritual suggestions did not satisfy the user; do not treat them as accepted specs. A historical personal-best target was discussed only as a future persistence feature. Do not conflate current-run numeric advancement with implemented historical records. Any future historical-best work must first inspect the save/platform owner's latest state.

## Changed files and assets

Endless implementation: `src/domain/director.ts`, `src/domain/index.ts`; `src/application/ProgressionPlayback.ts`, `src/application/PlaySession.ts`; `src/presentation/ProgressionHud.ts`, `LevelUpCelebration.ts`, `WarmMorningHud.ts`, `WarmCompanionCopy.ts`, `playProjection.ts`; affected tests below; `src/domain/README.md`, `docs/DECISIONS.md`, and `docs/handoffs/2026-11-10-endless-progression.md`. Palette clamping is this subsystem's seam in artist/companion-owned files; preserve their newer motion/copy/diagnostics. No new runtime image/audio assets were required by progression. Swag has no assets yet.

`good graphics/changes.patch`, `scratch/`, and `art/audio/level-up-penguin/cartoon-v1/` and `cartoon-v2/` are transfer archives/auditions, not an instruction to apply patches or wire audition assets into runtime. Artist integration outcome distinguishes applied source from archived evidence. No critical progression artifact is known to exist only outside the repository; copy the actual checkout/archive payload, not just this chat.

## Existing verification; no new checks run for transfer

Commands for the recorded focused evidence:

```sh
npm test -- --run tests/domain/star-levels.test.ts tests/progression-playback.test.ts tests/star-presentation.test.ts tests/level-number.test.ts tests/level-up.test.ts tests/warm-companion-copy.test.ts
npm test -- --run tests/domain/star-levels.test.ts -t "replays explicit star metadata and serializes deterministic long Classic progression" --testTimeout=60000
npm test -- --run tests/domain/classic.test.ts
npm test -- --run tests/domain/classic.test.ts -t "long deterministic Classic play serializes, scores, progresses and replays lock events" --testTimeout=60000
npm run typecheck
```

Recorded six-file progression result:54/55 initially passed; existing130-move serialization test exceeded default5s under concurrent load (5304ms). Isolated exact-test rerun passed1.80s: all55 have passing evidence. Classic17/18 initially passed; deterministic long test timed out at5s, then isolated rerun passed17.98s. Typecheck passed. Boundary/carry tests include attained10/15/25/45/85/101, sequential accumulation through180, huge split-count equivalence, overflow, L1000 score/pressure/RNG/refill/replay parity, post10 grace/cooldown, reduced motion and long labels. Lead reviewed source, shared integration, historical evidence preservation and removal of terminal MAX assumptions.

Initial `tests/game-sound.test.ts` result27/30: settled L10 gating passed; unrelated failures expected WAV fetch versus runtime M4A, missing `level-up-penguin-icy.wav` mix fixture, missing `star-collect.wav` decay fixture. No audio assertion was changed to hide them. These are historical findings; current concurrent sound work belongs to its owner. Existing Vite config-loader warning was also observed. No full suite/build/device/visual acceptance was performed by progression; built output may be stale. Later shared edits are not automatically covered by this earlier evidence.

## Risks and next-machine instructions

1. Read `docs/PROJECT_MANAGER_HANDOFF.md`, this file, the endless outcome and current domain source before resuming. Install the project's supported Node (handoff specifies22.12+) and `npm ci` as needed. Inspect git status and current owners' handoffs; do not replay archival patches or restore scratch backups over current source.
2. Continue as design lead. If the user resumes swag brainstorming, present the proposed L1–10 sequence as unapproved; clear art direction/unlock choices before implementation. Coordinate Art Director for companion silhouettes/party equipment and Animation Director for reveals. Respect dedicated companion messaging ownership. Do not implement trail or end-game redesign implicitly.
3. Save compatibility: canonical state requires stars<starsRequired(level), stage=min(level,10)−1 and safe positive level. Old capped-L10 states may bank stars>=7 and now fail validation. A restore owner must choose explicit normalization/migration via collectStars and deliberate RNG/grace/presentation semantics, or restart policy; progression did not silently migrate them. Reproduce by restoring old L10 state with7+ banked stars and invoking a validated operation. Do not infer a schema policy from this handoff.
4. Human later-level pacing and portrait readability remain open: normal star, L9→10, L10→11, and larger numeric badges; difficulty must plateau and score remain x3. Rising costs can feel grindy. The slowing schedule is tuning, not proof of human pacing. Extreme safe-integer labels necessarily become tiny; do not retune without authorization.
5. Reuse passing evidence. If source changes, run only affected checks/typecheck; isolate known long tests with an explicit timeout rather than treating load timeouts as functional failures. Do not begin a full suite/build/release audit merely for transfer. Preserve sound/artist owners' current fixes.

Related: `docs/handoffs/2026-11-10-endless-progression.md`, `2026-11-10-artist-motion-patch.md`, `2026-11-10-companion-contextual-replies.md`, `2026-11-10-level-up-score-glitch.md`, `2026-11-10-facebook-sdk-audit.md`, `2026-11-10-concurrent-match-audio.md` (all in this handoff directory). Read newer owner transfer files when present. Implementation chat identifier for provenance: `01a1c5e6-f6cc-7cc1-88b0-d45709589e52`; source/contracts and portable outcomes are the durable record.
