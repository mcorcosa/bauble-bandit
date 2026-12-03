# Rowshift domain contract

Import from `index.ts`. The domain is synchronous, pure TypeScript: no renderer, DOM, timers, storage or SDK. Inputs are never mutated. [CHZ-022](../../docs/DECISIONS.md#chz-022--star-led-visible-levels-ninth-color-and-hidden-lock-pressure) supersedes timed Classic progression with collected stars. CHZ-008/009/012/013/019 retain connected matching, base scoring, locked lines, terminal boards, one conditional refill redraw and simple-triple-only lock placement. Numerical v1 tuning is manager-selected, exported in `STAR_LEVEL_TUNING`, and remains subject to human playtesting (Q-007).

## State and commands

`createGame(seed, colors?, options?)` creates a stable, playable 6×6 board, level 1, six active colors, score zero, no locks and no stars. The immutable default palette is red/orange/yellow/green/blue/purple/cyan/pink/**gray**. Custom palettes require exactly nine distinct nonempty strings. `state.colors` contains all nine; refills use only the first `director.activeColors`. Survivors never recolor.

`GameState` includes board, board RNG, monotonic `nextId`, score, director, terminal flag and `refillRerolls`. A piece owns its optional `locked` and `starred` booleans. Identity carries both through circular shifts and gravity. Clearing removes both. A lock forbids any row/column containing its piece from shifting, but does not prevent gravity or a permitted crossing-line match from clearing it.

Retain the entire state for deterministic continuation. New director fields `level`, `stars` (progress toward next numeric level), `starCharge`, and `lockCooldownMovesRemaining` are required alongside RNG/counters/activeColors/cap/pressure/target/grace. Old serialized states require restart or explicit migration; gameplay saves remain unimplemented.

- `attemptShift(state, {axis:'row'|'column',index,offset})` uses zero-based lines, safe integer nonzero offsets, right/down positive. Offset multiples of six reject as no match. Accepted results contain state, ordered events, cascades, integer move `scoreDelta`, and `lockEligible`.
- Rejections preserve the exact input state reference, both RNG streams, clocks, score and charge. Reasons are `no-match`, `locked`, `game-over`. No-match supplies an attempted board for visual rollback; locked/terminal supplies an unchanged board.
- `findMatchGroups` returns maximal orthogonally connected same-color components of at least three, ordered by first row-major cell with row-major members. Any shape qualifies. Diagonals, holes and opposite edges do not connect. `findMatches` returns their globally row-major union.
- `legalMoves` enumerates matching unlocked row/column shifts, lines 0..5, offsets 1..5, on a stable full board. **Game over means no legal moves.** No automatic reshuffle, score failure, lock pressure failure or level completion ends a game.
- `shiftBoard` is an immutable raw permutation; locked lines throw. `reshuffle` is administrative/testing only, preserves identities/colors/metadata, and is never a Classic rescue action.
- `assertBoard` validates occupancy, stable IDs, base/single-cell footprints and boolean metadata. State validation additionally verifies palette/director consistency and the two-star maximum.

## Visible progression and scoring

Normal Classic has no move-driven level timer (`movesUntilStage:null`). Only collecting stars from cleared pieces advances visible levels. Stars in every cascade count, including locked starred pieces. Excess carries through any number of thresholds using exact BigInt cumulative costs and bounded binary search (never a loop per earned level). There is no terminal progression level; only no legal moves ends the game.

`STAR_LEVEL_TUNING` owns thresholds [3,4,5,6,6,6,6,6,6], multipliers in integer hundredths [100,115,130,150,170,190,210,235,265,300], level/color/cap tables, star schedule/cap, grace and all pressure coefficients/target bands. Helpers `starsRequired`, `levelMultiplier`, `colorsForLevel`, `lockCapForLevel`, and pure `collectStars` expose them.

Levels 1–2 use six colors, level 3 seven, level 4 eight, level 5+ nine. Level-ups happen **after the complete move's scoring, refills, pressure and lock decision**. New colors enter future refills only; the move that unlocks a color still uses its move-start palette. Transition moves skip new-lock placement and grant two following accepted moves of grace. Rejections consume no grace. The cap is zero at L1, two at L2, then increases one per level to eight at L8+.

`calculateScore(groups,cascade)` / `scoreMatches(board,cascade)` expose base scoring with `levelMultiplier:1` and `levelBonus:0`:

1. Group of n: `100*n + 50*(n-3)^2`.
2. Sum bases, multiply by `min(2,1+0.25*(groupCount-1))`, round half up. Record the integer difference as `simultaneousBonus`.
3. Add 250 per cleared lock; lock bonus does not receive simultaneous bonus.
4. Multiply by `min(3,1+0.5*(cascade-1))`, round half up. Record `cascadeBonus`.
5. During `attemptShift`, multiply each completed clear-round subtotal by the **move-start** level's integer-hundredths multiplier, divide by 100 and `Math.round` once more. `levelBonus` records the difference. Sum resulting round deltas for the move score.

A triple at L2 is 345; collecting a threshold star in that move still scores at ×1.15, and subsequent moves use the new multiplier. Every clear event carries complete `ClearScore`, `scoreDelta`, cumulative `scoreTotal`, one-based cascade and explicit `starsCollected`. Overflow throws without mutation.

## Controlled stars

Current policy (8 November pacing plus 10 November endless amendment): every accepted move adds one charge; the star cost follows the **move-start level**: L1–2 three, L3–4 four, L5–6 five, L7 and above six. `STAR_LEVEL_TUNING.spawnEveryMovesByLevel` centralizes [3,3,4,4,5,5,6,6,6,6], exported through `starSpawnCadence(level)`. At most **two** starred pieces are present. `spawnRefillStar(beforeRefill,afterRefill,director)` selects only identities newly created in that refill batch, using director RNG. Survivor metadata never gains a star. The chosen piece is starred before the `refill` event is created, so replay consumes its ordinary `added` record; there is no separate metadata-only star-spawn event.

Every clear/refill round of a move uses that move's original level: level collection is applied only after resolution. Thus allocation before collection in an L2 to L3 transition uses cost3; collection holds all subsequent refills, and later moves use cost4. A level-up never resets, clamps or spends carried charge. Example: charge3 carried from L2 remains3 at L3 and needs one more accepted move for cost4. At L10 and above allocation continues at cost6 under the same cap/refill/carry/RNG rules.

Once any clear collects a star, suppress allocation in its following refill and every remaining refill of that accepted move. Suppression consumes no star-selection RNG and spends no charge; the accepted-move charge increment remains. The hold resets on the next accepted move, without removing stars allocated before collection. Existing stars can still clear.

Attempt allocation during successive refills before collection until one succeeds; at most one successful allocation per accepted move, including cascades. Cap/no new eligible identity preserves charge and consumes no allocation RNG/opportunity. Carried charge can fund at most one star per later move. A newly starred refill piece may clear in a subsequent cascade of the same move; its star counts normally. New stars remain unlocked at creation but may be locked by a later safe placement.

This controlled schedule avoids independent per-move luck/droughts while the reduced cadence/cap makes stars rarer. Collection produces a 450ms gold Pixi pulse and 1200ms `Star collected! current/required` label above the level bar, with no input/replay delay. Level/color notices suppress collection text/pulse. Graphics are constructed once per screen, animated only by alpha/scale, and destroyed on navigation. The final director event carries aggregate `starsCollected` for feedback; sum **clear events only** when measuring collected totals, to avoid counting that aggregate twice.

## Hidden lock pressure

Board RNG starts from the uint32 seed. Independent director RNG starts from `(seed ^ 0xa511e9b3) >>> 0`; both use xorshift32. Director draws target bands, safe-lock selection and star selection. No clock/score/presentation input consumes gameplay RNG.

After each accepted complete move, compute integer hundredths using its **move-start level**, then store normal units:

`max(0, oldPressureHundredths + 35 + 15*(min(level,10)-1) + weakBonus - 20*max(0,totalCleared-4) - 75*extraSimultaneousGroups - 60*(clearRounds-1) - 150*locksCleared)`

`weakBonus` is 100 exactly when there is one clear round containing one connected group totaling 3–4 tiles; otherwise zero. `extraSimultaneousGroups` is the sum of `max(0,groupsInRound-1)`, equivalently total groups minus clear rounds. Pressure accumulates while locks are disabled/during grace/cooldown and never appears in the player HUD. CHZ-026 caps the updated pressure at the current non-null target: only one pending lock can bank; strong relief can unarm it. Weak 3–4 behavior is unchanged.

Thresholds are seeded uniform inclusive integer bands: cap2 5–8, caps3–4 4–7, caps5–8 3–6. A level-up samples the band's target for the new cap after the move's old-level decision; carry pressure clamped to the new target. A successful placement resets pressure to zero, samples the next target, and sets `lockCooldownMovesRemaining:2`. No independent per-move lock dice.

CHZ-019 eligibility is necessary: **the entire move has exactly one clear round, exactly one connected group, exactly three tiles**. Three-cell L qualifies. Larger groups, simultaneous groups and any cascade postpone placement, retain normally updated pressure/target and consume no placement RNG/subtraction. `isLockPlacementEligible` exposes this predicate and accepted result `lockEligible` reports it.

Even an eligible move requires enabled locks, no transition/grace/cooldown, available cap, sufficient pressure and a safe candidate. `safeLockCandidates` lists unlocked identities in row-major order whose locking retains a legal move. Select uniformly with director RNG. At most one lock per move, no catch-up burst. No safe candidate defers without forced game over. Placement permission is read from move-start grace/cooldown, before their accepted-move decrement: after placement T, T+1 and T+2 cannot place; T+3 can. Rejections consume neither counter. Level transitions preserve the decremented cooldown and independently reset grace to two; neither counter bypasses the other. Terminal detection follows all metadata mutations through lock-aware legal move search.

## Replay and presentation boundary

Order: shift; repeated clear/gravity/refill; optional lock; director; optional game-over. Events retain `cells`, `movements`, `removed`, `added`. Apply cell changes atomically, delete removed records, then insert added records. Lock events replace **the same ID** in removed/added without movement. Star allocation belongs only to new refill `added` records, never survivor replacement. Director contains explicit before/after states and terminal flag.

`PlaySession` replays board diffs; zero-duration director/game-over metadata adds no artificial delay. Presentation follows [CHZ-024/027/028/029](../../docs/DECISIONS.md): the common lock application gate is 400ms; replay-timed pooled stars feed shared level badges, exact below-level score factors and explicit progress counts, with stronger Warm companion celebration. After final terminal replay settles, a separate 4150ms headline/fall/empty-beat sequence precedes the existing popup. Reduced motion uses static feedback/fades; pause and skin rebuilding preserve session-owned clocks. These presentation changes do not alter domain outcomes, star/scoring/lock rules or RNG. No game-owned HTML UI/popups or Facebook changes are involved.

Locked-line drag rejection now has a session-owned320ms resistance response with9px peak, anchored frozen pieces and one900ms nearest-lock speech bubble (CHZ-029/A-005). This is application/presentation feedback only: no attempted locked permutation, accepted move, score, pressure, star charge or RNG changes. Pause/reconstruction preserve the phase; reduced motion is static. Settled Penguin/Soft rims are reinforced without changing source PNGs or400ms application.

Primary HUD total follows session-owned ScorePlayback(CHZ-030/A-006), not the accepted move's already-final state.score. Each connected group's exact shared attribution applies discretely at replayed clear start, normally100ms apart; dense waves finish within550ms. event.scoreTotal checkpoints after the round's last group only. This is presentation sequencing, not a change to scoring/RNG/replay/input/terminal timing or saved high-score behavior.

CHZ-035/A-011 adds a presentation-only110ms anticipation step before clear events containing locked removals. eventDuration(clear) remains190ms; eventAnticipationMs(event) supplies the separate lead-in for replay-duration calculations. Clear notifications, exact group awards and star-flight origins occur only at rupture. Session-owned eight-slot break descriptors last700ms and can outlive removed identities during gravity/refill, without changing domain events/scoring/RNG or adding an effect-completion input gate.

## Refill and historical controls

`refillBoard(board,colors,activeColors,seed,nextId,rerolls)` fills holes row-major and returns board/RNG/nextId/draw count. Classic uses one conditional extra redraw: place a provisional piece, retry if that piece joins a qualifying component, accept the final candidate. Allowed budgets 0..3 are additional draws. Gravity/refill may still create cascades; unrelated existing matches do not veto a candidate. Never recolor survivors or consume extra IDs for retries.

Explicit `options.maxColors:6|8` retains historical move-window directors, startingColors4|5|6, old pressure/scoring and no star spawning solely for simulations/regression fixtures. Normal default is maxColors9 and requires six starting colors. Historical stage tests explicitly select maxColors8. These controls are not player modes. Existing balance baseline/comparison and lock-before/after JSONs remain unchanged historical evidence.

Creation/reshuffle bound candidate attempts at 10,000; resolution bounds cascades at 1,000. Throws are safeguards, not gameplay loss conditions.

## Verification and observed balance

Focused star/domain/Pixi tests cover schedule/cap/carry, rejects, identity/cascade collection, score timing/rounding, milestones, future palette refills, pressure relief, eligibility/grace, deterministic replay/serialization, gray textures, all-skin star-over-lock rendering/pooling, bar clearance and Pixi-only boundary. Existing tests retain base connected matching, refill/locks/terminal/platform behavior.

`tests/domain/star-balance-simulation.ts` uses the established seed source0x726f7773 and independent chooser salt0x43484f49, uniformly selecting legal moves and stopping naturally. Original milestone capture (2-move/3-cap survivor allocation, historical): `$env:CAPTURE_STAR_BALANCE='1'; npm test -- tests/domain/star-balance.test.ts`. Saved [observations](../../tests/domain/star-balance-observations.json) compare 50 seeds × up to100 moves:

- Historical eight-color control: 4,701 accepted moves, 479 locks (10.1893/100), 15 terminal games, 24.4842% combos.
- Star Classic: 4,204 accepted moves, 620 locks (14.7479/100), 1,449 spawned/1,299 collected stars, 247 level-ups, 32 terminal games, 24.7859% combos. First level-up accepted moves min8/median11/max27. Final levels: L4=3, L5=11, L6=25, L7=8, L8=3.

These whole-policy seeded trajectories are observations, **not** causal difficulty or human-quality proof. The higher lock/terminal rates are an open human playtest concern under Q-007; no thresholds were silently retuned. Device/touch/hosted SDK/performance acceptance remains separate.

### Rarity/refill-only correction observations — 8 November

Paired20-seed/up-to100-move captures use the same chooser and natural termination. `star-rarity-before.json` is the immutable just-shipped2-move/3-cap/survivor baseline; `star-rarity-after.json` captures3-move/2-cap/refill-only allocation. Current capture command: `$env:CAPTURE_STAR_RARITY='after'; npm test -- tests/domain/star-balance.test.ts`. Do not regenerate the before file using current source.

- Before:1,744 accepted moves;587 spawned/527 collected;33.6583 stars/100moves; first-level move min9/median12/max19; final levelsL4:1,L5:4,L6:10,L7:3,L8:2;11 terminal games.
- After:1,871 accepted moves;487 spawned/447 collected;26.0289 stars/100moves; first-level move min9/median13/max20; final levelsL4:4,L5:6,L6:10;9 terminal games.

Spawn count falls17.0% (rate22.7%) and collected count15.2% under this bounded chooser. Refill-only allocation and rarity both change trajectories; these are observations, not isolated causal effects or human-quality proof. Prior full/build results cover the initial milestone; this correction intentionally runs focused checks/typecheck only, leaving source/Vite ahead of dist.

### Level-tier cadence correction observations — 8 November

User feedback says progression is too fast, especially later, and explicitly prefers reducing star appearance rather than increasing level star requirements. Paired20-seed/up-to200-move captures compare flat3 to the then-current [3,3,4,4,5,5,6,6,6,null] schedule with the same two-star cap, refill-only provenance, chooser/seeds and natural termination. Raw files: `tests/domain/star-tier-before.json` (captured before edits; immutable) and `star-tier-after.json`. That capture uses `CAPTURE_STAR_TIER=after` with `tests/domain/star-balance.test.ts`.

- Flat3:2,300 accepted moves;574 spawned/534 collected;24.9565 stars/100moves; first-level timing9/13/20(min/median/max); final levelsL4:3,L5:4,L6:5,L7:7,L8:1;352locks,19terminal games.
- Tiered:2,327 accepted moves;513 spawned/475 collected;22.0456 stars/100moves; first-level timing unchanged9/13/20; final levelsL4:2,L5:10,L6:4,L7:3,L8:1;346locks,18terminal games.

Star rate falls11.7%, while later final-level distribution shifts lower under this policy sample. No sampled run reaches L9/L10; focused boundary tests cover those tiers/max stop. These are whole-trajectory observations, not human-quality or causal difficulty proof. Focused checks/typecheck only; prior dist builds remain unchanged.

### Single pending lock correction — 8 November

CHZ-026 paired20-seed/up-to200-move observations (`tests/domain/lock-queue-before.json`, immutable prior capture, and `lock-queue-after.json`) use the established seeds/chooser/natural termination. Locks/100 moves14.8689→13.9065; minimum placement gap1→3 accepted moves; consecutive placement pairs37→0; terminal games18/20→16/20; accepted moves2327→2675. Whole-policy observations, not causal or human-feel proof. Explicit historical6/8-color simulation controls retain their old pressure/placement policy. Capture current with `CAPTURE_LOCK_QUEUE=after`; do not regenerate the before capture.


## Endless progression amendment — 10 November 2026

Manager-selected tuning, relayed for implementation: thresholds below distinguish **attained** level (the level entered) from **current** level (the level whose next threshold the HUD displays). Existing current L1–9 costs remain [3,4,5,6,6,6,6,6,6]. Costs to enter L11–15 are 7,8,9,10,11. Costs to enter L16–25 are 11,12,12,13,13,14,14,15,15,16. L26–28 cost16; L29 costs17; L33=18, L37=19, L41=20, L45=21; L53=22, L61=23. Double the increase interval after each five increases, at attained boundaries15,25,45,85,… . `starsRequired(currentLevel)` always means cost to enter **currentLevel+1**. For a band beginning at attained B with interval I and base C, current levels B through B+5I-1 cost C+floor((current-B+1)/I).

Numeric levels/stars remain safe integers. Cumulative totals use internal BigInt only; game state/events remain JSON numbers. Overflow fails explicitly, never clamps to an arbitrary cap. Gameplay level is min(numericLevel,10): nine colors, cap8, stage9, unchanged L10 target bands/pressure, x3 score and L10 art/colors. Every promotion retains two following accepted-move grace, preserves cooldown and charge, samples one target and clamps pressure exactly as before. Promotions during a single collection still consume only one target draw. Current-level progress is rendered at every level; no MAX copy or terminal achievement remains. Long numeric badge labels scale inside the existing art.

Compatibility: old capped-L10 states with stars>=7 are not normalized canonical endless states; any future restore/migration owner must explicitly convert their banked stars via collectStars before validation, with a deliberate policy for the resulting target RNG/grace and restored presentation. This change does not implement save/schema migration. Earlier historical balance samples above remain evidence of their dated capped policies, not endless tuning measurements.
