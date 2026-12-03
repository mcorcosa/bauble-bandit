# Verification evidence index

These are curated captures and structured reports from the original rework. Structured copies replace original workstation paths and review origins with portable references. The captures use desktop Edge, including touch emulation. The original signed visual bundle and the later campaign have different scopes.

## Original visuals and signed baseline

- **Early dev evidence.** The visual implementation checked real row and column clears, 36 cells, Sound, Hint, and Menu → Resume. The all-color capture is a later-level fixture. The exact dev session was not fingerprinted. [Verification](visual-implementation/verification.json) · [All colors and locks](visual-implementation/all-colors-and-locks.png)
- **Signed production evidence.** Vite 8.2.2, 78 bundle files and 162 source entries. Bundle-manifest SHA-256 `bb04b1ee671c00a968725a134e94bdc260e9f1d55af9bc811a02b07408c0ca66`. Source-manifest SHA-256 `f08c20ee4b6391f61fcb3f37721505e25b9518887f577f7c4cecdb8c648df3ec`. These fingerprints describe the original signed visuals before the approved tonal delta and campaign edits. [Bundle manifest](visual-signoff/bundle-manifest.sha256) · [Source manifest](visual-signoff/source-manifest.sha256) · [Verification](visual-signoff/verification.json)
- **Signed captures.** [Desktop 1440×900](visual-signoff/desktop-1440x900.png) · [Portrait 390×680](visual-signoff/portrait-390x680.png) · [Touch-emulated 320×568](visual-signoff/touch-320x568.png)
- **Replayable archive.** The 78 archived files were checked against the signed bundle manifest. [Historical build and checksum](../../evidence/visual-signoff/README.md)

## Tonal update

- [Regular play 390×680](tonal-baubles/regular-390x680.png) · [All nine baubles, three locks and a star at 320×568](tonal-baubles/all-nine-locks-star-320x568.png) · [Verification](tonal-baubles/verification.json) · [Cat edit and alpha check](tonal-baubles/cat-edit.json)

The all-nine capture is a legacy Level 8 test fixture. It documents rendering coverage. The campaign’s verified opening levels use six colors. The later integrated fix superseded the live-resize clipping recorded in the tonal report. The obsolete clipping capture named there stays with the original evidence.

## Wardrobe component fixture

- [320 px preview after live resize](wardrobe-fixture/portrait-320-live-resize-preview.png) · [Retry save](wardrobe-fixture/purchase-retry.png) · [Menu unequipped](wardrobe-fixture/menu-unequipped.png) · [Menu equipped](wardrobe-fixture/menu-equipped.png)
- [Component verification](wardrobe-fixture/verification.json) · [Fixture-only rerun](wardrobe-fixture/verification-fixture.json)

The component report’s original-entry smoke predates the later routing assignment. The next section records the production campaign integration.

## Integrated standalone campaign

- **Viewport and input.** [Fresh 390×680](campaign/l1-fresh-390x680.png) · [Fresh 320×568](campaign/l1-fresh-320x568.png) · [Fresh 1024×768](campaign/l1-fresh-1024x768.png) · [Live 390→320](campaign/l1-live-390-to-320.png) · [Live 320→390](campaign/l1-live-320-to-390.png) · [L4 top row](campaign/l4-live-resize-top-row.png)
- **Progression and persistence.** [L2 after reload](campaign/l2-reloaded.png) · [L5 HUD at 320 px](campaign/l5-hud-320.png) · [L5 clear](campaign/l5-clear.png) · [Saved Level 6 destination](campaign/level-6.png)
- **Wardrobe and menu.** [Before purchase](campaign/wardrobe-before-purchase.png) · [Equipped at 320 px](campaign/wardrobe-equipped-320.png) · [Return to settled L5](campaign/l5-return-from-wardrobe.png) · [Equipped menu after reload](campaign/menu-equipped.png) · [L5 clear and Wardrobe walkthrough](campaign/l5-clear-and-wardrobe.webm)
- **Machine-readable results.** [Continuous campaign](campaign/verification.json) · [Fresh 320 report](campaign/verification-320x568.json) · [Fresh desktop report](campaign/verification-1024x768.json) · [Verified baseline pins](campaign/baseline-verification.txt)

[How to reproduce](../verification.md) · [Remaining work](../status.md#open-work-and-release-decisions)
