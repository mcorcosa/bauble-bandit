# Rowshift — interstitial pacing and re-entry help
Date: 2026-11-11
Agent/chat: implementation chat 01a1c6b6-a378-7231-ad3d-52ab344dba71; parent Interstitial Ads Manager 01a1c6ad-9698-7963-86af-dcf055ddac10
Project source root: legacy Rowshift checkout
Status: completed locally; hosted validation pending

## Outcome and changed files
Implemented approved interstitial rules in new application/FullscreenAds.ts and AdVisit.ts, new platform/FullscreenAds.ts, and narrow composition changes in Boot.ts, PlaySession.ts, main.ts, Platform.ts, FacebookPlatform.ts, LocalPlatform.ts and PixiShell.ts. Existing dirty end-game/audio/diagnostic work preserved. New tests/interstitials.test.ts; hint-delivery.test.ts now waits for the observable pending flag rather than assuming exactly two promise microtasks. README's superseded Facebook unavailable-hint fallback/configuration paragraph updated. No deterministic domain files, HUD/companion files, scoring, RNG, refills, lock tuning, archives, deployments or commits changed.

Earliest eligible placement is a newly completed settled L3+ achievement, after the full celebration, or an explicit restart/New Game using the outgoing run's L3+ qualification. Level opportunity is consumed once, not retried every frame; no expiry timer interrupts replay. No two-ad cap. Full-screen exposure gap is shared across runs, Hint and Continue ads: 180000ms additional monotonic foreground gameplay after SDK return; manually paused/background/ad/results time earns none. Restart never resets that in-visit gap. Rewarded ads remain available by explicit player request and reset the protection gap; they do not count as interstitials.

SDK-successful ordinary interstitial display/return grants five accepted scoring moves with no new ice and free manual hints; failed drag/hint requests consume none, cascades consume one accepted move. Existing locks remain; normal grace and the application benefit overlap rather than stack. The five-move counter is application-owned: each protected attempt merges at least one valid normal-grace unit into the domain input, retaining the domain's unchanged 0–2 grace schema/pressure cap and existing single-placement/no-backlog behavior. Normal level-up grace continues independently. No score multiplier or extra points. Failed/unavailable/cancelled SDK operations grant no new benefit; previously earned help remains. Facebook L3+ no-fill manual hints no longer grant help; L1–2, idle hints, earned-window free hints and explicit standalone rewarded simulation remain separate.

All formats share application and adapter transaction guards; grants are fenced to the same live run/transaction. Explicit pause/destroy/replacement invalidate late results. Normal SDK-associated blur/hide suspends clock/ticker/audio without invalidating a successful already-attempted transaction; success may be stored/applied while hidden without restarting audio/ticker. A request prepared while inactive cannot start showing. No guessed success on ordinary close or rejected promise. PixiShell stops sound before a real transaction and shows a small pending/remaining-moves status; no DOM/game popup. Unready interstitials skip before input/audio suspension.

## Decisions and assumptions
Authority: user's explicit “implement” relayed by parent and final 10 November planning contract at end of docs/DECISIONS.md, plus parent's 11 November implementation clarifications. No older superseded two-ad ceiling/no-fill benefit adopted. SDK interpretation cites [portable inspection](../research/2026-11-10-facebook-sdk-ad-contract.md): public SDK8 getInterstitialAdAsync with loadAsync/showAsync; success named shown, never verified full-video completion. No invented rewarded-interstitial method or SDK upgrade.

Manager-selected session assumption: 30 minutes inactivity groups a visit. This is **launch/history-initialization based**, not live visit rotation on a long background/resume. Consequently an already-open first visit stays protected until a later launch qualifies as a new visit. First visit includes all immediate restarts/reloads. New visits reset exposed=false/credit=0; same-visit reloads retain both. Separate cloud player-data key rowshift.ad-history.v1 is authoritative; player-scoped local cache extends same-visit liveness/credit, not history inferred from consent or records. Missing history establishes and persists a protected first visit; unreadable/newer/conflicting history, missing identity/cache access, or storage failure disables interstitial eligibility and preserves unknown data. Optional initialization never blocks startup. Local cache writes at most once/15s of gameplay plus checkpoints; cloud saves at initialization/exposure/lifecycle/run checkpoints are serialized and coalesced to one pending snapshot. Optional history transport is separately serialized and bounded to five seconds, so its never-settling setData cannot poison preference/record write queues. SDK-global flush behavior and cancellation/atomicity are not claimed. The SDK cannot cancel timed-out writes; cloud/cache conflicts may conservatively disable ads on a later load. Cross-device concurrent visits have no distributed lock.

## Verification
Focused acceptance run: npm test -- --run tests/interstitials.test.ts tests/boot.test.ts tests/rewarded-hint.test.ts tests/hint-delivery.test.ts tests/end-game-results.test.ts tests/platform.test.ts — 115/115 passed (30 new acceptance cases). npm run typecheck passed. npm run build and npm run build:facebook passed; ignored logs .devserver-interstitial-build-web.log and .devserver-interstitial-build-facebook.log. Build output was generated locally, not uploaded. Final full-suite outcome is appended below when complete. Existing extensionless Vite imports and Node localstorage-file warning remain.

