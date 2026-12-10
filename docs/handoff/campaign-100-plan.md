# Bauble Bandit campaign plan through Level 100

Levels 1–15 record the existing campaign. Levels 16–50 document the first revision phase, and Levels 51–100 document the expansion implemented in the local campaign. The tables record the design values for palettes, frozen pieces, objectives, and budgets. Replay and simulation calibration raised eleven score thresholds in Levels 51–100. The implemented thresholds are in entries 1–100 of the [winning replay fixture](../../tests/domain/campaign-winning-replays.json).

Each palette applies to the starting board and its refills. The first level to introduce each color beyond the original six uses that color as its collection objective. Each frozen bauble is listed by color and placement pattern. A star objective lists how many marked baubles start on the board. A player must meet every listed objective before the move budget runs out. Color and score objectives are mutually exclusive. Stars can be used alone or paired with either color or score objectives.

- **Original 6** · Red, orange, yellow, green, blue, purple.
- **7 with cyan** · Red, orange, yellow, green, blue, purple, cyan.
- **8 with pink** · Red, orange, yellow, green, blue, purple, cyan, pink.
- **All 9** · Red, orange, yellow, green, blue, purple, cyan, pink, gray.
- **8 without orange** · Red, yellow, green, blue, purple, cyan, pink, gray.
- **8 without blue** · Red, orange, yellow, green, purple, cyan, pink, gray.

Frozen baubles block their current row and column. Matching a frozen bauble clears it. Stars are collected by matching marked pieces, including in cascades. Use a distinct star marker from the yellow bauble’s painted pattern. Points are earned within the attempt at the current scoring scale, where a match of three starts at 300 points before bonuses.

## Levels 1–15 · Existing campaign

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 1 | Original 6 | 0 | Red ×3 | 4 |
| 2 | Original 6 | 0 | Blue ×6 | 7 |
| 3 | Original 6 | 0 | Yellow ×6 + Green ×6 | 9 |
| 4 | Original 6 | 0 | Green ×9 + Purple ×6 | 11 |
| 5 | Original 6 | 0 | Red ×9 + Blue ×9 + Purple ×6 | 14 |
| 6 | Original 6 | 0 | Orange ×13 + Red ×18 | 12 |
| 7 | Original 6 | 0 | Orange ×13 + Red ×14 + Purple ×12 | 12 |
| 8 | Original 6 | 0 | Blue ×14 + Red ×16 + Orange ×10 | 13 |
| 9 | Original 6 | 0 | Orange ×16 + Green ×19 | 15 |
| 10 | Original 6 | 0 | Blue ×11 + Purple ×15 + Red ×11 | 13 |
| 11 | Original 6 | 0 | Yellow ×12 + Blue ×17 + Red ×9 | 12 |
| 12 | Original 6 | 0 | Red ×14 + Purple ×15 | 12 |
| 13 | Original 6 | 0 | Green ×14 + Yellow ×16 + Orange ×10 | 12 |
| 14 | Original 6 | 0 | Yellow ×15 + Purple ×18 + Green ×13 | 12 |
| 15 | Original 6 | 0 | Red ×18 + Purple ×23 | 14 |

- **Level 1** · Existing guided first row swipe.
- **Level 2** · Existing guided first column swipe.
- **Level 5** · Wardrobe and menu unlock.

## Levels 16–30 · Cyan, ice and points

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 16 | 7 with cyan | 0 | Cyan ×12 | 13 |
| 17 | 7 with cyan | 0 | Cyan ×13 | 13 |
| 18 | 7 with cyan | 0 | Cyan ×14 + Green ×12 | 14 |
| 19 | 7 with cyan | 0 | Blue ×16 + Red ×14 | 14 |
| 20 | 7 with cyan | 0 | Cyan ×16 + Yellow ×14 + Orange ×12 | 16 |
| 21 | 7 with cyan | 1 · Yellow (edge) | Yellow ×12 | 14 |
| 22 | 7 with cyan | 1 · Red (edge) | Red ×15 + Green ×12 | 15 |
| 23 | 7 with cyan | 0 | Cyan ×17 + Blue ×14 | 14 |
| 24 | 7 with cyan | 0 | 10,500 points | 13 |
| 25 | 7 with cyan | 1 · Blue (edge) | Blue ×18 + Orange ×14 | 15 |
| 26 | 7 with cyan | 0 | Green ×16 + Cyan ×14 | 16 |
| 27 | 7 with cyan | 1 · Purple (interior) | Purple ×16 + Red ×15 | 16 |
| 28 | 7 with cyan | 0 | 13,000 points | 15 |
| 29 | 7 with cyan | 1 · Cyan (edge) | Cyan ×17 + Blue ×15 + Yellow ×12 | 17 |
| 30 | 7 with cyan | 1 · Green (interior) | Green ×19 + Purple ×15 | 17 |

