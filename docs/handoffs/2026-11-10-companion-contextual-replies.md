# Contextual companion replies - 10 November 2026

Authority: PM/Animation Director relays direct user correction, "i only get lets play text from penguin apart from combo now". Focused follow-up in WarmMorningHud and affected companion tests. No additional chats/agents, gameplay/session edits or commits.

## Current policy

First actual clear per authoritative accepted-move identity can display one existing WARM_COPY.match or .strong reply (existing scoreDelta >= 800 threshold), unless a higher priority suppresses it. A first-clear flag is consumed even when suppressed; no deferred routine response on later waves. Duplicate events/cascades do not consume more routine pool lines. Routine praise is a move-local category alongside combo and ice-break; it can upgrade to same-move combo, increasing combo count or ice-break. Ice-break can replace combo and retains its reading priority over later combo waves.

The first actually displayed move-local response selects one existing idle-pool line as the saved neutral fallback, without displaying an extra interjection. A per-move neutralChosen flag prevents additional fallback draws during escalation, expiry, retirement or rebuild. Greeting remains at fresh startup; real progress now graduates the fallback to varied neutral support. Actual 20s idle rotation still updates it normally. No new pools, timers, deferred messages or gameplay RNG.

Existing 5s routine/ice-break and 5-6.6s combo holds remain while relevant. New accepted moves retire previous move-local copy/emphasis; expiry retires it once to the saved neutral. Rejected gestures do not reset identity. Critical, hint/ad, achievement and terminal messages never enter the neutral fallback. Current blue animated pre-hint prompt, button art/motion, reduced motion, guarded text owner/cached styles and higher priorities remain.

Session WeakMap now adds firstClear/neutralChosen flags and uses a minimal moveReply category. Identity synchronization still precedes clear/update/advance and constructor update, preserving pause/rebuild and smaller-later-combo behavior. Unrelated shared edits including level badge work were preserved.

## Verification

`npm test -- --run tests/companion-move-relevance.test.ts tests/warm-morning.test.ts tests/pre-hint-companion.test.ts tests/warm-companion-copy.test.ts`: 4 files, 36/36 passed after final changes.

`npm run typecheck`: passed.

Real PlaySession gestures/replay cover three successive ordinary moves with varied pool replies, combo-to-ordinary response, smaller later combo, increasing cascade counts, routine-first-wave upgrades, rejected/full-wrap retention, one neutral draw per move, expiry and pause/rebuild without stale praise revival. New ordinary/cascade fixtures use only one board's bounded legal-move lookup, no multi-turn search. The 799/800 strong threshold is tested with labeled observer-input fixtures; seed 1's current board had no qualifying natural strong first clear, so no natural strong replay is claimed. Additional checks cover duplicate events after hold expiry, hint-suppressed first clear with zero routine/fallback draws and no deferred reply, ice-break upgrade/priority, saved-neutral cadence, existing critical/hint/achievement/terminal priorities and animated/reduced pre-hint behavior. Prototype copy spies have narrowly scoped afterEach restoration; broad restoreAllMocks would incorrectly remove the existing Pixi canvas-adapter fixture.

Existing explicit ordinary-silence and greeting-after-progress expectations were updated to contextual praise and genuine neutral restoration. Startup greeting remains tested.

No full suite, build, installation, browser/device matrix, server restart or rendered proof. Existing Vite extensionless branding import warning remains. Human pacing/readability/phone acceptance is pending.
