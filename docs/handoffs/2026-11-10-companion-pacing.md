# Companion pacing — 10 November 2026

User reported excessive companion replies and insufficient reading time. Implemented in WarmMorningHud only; audio and gameplay remain unchanged.

- Ordinary and strong matches no longer trigger dialogue.
- Noteworthy clear replies hold 5–6.6 seconds. Active replies reject subsequent clear chatter, except increasing counts for the same combo.
- Idle lines rotate every 20 seconds; greeting and post-reaction waits also use 20 seconds.
- Existing hint, level-up, blocked-line/new-lock and terminal priorities remain. No new dialogue queue.
- Session-owned timing survives pause and HUD reconstruction.

Verification: `npm test -- --run tests/warm-morning.test.ts tests/warm-companion-copy.test.ts` passed 20/20; `npm run typecheck` passed. Includes rapid-clear suppression, minimum reading hold, idle cadence and pause/rebuild coverage. Known pre-existing Vite extensionless-import warning remains. No full suite, build, browser or device pass. Human pacing/readability acceptance pending.

Setup: installed locked public dependencies with scripts disabled using a temporary npm configuration after the saved npm token returned E401. No user npm settings changed.
