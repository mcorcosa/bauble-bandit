# Run and verify X-Mas Bandit

Use the migrated repository root. The verified Windows setup ran Node **24.11.1**, npm **11.6.2** and desktop Edge **158.0.4370.45**. The project’s historical minimum for the Vite toolchain is Node **22.12+**. Keep the lockfile and repository `.npmrc` together for `npm ci`. The npm package retains the historical name `penguin-pop-party`.

```powershell
node --version
npm --version
npm ci
```

Check the [shared dev server](http://127.0.0.1:5173/) first and use it for the game, local previews, and browser checks. If it is down, run `npm run dev -- --port 5173 --strictPort` from the repository root. Use a distinct browser profile for a fresh save. [Shared server rule](../../AGENTS.md)

The developer tools use the same origin. [Level picker](http://127.0.0.1:5173/__dev/level-picker?level=35) · [Booster sandbox](http://127.0.0.1:5173/__dev/booster-sandbox)

```powershell
npm run typecheck
npm run build
npm run build:facebook
npm test
```

The normal build outputs `dist/`. The Facebook build outputs `dist-facebook/`. The [historical Pages workflow](../legacy/deploy-pages.yml) is archived outside the workflow directory. The Facebook build uses the inherited SDK entry. Set local placement IDs in `.env.facebook` using the [example](../../.env.facebook.example) if needed. Hosted configuration and release validation are separate from the local build.

## Winning replays

The [machine-readable winning replays](../../tests/domain/campaign-winning-replays.json) cover Levels 1–200 in the local worktree. The [domain tests](../../tests/domain/campaign-levels.test.ts) replay each board to a win within its move budget.

Rows `R` and columns `C` are zero-indexed from the top and left. Each arrow is one cell. Wait for animation to settle before the next swipe. Use a fresh browser profile at the standalone root.

1. **L1, 3 red rings in 4 moves.** `R2→` wins in 1. To test failure and Retry first, use `C3↑ R1← R0← C0↑`, then Retry. The reset restores 4 moves and 0/3 red. After the win choose Next Level.
2. **L2, 6 blue waves in 7 moves.** `C2↓ R1←` wins in 2. Reload after `C2↓` and confirm the same board, 6 moves, and 3/6 blue.
3. **L3, 6 gold star-print and 6 green bands in 9 moves.** `C1↑ C2↑ R1←` wins in 3.
4. **L4, 9 green bands and 6 purple zigzags in 11 moves.** `C3↑ C4↑ C4↓ C3↓ R0→ C3↓ R3← C2↓` wins in 8. The first move clears blue and enables the green clear at `C4↑`. Resize to 320×568 before `R0→` to check the top row and its hit area.
5. **L5, 9 red rings, 9 blue waves, 6 purple zigzags in 14 moves.** `R4← R1→ C1↑ R4→ C1↑ C0↓ C0↓ R4→ C4↓` wins in 9. Open Cat Wardrobe, Preview, Buy for 100 coins, Equip, Unequip, and Equip again. Back returns to the settled clear. Choose **Continue to Level 6** to open the playable board. Return to the menu, reload, and confirm the equipped bow tie and that Continue resumes Level 6.

## 11 December 2026 local verification through Level 200

The PM independently replayed all 200 fixed winning replays without purchased boosters and verified 200 distinct openings. The original 100 replay entries and all 282 supported definition and policy combinations for Levels 1–100 were byte-identical after serialization. The winning paths for Levels 101–200 averaged 5.14 swipes left, with a range of 0–18. The recorded wins left 10 swipes on Level 101 and five on Level 200. Of the 100 new levels, 70 open with ice, 40 have score goals, and 50 have star goals.

The PM’s local native Chromium IndexedDB checks passed for parked Level 100 saves from revisions 6, 7, and 8 advancing to Level 101 and reopening there. A newly completed Level 100 also advanced to 101. Levels 199 and 200 led to durable campaign completion, with first-clear rewards awarded once. The PM also verified the normal menu route to Level 101 and the 200-level practice picker in a real browser. The standalone production build and 436 focused tests passed.

Calibration adjusted 16 levels while preserving the authored openings and refill seeds. Two local simulation runs used current rules without purchased boosters on Levels 91–200, with 24 attempts per policy, level, and seed. The PM recomputed win ratios and moves-left summaries from all 10,560 raw attempts.

```powershell
npm run campaign:difficulty -- --range 91-200 --attempts 24 --seed 240531 --current
npm run campaign:difficulty -- --range 91-200 --attempts 24 --seed 732451 --current
```

Each run writes `summary.json` and `attempts.jsonl` under the ignored `scratch/campaign-difficulty/<run-id>/` directory. The goal-aware policy (`visible-goal-greedy`) produced the following results across both seeds.

- Levels 101–120 · 647 of 960 wins (67.4%).
- Levels 121–140 · 585 of 960 wins (60.9%).
- Levels 141–160 · 504 of 960 wins (52.5%).
- Levels 161–180 · 501 of 960 wins (52.2%).
- Levels 181–200 · 475 of 960 wins (49.5%).

Every new board had at least one goal-aware simulated win. These rates are simulation results. Human difficulty, physical-phone behavior, and hosted execution for the 200-level campaign remain open.

## 11 December 2026 later-star quota verification

The owner asked to spare the introductory star levels. The PM selected Levels 35, 36, and 38 to keep unchanged. Revision 9 in the local rework based on `54258ca` raises the other 84 quotas. The 72 mixed-goal levels add 1–4 stars and the 12 star-only levels add 5–11. The change preserves openings, refill rules, move budgets, and other goals. [Quota source](../../src/domain/campaignStarQuotas.ts)

Fresh attempts use the current quota. Saved attempts and Retry keep their saved revision, and all previously supported definitions and policies serialize unchanged. The PM confirmed revision 8 Level 39 resumed and retried at three stars, while a fresh attempt started at five. Level 200 completed and reopened Results in revisions 8 and 9. Sampled counters were correct in Firefox at 320×568. At that viewport, a native final swipe on Level 104 displayed 15/15 with the completion tick and seven moves left.

All 200 current winning replays passed without purchased boosters, as did all 84 archived revision 8 wins. The revised proofs left 0–15 moves, averaging 4.81. The PM’s `node scripts/campaign-generate.mjs --verify-fixed` check passed. The local selection and proof evidence are `scratch/campaign-star-quota/selection.json` and `scratch/campaign-star-quota/selected-proofs.json`. [Archived revision 8 replays](../../tests/domain/campaign-star-quota-revision-archive.json)

The local simulations paired 8,064 attempts per revision across the 84 changed levels. The goal-aware proxy went from 63.8% to 64.7% wins, while the uniform proxy went from 13.8% to 4.3%. Across all 12 changed star-only levels, goal-aware wins went from 574/576 to 526/576 and average moves left on wins went from 13.16 to 5.08. In the PM’s separate paired goal-aware sample, three star-only levels went from 14.6 to 5.4 moves left on wins (24/24 to 23/24 wins). Fifteen mixed levels went from 4.9 to 3.7 (79/120 to 76/120 wins). These are simulation results. Human feel remains open. The independent `npm run build` passed on the landed revision. Local evidence is in `scratch/star-goal-pm/all-84-comparison.json` and `scratch/star-goal-pm/paired-comparison.json`.

## 11 December 2026 late-campaign objective variety

Revision 10 replaces 12 score-only stages after Level 100 with color goals. Eleven now have a single-color goal, and Level 129 requires 19 cyan and 19 gray. Score-bearing levels fell from 40 to 28. Levels 140–141 form the only remaining consecutive pair, down from 11 streaks with a maximum length of four. Level 200 keeps its star and score goals. [Final goals](../../src/domain/campaignLateColorQuotas.ts)

Levels 162 and 181 now allow 30 moves each, up from 24, for 38 red and 35 gray respectively. Level 177 requires 30 orange in its original 26 moves. The other ten move budgets stayed fixed.

The PM verified all 200 current winning replays and all 12 archived revision 8 routes without purchased boosters. Every revised replay won with five moves left. Fresh attempts on the changed levels use revision 10. Saved attempts keep their revision on resume and Retry. The PM confirmed the earlier definitions, boards, and policies were preserved and saved and reloaded wins on all 12 changed levels in revisions 8 and 10. Older Level 100 saves advanced to Level 101, and parked revision 8 and 9 Level 200 saves reopened Results. Sampled HUD checks passed in Firefox at 320×568, and both the production build and fixed-replay generator verification passed. The local verification record is `scratch/late-goal-variety-pm/audit-results.json`. [Archived revision 8 replays](../../tests/domain/campaign-late-color-revision-archive.json)

Paired local simulations used two seeds, four policies, and 24 attempts per level and policy per seed without purchased boosters. On the 12 revised levels, goal-aware wins went from 452/576 to 399/576, and cascade-aware wins went from 452/576 to 559/576. The results depend on the simulation policy. Human difficulty, physical-phone behavior, and hosted execution remain open. Local simulation evidence is in `scratch/campaign-color-quota/`. [Simulator](../../scripts/campaign-color-quota.mjs)

## 11 December 2026 Levels 1–100 objective variety

Revision 11 replaces three points-only goals with color goals at the owner’s request. All three move limits, other levels, star goals, and the opener and finale stay unchanged. Levels 1–100 now have 14 score-bearing stages, down from 17. The former Levels 79–80 pair was the last run of adjacent score-bearing stages. [Final goals](../../src/domain/campaignLateTuning.ts)

The standard goal-aware policy ran 48 paired attempts per level without purchased boosters. Figures compare the old and revised goals.

- Level 66 · 19 blue in 20 moves. Wins went from 44 to 41 and average moves left on wins went from 3.80 to 3.98.
- Level 79 · 17 red in 21 moves. Wins went from 44 to 39 and average moves left on wins went from 5.82 to 3.56.
- Level 98 · 24 gray in 22 moves. Wins went from 46 to 44 and average moves left on wins went from 6.22 to 4.39.

All 200 current replays and three archived revision 8 replays passed. The new routes each left five moves. Historical points attempts still load and Retry with their original goals. Local evidence is in `scratch/campaign-early-color/paired-comparison.json` and `scratch/early-goal-variety-pm/audit-results.json`. These simulations are difficulty proxies. Human feel remains open. [Archived points replays](../../tests/domain/campaign-early-color-revision-archive.json)

## 11 December 2026 local difficulty curve

Revision 12 reduces move budgets on 22 levels selected from the most forgiving stages in the baseline simulation. Eighteen lose one move each. Levels 87, 95, 103, and 140 lose two each. Goals, openings, refill rules, and authored tutorial cues are unchanged. The introductory Levels 1–15 and the finales at Levels 100 and 200 are unchanged. [Current move budgets](../../src/domain/campaignMoveBudgets.ts)

The PM’s local audit verified all 200 current winning replays and all 22 earlier winning routes on their saved revisions. Earlier definitions and rules were preserved. Fresh attempts on the adjusted levels use revision 12 budgets, while saved attempts preserve their original budgets on reload and Retry. The PM checked those routes on all 22 levels. Local audit evidence is in `scratch/difficulty-curve-pm/audit-results.json`.

Paired local simulations covered Levels 1–200 under current rules, without purchased boosters. Two seeds (621061 and 531802) and 24 trials per level, policy, and seed gave 19,200 attempts per snapshot. On the 22 selected levels, goal-aware wins went from 978/1,056 (92.6%) to 932/1,056 (88.3%) and average moves left on wins went from 5.07 to 4.13. Across all 200 levels, goal-aware wins went from 62.8% to 62.3% and uniform-policy wins went from 11.4% to 10.8%. These rates are simulation proxies. Human feel remains open. The paired results are in `scratch/difficulty-curve-pm/paired-curve-summary.json`.

## 12 December 2026 local campaign result presentation

The owner chose a loss modal with a clear reason and a large **Retry** button, plus the Bandit cat inside both results. The loss shows **Out of moves** or **No matches available** as appropriate. The win keeps its reward and actions. The cat has a mischievous smile on a win and a sad expression on a loss. Each plays a brief pose animation, while reduced motion shows expressive stills. [Art acceptance and provenance](art.md#acceptance-evidence)

On the shared local server at port 5173, the PM independently played a real Level 1 loss, reloaded its modal, and retried the same level. The next attempt won, awarded **26 coins** once, and advanced to Level 2. [Result modal tests](../../tests/campaign-result-modal.test.ts)

## 12 December 2026 local new-attempt objective reveal

After a fresh attempt is saved, its objectives appear in the center and animate into the live HUD slots for color, star, and points goals. The PM independently verified the reveal on a fresh Start, Next Level, and Retry. Resume, reload, and reduced motion skip the reveal. The first swipe works. Phone-width captures and `objectives-preview.gif` are in `scratch/objective-start-pm/`. [Objective reveal source](../../src/presentation/CampaignObjectiveIntro.ts)

## 13 December 2026 local achievement and level pacing

The owner asked for fewer early achievement clusters and occasional longer levels at comparable difficulty. Across the 200 reference wins, unlocks through Level 15 fell from 23 to 10, and the largest single action in that segment fell from three unlocks to one. V7 save migration preserves earned entitlements and their coin values. The baseline is `scratch/pace-pm/before.json` and the final per-action receipt is `scratch/achievement-pacing/live.json`. The interim `scratch/pace-pm/after.json` showed a peak of two. [Achievement rules](../../src/application/CampaignAchievements.ts)

Fresh attempts on Levels 27, 49, 66, 88, 103, 121, 136, 158, and 182 use revision 13. Their openings stay fixed and saved attempts keep their earlier board, goals, and move budget. Level 27 raises its red goal from 15 to 23 and its budget from 16 to 22 moves. Level 121 raises its star goal from 15 to 19 and its budget from 20 to 25 moves. [Longer stage definitions](../../src/domain/campaignLongStages.ts) · [Archived replays](../../tests/domain/campaign-long-stage-archive.json)

In the PM's local comparison of 96 paired seeds per changed level and policy without purchases, goal-focused wins went from 86.0% to 89.1% with 4.0 more moves played per attempt. Uniform legal-move wins went from 10.9% to 8.2% with 4.6 more moves played. The receipt is `scratch/pace-pm/holdout.json`. Local acceptance covers the implemented pacing change. Human difficulty and hosted release remain open.

## 13 December 2026 local revision 14 campaign pacing

Revision 14 raises the move budget and at least one goal on all 200 stages from their immediately preceding definitions, including the nine revision 13 long stages. The PM decoded 200 historical mid-attempt saves, verified all 200 archived wins, and replayed all 200 current wins. Actual proof lengths vary. In local Edge mobile emulation, Level 1 cleared in two actual moves within its five-move budget using the guided opening. [Length tuning](../../src/domain/campaignLengthTuning.ts) · [Archived replays](../../tests/domain/campaign-length-revision-archive.json)

In 1,600 paired attempts per policy with no booster purchases, the goal-aware policy averaged 18.8 → 23.5 swipes and won 994 → 944 attempts (62.1% → 59.0%). Pairs that won in both revisions took about 25% more moves on average. The uniform legal-move policy averaged 20.7 → 25.5 swipes and won 170 → 118 attempts. The unchanged achievement catalog has 88 achievements worth 940 coins total. The reference wins unlocked 12 through Level 15, compared with 10 in revision 13, with no booster purchases.

The final winning replay fixture incorporates the 50 move-budget trims made during revision 14 tuning. Its SHA-256 is `dcdfddd07df5d0f8569f486c583ae3768cf3d11a7818dc5990c099c10c798533`. PM receipts are `before.json`, `final.json`, `replay-check.json`, and `evidence.json` under `scratch/overall-pace-pm/`. The win rates and means describe simulated play. Human difficulty and hosted release remain open. [Final winning replay fixture](../../tests/domain/campaign-winning-replays.json)

## 13 December 2026 local star quotas and booster tray

Revision 16 raises the quota on all 87 star-objective boards. Sixty-seven gain one star and 20 gain two. Level 35 goes from three to four stars and Level 49 from eight to ten. Other goals, move budgets, openings, and refill rules carry forward. The PM verified all 200 current winning replays and all 87 previous wins on their saved revisions. Local receipt is `scratch/star-quota-tray-pm/final.json`. [Star quota changes](../../src/domain/campaignStarIncreases.ts)

The PM verified that the bottom tray shows **Blast Bell** on the left for 150 coins, **Cross Key** in the center for 300, and **Swirl Lantern** on the right for 500. Each button invokes its matching booster and its placement animation starts at that button. [Tray controls](../../src/presentation/BaubleBoosterTray.ts) · [Animation origin](../../src/presentation/BoosterArrivalFx.ts)

## 13 December 2026 local Level 59 score tuning

The owner set the fresh Level 59 goal to **18,000 points in 23 moves** in revision 17, up 250 points. Existing runs retain their saved **17,750-point** goal. The PM verified that the existing replay won without booster purchases at **18,800 points in 21 moves** and that the other 199 definitions and proofs are identical. Local receipt is `scratch/level59-score-pm/final-trials.json`. [Level 59 definition](../../src/domain/campaignDifficulty.ts)

## 14 December 2026 local regression verification

The owner required the failing tests to be resolved before proceeding. Two worker runs and the platform manager's independent `npm test` run all passed **1,478 of 1,478 current tests across 104 files**, with **zero failures or skips**. The audited baseline file and case sets are intact, with two audio test names clarified. The worker passed all 33 shared PlayBridge tests. The worker and manager both passed typecheck and the standalone, Facebook, and CrazyGames production builds. The manager accepted the local result at 18:43:54 on 14 December.

- The Classic presentation fixture now exercises the approved result layout while retaining its timing, background blocking, restart, and navigation checks. Polar fixtures use real sessions and deterministic text metrics to exercise board impact, layout, filters, and effect reuse. [Classic presentation tests](../../tests/classic-presentation.test.ts) · [Polar art tests](../../tests/polar-art.test.ts)
- Audio tests check archived PCM for waveform behavior and verify the shipped M4A hashes against the existing provenance inventory. The art test reconstructs the original CRLF manifest bytes for the approved hash check and verifies the eight approved sprite sources against the archive. [Audio tests](../../tests/game-sound.test.ts) · [Art provenance tests](../../tests/good-assets.test.ts)
- Default test discovery had picked up archived scratch snapshots and reported 5,192 tests. Vitest now covers `tests/**/*.test.ts` and `src/**/*.test.ts`, with two workers to avoid CPU contention. In the manager's run the long Classic case took 3,688 ms within its original five-second timeout. TypeScript checks the new Vitest config. [Vitest config](../../vitest.config.ts) · [TypeScript config](../../tsconfig.json)

The changes cover four test files and two test configuration files. Local evidence is under `scratch/regression-repairs-dec14/` in `evidence.json`, `full-complete.json`, `full-complete-repeat.json`, and the independent `full-accepted.json`. This verification concerns the local checkout. The private SDK preview remains on its frozen package, and the owner hold on further portal and release actions remains in effect.

## 19 December 2026 local Under the Bough Stages 1–4

The PM accepted Stages 1–4 on the local R25 campaign baseline. The recorded full-suite checkpoints passed 1,536, 1,552 and 1,566 tests, with extended test time ceilings. These are local acceptance results.

- **Stages 1–2.** The live Christmas-tree board and responsive HUD use the glass ornaments and updated visual cues. Trusted mouse and emulated-touch input cleared Levels 1 and 2, then reloaded Level 3 and exercised Pause and Resume. The separate playable review routes exercised Levels 1, 3, 8 and 40, plus representative ice, stars and boosted pieces. Reset and the regular save remained exact, with no regular storage calls. Local evidence is `scratch/bough-pixi-stage-dec19/verification.json` and `scratch/bough-isolated-playable-dec19/` (`final-phone.json`, `delayed-wide-wide.json`).
- **Stage 3.** The ornament break, ice, cascade, pickups, booster and chain effects, and cat reactions were accepted locally. Browser evidence covers ordinary matches and reduced motion, nine gameplay scenarios at each of 320px and 821px, and isolated storage checks. See `scratch/bough-fx-dec19/` (`break/after/results.json`, `cat/lifecycle/checks.json`, `gameplay-worker/native.json`, `gameplay-worker/320-isolation.json`, `gameplay-worker/821-isolation.json`).
- **Stage 4.** The campaign loader and shell, menu, Pause, storage and save Retry, results, shop and Achievements book use the updated visual treatment. The tray displays **Cross** with its existing 300-coin price. All 54 isolated journeys (18 each at widths 320, 390 and 821) passed with zero regular-storage calls, browser errors or HTTP errors. In the actual local review resolver, a save Retry recovered the Level 1 win for +27 coins and Level 200 awarded +69 before durable completion. The Achievements book measured 880 cards with zero collisions or bounds violations. See `scratch/bough-ui-live-dec19/shell/verification.json`, `results/evidence.json`, `gameplay-worker/summary.json`, `gameplay-worker/320.json` and `book/geometry.log` under the same evidence directory.

## 19 December 2026 local Under the Bough Stages 5–6

The PM accepted the final local startup, audio, compatibility and target-build checks. The Art Director reported **1,574 passing tests** and successful typecheck. Evidence is under `scratch/bough-final-dec19/`.

- **Startup and sound.** Both main and review startup removed 19 retired asset requests representing 3,281,550 source bytes each. Total requests went from 33 to 14 for the main route and 39 to 20 for review. Each 821×462 before-and-after capture had zero changed pixels. The Sound Manager independently verified glass sound aligned to ornament splitting and checked ordinary cascades, ice, chain, UI and results cues under standard and reduced motion. Receipts are `startup/request-comparison.json`, `startup/pixels.json` and `sound-manager/acceptance.json`.
- **Campaign compatibility.** The actual R25 resolver replayed all 200 current and 200 prior winning proofs. All 812 revision-pair fingerprints and reconstructed proof and archive bytes were checked with zero mismatches. Nineteen older saves restored and reloaded exactly, and four native-action journeys passed with zero errors. Receipts are `gameplay-replays/summary.json`, `gameplay-saves/receipts.json` and `gameplay-saves/native-actions.json`.
- **Production targets.** Standalone web, Facebook and CrazyGames production builds passed from stable source fingerprint `6c3ecc99c388c5f28ae9ce75b1a3a515d18c645c7c7464ce0e88438e3bf09100`. Local production-byte browser checks passed on all three targets, with mocked Facebook and CrazyGames SDKs, covering mouse and emulated touch, Pause and Resume, sound settings, and exact checkpoint reload. None requested any of the retired assets. Receipts are `host/completion.json`, `host/browser.json` and `host/builds.json`.

The desktop Chrome lifecycle run on an RTX 4070 completed 24 transitions with zero errors, and the Art Director observed buffer and texture retirement after 100 seconds idle (`scratch/bough-final-dec19/perf/desktop-final/lifecycle-weak.json`). Physical speaker and device latency, independent physical-device gameplay and live-host checks remained open. At this checkpoint, the original-graphics experiment was separate local work. The title was X-Mas Bandit. Wardrobe remained temporarily disabled and the tree progression album remained conceptual. No release was verified for these stages. The green presentation is preserved on `codex/under-the-bough` at `7e936988`.

## 20 December 2026 local cream presentation audit

The owner selected the polished original cream presentation for `main`, with all four audit phases, and retained Under the Bough as the green checkpoint. The selected art includes the Soft Paw and Magic treatment with scarlet and orange color refinement.

- **Phases 1–2.** Responsive campaign HUD, shell, tray, Achievements book and board feedback refinements. The geometry audit measured 800 rows and 1,536 goal slots with no overlaps or completed text or checks outside their plates. The book measured 880 cards with zero collisions or bounds violations. Blocked frozen lines spent zero moves, including under reduced motion. Receipts under `scratch/cream-pass12-dec20/` include `campaign/geometry-summary.json`, `campaign/native-matrix.json`, `book/geometry.log`, `tray/metrics-summary.json` and `motion/verification.json`.
- **Phases 3–4.** Refined lesson and near-miss cues, goal completion and low-move feedback, character reactions, reward gifting, achievement toasts and finale art and layout. The gift checks covered five screen sizes, pause and resume, dismissal by input, and paid and stocked booster flows. See `scratch/cream-pass34-dec20/` (`goals/verification-summary.json`, `lessons/verification.json`, `near/last-move.json`, `cat/turn-lifecycle.json`, `gift/evidence.json`, `toast/after.json`, `finale/verification.json`).

The Art Director reported **1,621 passing tests in 115 suites**, typecheck and three successful in-memory production builds. The platform manager independently confirmed 171 focused tests, the Level 200 practice win paying 69 coins and the Icebreaker achievement claim paying 2 coins. This is local acceptance of the selected candidate, with no new physical-device or hosted verification or platform submission. The commit for the cream selection and its deployment are yet to be verified.

## 21 December 2026 local Bye Bye Baubles localization

The PM accepted localization locally on `main` at `00e7214` plus working changes. Pause and Menu offer Automatic and six explicit languages (English, Spanish, French, Brazilian Portuguese, Hindi and Arabic). Manual selection persists independently of the campaign save. Automatic uses browser and initialized host language preferences with English fallback. The Facebook preference is verified-player scoped, and practice mode uses memory-only preferences. The game-owned copy and flags use the existing PlayBridge Core localization adapter, the self-hosted Fredoka family and self-hosted Noto Arabic and Devanagari fonts. The accepted catalog has 223 unique rows (board 52, book 74, results 21, shell 76) with five translated values each, including all 88 achievement tiers, and zero duplicates or missing placeholders.

The verifying manager reported **1,660/1,660 passing tests across 116 files** in the standalone rerun with the default test timeout, completed at 20:06:28 in 94.19 seconds. Typecheck and all three Vite production builds with `write: false` also passed on rerun. Actual Chrome gameplay switched through all six languages mid-Level 1, saved and reloaded the exact attempt, then won for +27 coins. Local Facebook and CrazyGames SDK mock checks covered player preference isolation and automatic fallback. The integrated visual checks covered translated shell and selector, board and cues, Achievements book and claims, results and finale, including Arabic direction and small-screen layout.

Local receipts are under `scratch/bbb-locale-dec21/`: `core/completion.json`, `art-review/closure.json`, `shell/verification.json`, `shell/safe-picker.json`, `board/native/captures.json`, `board/arabic-regional/regional.json`, `book/results.json` and `result/evidence.json`. The book journey receipt confirms exactly-once claims, close and retained filtering in all six languages. Native-speaker review, physical-device and live-host checks remain open. Baked floating-score digits remain Western. This is local acceptance without a new platform submission or release.

## 21 December 2026 local simplified campaign Pause

The accepted Pause menu presents Resume, Retry attempt and full-width Language at all levels. Achievements is accessible on the board and in the separate main menu. The local browser receipt covers 15 scenes with zero errors, including before and after the menu unlock, portrait and landscape layouts, English, Arabic and Hindi, native mouse and emulated touch, exact Resume and Retry behavior, language selection, and the board and main-menu book routes. Pending achievement claims survived Pause. The verifying manager reported 1,666/1,666 passing tests with the default timeout, successful typecheck, and all three Vite builds with `write: false`, along with local CrazyGames mock verification. Evidence is `scratch/bbb-pause-simple-dec21/verification.json` and `browser.log`. This acceptance is local. Physical-device and hosted checks remain open.

## 22 December 2026 local wallet, toast and tutorial cues

The Art Director accepted the original campaign presentation and guided-tutorial workers' changes locally on `main` at `78e267b` plus working changes.

- **Layout.** The achievement toast is beside the Achievements button in landscape and above it in portrait, with the logo briefly hidden there. Landscape Pause and Sound occupy the lower left. The two final toast receipts cover 18 and 25 browser log entries with zero errors. See `scratch/bbb-toast-anchor-dec21/final.json` and `scratch/bbb-toast-portrait-dec21/final.json`.
- **Wallet and paid placement.** The shared wallet rolls over 600 ms with a signed green credit or red debit lasting 1,650 ms. Five coin sprites follow a purchased booster. Stored inventory is free. The manager checked all three purchases, with balances 1,140 → 990 → 690 → 190 and 15 moves retained. Digits settled at ages 600–617 ms, the last coin was visible at 583 ms, and signed cues cleared by 1,650 ms. A claim changed 485 → 495 and the first-clear reward paid +27. Reduced motion settled immediately. Local receipts are `scratch/bbb-wallet-dec22/` and `scratch/bbb-paid-flight-dec22/` (`verification.json` in each). The earlier paid-flight receipt contains 930 ms traces from before the final timing change.
- **Guided swipe hand.** The glove and arrow appear immediately during the opening tutorials and first ice lesson, then yield on touch. Reduced motion uses a static cue. Alternate valid swipes remain available. The manager verified the Level 1 and 2 tutorials through Level 3, the Level 21 ice lesson, Pause and rotation. The isolated practice checks made no regular storage writes. `scratch/bbb-swipe-hand-dec22/proof.json` records 28 position samples with zero fingertip error and 10 gesture steps at 320px and 821px.

The manager reported 66 focused tests and typecheck passing. Verification used local Edge with emulated phone input. Full-suite verification is recorded separately when available. Independent physical-device and hosted checks remain open, and no new release has been verified.

## 7 December 2026 verification through Level 100

All 100 fixed boards have winning replays within their move budgets. The PM independently checked that active and archived definitions and recorded replays for Levels 1–50 were unchanged. The PM validated captured in-progress, settled, and parked Level 50 saves and saved and reloaded all 50 new wins through `CampaignSession`. Rewards, Wardrobe access, and Level 100 results persisted. The production build and 242 campaign tests across seven files passed. The PM accepted local completion. The standalone campaign is live on GitHub Pages from commit `f90df01b62d8422fc515914318b1c7fa36d94984`. [Play Bauble Bandit on GitHub Pages](https://mcorcosa.github.io/bauble-bandit/) · [Published game commit](https://github.com/mcorcosa/bauble-bandit/commit/f90df01b62d8422fc515914318b1c7fa36d94984)

Every planned move budget and non-score goal was preserved in Levels 51–100. Local tuning raised eleven score thresholds. Level 100 requires three stars and 15,000 points within 25 moves. Its primary verified replay left six moves. [Design plan](campaign-100-plan.md)

Run the local difficulty simulation from the repository root.

```powershell
npm run campaign:difficulty -- --range 51-100 --attempts 24 --seed 240531
npm run campaign:difficulty -- --range 51-100 --attempts 24 --seed 732451
```

The final runs each saved 2,400 attempts across the `uniform-valid` and `visible-goal-greedy` policies. The PM recomputed win ratios and moves-left summaries from the raw rows and matched the reports’ definition hashes to the verified snapshot.

Each run writes to the ignored `scratch/campaign-difficulty/<run-id>/` directory and creates `summary.json` and `attempts.jsonl`. These local simulations measure heuristic difficulty. Human difficulty and physical-device verification remain open.

## 7 December 2026 historical verification through Level 50

For the earlier 50-level build, the Gameplay Manager independently verified all 50 winning solutions, checked that the original five level definitions were unchanged, and verified compatibility with existing V1 and V2 saves. The focused tests cover the once-per-level 20-coin reward, the Level 5 Wardrobe unlock, and persisted completion after Level 50.

The PM independently verified that typecheck and all 94 focused tests passed. The Gameplay Manager’s independent production build run in Edge passed. It covered a real Level 5 win, Wardrobe purchase and equip, a Level 6 swipe, Retry, an exact reload, and advancement to Level 7. The manager verified migration of parked legacy V1 and V2 saves in native IndexedDB, played Levels 49 and 50 to wins from a seeded checkpoint, and confirmed after reload that completion persisted, the final reward was granted once, and Wardrobe remained accessible. In Edge emulation at 320 px, the manager sampled all 36 tiles on each of Levels 6 and 50.

```powershell
npm run typecheck
npm test -- --maxWorkers=1 tests/domain/campaign-levels.test.ts tests/campaign-routing.test.ts tests/campaign-save.test.ts tests/campaign-wardrobe.test.ts tests/campaign-playback.test.ts tests/pixi-board.test.ts tests/ui-boundary.test.ts
```

For the revised Levels 16–50, see the [difficulty runbook and verification](campaign-16-50-difficulty.md).

## 3 December 2026 targeted tests and browser evidence

```powershell
npm test -- --maxWorkers=1 tests/campaign-routing.test.ts tests/campaign-playback.test.ts tests/campaign-save.test.ts tests/campaign-wardrobe.test.ts tests/domain/campaign-levels.test.ts tests/boot.test.ts tests/play-session.test.ts tests/pixi-board.test.ts tests/platform.test.ts tests/browser-lifecycle.test.ts tests/ui-boundary.test.ts tests/text-resolution.test.ts
```

These historical QA runners covered the original five-level campaign. Use the isolated server recipes below only at the owner’s explicit request. On Windows the runners default to the standard Edge installation and accept `CAMPAIGN_EDGE` or `WARDROBE_EDGE` as executable overrides. The isolated production paths match the routing runner’s inputs. Keep each run’s temporary browser storage separate from normal play.

```powershell
npm run build -- --outDir scratch/campaign-routing-evidence/build
npm run build:facebook -- --outDir scratch/campaign-routing-evidence/build-facebook
node scratch/campaign-routing-evidence/verify.mjs --production --fresh=320x568 --port=5189
node scratch/campaign-routing-evidence/verify.mjs --production --fresh=1024x768 --port=5190
node scratch/campaign-routing-evidence/verify.mjs --production --video --port=5213
node scratch/campaign-wardrobe-evidence/verify.mjs --fixture-only
```

The campaign run uses real Edge pointer and emulated touch events, reads native IndexedDB, and samples each of the 36 cells. The final default-WebGL run checked fresh 390×680, 320×568 and 1024×768, live 390→320→390 resizing, the in-play top row, all five real clears, write failure and Retry save, exact Level 2 reload, purchase and equip, and saved Level 6 reentry. It reported zero browser errors. Earlier forced-software and some DevTools capture attempts timed out. Physical phone and host-platform behavior remain open. [Evidence index](evidence/README.md)

## 3 December 2026 recorded test results

- **Latest integration.** Typecheck and both isolated builds passed. The implementer passed 94 focused tests. The Gameplay Manager passed 78, the PM passed 68, and the Art Director passed 21 in their separate reviews. These scopes overlap.
- **Publication checkout.** Clean `npm ci`, typecheck, standalone and Facebook builds, and all 94 focused tests passed. The 78-file standalone output matched the retained campaign build byte for byte. The clean Facebook build used no live placement IDs. The full suite returned 567 passes and 12 failures, including the same nine baseline assertions and three default five-second timeouts in Level Timing, Classic, and Core. All three timed-out cases passed when rerun with one worker and a 60-second timeout.
- **Default suite.** The final result was 569 passed and 10 failed. Nine recurring baseline assertions were in Polar Art (4), Game Sound (3), Good Assets (1), and Classic Presentation (1). The other failure was the long Classic replay hitting the default five-second timeout. The earlier Wardrobe default run had 556 passes and 15 failures, with those nine assertions and six timeouts. Earlier rules and saves runs varied under load.
- **Timing follow-up.** The Wardrobe implementer’s single-worker, 60-second run passed all 155 tests, including the six timed-out cases. The earlier rules and saves timing reruns passed 82 and 141 respectively. These runs verified the selected tests within a larger time budget. The default suite’s recurring assertions remain open.

```powershell
npm test -- tests/campaign-wardrobe.test.ts tests/campaign-save.test.ts tests/domain/campaign-levels.test.ts tests/domain/core.test.ts tests/domain/classic.test.ts tests/domain/refill.test.ts tests/domain/star-levels.test.ts tests/play-session.test.ts tests/platform.test.ts tests/personal-records.test.ts tests/level-timing-persistence.test.ts tests/ui-boundary.test.ts tests/idle-hint.test.ts tests/level-timing.test.ts tests/domain/balance.test.ts tests/domain/lock-balance.test.ts tests/potential-match.test.ts --testTimeout=60000 --maxWorkers=1
```
