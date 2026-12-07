# Bauble Bandit Levels 16–50 difficulty runbook

## Historical implementation and verification

This runbook records the **7 December 2026** implementation of the [campaign plan](campaign-100-plan.md) for Levels 16–50. The [campaign policy](../../src/domain/campaignDifficulty.ts) and [tuning](../../src/domain/campaignTuning.ts) select the rules and budgets. The [fixed openings](../../src/domain/campaignOpenings.ts) and [winning replays](../../tests/domain/campaign-winning-replays.json) are source files. The revised sequence introduces cyan at Level 16, ice at 21, points at 24, pink at 31, stars at 35, and gray at 41. Saved attempts keep their original rules, including Retry and refill. Starting a new level uses its current revision. The public campaign now runs through Level 100. [Verification through Level 100](verification.md#7-december-2026-verification-through-level-100)

All 35 revised authoring replays passed in the gameplay resolver within the original plan budgets. After the final Level 47 opening change, the PM confirmed that typecheck and all 130 focused tests passed. The Gameplay Manager independently verified continuous progression and saves through Levels 1–50, the five guided teaching clears, and legacy Retry and refill.

The implementer passed the production build and 320 px browser verification. The Gameplay Manager’s Edge check passed for a blocked swipe, Level 49’s three-goal HUD at 320 px, and Level 50 completion and reload. The separate manual playtest exports recorded one win and one loss from two scripted attempts played in Edge. The Art Director reviewed the captures and requested the accepted Level 35 cue, “Match the bauble with the star badge.” Human difficulty and physical-device checks remain open.

## Run the local simulation

Run from the repository root.

```powershell
npm run campaign:difficulty -- --range 16-50 --attempts 24 --seed 240531
```

The [runner](../../scripts/campaign-difficulty.mjs) plays 24 trials for each policy on each revised level, for 1,680 trials total. `uniform-valid` chooses uniformly from legal shifts. `visible-goal-greedy` ranks shifts by visible immediate matches, unmet objectives, and thaws, with seeded noise. The policies choose their own moves without refill or future-move lookahead. The authored winning replays are verified separately.

The command prints the run directory and writes two files under the ignored `scratch/campaign-difficulty/<run-id>/` directory.

- `summary.json` records the seed, policies, and level definitions used. Each level and policy row reports the definition and tuning revisions, attempts, wins, win ratio, average and range of moves left on wins, and losses by reason. Win ratio is wins divided by terminal attempts. Moves-left statistics are `null` when there are zero wins.
- `attempts.jsonl` records one terminal trial per line with its policy, decision seed, level and revisions, outcome and loss reason, budget, moves spent and left, score, and objective progress.

## Historical Level 47 tuning results

The before and after runs for the 50-level build used seed `240531`. The PM recalculated all 70 denominators and moves-left summaries from the 1,680 raw attempts in the final run.

At that stage, the Level 47 opening change preserved its targets of 20 gray baubles, 17 pink baubles, and 7,000 points within 18 moves. Goal-seeking wins increased from 2 of 24 to 19 of 24, with an average of 3.89 moves left on final wins. Uniform-policy wins increased from 0 of 24 to 5 of 24. The same run recorded 4 of 24 goal-seeking wins for Level 44 and 6 of 24 for Level 46.

Use these heuristic win ratios as tuning signals. Human win rates require player attempts.

## Record and export a manual playtest

1. Run `npm run dev` from the repository root and open [Bauble Bandit with playtest capture](http://127.0.0.1:5173/?campaignPlaytest=1). Use the printed port if Vite selects a different one.
2. Play through ordinary campaign progression using the existing browser profile and campaign save for that origin. Capture records terminal attempts, wins and losses. It retains up to 200 terminal attempts in the browser's local storage per origin across reloads. The capture has no remote analytics.
3. In the browser's developer console, run both export operations.

```javascript
window.campaignPlaytest.downloadAttempts()
window.campaignPlaytest.downloadSummary()
```

The first operation downloads raw attempt rows as JSONL. The second downloads a JSON summary tagged `human` with attempts, wins, win ratio, and moves left on wins by level and revision. Keep both exports with the human playtest records, separate from the simulation files. [Browser capture source](../../scripts/campaign-playtest.ts)
