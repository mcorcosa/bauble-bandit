# Bauble Bandit project report — 8 December 2026

The public standalone campaign has **100 playable, fixed boards**. The pre-push baseline for this report is **`e5e34f6`**, which documents the hosted release built from **`f90df01`**. The 8 December change set adds revision 7 star objectives, a developer level picker, and an isolated booster sandbox. The existing release verification applies to the published baseline. [Published campaign verification](verification.md#7-december-2026-verification-through-level-100)

## From Penguin Pop Party to the public 100-level campaign

- **Predecessor.** Penguin Pop Party, internally Project Rowshift, did not advance after CrazyGames Basic Launch. The rework prioritized a thumbnail that shows how a slide creates a match, a first move players can discover without coaching, and separate investigation of the mobile drop before loading. [Project history and CrazyGames lessons](status.md)
- **Visual rework.** The owner approved the soft 3D “Caught in the act” composition with a coral cat, cream board, and teal tree. The Art Director signed off the original production visuals. The PM independently checked the 78-file build and 162-entry source manifest. The owner later approved richer matte baubles with lighter markings in their own hues and a matching red ornament under the cat’s paw. The hand-inked storybook concept was declined. The Art Director accepted the integrated move and goal HUD, Wardrobe, and live-resize fix after desktop and touch-emulated checks. [Art handoff](art.md) · [Art provenance](../art/provenance.md) · [Signed visual and campaign evidence](evidence/README.md)
- **Campaign foundation.** The first five deterministic 6×6 boards use wrapped row and column slides, connected matches, and cascades. Accepted slides spend one move and count every qualifying clear. Rejected slides preserve the attempt. The standalone game starts at Level 1, commits each settled move before visual playback, and restores the board, counters, score, and refill state on reload. Revision checks and operation receipts protect rewards and purchases from retries and competing writes. [Gameplay Manager handoff](gameplay.md)
- **Rewards and Cat Wardrobe.** Each first clear pays 20 coins once. Clearing Level 5 unlocks the main menu and Wardrobe in the same save. The red bow tie costs 100 coins. Preview is temporary, equip and unequip are free and saved, and the bow appears on the menu cat and in Wardrobe. Progress is browser-local IndexedDB scoped to the origin and browser profile. [Save and Wardrobe evidence](evidence/README.md)
- **First-machine migration, 3 December.** Commit `2d8c5e6` published the playable source, lockfile, tests, art masters, curated evidence, and restart instructions. The PM verified the 719-file GitHub tree. A clean install, typecheck, both builds, and 94 focused tests passed. The full run reproduced nine inherited assertions and three default-timeout cases that passed on a longer single-worker rerun. Browser profiles and saves, servers, and hosted account configuration require separate setup. [Migration guide](README.md) · [Publication checks](verification.md#3-december-2026-recorded-test-results)
- **Expansion and Pages, 7 December.** Commit `919e86d` published the 50-level campaign and automatic Pages deployment. The Gameplay Manager verified all 50 winning replays, V1 and V2 saves, and real Edge play through the former Level 5 boundary. Commit `f90df01` extended the campaign through Level 100. The PM independently checked historical definitions and replays for Levels 1–50, validated captured Level 50 saves, and saved and reloaded all 50 new wins through the campaign session. The standalone build and 242 campaign tests passed. Older parked Level 5 and Level 50 saves can continue into Levels 6 and 51. The published Level 100 requires three stars and 15,000 points within 25 moves, and its completion and rewards persist across reload. [Level 50 verification](verification.md#7-december-2026-historical-verification-through-level-50) · [Level 100 verification](verification.md#7-december-2026-verification-through-level-100) · [Active Pages workflow](../../.github/workflows/deploy-pages.yml)

## Revision 7 star objectives

All **37 star-objective levels** have revision 7 definitions in the 8 December change set. Each starts with **one or two stars**, below its **two-to-six-star goal**. Level 35 teaches refill stars with a two-star goal. Most later star levels ask for three or four, Levels 94, 95, and 99 ask for five, and Level 100 asks for six alongside its existing score target. The original move budgets and the other 63 active level definitions were preserved. [Per-level tuning](../../src/domain/campaignStars.ts) · [Definition selection](../../src/domain/campaignDifficulty.ts)

After an accepted move settles and the attempt can continue, revision 7 can place one star on a surviving refill bauble. Selection is deterministic, favors a bauble clearable with a one-cell swipe, and uses no extra RNG, score, or move. The cap is two on-board stars through Level 50 and three thereafter, limited by the outstanding star goal. The refill event carries the badge so playback and the saved board agree. Existing attempts resume and retry on their saved revision. Revisions 1–6, prior winning paths, and historical ending and reward behavior remain supported. [Resolver](../../src/domain/index.ts) · [Save validation](../../src/application/CampaignProgress.ts) · [Save tests](../../tests/campaign-save.test.ts)

- **Star Objectives implementer.** Typecheck, fixed replay verification, and 285 focused campaign tests passed. All 37 revision 7 routes won within budget, and the 100 original traces matched, including the 37 moved to the historical archive. At 320×568 in Edge, a real touch swipe on Level 35 collected the opening star, displayed the refill badge, and restored the exact state on reload. A second swipe won at 2/2. Pointer swipes in a seeded Level 95 attempt advanced both the star and score counters, displayed a refill badge, and reproduced the next settled state after reload. The inherited Classic “No moves left” overlay assertion reproduced on `e5e34f6`.
- **Gameplay Manager.** Independently accepted the local tuning after typecheck and 277 focused tests. Replayed all 37 new routes and all 100 original routes, checked 147 historical definitions and 63 active non-star levels against baseline, and verified historical resume and retry along with both revision 6 and revision 7 finales. In Edge, Level 35 cleared in two swipes after an exact midpoint reload, and Level 93 showed replenishment and restored its saved board. Levels 58 and 67 had the tightest verified routes at three moves remaining. These replays establish solvability. Human difficulty is open.

[Active winning routes](../../tests/domain/campaign-winning-replays.json) · [Archived star routes and historical save](../../tests/domain/campaign-star-revision-archive.json) · [Replay tests](../../tests/domain/campaign-levels.test.ts) · [Fixed replay verifier](../../scripts/campaign-generate.mjs)

## Developer level picker

Choose any level from **1–100**, filter to **Star goals only**, or open the route with `?level=35`. The sidebar’s **Restart attempt** opens the selected board fresh while playing, paused, or after a win. Reload starts a fresh attempt and keeps the selected level in the URL. The production **Next Level** action updates the selection and URL. Practice uses the production Pixi shell, HUD, Pause, Sound, and campaign controls with a disposable in-memory campaign and preferences. Normal IndexedDB saves, receipts, and preferences remain intact.

- **Dev Level Picker implementer.** The final focused run passed 350 tests and typecheck. At 764×900 in disposable Edge, the normal and practice Level 35 canvases matched byte for byte while playing, paused, and on the win screen. A real swipe and each sidebar restart restored the expected board, goal counter, and move budget. The seeded normal save, receipt, and sound preference matched exactly afterward. Both 78-file builds excluded picker files and markers, and the tested preview and Facebook serve routes returned `404`.
- **Gameplay Manager.** Played Levels 1, 35, and 100 and verified reload, invalid selections, and isolation. The first independent run passed 310 focused tests. The sidebar follow-up passed 111 focused tests and typecheck. The manager captured a byte-for-byte match of the opening Level 35 canvas at 944×850 and verified that restarting after a swipe, while paused, and after a win preserved the regular save and sound preference. Both previews excluded the route.
- **PM.** Checked the served sidebar button and shared board wiring. Typecheck and 33 focused tests passed.

[Picker HTML](../../scripts/dev-level-picker.html) · [Picker and disposable store](../../scripts/dev-level-picker.ts) · [Picker tests](../../tests/dev-level-picker.test.ts)

## Booster design and sandbox

The brainstorm compared directional line clears and a full-board clear as proposals. The first playable experiment awarded Bomb, Crossburst, and Color Sweep at **4/5/6+**. The owner later authorized **5/6/7+** for the developer sandbox. A group of four now clears normally. Production campaign booster rules remain undecided.

- **5 — Bauble Bomb.** Clears its own cell and the surrounding neighbors. The blast clips at the board edge and reaches four cells at a corner.
- **6 — Crossburst.** Clears its entire row and column, up to 11 distinct cells on the 6×6 board.
- **7+ — Color Sweep.** Clears every bauble of its own color.

The first clear wave awards the booster at a matched cell on the moved line, preserving the match color. It appears before gravity and survives that wave. Matching it later fires its effect, including during a cascade. A blast can trigger another booster of any color. Each booster fires once per wave and each cleared tile counts once even when blasts overlap. The sandbox has unlimited moves, a visible **1,000,000-point** target, and **Reset board**. Each illustrated hint guides one swipe to earn the booster and a second swipe to fire it.

- **Art Director.** Delivered original ImageGen overlays with the placement baked into 192×192 RGBA PNGs. Verified the current sandbox thresholds and reviewed the three marks over all nine colors at the rendered scale of a 320 px viewport. Center each overlay on its existing bauble at 60×60 logical pixels. The fuse sits at the upper left, Crossburst has a raised plum-edged cross, and Color Sweep has a transparent center that preserves the bauble’s pattern. [Bauble Bomb PNG](../../scripts/assets/booster-sandbox/bauble-bomb.png) · [Crossburst PNG](../../scripts/assets/booster-sandbox/crossburst.png) · [Color Sweep PNG](../../scripts/assets/booster-sandbox/color-sweep.png)
- **Sandbox implementer and Booster Brainstorm reviewer.** The implementer verified clipping, chains across colors, cycles, overlaps, placement and timing, and reset in the revised mechanics pass. That pass reported 340 focused tests, typecheck, and both builds passing. With the final art, 343 focused tests and typecheck passed. All three PNGs loaded and matched the approved checksums. The implementer followed both hints for each booster, saw the overlay at the match anchor before gravity and on the settled bauble, activated it, and checked the illustrated legend and reset to zero. The brainstorm reviewer also verified earning and firing all three in the browser. The web and Facebook release builds excluded the overlay PNGs.

[Sandbox HTML and legend](../../scripts/booster-sandbox.html) · [Sandbox entry](../../scripts/booster-sandbox.ts) · [Booster rules](../../src/domain/boosters.ts) · [Mechanics tests](../../src/domain/boosterSandbox.test.ts) · [Artwork tests](../../tests/booster-sandbox-art.test.ts)

## Local use and verification limits

From the repository root, install from the lockfile with `npm ci`. Run either command and open the indicated path on the printed loopback origin.

```powershell
# Level picker, then open /__dev/level-picker?level=35
npm run dev -- --port 5174 --strictPort

# Booster sandbox, then open /__dev/booster-sandbox
npm run dev -- --port 5188 --strictPort
```

Both routes require loopback in Vite development mode. The production game entry, builds, and previews exclude the developer pages. [Dev-route configuration](../../vite.config.ts) · [Canonical build and replay commands](verification.md)

Earlier implementer and manager counts describe separate, overlapping snapshots. The broader picker check reported three legacy audio assertions and two swipe callback assertions. The callback assertions were resolved on the final pre-push tree.

### Final pre-push checks

- **Gameplay Manager.** All five campaign callback tests passed. The ordinary campaign keeps its original one-argument callback, while the sandbox receives swipe-start data. [Campaign playback tests](../../tests/campaign-playback.test.ts)
- **PM.** Independently passed 18 tests across campaign playback, sandbox mechanics, and booster artwork.
- **Git Operator.** Independently passed typecheck, the standalone build, and 346 focused tests across the prepared tree. The 78-file production output contained no developer routes or sandbox artwork.

The Git Operator owns packaged-commit and publication verification.

Human difficulty, physical-phone and rotation play, hosted platform behavior beyond the documented Pages release, and release decisions for consent, ads, hints, and account-backed progress remain open. The Facebook build still follows the inherited startup path. The booster sandbox is the authorized scope for the booster experiment. [Open decisions](status.md#open-work-and-release-decisions) · [Project workflow and restart instructions](restart-codex.md)