- **Level 16** · Cue a cyan-dot match on the first swipe to begin collecting cyan.
- **Level 20** · First three-color board with cyan.
- **Level 21** · Cue a swipe on an open line that clears the frozen yellow.
- **Level 22** · First unguided ice clear.
- **Level 24** · First points goal. Match size and cascades contribute.

## Levels 31–41 · Pink, stars and gray

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 31 | 8 with pink | 0 | Pink ×12 | 14 |
| 32 | 8 with pink | 0 | Pink ×15 | 15 |
| 33 | 8 with pink | 0 | Pink ×16 + Red ×14 | 16 |
| 34 | 8 with pink | 1 · Orange (edge) | Orange ×18 + Pink ×14 | 16 |
| 35 | 8 with pink | 0 | Collect 1 star (1 marked at start) | 13 |
| 36 | 8 with pink | 0 | Collect 1 star (1 marked at start) + Cyan ×15 | 15 |
| 37 | 8 with pink | 1 · Purple (edge) | Pink ×18 + Purple ×13 | 17 |
| 38 | 8 with pink | 0 | Collect 2 stars (2 marked at start) | 15 |
| 39 | 8 with pink | 1 · Yellow (interior) | Yellow ×17 + Collect 1 star (1 marked at start) | 17 |
| 40 | 8 with pink | 1 · Green (edge) | Pink ×19 + Blue ×17 + Collect 2 stars (2 marked at start) | 18 |
| 41 | All 9 | 0 | Gray ×9 | 15 |

- **Level 31** · Cue a pink-scallop match on an open board to begin collecting pink.
- **Level 35** · First star goal. Cue a match of its marked bauble.
- **Level 36** · First star and color mix.
- **Level 38** · First two-star target.
- **Level 41** · Cue a gray-diamond match on an open board to begin collecting gray.

## Levels 42–50 · Nine colors and paired ice

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 42 | All 9 | 0 | Gray ×15 | 15 |
| 43 | All 9 | 1 · Gray (edge) | Gray ×16 + Orange ×14 | 16 |
| 44 | All 9 | 0 | Cyan ×18 + Pink ×16 + Gray ×14 | 18 |
| 45 | All 9 | 1 · Blue (interior) | Collect 2 stars (2 marked at start) + 10,500 points | 18 |
| 46 | All 9 | 2 · Red, Blue (one row) | Red ×18 + Blue ×16 | 18 |
| 47 | All 9 | 0 | Gray ×20 + Pink ×17 | 18 |
| 48 | All 9 | 2 · Green, Purple (one column) | Green ×19 + Purple ×17 + Collect 1 star (1 marked at start) | 19 |
| 49 | All 9 | 1 · Cyan (edge) | Collect 2 stars (3 marked at start) + 12,500 points | 19 |
| 50 | All 9 | 2 · Yellow, Gray (distinct rows and columns) | Gray ×21 + Yellow ×19 + Collect 2 stars (2 marked at start) | 20 |

- **Level 45** · First star and points mix. Stars start outside ice.
- **Level 46** · First pair of freezes. Clear one from an open column.
- **Level 49** · First choice of which stars to collect.
- **Level 50** · Two freezes on different rows and columns. The opening offers a visible first thaw.

