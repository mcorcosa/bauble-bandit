# Companion move relevance - 10 November 2026

Authority: PM/Animation Director relays direct user complaint that companion texts now change too rarely, especially numeric combo copy stuck for several later turns. Focused implementation in WarmMorningHud companion state and tests; no additional agents/chats or commits.

## Current policy and implementation

- Ordinary/strong matches remain silent. Idle rotation stays 20 seconds.
- Existing 5-6.6 second combo/ice-break hold applies only while that accepted move remains relevant. New authoritative director.acceptedMoves identity retires previous move-local copy and suppression, zeroes combo/reaction emphasis and hides its glints. Rejected/no-match/full-wrap attempts retain identity and reply.
- Expiry retires move-local copy once to the saved neutral fallback, even with no later move. The fallback starts as the greeting and updates only when a genuine idle line rotates; no fresh chatter selection or idle-clock reset on retirement. Celebrations, transactions, terminal and critical notices cannot become fallback.
- Minimal additional session WeakMap fields: acceptedMoves, neutral, moveReply. Non-move react calls clear the move category. Accepted-move synchronization precedes clear, advance and update; constructor's normal update handles rebuild before paint. Pause/rebuild keeps identity, clocks and current copy; paused acceptance/rebuild cannot resurrect old cheer.
- Cached style key and guarded single text owner remain. Animated exact blue pre-hint prompt, approved button art/motion, transaction/celebration/terminal/blocked/new-lock priorities and their holds are preserved. No session/domain/gameplay/RNG/audio/timer changes.

## Evidence

`npm test -- --run tests/companion-move-relevance.test.ts tests/warm-morning.test.ts tests/pre-hint-companion.test.ts tests/warm-companion-copy.test.ts`: 4 files, 30/30 passed after final source/test edits.

`npm run typecheck`: passed.

New integration regressions use actual PlaySession gestures and replay, with seed 1 fixed moves found by a small bounded development lookup (temporary probe removed): row0 +1 gives magnitudes 2,2,3,4,5; then row0 +3 is ordinary, or row0 +4 gives two simultaneous groups. Coverage includes reset before an ordinary move's first clear, five-to-two fresh combo, same-move escalation, callback synchronization without polling, no-match (bounded 30-row-shift lookup) and full-wrap retention, pause/rebuild before and after acceptance, expiry and no resurrection after expiry/rebuild, saved idle fallback without consuming chatter, ice-break retirement, critical guidance and transaction priority. Existing stale-copy expiry expectations now assert neutral restoration. Pre-hint/copy and existing level/reduced/critical HUD checks remain green.

No full suite, build, installation, browser/device matrix, server restart or rendered proof. Existing Vite extensionless branding import warning remains. Shared unrelated edits (including level badge work) preserved. Human pacing/readability acceptance remains pending.
