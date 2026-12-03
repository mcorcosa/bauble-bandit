# Run and verify Bauble Bandit

Use the migrated repository root. The verified Windows setup ran Node **24.11.1**, npm **11.6.2** and desktop Edge **158.0.4370.45**. The project’s historical minimum for the Vite toolchain is Node **22.12+**. Keep the lockfile and repository `.npmrc` together for `npm ci`. The npm package retains the historical name `penguin-pop-party` while the page and game use Bauble Bandit.

```powershell
node --version
npm --version
npm ci
npm run dev
```

Open the loopback URL printed by Vite. For a fixed local origin, run `npm run dev -- --port 5173 --strictPort`. For a physical-phone check on the same Wi-Fi, run `npm run dev -- --host 0.0.0.0 --port 5173 --strictPort` and use the new machine’s Wi-Fi IPv4 address and that port. The phone and the loopback URL use separate browser stores.

```powershell
npm run typecheck
npm run build
npm run preview
npm run build:facebook
npm test
```

The normal build outputs `dist/`, and preview serves that build over HTTP. The Facebook build outputs `dist-facebook/`. Serve a build from a new HTTP origin or open it in a fresh profile to start with a fresh save. The [historical Pages workflow](../legacy/deploy-pages.yml) is archived outside the workflow directory. The Facebook build uses the inherited SDK entry. Set local placement IDs in `.env.facebook` using the [example](../../.env.facebook.example) if needed. Hosted configuration and release validation are separate from the local build.

## Winning replays

Rows `R` and columns `C` are zero-indexed from the top and left. Each arrow is one cell. Wait for animation to settle before the next swipe. Use a fresh browser profile at the standalone root.

1. **L1, 3 red rings in 4 moves.** `R2→` wins in 1. To test failure and Retry first, use `C3↑ R1← R0← C0↑`, then Retry. The reset restores 4 moves and 0/3 red. After the win choose Next Level.
2. **L2, 6 blue waves in 7 moves.** `C2↓ R1←` wins in 2. Reload after `C2↓` and confirm the same board, 6 moves, and 3/6 blue.
3. **L3, 6 gold star-print and 6 green bands in 9 moves.** `C1↑ C2↑ R1←` wins in 3.
4. **L4, 9 green bands and 6 purple zigzags in 11 moves.** `C3↑ C4↑ C4↓ C3↓ R0→ C3↓ R3← C2↓` wins in 8. The first move clears blue and enables the green clear at `C4↑`. Resize to 320×568 before `R0→` to check the top row and its hit area.
5. **L5, 9 red rings, 9 blue waves, 6 purple zigzags in 14 moves.** `R4← R1→ C1↑ R4→ C1↑ C0↓ C0↓ R4→ C4↓` wins in 9. Open Cat Wardrobe, Preview, Buy for 100 coins, Equip, Unequip, and Equip again. Back returns to the settled clear. Continue opens the saved Level 6 destination. Return to the menu, reload, and confirm the bow tie and the same Continue destination. Level 6 currently ends the available campaign.

The executable domain replays are in `tests/domain/campaign-levels.test.ts`.

## Targeted tests and browser evidence

```powershell
npm test -- --maxWorkers=1 tests/campaign-routing.test.ts tests/campaign-playback.test.ts tests/campaign-save.test.ts tests/campaign-wardrobe.test.ts tests/domain/campaign-levels.test.ts tests/boot.test.ts tests/play-session.test.ts tests/pixi-board.test.ts tests/platform.test.ts tests/browser-lifecycle.test.ts tests/ui-boundary.test.ts tests/text-resolution.test.ts
```

The existing small QA runners retain their original repository-relative paths. On Windows they default to the standard Edge installation and accept `CAMPAIGN_EDGE` or `WARDROBE_EDGE` as executable overrides. The isolated production paths below match the routing runner’s inputs. Keep each run’s temporary browser storage separate from normal play.

```powershell
npm run build -- --outDir scratch/campaign-routing-evidence/build
npm run build:facebook -- --outDir scratch/campaign-routing-evidence/build-facebook
node scratch/campaign-routing-evidence/verify.mjs --production --fresh=320x568 --port=5189
node scratch/campaign-routing-evidence/verify.mjs --production --fresh=1024x768 --port=5190
node scratch/campaign-routing-evidence/verify.mjs --production --video --port=5213
node scratch/campaign-wardrobe-evidence/verify.mjs --fixture-only
```

The campaign run uses real Edge pointer and emulated touch events, reads native IndexedDB, and samples each of the 36 cells. The final default-WebGL run checked fresh 390×680, 320×568 and 1024×768, live 390→320→390 resizing, the in-play top row, all five real clears, write failure and Retry save, exact Level 2 reload, purchase and equip, and saved Level 6 reentry. It reported zero browser errors. Earlier forced-software and some DevTools capture attempts timed out. Physical phone and host-platform behavior remain open. [Evidence index](evidence/README.md)

## Recorded test results

- **Latest integration.** Typecheck and both isolated builds passed. The implementer passed 94 focused tests. The Gameplay Manager passed 78, the PM passed 68, and the Art Director passed 21 in their separate reviews. These scopes overlap.
- **Publication checkout.** Clean `npm ci`, typecheck, standalone and Facebook builds, and all 94 focused tests passed. The 78-file standalone output matched the retained campaign build byte for byte. The clean Facebook build used no live placement IDs. The full suite returned 567 passes and 12 failures, including the same nine baseline assertions and three default five-second timeouts in Level Timing, Classic, and Core. All three timed-out cases passed when rerun with one worker and a 60-second timeout.
- **Default suite.** The final result was 569 passed and 10 failed. Nine recurring baseline assertions were in Polar Art (4), Game Sound (3), Good Assets (1), and Classic Presentation (1). The other failure was the long Classic replay hitting the default five-second timeout. The earlier Wardrobe default run had 556 passes and 15 failures, with those nine assertions and six timeouts. Earlier rules and saves runs varied under load.
- **Timing follow-up.** The Wardrobe implementer’s single-worker, 60-second run passed all 155 tests, including the six timed-out cases. The earlier rules and saves timing reruns passed 82 and 141 respectively. These runs verified the selected tests within a larger time budget. The default suite’s recurring assertions remain open.

```powershell
npm test -- tests/campaign-wardrobe.test.ts tests/campaign-save.test.ts tests/domain/campaign-levels.test.ts tests/domain/core.test.ts tests/domain/classic.test.ts tests/domain/refill.test.ts tests/domain/star-levels.test.ts tests/play-session.test.ts tests/platform.test.ts tests/personal-records.test.ts tests/level-timing-persistence.test.ts tests/ui-boundary.test.ts tests/idle-hint.test.ts tests/level-timing.test.ts tests/domain/balance.test.ts tests/domain/lock-balance.test.ts tests/potential-match.test.ts --testTimeout=60000 --maxWorkers=1
```