Acceptance tests cover first-visit reload/restart protection, visit expiry/reset, shared across-run/rewarded clock and excluded background time, >2 opportunities, SDK unavailable/failure/cancel, live transaction serialization, hidden success, manual-pause/replace invalidation, full celebration timing/dedup, restart benefit targeting, grace/no-new-lock five-move consumption and score/board/RNG/pressure equivalence, Facebook unavailable-hint rejection versus explicit local fallback, optional-history failure isolation/coalescing, and nonblocking/late-safe preparation.

Development-only real-Pixi affected-state fixture: http://127.0.0.1:5173/scripts/debug/interstitial-benefit-proof.html (source scripts/debug/interstitial-benefit-proof.html). It labels itself DEV FIXTURE, starts at synthetic L3 with earned help applied directly, renders the current Warm shell/status and supports normal moves/free Hint. No SDK, history changes, production eligibility bypass or default standalone interstitial simulation. Parent owns one screenshot/inspection; no rendered proof or real-ad claim is made by this implementation chat.

## Risks, questions and next action
Configure **separate owned** VITE_FB_INTERSTITIAL_PLACEMENT_ID and existing VITE_FB_REWARDED_HINT_PLACEMENT_ID through the environment; no placement values were invented, inspected or committed. Missing API/placement/capability/readiness skips without benefit. Standalone LocalPlatform.interstitial returns unavailable and Boot has no standalone interstitial service; local rewarded Hint/Continue simulation is unchanged.

Interstitials preload without holding input. Preparation deadline five seconds; failure/timeout backs off 30 seconds, invalidates its generation, and late get/load results cannot show or replace a newer ready instance. An unready opportunity skips; a later successful preload waits for a fresh safe opportunity. Actual showAsync has **no guessed-close timeout**: if its promise never settles, the transaction remains safely held with no grant or second surface until SDK result/explicit application teardown. Host-specific recovery requires verified SDK evidence; not silently fabricated. Conservative exposure cooldown starts when show is attempted and resets on settled result, including ambiguous failed shows, without granting help for failure.

Help counter is run/session memory, not a new gameplay save system; reload can lose earned help, while exposure protection remains journaled. Clearing/changing browser origin loses the local cache; missing cloud history always starts protected. No ad metrics/PII/analytics telemetry was added. Policy permission for ordinary-interstitial-associated help, owned placements, SDK lifecycle/real ads, foreground devices, human feel/layout and hosted failures require external acceptance. No Meta upload/submission/release approval established.

## Documentation and delivery
README and this outcome updated; confirmed product decisions remain in docs/DECISIONS.md under parent's ownership. Parent receives file/check/fixture/limits report here and handles PM reporting. No other-chat messages sent by this implementation chat.

### Final suite outcome — 11 November 2026
Final npm test -- --reporter=default: **475 passed / 12 failed, 61 files (55 passed / 6 failed)**, 32.99s. Evidence: ignored .devserver-interstitial-full-suite-final.log. No ad acceptance test failed. Failures retained without assertion weakening: three known game-sound WAV/M4A/missing-WAV cases; two branding tests that assume plugins[0] owns transformIndexHtml (the previously present debug middleware occupies that position); four polar-art tests (three missing boardImpact.pose fixture cases, one headless CanvasTextMetrics failure); one text-resolution headless CanvasTextMetrics failure in the pre-existing end-game results code; one Classic presentation test expecting superseded terminal copy/layout; and the previously documented 5s deterministic Classic simulation timeout. The broader suite is **not green**. No unrelated fixes or speculative baseline-clean claim made. An earlier pre-final run had the same twelve failures with 473 passes; the final run includes the last two added ad acceptance cases. Both builds/typecheck are green on final product source; only synthetic fixture/documentation changed afterward. Parent visual/hosted acceptance remains pending.

### Parent review and delivery — 11 November 2026

Parent reviewed final application pacing/visit persistence, Boot integration, Facebook preparation/show boundary and five-move consumption against the approved contract. One temporary IAB tab rendered the real Warm Pixi shell using the explicitly synthetic development fixture; observed L3 and the readable “5 moves: no new ice · free Hint” status below the board. This proves rendering of the affected state, not real-ad playback or human acceptance. Temporary fixture tab closed; the local Vite server runs at port 5173. Existing green worker evidence reused without duplicate tests. Current implementation status and the manager-selected visit assumption recorded in docs/DECISIONS.md. Primary PM delivery pending the parent's authorized reporting call.

Delivery completed: parent sent this outcome, validation results and hosted limitations to primary PM chat `01a1b248-f869-73d3-ae33-5485dfd85206` using the authorized thread-reporting route on 11 November 2026.

### Meta placement provisioning blocked — 13 November 2026

The user authorized Step 1 in primary PM chat `01a1b248-f869-73d3-ae33-5485dfd85206` to create Rewarded Hint, Rewarded Continue, and Interstitial for Penguin Pop Party (app `1606389420662923`). The primary PM took over dashboard actions and reported that Monetization Manager showed no property under **Briola Games** (business `2540923926415084`) and required a business admin to create or add one. The logged-in profile lacked that role.