## Levels 51–60 · Mixed objectives

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 51 | 8 without orange | 0 | Cyan ×20 + Pink ×18 | 17 |
| 52 | All 9 | 2 · Red, Purple (one row) | Purple ×21 + Red ×17 | 19 |
| 53 | 8 without blue | 1 · Gray (edge) | Gray ×20 | 18 |
| 54 | All 9 | 0 | Collect 2 stars (3 marked at start) + Pink ×19 | 18 |
| 55 | 8 without orange | 2 · Yellow, Green (distinct rows and columns) | Yellow ×22 + Green ×20 | 19 |
| 56 | All 9 | 1 · Cyan (interior) | Collect 2 stars (2 marked at start) + 7,600 points | 19 |
| 57 | 8 without blue | 0 | Gray ×22 + Pink ×20 + Yellow ×16 | 19 |
| 58 | All 9 | 2 · Blue, Purple (one column) | Purple ×23 + Collect 2 stars (3 marked at start) | 20 |
| 59 | 8 without orange | 0 | 7,800 points | 19 |
| 60 | All 9 | 2 · Red, Gray (distinct rows and columns) | Red ×22 + Gray ×18 + Collect 2 stars (3 marked at start) | 21 |

- **Level 51** · Open breather after Level 50.

## Levels 61–70 · Three-star routes

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 61 | All 9 | 0 | Collect 3 stars (3 marked at start) | 18 |
| 62 | 8 without orange | 2 · Cyan, Green (one row) | Cyan ×22 + Green ×20 | 20 |
| 63 | All 9 | 2 · Pink, Yellow (distinct rows and columns) | Pink ×22 + Yellow ×18 | 20 |
| 64 | 8 without blue | 1 · Purple (edge) | Purple ×20 + Collect 2 stars (3 marked at start) | 19 |
| 65 | All 9 | 2 · Gray, Red (one column) | Gray ×23 + Collect 3 stars (3 marked at start) | 21 |
| 66 | 8 without orange | 0 | 8,200 points | 20 |
| 67 | All 9 | 2 · Orange, Pink (distinct rows and columns) | Orange ×22 + Pink ×21 + Collect 2 stars (3 marked at start) | 21 |
| 68 | 8 without blue | 1 · Green (interior) | Collect 3 stars (3 marked at start) + 8,600 points | 21 |
| 69 | All 9 | 0 | Red ×24 + Blue ×22 + Yellow ×19 | 21 |
| 70 | All 9 | 2 · Gray, Purple (distinct rows and columns) | Collect 3 stars (3 marked at start) + 8,800 points | 22 |

- **Level 61** · First three-star target on an open board.

## Levels 71–80 · Ice placement and routing

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 71 | 8 without orange | 2 · Blue, Cyan (one row) | Blue ×22 + Cyan ×20 | 19 |
| 72 | All 9 | 2 · Yellow, Purple (distinct rows and columns) | Purple ×24 + Yellow ×20 | 21 |
| 73 | 8 without blue | 0 | Collect 3 stars (3 marked at start) + Pink ×23 | 20 |
| 74 | All 9 | 2 · Red, Green (one column) | Red ×24 + Collect 2 stars (3 marked at start) | 21 |
| 75 | All 9 | 2 · Cyan, Gray (distinct rows and columns) | Cyan ×22 + Gray ×21 + Collect 3 stars (3 marked at start) | 22 |
| 76 | 8 without orange | 1 · Blue (edge) | 9,200 points | 20 |
| 77 | All 9 | 2 · Pink, Orange (one row) | Pink ×25 + Orange ×21 + Green ×18 | 21 |
| 78 | 8 without blue | 2 · Purple, Yellow (distinct rows and columns) | Collect 3 stars (3 marked at start) + Yellow ×24 | 22 |
| 79 | All 9 | 0 | 9,400 points | 21 |
| 80 | All 9 | 2 · Green, Blue (distinct rows and columns) | Collect 3 stars (3 marked at start) + 9,600 points | 22 |

