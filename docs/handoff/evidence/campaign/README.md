# Campaign HUD and routing handoff

The standalone root opens a browser-local IndexedDB campaign. A clean profile starts on the playable Level 1 board. The HUD uses the saved move budget and collection totals, with the same bauble markings as the board. The Level 1 and 2 opening cues use the authored moves. An active attempt can be paused or retried, and the menu and Cat Wardrobe open on the saved Level 5 clear.

Every accepted slide commits the resolver’s fully settled snapshot before its visual replay. The HUD and outcome remain on the previous settled state until playback completes. Save failure exposes Retry save, which reuses the pending operation. A rejected swipe leaves the save and budget intact.

From the first Level 5 clear, Continue to Level 6 leads to the local end of the available levels. Cat Wardrobe returns to the same settled clear. After unlocking, a later launch opens the main menu. Its Continue action uses the saved continuation, and equipped cosmetics appear on the menu cat and in Wardrobe.

## Viewport regression

The tile layer, match bursts and blocker effects formerly shared a Pixi stencil graphic. Pixi recorded its vertices for each pass but tracked only its last batch slot for transform updates. After an in-place viewport resize, the tile pass could retain the previous bounds and clip rows or columns. Each pass now has its own stencil graphic. An in-progress gesture is canceled when the renderer resizes so its initial pointer coordinates cannot carry into the new layout.

The Edge verifier drives the regular root with DevTools mouse or touch events. It samples a 5 by 5 pixel patch on the colored material in all 36 cells of each viewport capture, checks the expected saved win after input, and checks that in-place resizes retain the same document. Save state checks use native IndexedDB reads. Fresh viewport cases use new Edge profiles. Browser evidence is from desktop Edge, including touch emulation. Physical-device evidence is unavailable.

## Reproduce

Run from the repository root.

```powershell
npm run typecheck
npm run build -- --outDir scratch/campaign-routing-evidence/build
npm run build:facebook -- --outDir scratch/campaign-routing-evidence/build-facebook
node scratch/campaign-routing-evidence/verify.mjs --production --fresh=320x568 --port=5189
node scratch/campaign-routing-evidence/verify.mjs --production --fresh=1024x768 --port=5190
node scratch/campaign-routing-evidence/verify.mjs --production --video --port=5213
npm test -- --maxWorkers=1 tests/campaign-routing.test.ts tests/campaign-playback.test.ts tests/campaign-save.test.ts tests/campaign-wardrobe.test.ts tests/domain/campaign-levels.test.ts tests/boot.test.ts tests/play-session.test.ts tests/pixi-board.test.ts tests/platform.test.ts tests/browser-lifecycle.test.ts tests/ui-boundary.test.ts tests/text-resolution.test.ts
npm test
```

For manual review, run `npm run dev` and open the printed root URL in a fresh browser profile. Rows and columns below are zero-indexed. Every move is a one-cell swipe.

- Level 1 — R2 right. Retry returns to 4 moves and 0/3 red. During an active attempt, Pause offers Resume and Retry attempt.
- Level 2 — C2 down, R1 left. Reload between the two moves to see the same board, 6 moves and 3/6 blue.
- Level 3 — C1 up, C2 up, R1 left.
- Level 4 — C3 up, C4 up, C4 down, C3 down, R0 right, C3 down, R3 left, C2 down. Resize to 320×568 before R0 right to check the top row and its hit area.
- Level 5 — R4 left, R1 right, C1 up, R4 right, C1 up, C0 down, C0 down, R4 right, C4 down. Open Cat Wardrobe, Preview, Buy for 100 coins, Equip, Unequip and Equip again. Back returns to the cleared board. Continue to Level 6 opens the saved destination. Back to menu and reload to see the equipped cat. Continue opens the same destination.

The reproduction commands generate separate local build directories. The accepted bundle was hash-checked before editing and at handoff. Its manifest matched all 78 files with zero extras. The accepted CampaignProgress digest changed to `48f809…` during the original Wardrobe handoff because of a documentation comment about V1 normalization. The Gameplay Manager verified and accepted that digest. The local art, storage, session, and revised Wardrobe digests are recorded in [baseline-verification.txt](baseline-verification.txt).

## Changed project files

- `src/main.ts` selects the local campaign and binds the browser lifecycle. Facebook continues through the legacy boot and platform.
- `src/application/CampaignBoot.ts` owns standalone campaign navigation, command gating and save recovery.
- `src/application/CampaignPlayback.ts` translates input and committed events into the shared board’s render frames.
- `src/presentation/BaubleBanditLayout.ts` and `src/presentation/BaubleCampaignHud.ts` lay out the campaign budget and targets.
- `src/presentation/PixiShell.ts` renders campaign routes and mounts the approved Wardrobe and menu-cat views.
- `src/presentation/PixiBoard.ts` shares board input and rendering and fixes resize clipping.
- `tests/campaign-routing.test.ts`, `tests/campaign-playback.test.ts` and `tests/pixi-board.test.ts` exercise the added routing, playback and stencil isolation.

## Verification results

Typecheck and both isolated builds passed. The focused run passed 94 of 94 across 12 files, including the Pixi-only UI boundary. Default `npm test` passed 569 and failed 10 across 70 files. Nine failures matched the accepted baseline in Polar Art (4), Game Sound (3), Good Assets (1) and Classic Presentation (1). The previously observed long Classic replay timed out again at the default five-second limit. The earlier Wardrobe default run passed 556 and failed 15, with the same nine assertions and six timeouts.

The Gameplay Manager’s independent continuous production run passed a fresh-root campaign, the Level 1 retry, all five actual clears, exact Level 2 reload, Wardrobe purchase and equip, the Back route, the equipped menu after reload and saved Level 6 reentry. A separate independent viewport matrix verified all 36 tiles and real shift mapping at fresh 390×680, 320×568 and 1024×768, and both directions of live resize after animated moves. The PM and Gameplay Manager accepted these checks, and the Art Director accepted the integrated visuals.

Earlier forced-SwiftShader runs intermittently timed out in DevTools during clicks, evaluation or reload. The focused final-swipe-to-Wardrobe sequence passed, and the independent continuous run used Edge’s default WebGL backend. A separate default-backend automation attempt timed out at DevTools navigation before campaign input. The obsolete cropped `l1-hud.png` was retired. The verified fresh 390px capture is `l1-fresh-390x680.png`.

The final artifact run passed continuously on Edge 158.0.4370.45 using default WebGL. It covered the resize matrix within the campaign, a native write failure and Retry save, exact Level 2 reload, all five actual clears, Wardrobe Preview, Buy, Equip and Unequip, Back to the settled board, direct Level 6 Continue, an equipped menu after reload and Level 6 reentry. [Browser data](verification.json) · [Final L5 swipe and Wardrobe recording](l5-clear-and-wardrobe.webm)

- [Fresh 390×680](l1-fresh-390x680.png) · [Fresh 320×568](l1-fresh-320x568.png) · [Fresh 1024×768](l1-fresh-1024x768.png)
- [Live 390→320 after a win](l1-live-390-to-320.png) · [Live 320→390 after a win](l1-live-320-to-390.png) · [Top row before its accepted touch or pointer move](l4-live-resize-top-row.png)
- [Level 5 three-goal HUD at 320px](l5-hud-320.png) · [Level 5 clear](l5-clear.png) · [Wardrobe at 320px](wardrobe-equipped-320.png) · [Equipped menu after reload](menu-equipped.png) · [Saved Level 6 destination](level-6.png)
