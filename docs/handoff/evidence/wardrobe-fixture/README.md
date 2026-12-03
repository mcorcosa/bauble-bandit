# Cat Wardrobe handoff

The red bow tie unlocks with the Level 5 clear. Buying spends the 100 earned coins in the same revision that grants ownership. Equip and Unequip are free. The local Preview control leaves the campaign save and the main-menu cat alone.

## Reproduce the browser demo

Run the commands from the repository root.

```powershell
npm run dev -- --port 5193 --strictPort
```

Open [the Vite fixture](http://127.0.0.1:5193/scratch/campaign-wardrobe-evidence/) and select **Replay Levels 1–5**. The fixture solves the real campaign boards and records their rewards through the browser adapter. Select **Preview**, then **Buy · 100 coins**, then **Equip**. Reload to see the saved outfit, or select **Unequip** and reload to see the cat without it. Use a fresh `?profile=<name>` query value to replay from Level 1. The manual fixture uses its own IndexedDB database per profile.

The automated runner starts Vite on port 5194, launches Edge in a temporary profile, exercises actual Pixi pointer input and native IndexedDB, and writes new captures and verification JSON beside the runner. Run it with Node 24 and Microsoft Edge. Use `WARDROBE_EDGE` to point to a different Edge executable.

```powershell
node scratch/campaign-wardrobe-evidence/verify.mjs
```

The original-entry smoke in `verification.json` predates the separate Assignment 4 routing edits. For an isolated fixture rerun against the shared workspace after routing changes, use `node scratch/campaign-wardrobe-evidence/verify.mjs --fixture-only`. The rerun saves its report as `verification-fixture.json` and preserves the original-entry capture.

Edge 158.0.4370.45 captured the 480 × 880 desktop portrait viewport and the 320 × 700 emulated viewport. The 320px capture follows a resize event in the same document. No physical phone was used.

- Desktop preview and buy controls appear in `portrait-desktop-preview.png`.
- The live 320px resize appears in `portrait-320-live-resize-preview.png`.
- The 320px retry controls and message appear in `purchase-retry.png`.
- The menu renderer appears in `menu-unequipped.png` and `menu-equipped.png`.
- The standard entry and puzzle board appear in `normal-game-entry.png`.
- `verification.json` records view and hit bounds, first-clear balances, two-client outcomes, acknowledgement recovery, reloads, migration, and standard-entry checks.

## Assignment 4 integration

Open one `CampaignSession` with the production `IndexedDbCampaignStore`. Read `snapshot.progress.unlocks.catWardrobe` for access and use `snapshot.progress.wardrobe` as the outfit source. Pass the loaded Bauble Bandit `PolarArt` to both Pixi components.

```ts
const session = await CampaignSession.open(new IndexedDbCampaignStore());
const menuCat = createWardrobeMenuCat(art);
menuCat.setEquipped(session.snapshot.progress.wardrobe);
menuContainer.addChild(menuCat.root);

const wardrobe = new BaubleWardrobe(session, art, snapshot => {
  menuCat.setEquipped(snapshot.progress.wardrobe);
});
wardrobeContainer.addChild(wardrobe.root);
```

Fit the Wardrobe root using `BAUBLE_WARDROBE_SIZE` (390 × 448 logical units), recomputing its uniform scale and position on viewport resize. Position or scale the menu vignette through its `root` so the neck anchor follows the cat. When showing the menu after a session change, call `menuCat.setEquipped(session.snapshot.progress.wardrobe)`. Call `wardrobe.refresh()` if an operation outside the view changes that session. Destroy the scene roots on teardown. Stage and route ownership pass to Assignment 4.

For an alternate presentation, the session exposes `buyBowTie()`, `setBowTieEquipped(boolean)` and `retryPendingSave()`. A stale result includes the current snapshot. After an uncertain commit, retry through the same session so the original operation receipt can be reconciled. The current view displays a Retry save control.

## Save compatibility

IndexedDB stays at database version 1 and uses the existing current-save key and operation receipts. The payload is now V2. A valid V1 read normalizes in memory to unowned and unequipped with no cosmetic writes. It retains the revision and the full active attempt or Level 6 route. The next successful commit writes V2. Each wardrobe action advances the same stale-write revision. An attempt-local cosmetic write count outside the attempt keeps accepted-move validation accurate. The count resets only when the attempt is replaced or cleared for the route.

The single permanent ownership flag represents the debit in the earned-coin ledger. The original clear rewards and unlocks derive from the same first-clear ledger, so replaying a cleared level cannot restore spent coins.

## Tests and baseline

The original focused run passed 129 of 129 tests across 11 files. The final default run passed 556 of 571 across 68 files. It reproduced nine inherited failures in Polar Art (4), Game Sound (3), Good Assets (1), and Classic Presentation (1). Six tests timed out under default parallelism across Core, Classic, Balance, Lock Balance, Level Timing, and Potential Match. The Pixi-only boundary passed in the final default run. The one-worker rerun passed all 155 tests across 17 files, including all six timeouts. A separate Wardrobe, save, and UI-boundary check passed 22 of 22.

```powershell
npm run typecheck
npm test -- tests/campaign-wardrobe.test.ts tests/campaign-save.test.ts tests/ui-boundary.test.ts --maxWorkers=1
npm test
npm test -- tests/campaign-wardrobe.test.ts tests/campaign-save.test.ts tests/domain/campaign-levels.test.ts tests/domain/core.test.ts tests/domain/classic.test.ts tests/domain/refill.test.ts tests/domain/star-levels.test.ts tests/play-session.test.ts tests/platform.test.ts tests/personal-records.test.ts tests/level-timing-persistence.test.ts --testTimeout=60000 --maxWorkers=2
npm test -- tests/campaign-wardrobe.test.ts tests/campaign-save.test.ts tests/domain/campaign-levels.test.ts tests/domain/core.test.ts tests/domain/classic.test.ts tests/domain/refill.test.ts tests/domain/star-levels.test.ts tests/play-session.test.ts tests/platform.test.ts tests/personal-records.test.ts tests/level-timing-persistence.test.ts tests/ui-boundary.test.ts tests/idle-hint.test.ts tests/level-timing.test.ts tests/domain/balance.test.ts tests/domain/lock-balance.test.ts tests/potential-match.test.ts --testTimeout=60000 --maxWorkers=1
```

The live cat and Bauble Bandit art loader matched their approved hashes before edits and at handoff. The accepted domain hashes also matched the Level Rules and Boards handoff. The sign-off manifest SHA-256 was `bb04b1ee671c00a968725a134e94bdc260e9f1d55af9bc811a02b07408c0ca66`. Hashing the retained bundle against it before and after the assignment matched all 78 files with zero extras.

- `public/assets/bauble-bandit/cat.webp` — `80111fb7d6be9de08c59a9247d087b58f3486cd1e1f4ea3b8807f122bf17ea8e`
- `src/presentation/BaubleBanditArt.ts` — `276f5d3ad49870bce9641f68c341a7747a455c8d94701152d4e5efbb9a9ed166`

## Changed project files

- `src/application/CampaignProgress.ts` adds the V2 payload, validation, and wardrobe progress.
- `src/application/CampaignSession.ts` adds the purchase and equip actions using existing transactional commits and receipts.
- `src/presentation/BaubleWardrobe.ts` adds the Pixi Wardrobe and reusable menu-cat vignette. Both use a shared procedurally painted bow tie texture.
- `tests/campaign-save.test.ts` updates the expected progress and unsupported version for the new payload.
- `tests/campaign-wardrobe.test.ts` covers the gate, purchase, competition, receipts, continuation, and migration.
- `scratch/campaign-wardrobe-evidence/` contains the demo, runner, screenshots, and reports.
