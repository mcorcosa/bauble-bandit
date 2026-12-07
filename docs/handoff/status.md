# Project history and decisions

## Chronology

- **Predecessor.** Penguin Pop Party, internally Project Rowshift, was the original sliding-match puzzle. The inspected Penguins reference checkout was at `88881c4c807620fe2b55e95a0f4834be5a380fa9`. Its cached `origin/main` pointed to `5acfe53` with two additional commits for PlayBridge and localization, landscape, and analytics. These are reference observations. The Bauble Bandit working copy had no Git metadata, so its accepted versions were pinned with file hashes and production-build manifests. [Penguins repository](https://github.com/mcorcosa/penguins)
- **CrazyGames outcome.** The predecessor did not advance after Basic Launch. The analysis prioritized a thumbnail that communicates the slide and match, a playable first move without coaching, and separate investigation of the mobile drop before loading. See [CrazyGames lessons](#crazygames-lessons).
- **Original visuals.** The owner approved the soft 3D “Caught in the act” reference and the separate local rework copy. The Art Director signed off the production visual candidate, and the PM independently checked its bundle and the 162-file source baseline. Gameplay work began after visual acceptance.
- **Campaign foundation.** Level Rules and Boards shipped five deterministic, replayable levels. Saves and Rewards added transactional browser-local progress and unlocks. The Gameplay Manager independently accepted both before the normal entry was switched to the campaign.
- **Visual delta.** The owner approved the richer matte tone-on-tone baubles and the matched paw ornament. The hand-inked storybook exploration was declined. The earlier narrow live-resize defect was fixed during campaign integration. [Art report](art.md)
- **Local integration.** Cat Wardrobe and Campaign HUD and Routing shipped separately. The Art Director accepted the integrated visuals, the Gameplay Manager independently completed the campaign in Edge, and the PM accepted Levels 1–5 and Wardrobe for local play. [Gameplay report](gameplay.md)
- **First campaign expansion, 7 December 2026.** The owner requested levels through 50. The implementer added 45 fixed boards and extended routing and saves through Level 50. The Gameplay Manager independently verified all 50 winning replays, the original five level definitions, and compatibility with both legacy save formats. [Historical verification](verification.md#7-december-2026-historical-verification-through-level-50)
- **100-level publication, 7 December 2026.** The standalone campaign went live on GitHub Pages with 100 fixed boards. Verification covered all 100 winning replays, migration from the earlier Level 50 finale, and persistent Level 100 results. The production build and 242 campaign tests passed. [Play Bauble Bandit on GitHub Pages](https://mcorcosa.github.io/bauble-bandit/) · [Release verification](verification.md#7-december-2026-verification-through-level-100)

The predecessor’s release context included a standalone GitHub Pages build and a separate Facebook Instant Games target with rewarded Hint and Continue, ordinary interstitials, the permanent interstitial-removal purchase, and contextual leaderboards. The Facebook build retains legacy startup in Bauble Bandit. The original source and platform records explain these features and their verification limits. Existing portal accounts, app configuration, and hosted checks are specific to their original environment. [Reference commit](https://github.com/mcorcosa/penguins/tree/88881c4c807620fe2b55e95a0f4834be5a380fa9)

## Confirmed decisions

The standalone web entry is the campaign. Fresh players start on Level 1. Each level awards 20 coins on its first clear. Level 5 unlocks the main menu and Cat Wardrobe in the same save. The red bow tie costs 100 coins. Preview is temporary, equip and unequip are free, and the accessory appears on the menu cat and in Wardrobe. Existing V1 and V2 saves are supported, including saves parked after Level 5, which continue to the playable Level 6. Completed Level 50 saves continue to Level 51. Progress persists across reload, including Campaign Complete after Level 100.

The owner retained the soft 3D cat and teal tree, cream board, and tonal bauble set. In the campaign, the HUD prioritizes the move budget and collection targets. The later-color, lock, and star visuals in legacy stress fixtures document visual coverage. Levels 1–15 use the original six colors. Later levels introduce new colors, ice, stars, and score objectives.

## Open work and release decisions

- **Human difficulty.** Evaluate whether players can discover viable routes and finish levels within budget. [Campaign verification and simulation](verification.md#7-december-2026-verification-through-level-100)
- **Physical devices and first-time players.** Complete a physical-phone run through first swipe, resize or orientation changes, Level 5, Wardrobe, and resume. Record time to first useful swipe, failed attempts, and stopping points. Desktop Edge emulation covers layout and input mapping only. Small tree-topper overlap with the menu wordmark is non-blocking visual polish.
- **Platform and privacy.** GitHub Pages hosts the standalone game. Decisions about consent, analytics, ads, hints, and progress policy for other platforms remain open. The standalone campaign route bypasses legacy `Boot` and its consent and ad flows. It has authored opening cues and browser-local IndexedDB progress. There is no account-backed campaign sync. The compiled Facebook target takes legacy `Boot` with `FacebookPlatform`; campaign parity and live platform behavior remain unverified for consent, rewarded Hint/Continue, and interstitials.
- **Quality baseline.** Keep the recurring default-suite assertions and timing sensitivity visible. Use the separately documented focused reruns to distinguish observed failures from timed-out coverage. Validate the packaged commit on the new machine. [Verification](verification.md)
- **Future experiments.** Daily Challenge, new boosters, additional cosmetics, or a building layer require new scope. Preserve the playable onboarding and continuation path while gathering evidence for further changes.

## CrazyGames lessons

The historical review recorded a benchmark outcome on the original title. Treat it as input to testing Bauble Bandit.

- **Acquisition.** Test a readable, board-forward cover at actual thumbnail size. Show an obvious row or column slide and a resulting match. Track CTR by device while using one-minute gameplay conversion as a guardrail. Keep cover and entry flow stable when comparing game modes.
- **Onboarding.** Test whether new players make the first meaningful move without coaching. Track first match, Level 1 completion, Level 2 start, ten-minute play, and next-day return. Each is a separate outcome. The one-swipe first level and visible target counter give a concrete test.
- **Mobile.** Inspect the pre-load experience on actual hardware and distinguish game-page visits, load starts, play starts, and continued play. Portal observations did not establish the cause of the pre-load drop. Separate acquisition and entry from in-game retention when testing.

[Historical Codex analysis](codex://threads/01a23b6a-5f42-77f0-a8cf-8957169b9018) · [CrazyGames data dictionary](https://docs.crazygames.com/resources/data-dictionary/) · [Basic Launch metric definitions](https://docs.crazygames.com/resources/basic-launch-metrics/)
