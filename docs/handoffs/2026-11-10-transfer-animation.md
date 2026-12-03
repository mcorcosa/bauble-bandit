# Animation Director transfer — 10 November 2026

## Authority and working rules

This is the Animation Director's portable subsystem handoff, written under the user's explicit transfer instruction. Inspected base: `7dd8448` (`Add endless progression and refine companion, motion, and lifecycle feedback`). This document is newer than that base. Do not infer the eventual transfer commit or push from that hash. At inspection, `docs/DECISIONS.md` and `src/presentation/GameSound.ts` also had concurrent audio-owner modifications; this handoff does not alter or certify those edits.

- Act as a lead on the user's requested Sol High: plan, specify motion, coordinate ownership, review implementation/evidence and separate technical acceptance from human acceptance. Do not implement code or generate/edit/install artwork yourself. The explicit exception for this transfer is writing this owned handoff directly.
- Delegate implementation to focused sidebar sub-chats in this local project; use Sol Low (`gpt-6.1-sol`, thinking low) for small work. The user authorized that delegation. Do not substitute hidden subagents for the requested sidebar chats. Use a sub-manager only for genuinely larger work. Discover the destination project on the new machine; old host/project IDs are not portable setup instructions.
- The project manager owns overall scope; Art owns button/medallion/design proposals, Sound owns audio, and the companion/progression leads own their concurrent policies. Coordinate before overlapping edits. A previous simultaneous HUD edit overwrote settled dialogue and corrupted Unicode. Serialize file ownership, preserve newer changes and never restore scratch snapshots wholesale.
- All game-owned UI is Pixi canvas. Keep domain/RNG/scoring and authoritative replay identity/order intact. Motion uses application/session clocks, bounded display pools, reduced-motion alternatives and explicit pause/rebuild/dispose behavior. No independent browser animation timers or tick-time display/texture creation.
- Use affected tests and typecheck. No full suite, builds, device matrices, broad research or external messages implicitly. Default visual acceptance is user playtesting. No commit/push is performed by this documentation task.

## Current implemented behavior

### Artist motion and final recoil refinements

The user explicitly approved integrating `good graphics/changes.patch`. It is already integrated; **do not reapply it** on the new checkout. The source patch is an archival record, not the authoritative current file versions.

- `BoardImpactPlayback` has a 420 ms recoil envelope. `BOARD_IMPACT_GAIN = .25` reduces translation, scale deltas and rotation by 75% versus the supplied patch. Final eligible trigger: `max(cascade depth, simultaneous scoring-group count) >= 3` **or** largest matched scoring group has at least five pieces. Ordinary groups of three/four, 2× alone and ice alone do not start recoil. Ice can affect strength after eligibility. This supersedes both the original broad triggers and the intermediate combo-only restriction. Reduced motion returns the neutral pose; pause freezes and reconstruction preserves the session phase. Recoil does not add an input gate.
- Artist tile pops gather/squash, launch and disappear; falling/refilled pieces accelerate into compression, rebound and planted settle. Drag stretch and tiny hint-line wiggles are presentation-only. The hint wiggles intentionally supersede the earlier static-tile hint treatment; reduced motion remains static.
- Clear presentation duration is 190/300/460 ms for largest groups of three/four/five-plus. Frozen clears use `max(tier duration, 360 ms)` after the existing 260 ms stress anticipation. Do not assume the historical fixed 620 ms combined frozen-clear duration applies to every larger group now. Domain outcomes and event order are unchanged.
- Nine pooled match bursts plus richer cached ice/frost/streak/shock effects are implemented. Board, tiles and masks transform together about the board center. Older exact pool totals in historical documents predate the artist additions; inspect current constructors/tests before quoting totals.
- The Warm companion uses a 33×33 `MeshPlane` over the **original** `companion.png`: breathing, greeting wing motion, tuft/mouth deformation, joy/nod and dance. Feet stay anchored; geometry resets from rest positions without accumulated drift. Reduced motion keeps it still. Six idle glints are pooled. Joy settles at 900 ms; dance lasts 3100 ms, including a level dance continuing beyond the reading gate without extending that gate. Current routine reaction powers are .4 for match and .7 for strong; level uses 1.25. Do not claim a full parts-based rig or blinking implementation from the unused rig metadata.

### Level-up, score and star presentation