**Reported outcome:** zero placements were created and no placement IDs were issued. The primary PM inspected Umbukuu read-only. Source and build configuration were outside the authorized step. Placement work is paused until a Briola Games business admin can create or add the property. After that, verify each placement's saved name, format, ID, and dashboard status before handing it to implementation.

### Admin provisioning request — 13 November 2026

The primary PM reports that the Briola Games admin was asked to create the **Penguin Pop Party** property for app `1606389420662923` and provision the following placements:

- **Penguin Pop Party — Rewarded Hint** (Rewarded Video)
- **Penguin Pop Party — Rewarded Continue** (Rewarded Video)
- **Penguin Pop Party — Interstitial** (Interstitial)

The property ID and the three saved placement IDs and statuses are pending. The monetization planning owner is waiting for the primary PM to relay those details or give a new explicit task. [Confirmed review scope](../DECISIONS.md#13-november-2026--first-review-monetization-scope)

### Meta purchase product provisioned — 13 November 2026

**Reported dashboard result.** The primary PM enabled Game Payments for app `1606389420662923` and confirmed one saved product. The SKU is `remove_interstitials_forever`, the title is **Remove Interstitials**, the type is **Non-consumable**, and the dashboard base price is **USD 2.99**. The description reads “Permanently removes automatic interstitial ads. Optional rewarded ads remain available.” No separate dashboard object ID was reported. The game displays Meta's catalog price for the player's locale.

In-App Test Payment Mode was enabled for the primary PM's account. Meta still requires a valid company payment account. A Briola company admin needs to handle payout setup. Hosted checkout, restore and refund handling still need verification. Ad placement provisioning remains paused. [Authorized scope and price](../DECISIONS.md#13-november-2026--first-review-monetization-scope)

The game-side purchase and local verifier are implemented. All 94 affected tests and typecheck passed. See the [IAP implementation handoff](2026-11-13-remove-interstitials-iap.md) for configuration, the exact changes, and the hosted tests required before enabling checkout.

### Verified Meta placement wiring — 13 November 2026

The primary PM verified **Penguin Pop Party**, property `1666004338224740`, for app `1606389420662923`. Its **Penguin Pop Party — Gameplay** ad space `1607338863901312` contains three placements. Meta lists each as **Ready to publish**:

- Rewarded Hint, Rewarded Video, `<placement-id>`
- Rewarded Continue, Rewarded Video, `<placement-id>`
- Interstitial, ordinary Interstitial, `<placement-id>`

`.env.facebook` supplies the three IDs to Facebook-mode builds. `src/main.ts`, `src/platform/FullscreenAds.ts`, `src/platform/FacebookPlatform.ts`, `src/application/FullscreenAds.ts`, and `src/application/Boot.ts` route Hint and Continue to independent rewarded inventory while retaining the shared full-screen guard and exposure clock. Continue loads on demand. Missing Continue configuration returns unavailable. Verified IAP ownership and unresolved ownership suppress automatic interstitials while both rewarded paths remain available.

The primary PM authorized an ordinary interstitial without a gameplay reward. Meta documents rewarded interstitial as a distinct format with a completion requirement. The inspected Instant Games SDK 8.0 ordinary `showAsync()` confirms the host display/return operation. Boot now resumes the same run or starts the next run without granting the earlier five moves of help. First-visit protection, L3+ opportunities, and the same 180-second gap still apply. The old re-entry fixture remains available for synthetic tests. [Meta ad formats](https://en-gb.facebook.com/audiencenetwork/monetize/ad-formats) · [Meta rewarded interstitial announcement](https://www.facebook.com/audiencenetwork/resources/blog/announcing-rewarded-interstitial-ads) · [SDK evidence](../research/2026-11-10-facebook-sdk-ad-contract.md)

All 145 affected tests in eight suites and typecheck passed. Vite environment loading resolved three distinct placement IDs in Facebook mode and none in standalone mode. Updated `tests/ad-recovery.test.ts`, `tests/interstitials.test.ts`, and `tests/remove-interstitials.test.ts`. Source is uncommitted. Hosted playback, no-fill/cancellation behavior, and review readiness still need hosted verification. No build, deployment, property review submission, or dashboard change was performed by the ads manager.

### Combined monetization review and commit — 13 November 2026

The user authorized a local commit covering the three placements and the [Meta SDK purchase refactor](2026-11-13-remove-interstitials-iap.md#meta-client-sdk-only--13-november-2026). Review checked the exact Facebook configuration, independent rewarded caches, shared full-screen lock, and the absence of a gameplay grant from ordinary interstitials. A late SDK success could previously grant a reward after the recovery deadline if it arrived before the player tapped Return to Game. The deadline now ends reward eligibility. The SDK lock continues to prevent overlapping ads until the original show settles.

After the fix, all 145 affected tests in eight suites, typecheck, exact Facebook-only placement mapping, and the staged diff check passed. The local commit is titled `feat(facebook): wire ads and Meta purchase restore`. Hosted ad delivery and purchase restore remain unverified.