## Levels 81–90 · Three freezes

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 81 | All 9 | 3 · Red, Yellow, Blue (one row) | Collect 2 stars (2 marked at start) + Yellow ×18 | 22 |
| 82 | 8 without orange | 1 · Gray (interior) | Gray ×25 + Cyan ×22 | 21 |
| 83 | All 9 | 3 · Orange, Pink, Purple (two rows and two columns) | Pink ×24 + Purple ×20 + Collect 2 stars (3 marked at start) | 22 |
| 84 | 8 without blue | 0 | Collect 3 stars (3 marked at start) + 9,700 points | 21 |
| 85 | All 9 | 2 · Blue, Red (distinct rows and columns) | Blue ×25 + Red ×23 | 22 |
| 86 | All 9 | 3 · Green, Cyan, Gray (three distinct rows and columns) | Gray ×24 + Green ×21 + Collect 2 stars (3 marked at start) | 23 |
| 87 | 8 without orange | 2 · Yellow, Purple (one column) | Purple ×26 + Yellow ×23 | 22 |
| 88 | All 9 | 3 · Pink, Orange, Red (two rows and two columns) | Collect 3 stars (3 marked at start) + 10,300 points | 23 |
| 89 | 8 without blue | 0 | Green ×26 + Orange ×24 + Gray ×19 | 22 |
| 90 | All 9 | 3 · Blue, Yellow, Cyan (three distinct rows and columns) | Cyan ×26 + Collect 3 stars (3 marked at start) | 24 |

- **Level 81** · First three freezes. Shared row preserves more legal lines.
- **Level 83** · Three freezes across two rows and two columns.
- **Level 86** · First three freezes on distinct rows and columns.

## Levels 91–100 · Finale

| Level | Palette | Frozen at start | Required objectives | Moves |
| ---: | --- | --- | --- | ---: |
| 91 | 8 without orange | 1 · Purple (edge) | Purple ×26 + Collect 2 stars (3 marked at start) | 21 |
| 92 | All 9 | 2 · Gray, Orange (distinct rows and columns) | Gray ×25 + Orange ×23 | 23 |
| 93 | All 9 | 3 · Blue, Red, Pink (two rows and two columns) | Red ×27 + Pink ×24 + Collect 3 stars (3 marked at start) | 24 |
| 94 | 8 without blue | 0 | Collect 3 stars (3 marked at start) | 20 |
| 95 | All 9 | 3 · Green, Yellow, Gray (three distinct rows and columns) | Collect 3 stars (3 marked at start) + 11,200 points | 24 |
| 96 | 8 without orange | 2 · Cyan, Purple (one row) | Cyan ×27 + Purple ×24 | 23 |
| 97 | All 9 | 3 · Red, Blue, Orange (two rows and two columns) | Orange ×26 + Blue ×25 + Collect 3 stars (3 marked at start) | 24 |
| 98 | 8 without blue | 0 | 11,300 points | 22 |
| 99 | All 9 | 3 · Yellow, Green, Purple (three distinct rows and columns) | Yellow ×27 + Collect 3 stars (3 marked at start) | 24 |
| 100 | All 9 | 3 · Cyan, Pink, Gray (three distinct rows and columns) | Collect 3 stars (3 marked at start) + 12,000 points | 25 |

- **Level 94** · Open star-only breather.
- **Level 98** · Open points-only breather.
- **Level 100** · Finale. Use a readable opener with at least two viable follow-up routes.

## Solvability and progression checks

Author a fixed 6×6 board, exact frozen and star positions, and a deterministic refill seed for each proposed level. Replay a recorded win for all 100 levels through the campaign resolver and assert that every required objective is met within budget. Check stable openings, legal moves, blocked swipes spending zero moves, exact Retry, and restored progress on reload. On introduction boards, prove the intended match or ice clear. When ice is part of the challenge, check that the winning route demonstrates a meaningful thaw and that other reasonable first moves do not funnel players into a dead board.

Future score targets remain draft until checked against full scoring, including combos, simultaneous clears, and cascades. Calibrate score thresholds and move budgets using moves left in actual attempts and alternate replays, especially on mixed boards. The three-in-a-row base score is a reference for the scoring scale. Aim for roughly four to six spare moves on teaching boards and three to four on the final challenge routes. Those margins are design targets. Playtest to judge whether players can discover the routes and distinguish cyan, pink, gray, stars, and ice at phone size.

Keep saved attempts attached to their original board and refill rules through the transition. Preserve rewards and Wardrobe. A previously completed Level 50 save now continues to Level 51. The [current winning replay fixture](../../tests/domain/campaign-winning-replays.json) includes the recorded wins for Levels 1–100.