- Current board-local level-up consists of two transparent rows: `Level N` and exact `×factor Score`, with cream/tonal edging, 64 pooled stars, 12 vivid hue-matched rays and three expanding pulses. Artist entry is punchier/brighter than the earlier implementation. No panel/dimmer, MAX heading, old-to-new multiplier comparison or color-unlock footer is current.
- `LEVEL_UP_MS = 1800` remains. Presentation waits for replay, flights and threshold/carry to settle; a simultaneous terminal exit follows the level achievement. Pause/rebuild retain its phase. Reduced motion uses readable static presentation.
- Endless progression was integrated by the progression owner: display the actual numeric level beyond ten, while `effectiveGameplayLevel` caps palette/difficulty assets at ten and multiplier plateaus at ×3. Preserve that helper in `LevelUpCelebration` title/ray indexing and the current capped Warm companion color indexing. Do not restore MAX semantics from old patch hunks or older docs.
- The current approved procedural medallion/bar is retained. `ProgressionHud` adds ambient glow, sheen and four pooled stars around it. The board marker, flight and bar star share `CollectibleStarArt`. Flight/arrival/count timing remains application-owned. Checkpoint-trail designs are **proposals only**, not integrated.
- Existing per-group `+points` feedback, score-tier emphasis and discrete session-owned total-score playback remain. They are not image overlays. Preserve exact award reconciliation, connected-group identity and replay timing.

### Companion dialogue and pre-hint prompt

The final dialogue policy comes from the companion lead's concurrent user-approved fix. The earlier quiet-only, first-clear-per-wave and neutral-fallback outcomes are historical, **not** the final policy:

- `WarmMorningHud.clear` accumulates one pending result for the accepted move; after preview/transition has ended it emits one settled result: ice-break first, otherwise final combo peak, otherwise varied existing strong/match copy (first-score threshold 800). No per-wave chatter or deferred stale praise.
- Accepted-move identity clears prior move-local copy before a new result. Expiry clears it to blank, including balloon visibility; there is no neutral interstitial after each move. Rejected moves do not fabricate a new identity. Reading holds remain 5 seconds, up to 6.6 seconds for larger combos, while relevant. Idle rotation is 20 seconds and stays out of preview/replay. Greeting is fresh-session behavior. Higher-priority critical/hint/ad/level/terminal feedback remains authoritative; suppressed pending results are consumed, not queued.
- Session WeakMap state preserves pending results, message/reading clock, speech and motion across pause/HUD rebuild. Keep `react`'s fourth `MoveReply` argument distinct from its fifth dance flag. Break and level request dance. Combo multiplication uses escaped `\u00d7` to avoid the encoding regression. Empty dialogue ends speaking immediately.
- Pre-hint attention shows exact `Press for a hint!`, semibold in the button-face blue `0x397bd3`, on the existing `session.hintAttention` state before an actual clue. Its 1200 ms centered cosine pulse goes from scale 1 to 1.06 with at most 2 logical pixels upward lift, no blink/fade/rotation. Reduced motion is static blue semibold. It yields to actual hint/ad text, active reactions, celebrations and terminal state; pause/attention end/reset restores ordinary style/pose. One guarded text owner and cached style transitions prevent per-frame text toggling.
- Art's current Hint control is circular blue/yellow-bulb with fixed external `Hint` caption. Its existing stronger active/attention animation is separate from the companion text pulse; no redesign is part of this handoff.
- During integration the companion lead froze HUD and overlapping tests for live user acceptance/log review. No release or final human acceptance was established here. Inspect their latest status before editing, and coordinate a new ownership window rather than assuming an old freeze is released. Opt-in `?companionLog=1` records bounded transitions through `CompanionDebugLog`, browser console and the local Vite debug route. Logs/session state are diagnostic, not saved gameplay or release acceptance.

### Earlier work retained, and acceptance status

Current source retains session-owned blocked-line resistance/nearest-lock speech, freeze feedback, held-match wings/frame and end-game exit. `TerminalPlayback` still gates the popup at 4150 ms after final replay, starts falling at 2150 ms and reaches the empty-board phase at 3600 ms; reduced motion uses a fade. A new end-game popup design is **deferred**, not implemented.

The November 9 blocker-break design had an explicit user rejection; the later artist effect is integrated, but no new human/phone acceptance was established by this work. Likewise, approved implementation instructions for recoil, puppet, hint pulse and celebration are not evidence that their latest visual feel is accepted. Current static medallion/design ownership remains with Art. Older ribbon/growing-number/ice-badge interpretations and rejected ring/empty-cell proofs must not be reinstated from historical notes.

