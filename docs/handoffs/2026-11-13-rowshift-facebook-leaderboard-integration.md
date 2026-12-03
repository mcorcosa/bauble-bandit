# Rowshift — Facebook contextual leaderboard integration
Date: 2026-11-13
Agent/chat: current implementation chat
Project source root: `legacy Rowshift checkout`
Status: completed

## Outcome and changed files

Facebook builds now use the exact contextual leaderboard name `Penguin Pop Party High Scores`. Standalone/GitHub builds pass no Facebook leaderboard name and continue using their separate local personal-record source. Existing Facebook adapter reads, integer higher-score submission contract, Pixi leaderboard presentation, and fallback behavior were preserved.

Changed files:

- `src/platform/LeaderboardConfig.ts` — Facebook-only board-name configuration.
- `src/application/Boot.ts` — supplies the configured name to the existing adapter/UI in Facebook mode only.
- `tests/leaderboards.test.ts` — exact-name and standalone-separation regression.

## Decisions and assumptions

This implements the user-authorized minimal Facebook leaderboard scope and follows the existing leaderboard/pause-menu contract recorded in `docs/DECISIONS.md` and `docs/handoffs/2026-11-11-pause-leaderboard.md`. No scoring, UI architecture, ads/IAP, dashboard provisioning, review, publish, or deploy work was added.

## Verification

- `npm test -- --run tests/leaderboards.test.ts tests/platform.test.ts tests/personal-records.test.ts tests/pause-leaderboard.test.ts` — 41/41 passed.
- `npm run typecheck` — passed.
- Coverage includes Facebook personal/friends adapter reads, integer submission validation, SDK failure propagation, Pixi personal/friends empty/unavailable/error fallbacks, and local-record separation.
- No build, hosted Facebook run, or physical-device test was performed.

## Risks, questions and next action

The remaining risk is hosted SDK/dashboard behavior, including the contextual board being provisioned with higher-is-better integer ordering and two distinct test players seeing personal/friends data. The board was provisioned separately in [the dashboard handoff](../../../docs/handoffs/2026-11-13-rowshift-facebook-leaderboard-provisioning.md). Remaining validation is a hosted two-tester Facebook test.

## Documentation and delivery

This handoff is the sole new outcome document for this work unit. Primary manager destination: `01a1b248-f869-73d3-ae33-5485dfd85206`; the outcome was sent there successfully.
