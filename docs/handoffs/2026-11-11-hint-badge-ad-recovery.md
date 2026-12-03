# Penguin Pop Party — Hint disclosure and stalled-ad recovery
Date: 2026-11-11 (Europe/Bucharest)
Agent/chat: implementation chat 01a1c821-0e4f-71a2-bbf0-a4c6a12ff6bd; manager 01a1bfd9-8949-7e31-a0d5-b2fbdaf9b199
Project source root: legacy Rowshift checkout
Status: completed locally; manager and hosted acceptance pending

## Outcome and changed files

- `src/presentation/WarmMorningHud.ts`: small code-native bottom-right badge with literal AD and a play triangle. Visible at L3+ outside the earned free-hint window. Existing caption, 46px hit area, motion and companion remain.
- `src/platform/FacebookPlatform.ts`: rewarded get/load preparation now has the same five-second total deadline, generation fence and thirty-second retry backoff as ordinary interstitial preparation. Late get results are not loaded; late load results cannot populate ready inventory or trigger a show. The original SDK show lock is unchanged: only original show settlement releases it, including after application recovery.
- `src/application/FullscreenAds.ts`: after an attempted show remains pending for 45 seconds, expose explicit recovery while keeping application input/audio held. Both late success and rejection remain fenced behind foreground player return. Explicit return resolves the abandoned request as failed, grants nothing and permits gameplay; a new ad is still refused by the quarantined adapter until the original SDK show settles. Its eventual settlement resets the exposure gap without updating UI or awarding anything. Manual interruption/teardown fences grants and clears application waits/timers.
- `src/application/Boot.ts`: optional recovery presentation callback wired into the existing shared Hint/Continue/interstitial coordinator.
- `src/presentation/PixiShell.ts`: Pixi recovery overlay above the existing scene, theme-readable copy, explicit Return to game, hidden-return guard and blocked gesture audio unlock while suspended. No run replacement, HTML, popup, image or sound asset added.
- `tests/ad-recovery.test.ts` (new), `tests/hint-delivery.test.ts`, `tests/warm-morning.test.ts`: focused preparation/watchdog/quarantine/foreground/cooldown/Hint/Continue/run-preservation/earned-help/Pixi-control/badge regressions.

Initial diff inspected. Existing dirty Boot pause-leaderboard interface/callback, PixiShell leaderboard work, PlaySession runId, domain, decision register and their tests were preserved. No domain/gameplay/art/audio/records implementation edited. No commit or push.

## Decisions and assumptions

Authority: user's two approved changes relayed by manager in this chat's delegation; current DECISIONS and the compliance/interstitial outcomes were read. No shared decision register edited. Five-second preparation and thirty-second backoff reuse the existing ordinary-ad contract. The 45-second show watchdog is an implementation choice that offers recovery, never proof that Facebook closed a surface or a viewing-completion signal. Explicit player return abandons that uncertain request; its late result cannot create a benefit. Already earned in-memory help and Continue entitlement handling remain in place; no reload or save-system change is introduced.

## Verification

Executed in local Windows workspace:

- `npm test -- --run tests/ad-recovery.test.ts tests/warm-morning.test.ts tests/interstitials.test.ts tests/rewarded-hint.test.ts tests/hint-delivery.test.ts tests/boot.test.ts tests/end-game-results.test.ts`: **136/136 pass** before the final two focused additions.
- Final affected rerun after the recovery-control/earned-help tests and theme contrast adjustment: `npm test -- --run tests/ad-recovery.test.ts tests/hint-delivery.test.ts`: **15/15 pass**. Other five files' unchanged results above reused.
- `npm run typecheck`: passed after final source/tests.
- `git diff --check`: passed again after final source/tests and handoff creation (line-ending notices only).

Fake timers/CPU Pixi fixtures establish local behavior only. Tests cover stalled rewarded get and load, bounded retries and discarded late preparation, both formats' unresolved shows, hidden return blocking, late resolution and rejection before explicit return, quarantine until original settlement, late exposure-gap reset, interruption, same-run Hint/Continue recovery, retained five-move help, visible AD/play geometry and free-Hint hiding, recovery overlay and audio-unlock gating. Existing interstitial preparation/lifecycle and end-game tests remain green. Existing Vite extensionless-import and Node localstorage warnings remain.

No full suite, build, browser screenshot, SDK download/current-policy research, Meta-hosted ad, physical device, upload, deployment, commit or push performed. No claim of raster appearance or hosted callback-order acceptance.

## Risks, questions and next action

SDK promises cannot be cancelled. If a show never settles, recovery permits the same game to continue after explicit return but further ads remain unavailable for that adapter lifetime. The player must use Return only after the host surface has actually closed; the watchdog does not detect closure. Late SDK settlement conservatively restarts the exposure clock. Actual host input access, SDK pause/background ordering and human readability/feel require manager/user hosted acceptance. Existing in-memory-only reward durability limits across reload are unchanged; this recovery does not require reload.

Next: manager review this scoped diff and reuse the green evidence; then human/hosted acceptance of real placement behavior and failure recovery when authorized. No new question-register entries.

## Documentation and delivery

Only this implementation handoff added; current decisions untouched. Manager receives this report through the delegated chat's final result. Per the task instruction, no other-chat messages sent. Primary PM delivery to 01a1b248-f869-73d3-ae33-5485dfd85206 remains pending the manager's authorized delivery; not claimed here.

### Correctness refinement — 11 November 2026

Manager clarification supersedes the earlier blanket failure-on-watchdog description: the watchdog remains **45 seconds**, and does not establish SDK failure. If the SDK confirms success after the watchdog but **before** the player's explicit foreground Return, the coordinator retains that outcome while input/audio remain held, then delivers it on Return. A rejection still grants nothing. If Return occurs while the SDK is unresolved, the request is abandoned with no new benefit, and subsequent SDK success is fenced permanently. Manual interruption/teardown also abandons the request. Adapter quarantine and late-settlement exposure reset remain unchanged. Recovery copy now says “If the ad has closed, return to your game.” It makes no false denial of a confirmed reward.

Verification after this refinement: five affected files (`ad-recovery`, `hint-delivery`, `interstitials`, `rewarded-hint`, `end-game-results`) **97/97 passed**; typecheck passed. The final hidden-confirmation assertion rerun and diff check are recorded below. Earlier unchanged Warm/Boot evidence reused. No build/full suite/hosted check or chat delivery added.

Final rerun: `npm test -- --run tests/ad-recovery.test.ts` **11/11 passed**, including hidden late confirmation/rejection held until foreground Return. Final `npm run typecheck` and `git diff --check` passed (existing line-ending notices only).

### Manager acceptance — 11 November 2026

Manager `01a1bfd9-8949-7e31-a0d5-b2fbdaf9b199` reviewed the adapter preparation fence/quarantine, application late-result and exposure handling, Boot wiring, Pixi recovery/audio guard and AD badge visibility/geometry tests. Requested late-rejection, post-abandonment cooldown and pre-return verified-reward corrections from the sole implementer, then inspected their final code/tests. Reused the implementer's green checks; manager scoped diff check passes with line-ending notices. Current authority/behavior recorded in DECISIONS. Manager performed no source/test edits. Scoped implementation accepted locally; visual and hosted Meta acceptance remain pending. Primary PM reporting status follows separately.

Delivery completed: after read-only verification of recipient identity and the original human reporting instruction in primary PM chat `01a1b248-f869-73d3-ae33-5485dfd85206`, the manager successfully sent this scoped outcome, checks, limits and handoff path there. No other recipient was messaged. The earlier audit-send rejection remains historical; this verified delivery is a separate successful call.