## Files and assets to carry

Current motion entry points: `src/application/{BoardImpactPlayback,PlaySession,ProgressionPlayback,ScorePlayback,TerminalPlayback,BlockerBreakPlayback}.ts`; `src/presentation/{CompanionMotion,CompanionPuppet,CompanionRig,WarmMorningHud,WarmMorningArt,WarmCompanionCopy,CompanionDebugLog,TilePopMotion,TileFallMotion,MatchBurstFx,BlockerBreakFx,LevelUpCelebration,PixiBoard,playProjection,ProgressionHud,CollectibleStarArt,MatchScores,ScoreHud,WarmLayout}.ts`.

Runtime artwork is the original `public/assets/warm-morning-v1/companion.png`, the nine `public/assets/soft-penguins-v1/piece_*.png` files, relevant brand PNGs and local score font. The supplied `public/assets/warm-morning-v1/puppet-v1/{README.txt,rig.json,parts-atlas.png}` is included byte-exact, but its atlas/rig are **not requested at runtime**: the patch's actual puppet intentionally deforms the original PNG. Atlas: 1024×1024, 925784 bytes, Git object ID `6cfe01c1d833d0ff282dbaf0e9924080fc5710c0`. Do not invent a replacement loader because README/parts metadata describes a different rig.

The original patch SHA-256 is `cecf2fd580d563cb9d6eab0e86e4a10f6c0181d214da22d6b8baac549d166508`. Keep `good graphics/changes.patch`, `scratch/artist-motion-patch-backup/` (including concurrent snapshots/reconciled rejects), audition/reference/proof files and raw archives as **archival only**. They are not an install step, live runtime dependency or permission to roll current source back. The user now authorizes the PM's transfer to commit/push everything, including formerly untracked archives; that is not a claim that the transfer commit already exists, and this lead is not staging/pushing it.

No known required animation runtime asset exists only outside the repository. Old generated Art concept images and November 8–9 proof captures may have existed on the prior machine; some linked historical outcome files are absent locally (for example the November 9 blocker-break handoff). They are historical evidence, not runtime dependencies. Art owns any still-critical unapproved mockup transfer. Use current local source and the November 10 records rather than treating broken historical links or old machine paths as prerequisites.

## Existing verification — not rerun for this transfer

These are distinct checkpoints, not one fresh all-green run:

- Artist motion group: `npm test -- --run tests/ambient-dance.test.ts tests/companion-puppet.test.ts tests/expressive-motion.test.ts tests/ice-fall-motion.test.ts tests/match-burst.test.ts tests/tile-pop-motion.test.ts tests/idle-hint.test.ts` — 36/36 passed at integration.
- Application/projection/feedback group: `npm test -- --run tests/play-session.test.ts tests/level-up.test.ts tests/score-hud.test.ts tests/score-playback.test.ts tests/blocker-break.test.ts tests/blocked-line-feedback.test.ts tests/progression-playback.test.ts tests/star-presentation.test.ts tests/rewarded-hint.test.ts tests/hint-attention.test.ts tests/hint-delivery.test.ts tests/match-scores.test.ts tests/level-number.test.ts` — 121/121 passed.
- Finalized settled-dialogue evidence reused from its owner: `npm test -- --run tests/companion-move-relevance.test.ts tests/warm-morning.test.ts tests/pre-hint-companion.test.ts tests/warm-companion-copy.test.ts` — 38/38 passed. Integration's combined affected green evidence was 195 tests; do not add later overlapping reruns to that count.
- **Latest recoil trigger/amplitude checkpoint:** `npm test -- --run tests/expressive-motion.test.ts tests/ice-fall-motion.test.ts` — 8/8 passed; `npm run typecheck` passed. This supersedes earlier recoil fixtures, including the intermediate 4/4 amplitude-only checkpoint.
- Supplemental audio/skin group had 45 passes and three WAV-versus-current-M4A/missing-WAV failures. Artist integration did not change audio. A subsequent concurrent-audio trial is owned by Sound; see its own handoff/current edits for latest status rather than asserting these failures were fixed here.

No full suite, fresh package build, device matrix or browser proof was produced for artist integration/refinements or this transfer. Human motion/pacing acceptance remains separate. Existing built output can lag source. Do not claim the unresolved score-area black glitch was fixed by the artist patch.

## Unresolved black score-area glitch

