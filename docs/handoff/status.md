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

The predecessor’s release context included a standalone GitHub Pages build and a separate Facebook Instant Games target with rewarded Hint and Continue, ordinary interstitials, the permanent interstitial-removal purchase, and contextual leaderboards. The current Facebook build retains legacy startup. The original source and platform records explain these features and their verification limits. Existing portal accounts, app configuration, and hosted checks are specific to their original environment. [Reference commit](https://github.com/mcorcosa/penguins/tree/88881c4c807620fe2b55e95a0f4834be5a380fa9)

## Confirmed decisions

**Game title, 13 December 2026.** The owner renamed Bauble Bandit to **X-Mas Bandit**. Use the new title in current project materials. The existing Codex workspace and roster, repository, asset paths, and save identifiers retain their established names.

The standalone web entry is the campaign. Fresh players start on Level 1. Each level awards 20 base coins on its first clear. Current attempts can also earn bonuses for score and unused moves. Level 5 unlocks the main menu. Existing V1 and V2 saves are supported, including saves parked after Level 5, which continue to the playable Level 6. Completed Level 50 saves continue to Level 51. In the 200-level local worktree, completed Level 100 saves continue to Level 101. Campaign Complete after Level 200 persists across reload. [Local replay and save verification](verification.md#11-december-2026-local-verification-through-level-200)

**Wardrobe pause, 13 December 2026.** The owner chose to temporarily disable the entire Cat Wardrobe feature during CrazyGames preparation. This is reversible. Keep existing purchases, the historical wallet balance, and saved gear available for later reactivation.

The owner retained the soft 3D cat and teal tree, cream board, and tonal bauble set. In the campaign, the HUD prioritizes the move budget and collection targets. The later-color, lock, and star visuals in legacy stress fixtures document visual coverage. Levels 1–15 use the original six colors. Later levels introduce new colors, ice, stars, and score objectives.

### Local campaign booster shop — 11 December 2026

The owner chose immediate placement on a random eligible bauble when a coin purchase is confirmed. Frozen and already-boosted baubles are excluded. The placed booster fires through a normal match or chain. Placement spends zero swipes. Older purchased stock can place one booster the same way at no new coin cost. If the board has no eligible baubles, the wallet and stock stay unchanged.

The owner approved **100 coins for Blast Bell**, **150 for Cross Key**, and **200 for Swirl Lantern** on 11 December 2026. Those prices applied to new purchases in that local build. The shop shares the earned campaign wallet with Cat Wardrobe. Existing balances, stock, unlock levels, and random placement are unchanged.

The PM’s local save audit confirmed that four captured saves retained their balances and stock. It also checked the exact new debits across reload, wallet preservation on Retry, and no debit when the board was full. The evidence is in `scratch/booster-price-rollout-pm/verify-results.json`.

**Starting prices before the rollout, 10–11 December 2026.** The previous local shop used the following prices. Saved purchases retain those costs. Reference balances come from winning replays before purchases. [Winning replay fixture](../../tests/domain/campaign-winning-replays.json)

- **Blast Bell** cost **20 coins** from Level 3. The reference replay opens Level 3 with 57 coins.
- **Cross Key** cost **30 coins** from Level 6. The reference replay opens Level 6 with 172 coins.
- **Swirl Lantern** cost **40 coins** from Level 8. The reference replay opens Level 8 with 285 coins.

The PM’s local browser checks at 320 px in touch emulation and 1280 px desktop width verified that placement spent zero swipes and the same pictured bauble retained its booster after reload. A native IndexedDB run on Level 49 filled all 35 eligible cells without replacing ice or existing boosters, refused another purchase without debiting coins, and fired placed boosters through an ordinary match. The Art Director retains visual approval. Physical-phone and hosted checks remain open.

**Tap-to-buy decision, 12 December 2026.** The owner chose to replace the purchase popup with a single tap. An unlocked button with empty stock shows the current price. One tap buys and places the booster when the purchase is available. With stock, the tap places an owned booster first at no coin cost. Prices at the time were 100, 150, and 200 coins for Blast Bell, Cross Key, and Swirl Lantern. Placement still chooses a random eligible bauble and spends zero swipes. A board with no eligible bauble leaves coins and stock intact. The Gameplay Manager owns the ongoing implementation and acceptance checks.

**Current pricing decision, 13 December 2026.** The owner set new purchase prices of **150 coins for Blast Bell**, **300 for Cross Key**, and **500 for Swirl Lantern**. Gameplay owns the rollout and verification.

### Historical direct-tap booster shop — 10 December 2026

The owner chose “Tap a bauble to activate the effect there” for stocked boosters in the Art Director chat and delegated shop and pricing decisions to the PM. The Art Director retains visual approval. The booster tray implementer owns the local changes, and the Gameplay Manager owns the gameplay review.

In that local version, players started with zero charges and each confirmed purchase added one. A valid targeted use spent one charge and left the swipe budget unchanged. Invalid targets preserved the attempt and stock. Retry preserved the balance and remaining stock after use.

The Gameplay Manager accepted the shop locally after Edge touch emulation at 320 px on the shared 5173 origin. The check covered rejection of locked and already-boosted targets, reload of a mixed swipe and booster history, and a first clear using a purchased booster that awarded 42 coins once.

The PM independently verified stock and coin changes in native Chromium IndexedDB, mixed history reload, targeted activation with no swipe spent, invalid target handling, and Retry without refunds. The in-game shop and tap flow passed at 320 px and 1280 px. Typecheck, 108 focused tests, and a separate run of 198 level tests passed. The implementer retained local evidence for all three effects and a paid win and reload at both widths in the ignored `scratch/booster-coin-tray/browser-results.json` file.

The Art Director signed off the layout and requested more clearance beneath the instruction. The tray was moved to `y = 632` and the browser check was rerun. The PM accepted the shop locally. Physical-phone and hosted execution remain unverified.

### Achievement rework — 12 December 2026

The owner approved a non-blocking achievement icon and animated green tick near the Achievements button. The badge appears after the animation and shows how many rewards await a manual claim.

The Achievements button opens the scrollable **All** book directly. Arrows switch categories. The book puts unclaimed rewards first, then completed achievements whose rewards were claimed, then unfinished achievements in descending progress order.

V3 saves keep their coin balances. Previously auto-paid rewards, including those with unread notices, appear as already claimed after migration. The PM’s local save audit verified wallet preservation and exactly-once claims, including concurrent claims, reload, and Retry.

Local integrated UI acceptance passed. The PM verified default **All**, category arrows, mouse-wheel scrolling, and the approved sort order. Three unlocks queued without blocking play. After the animation the badge showed three unclaimed rewards, then dropped to two after one manual claim. The Art Director verified the Level 49 Icebreaker unlock at 320×568, reuse of its notification icon in the book, and all 88 distinct icons at 24 and 36 px. The build passed. Local evidence is in `scratch/achievement-rework-pm/verify-ui.json`, `verify-routing.json`, and `verification.json` in the same directory.

### Cat Wardrobe expansion — 12 December 2026

The owner approved all 12 new accessories with individual prices. Clearing Level 5 still unlocks Cat Wardrobe. Players can equip one item in each of four slots and combine items across slots. The existing Red Bow Tie stays in the neck slot.

Wardrobe Design selected these initial local prices in coins.

- **Head** · Paper Party Crown 75, Stocking Cap 125, Bauble Crown 200.
- **Neck** · Midnight Bandana 80, Evergreen Scarf 120, Jingle Collar 150, existing Red Bow Tie 100.
- **Glasses** · Crooked Monocle 85, Lookout Specs 110, Frost Frames 140.
- **Tail** · Peppermint Tail Cuff 90, Gift-Ribbon Tail Bow 115, Stolen Star 175.

The integrated 13-item catalog passed local acceptance. The Art Director checked all items and four-slot outfits at 320×568 and desktop size, head and glasses accessories on both result portraits, and accent motion with normal and reduced-motion settings. The local outfit, result, and motion evidence is in `scratch/bauble-3d/wardrobe-art-acceptance/`.

The PM independently verified old bow tie migration, a balance change from 1,900 to 1,430 coins across four purchases, and a single debit for concurrent purchases of the same item. Preview left the saved state intact. Board and menu visuals, result portraits, and reload passed. The PM’s production build and 282 focused tests passed. [Wardrobe catalog](../../src/application/CampaignWardrobeCatalog.ts)

#### Gradual unlocks and navigation — 12 December 2026

The owner approved gradual item availability on first clears. Level 5 still opens Cat Wardrobe, and prices stay as listed above. Locked cards show which level to clear.

- **Levels 5–18** · 5 Red Bow Tie, 7 Paper Party Crown, 10 Crooked Monocle, 14 Peppermint Tail Cuff, 18 Midnight Bandana.
- **Levels 24–48** · 24 Stocking Cap, 30 Lookout Specs, 38 Gift-Ribbon Tail Bow, 48 Evergreen Scarf.
- **Levels 60–100** · 60 Frost Frames, 75 Jingle Collar, 90 Stolen Star, 100 Bauble Crown.

The bottom-right hanger on the live board, Pause, and the main menu show **New** while newly available items are unseen. Visiting Wardrobe clears the entry badges across all routes and reloads. The newly seen cards keep **New** for that visit. V6 save migration keeps ownership, equipped items, and the coin balance, and treats previously reached unlock milestones as seen.

Local acceptance passed. The PM replayed Level 7 with native browser input, verified return to the same board or paused state, confirmed that the menu badge stayed cleared after reload, and checked a previously bought Bauble Crown below Level 100. Winning replays at Levels 5, 7, and 10 verified unlock thresholds and wallet preservation. The Art Director accepted spacing in phone emulation and on desktop. Local evidence includes `scratch/wardrobe-unlocks-pm/wallet-milestones.json` and the board, item, Pause, menu, locked-card, and legacy ownership captures in that directory. Hosted and physical-phone checks remain open for this change.

#### Bandit gear and wardrobe art — 13 December 2026

The owner asked to redo the existing Wardrobe art and add bandit gear. The PM selected the **Black Bandit Mask** for the glasses slot at 90 coins after the first clear of Level 8, and the **Black Beanie** for the head slot at 95 coins after the first clear of Level 12. Both can be equipped with the **Midnight Bandana**. The PM verified local catalog integration. [Wardrobe catalog](../../src/application/CampaignWardrobeCatalog.ts) · [Purchase and equipment coverage](../../tests/campaign-save.test.ts)

Art and Gameplay accepted the update locally. Art checked all 15 accessories worn individually, the combined mask and beanie at native size, and genuine win and loss screens at 320×568 in phone emulation. Gameplay verified all 13 prior purchase receipts and purchase and reload for both new items. The local captures are `scratch/bandit-outfit-art-review/all-15-worn.jpg` and `new/menu.png` in the same folder. Physical-device and hosted checks remain open for this update.

### Opening-board tuning and art exploration — 19 December 2026

The CrazyGames platform manager observed the second rejection of game 247784, build `1f59ce2c`. The feedback again cited overall quality in generic terms. No specific cause was established. See the [platform review chronology](2026-12-12-platform-review-readiness.md#19-december-2026-crazygames-second-rejection).

The PM accepted revision 25 locally for fresh Levels 1, 2, 4 and 5, with more approachable first swipes. Level 3 and Levels 6–200 keep their existing definitions. All 200 current winning replays passed, and the worker checked 400 current and historical proof routes and 808 unchanged historical entries. Early saved attempts reload and Retry under their original revision, with reward and progression compatibility verified. A 320×568 emulated-touch run reached Level 6 and reloaded exactly. The full suite passed 1,528 tests across 106 files. Local evidence is in `scratch/bandit-first-swipes-dec19/` (`revision-after.json`, `save-compat.json`, `after-all-touch.json`) and `scratch/bandit-first-swipes-dec19-worker/` (`final-evidence.log`, `fixed.log`, `full-settled.log`). This revision has no release or independent physical-device acceptance yet.

The design direction retains full-row and full-column sliding and the cat's ornament-stealing mischief. Evergreen and ornament-tray mockups in `scratch/tree-art-dec19/` are art options for review. The proposed title **Slide, Match, Meow!** remains an option. No final art or rename decision has been made, and videos are deferred.

**Second round, 19 December 2026.** The PM accepted the updated tutorial and ordinary-match feedback locally. The hint uses source and destination rings and a dashed path. The green lane box was removed. The short teaching text reads “Slide to match 3+” with the direction and distance underneath. A rejected swipe stays silent and leaves the saved attempt intact. Ordinary matches use a squash-and-pop animation. R25 campaign tuning, its archived definitions and winning replay fixture are unchanged. Desktop mouse and 320×568 emulated-touch checks passed, including reduced motion and exact reload. All 1,530 tests across 106 files and all three production builds passed. Local evidence is in `scratch/bandit-hints-r2-dec19/` (`after-two-level-touch.json`, `after-wide-normal.json`, `after-hashes.json`) and `scratch/bandit-hints-r2-dec19-worker/full.log`. No release or physical-device acceptance was established for this round.

The first art round was declined. The new static Midnight Mischief and Window Theatre concepts are in `scratch/tree-overhaul-dec19/` (`01-midnight-mischief.png`, `02-window-theatre.png`). Art, title and narration remain proposals, and videos remain deferred.

**Third art study, 19 December 2026.** The owner prefers the Midnight Mischief direction, with the original simplified cat breaking ornaments, a central Christmas tree, and large, round, brittle-looking glass baubles. The tree gradually leaning and toppling, with optional photo-album souvenirs every ten wins, remains a click-through progression concept. The local study is at `scratch/midnight-tree-r3-dec19/index.html`. Its `replay.json` contains recorded wins for Levels 1–10, and `viewer-check.json` records 20 visited viewer states with zero errors. The owner declined the title shortlist. X-Mas Bandit remains the current title. Tutorial review is deferred until the art swap. The study has made no production or release changes.

**Under the Bough, Stages 1–4, 19 December 2026.** The PM accepted the local Christmas-tree presentation, glass ornaments, isolated playable review routes, match and booster effects, cat reactions, and updated campaign shell, results and Achievements book. The booster tray displays Blast Bell, Cross and Swirl Lantern. R25 campaign tuning remains the accepted gameplay baseline. The Stage 4 review passed 54 local browser journeys across three widths. [Acceptance evidence](verification.md#19-december-2026-local-under-the-bough-stages-14)

**Stages 5–6, 19 December 2026.** The PM accepted the local startup cleanup, split-timed glass sound and final production-target checks. Each of the main and review startup paths dropped 19 retired requests representing 3,281,550 source bytes, with before-and-after captures identical. All 200 current and 200 prior campaign proofs won, 19 older saves restored and four native-action journeys passed. The Art Director reported 1,574 passing tests and typecheck. All three builds passed their local browser checks, with mocked Facebook and CrazyGames SDKs. The desktop Chrome RTX 4070 lifecycle run completed 24 transitions with zero errors, and the Art Director observed buffer and texture retirement after 100 seconds idle. [Stages 5–6 verification](verification.md#19-december-2026-local-under-the-bough-stages-56)

At the 19 December checkpoint, the original-graphics experiment was separate local work. X-Mas Bandit remained the title, the album was conceptual, and Wardrobe remained temporarily disabled. CrazyGames was still at the second-rejection checkpoint.

**Polished original cream, 20 December 2026.** The owner selected the cream presentation for `main`, including all four audit phases. Preserve the green Under the Bough checkpoint on `codex/under-the-bough` at `7e936988`. The selected design includes the Soft Paw and Magic art with the scarlet and orange color treatment, responsive board and UI fixes, polished move and match feedback, and reward and character finale presentation. The Art Director reported 1,621 passing tests across 115 suites, typecheck and three in-memory production builds. The platform manager independently checked 171 focused tests, the Level 200 practice win (+69 coins) and Icebreaker claim (+2 coins). Integration for `main` is the owner's decision at this checkpoint, with hosted and independent physical-device acceptance still open. No new platform submission was observed. [Cream audit verification](verification.md#20-december-2026-local-cream-presentation-audit)

**Bye Bye Baubles localization, 21 December 2026.** The PM accepted the local language selector in Pause and Menu. It offers Automatic, English, Spanish, French, Brazilian Portuguese, Hindi and Arabic. Language preference is saved separately from campaign progress, scoped to the verified Facebook player where applicable, and kept in memory in practice mode. The game owns its copy and flags and uses the existing PlayBridge Core localization adapter and self-hosted fonts. The verification manager accepted the six-language gameplay, reload, rewards and local host-mock checks. Native-speaker review, physical-device and live-host verification remain open. [Localization verification](verification.md#21-december-2026-local-bye-bye-baubles-localization)

**Simplified campaign Pause, 21 December 2026.** The owner-approved local Pause menu offers Resume, Retry attempt and a full-width Language button at every level. Achievements remains accessible from the gameplay board and the separate main menu. These are the current campaign navigation controls. [Pause verification](verification.md#21-december-2026-local-simplified-campaign-pause)

**Held-drag match feedback, 21 December 2026.** The PM accepted the local `BakedCampaignBoard` update. Potential matches now cast a soft colored pool beneath their baubles while the drag is held, alongside the existing zoom. Match rules and timing are unchanged. The manager verified mouse and emulated touch, mixed-color matches, invalid drags, cancellation, rotation, reduced motion and release. The receipt covers 12 held-match cases at 320px and 821px with no remaining pools after interruption or release. Local evidence is `scratch/bbb-held-light-dec21/proof.json` and `scratch/bbb-held-light-dec21/after/821-false-orange-violet-held.png`. The manager reported 1,666 passing default-suite tests, typecheck and all three Vite builds with `write: false`. Physical-device and hosted verification remain open, with no new release.

**Landscape cat facing, 21 December 2026.** The PM accepted the local cat and tree mirror toward the board in landscape on `00e7214` plus working changes. The manager verified 821×462 and 568×320 landscape, unchanged 320px and 390px portrait screenshots by hash, rotation, active cat expressions and the Level 1 to Level 2 route with a +27-coin reward. The geometry receipt records seven comparisons with no exceptions. Typecheck and 114 focused tests passed. Evidence is `scratch/bbb-cat-facing-dec21/geometry-comparison.json` and `scratch/bbb-cat-facing-dec21/cat-comparison-821.png`. This is local acceptance, with no new release.

**Wallet, achievement toast and tutorial cues, 22 December 2026.** The owner approved the local presentation atop `78e267b`. Achievement toasts appear beside the button in landscape and above it in portrait, temporarily hiding the logo in portrait. Landscape Pause and Sound sit at the lower left. The shared wallet rolls over 600 ms, with green credits and red debits shown for 1,650 ms. Five coin sprites travel with a purchased booster, and using stored inventory remains free. Guided tutorials and the first ice lesson show an immediate swipe glove and arrow, yield to touch, and use a static cue with reduced motion. Alternate valid swipes remain available. The Art Director accepted the campaign presentation and tutorial workers' changes locally. [Verification](verification.md#22-december-2026-local-wallet-toast-and-tutorial-cues)

## Open work and release decisions

- **Rewarded wheel, 11 December 2026.** The future direction remains an optional rewarded ad for a wheel spin when the player is out of coins, with coins or boosters as prizes. Wheel and ad implementation is deferred. The low-balance eligibility threshold, prize values, and odds remain open.
- **Human difficulty.** Evaluate whether players can discover viable routes and finish levels within budget. [Campaign verification and simulation](verification.md#7-december-2026-verification-through-level-100)
- **Physical devices and first-time players.** Complete a physical-phone run through first swipe, resize or orientation changes, Level 5, and resume. Include Wardrobe if it is re-enabled. Record time to first useful swipe, failed attempts, and stopping points. Desktop Edge emulation covers layout and input mapping only. Small tree-topper overlap with the menu wordmark is non-blocking visual polish.
- **Platform and privacy.** GitHub Pages hosts the standalone game. Decisions about consent, analytics, ads, hints, and progress policy for other platforms remain open. The standalone campaign route bypasses legacy `Boot` and its consent and ad flows. It has authored opening cues and browser-local IndexedDB progress. There is no account-backed campaign sync. The compiled Facebook target takes legacy `Boot` with `FacebookPlatform`; campaign parity and live platform behavior remain unverified for consent, rewarded Hint/Continue, and interstitials.
- **Quality baseline.** Keep the recurring default-suite assertions and timing sensitivity visible. Use the separately documented focused reruns to distinguish observed failures from timed-out coverage. Validate the packaged commit on the new machine. [Verification](verification.md)
- **Future experiments.** Daily Challenge, new boosters, additional cosmetics, or a building layer require new scope. Preserve the playable onboarding and continuation path while gathering evidence for further changes.

## CrazyGames lessons

The historical review recorded a benchmark outcome on the original title. Treat it as input to testing X-Mas Bandit.

- **Acquisition.** Test a readable, board-forward cover at actual thumbnail size. Show an obvious row or column slide and a resulting match. Track CTR by device while using one-minute gameplay conversion as a guardrail. Keep cover and entry flow stable when comparing game modes.
- **Onboarding.** Test whether new players make the first meaningful move without coaching. Track first match, Level 1 completion, Level 2 start, ten-minute play, and next-day return. Each is a separate outcome. The one-swipe first level and visible target counter give a concrete test.
- **Mobile.** Inspect the pre-load experience on actual hardware and distinguish game-page visits, load starts, play starts, and continued play. Portal observations did not establish the cause of the pre-load drop. Separate acquisition and entry from in-game retention when testing.

[Historical Codex analysis](codex://threads/01a23b6a-5f42-77f0-a8cf-8957169b9018) · [CrazyGames data dictionary](https://docs.crazygames.com/resources/data-dictionary/) · [Basic Launch metric definitions](https://docs.crazygames.com/resources/basic-launch-metrics/)
