# Seamless browser return — 10 November 2026

## Authority and result

Manager relays direct user requirement: ordinary browser tab switches/focus loss must return seamlessly to the same turn-based game, without opening Resume/New Game/Privacy.

LocalPlatform no longer maps visibilitychange to Platform.onPause. New application/browserLifecycle binding handles visibility and blur/focus for both targets independently of SDK interrupts. PixiShell.background cancels unfinished gestures, invalidates/stops audio using existing GameSound.stop, and stops the application ticker without pausing/rebuilding the session. Return starts the ticker; installed Pixi Ticker._requestIfNeeded resets lastTime/_lastFrame to performance.now(), preventing hidden duration replay. Manual pause stays paused. Best-effort preference flush runs once per transition into background, with failures contained. Listener disposal is exposed by the binding; main binds for the application lifetime.

FacebookPlatform and Boot SDK pause handling are unchanged, including hintPending suppression during rewarded flows and the existing manual Resume safety for other SDK-owned interruptions. Domain clocks/rules and gameplay state are unchanged. SDK callbacks cannot be classified as ordinary tab changes locally; if the hosted SDK emits onPause on tab switches, its interruption policy requires hosted observation before safely changing SDK handling.

## Evidence

- 71 tests passed across browser-lifecycle, boot, platform, rewarded-hint and hint-delivery.
- After fixing the new test's Storage type assertion, browser-lifecycle plus skin-switch: 14/14 passed. This includes actual Pixi scene identity, drag cancellation, ticker stop/start and retained manual pause. Total unique affected tests: 84.
- npm run typecheck passed.
- No full suite, builds, commits, live browser, device or hosted Facebook run.
- Existing Vite extensionless branding import warning remains.

Preserved unrelated working changes in WarmMorningHud, warm-morning tests, earlier DECISIONS companion pacing entry, audio/art and handoff files. Human acceptance should check tab switch during idle, drag and cascade, manual menu across hide/show, mobile audio reactivation, and real SDK/ad interruptions. Audio can require the next ordinary gesture on mobile, per existing unlock behavior. Backgrounding stops active cues intentionally; it does not replay them.