User reports a very short black artifact during a particular local-game level-up animation. It was not reproduced in a rendered before/after loop. At the earlier attempt localhost returned HTTP 200 with approved socket access; no server restart was needed. Computer Use then stopped because URL-policy enforcement was unsupported for the current Windows Firefox session. Do not bypass that stop or infer every browser on the new machine has the same limitation.

The user explicitly requested an offline transparency audit because screenshots are difficult. `python scripts/audit-level-up-alpha.py` (standard library; no Pillow needed) decoded 12 relevant runtime PNGs plus two reference PNGs. All relevant files are real RGBA PNGs, not AVIF under PNG filenames, with alpha 0–255 and transparent corners. No substantial black exterior matte was found. Dark eye details and faint source residue at alpha 1–3/255 were distinguished from invisible alpha-0 black RGB. Exact counts/hashes are in `docs/handoffs/assets/2026-11-10-level-up-alpha-audit.json`.

The globally preloaded Polar background AVIF is not drawn by Warm; the board-well AVIF is runtime-excluded. The audit did not independently decode those opaque backgrounds, pixel-render procedural canvases or test the browser/GPU. Level-up/score/star effects are procedural Pixi text/graphics. AVIF causation is unconfirmed; no speculative asset replacement was made. The next diagnosis needs an authorized rendered loop isolating score text refresh, bar mask/sheen and level-up text/effects at onset/peak/retirement, with return to ordinary scoring. These are investigation seams, not confirmed causes. A user screenshot is not a prerequisite to the already completed offline audit.

## Next-machine instructions

1. Obtain the PM's **final** transfer commit and archives, then inspect `git status`/latest commit. Do not reset a shared checkout or assume `7dd8448` includes this later handoff. Read `docs/PROJECT_MANAGER_HANDOFF.md`, `docs/README.md`, current decisions and this file. Root README and older animation sections contain superseded claims.
2. Use the locked toolchain (Node 22.12+; `npm ci`), without copying old `node_modules`, browser profiles or npm credentials. Follow current package scripts. Start a local dev server only if none is already serving; never assume the prior host's port/session is still alive. `npm run dev` binds to localhost. LAN/device exposure is separate authorized work.
3. Begin with `npm run typecheck` and the latest two-file recoil command above; broaden only for a new change or failure. Preserve all concurrent source and archival files. No full suite/build is implied by transfer.
4. Coordinate HUD ownership with the companion lead before edits. Playtest default Warm: ordinary/large/3×+ clears, frozen rupture, cascade settlement, new accepted versus rejected moves, hint attention/actual hint, level-up plus return to score, level >10, pause/rebuild and reduced motion. Check the quarter-strength/limited-trigger shake and pending visual acceptance before tuning again. Do not restore per-wave chatter or old neutral fallback from archives.
5. For the black glitch, establish a supported local capture/controlled-frame feedback loop before fixing. Reuse existing proof entry points under `scripts/` if useful; label synthetic starts. Verify actual asset requests and font readiness on the new machine. Do not replace PNG/AVIF formats based solely on the hypothesis.
6. Keep checkpoint trails/new popup work at proposal status until the PM/user chooses a design. Report technical results and human acceptance separately; record any approved correction through its implementer.

## Local records

- `docs/ANIMATION.md`, `docs/LEVEL_STAR_FEEDBACK.md`, `docs/END_GAME_SEQUENCE.md` — current source must resolve their chronological supersessions.
- `docs/handoffs/2026-11-10-artist-motion-patch.md` — supplied paths, exact integration/reconciliation, verification and all recoil refinements.
- `docs/handoffs/2026-11-10-pre-hint-companion-prompt.md` and `2026-11-10-circular-hint-button.md` — hint text and Art-owned control.
- `docs/handoffs/2026-11-10-companion-{pacing,move-relevance,contextual-replies}.md` — historical policy checkpoints; final settled/blank-expiry source and companion owner's transfer take precedence.
- `docs/handoffs/2026-11-10-level-up-score-glitch.md` — unresolved diagnosis and offline asset audit, not a fix.
- `docs/handoffs/2026-11-10-endless-progression.md`, `2026-11-10-seamless-browser-return.md`, `2026-11-10-concurrent-match-audio.md` — neighboring owners' progression, suspension and audio contracts.

Transfer documentation is complete. No implementation, new tests, broad checks, source/shared-document edits, commit or push were performed for this handoff. Remaining blockers are to visual acceptance/black-glitch diagnosis, not to carrying the existing animation implementation to the new machine.
