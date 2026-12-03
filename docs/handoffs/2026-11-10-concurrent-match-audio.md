# Concurrent match audio trial — 10 November 2026

User authority: manager-relayed direct request, “Sound - on combos and multiple matches the sound is sequential. lets try to hear them altogether”. Reviewable implementation authorized now; human sonic acceptance pending.

## Scheduling finding and trial

Baseline GameSound.clear collects every score-group color (including duplicate colors) and calls play once. The old play loop calls source.start() immediately, without a timestamp; it does not await source endings. There is no sound queue. PixiShell's existing observer calls clear at PlaySession's authoritative non-anticipation clear onset, after locked-clear anticipation. ScorePlayback's100ms group-score spacing is independent. No observer or presentation clock changes were needed.

GameSound now prepares the batch and balances its gains before sampling AudioContext.currentTime once. Every admitted source in that wave receives exactly that timestamp. Mock currentTime increments on every read: three same-wave sources receive10/10/10 and a later wave11 without stopping earlier sources. Cold decode and suspended-resume cases each give two still-current batches10/10 then11/11 without source-end callbacks. Each path independently checks ordinary-clear expiry and foreground stop epoch cancellation.

Ordinary clear now forwards current() just as locked clear already did. Existing mute, gesture unlock, resume rejection/retry, stop/pause/screen-exit/destroy mechanisms remain. No gain, asset path or audio derivative changes.

## Voice budget

At most16 live/admitted voices. Capacity pressure steals oldest ordinary color pops only, protecting level-up, lock-freeze, ice-break, refusal and star-collect. If no ordinary pop is available, skip the incoming voice. More than available capacity cannot retain every group. A batch that evicts its own unstarted sources disconnects/releases them without stop(), which would be invalid before start; strict mock regression covers30-pop input. Later waves never stop all prior voices.

Collection remains capped at two layers with fixed0.65 per-voice gain and reserved peak headroom; its natural3.5s asset/tail is untouched. Remaining effects share normalized weights (break3, others1), with at least0.48 remaining when two collections play. Explicit lifecycle stops still stop collections.

## Files and verification

- src/presentation/GameSound.ts: explicit shared timestamp, batch preparation, ordinary expiry forwarding, protected capacity admission.
- tests/concurrent-match-audio.test.ts:8 focused regressions, no asset fixtures.
- docs/DECISIONS.md: appended trial record only.
- This handoff.

Final `npm test -- --run tests/concurrent-match-audio.test.ts`:8/8 pass.
Final `npm run typecheck`:pass.
Earlier affected `npm test -- --run tests/concurrent-match-audio.test.ts tests/game-sound.test.ts`:new tests passed then; existing audio27/30 pass. Three unrelated known failures: expected level-up WAV fetch versus current M4A; absent runtime level-up WAV fixture; absent runtime star-collect WAV fixture. Those assertions/assets remain untouched. Vite emits existing extensionless branding import warning. No full suite/build/commit/server restart/device matrix performed.

## Limits and audition

This is a measurable scheduling/safety change, not an established audible fix: the baseline already intended concurrency. No human old/new sonic comparison performed. Existing V3 render statistics put pops at roughly181–221ms. Clear replay lasts190/300/460ms depending on group size (locked clear minimum360ms), with other replay steps between waves; short pops can naturally end before later cascades. Shared loading/resume is awaited once per request, never audio completion; expired events are discarded. No future cascade starts early and no asset is stretched.

No ffmpeg/ffprobe command or Python imageio_ffmpeg decoder was available in the narrow check. Current M4A decoded onset silence was therefore not quantified; reference duration statistics do not establish actual encoded onset offsets. No installs, conversions or asset substitutions made. Cartoon-v1/v2 remain audition-only.

Use the already running development server and its existing URL, refresh if HMR has not applied, enable sound and make an ordinary board gesture to unlock. Try a move clearing several disconnected groups (including same-color groups), then a cascading move. Listen for simultaneous groups at each clear, with each later cascade following its own visible onset. Mute/pause should still stop audio. No server restart needed. Human listening/device approval and release readiness are not claimed. Unrelated untracked art/scratch/patch work was left intact.

## Confirmed user timing choice

10 November, direct user answer relayed by project manager: “Overlap, timed to each cascade”. The previously pending timing question is resolved. This confirms the existing trial: simultaneous batch per clear, each later cascade at its own authoritative clear onset, with earlier voices continuing naturally subject to existing bounds. Future pops are not moved to the first clear. No implementation change or test rerun was needed; prior8/8 focused regressions and passing typecheck remain the evidence. Timing choice is confirmed; audible improvement/human listening is still not established. Baseline already intended concurrency, and roughly181–221ms pops may end before the next cascade.
