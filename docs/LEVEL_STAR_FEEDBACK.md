# Level and star celebration — A-003

Status: implemented and locally reviewed, 8 November 2026. Animation Director owns presentation planning and review; one implementation owner. Authority: direct user request in Animation Director chat `01a1bb4c-4658-7150-a765-b9781143c5cf`; CHZ-027 records the confirmed direction. This specification is linked from the animation backlog rather than duplicating current authority.

## Confirmed direction

- Give the level number stronger prominence, growing in size or progressively decorated badge treatment as levels advance. Different levels have different colors.
- Place the score multiplier beneath the level, labeled `Score: 1.2x` for example, rather than beside the primary score. Preserve the exact existing factor, trimming only redundant zeroes: 1.15 stays `1.15x`.
- Collected stars travel to a more expressive progress bar. Show the actual collected/required count in the bar, for example `0/4★`; requirements come from the existing domain and are not changed to four.
- Use the existing Warm Morning companion for more emphatic/colorful level-up text.

## Director presentation direction

**Current9November shared collectible star:** user-approved mock selects the same softly rounded five-point gold face, amber edge, cream keyline and small glint for board markers, traveling stars and bar icons. No navy backing disc. `CollectibleStarArt.ts` builds one canonical design in per-view shared contexts and releases them at teardown. Existing pooled markers/flights remain, with scale differing by role; no star geometry rebuild during count fill. Legacy count font glyph becomes the same drawn icon. Reward/count/threshold/flight rules and decorative particles remain. [Local proof](../../docs/handoffs/assets/2026-11-09-shared-star.png).

**Current9November ice badge/layout:** direct user replaces the Warm number with a54px beveled ice cube. Follow-up moves cube center49/220, widens bar to280×30 at88/205 and centers combined22…368 extent at195, with12px gap. LEVEL/exact factor remain above/below; number size fits the cube including MAX10. Landing356/220; board and progression clocks unchanged. Earlier standalone Warm-number guidance is superseded. [Final local proof](../../docs/handoffs/assets/2026-11-09-centered-ice-badge.png).

Final8November label-gap refinement: approved manager-relayed follow-up raises the Warm numeral/depth/ground/factor together4 logical pixels beneath the fixed LEVEL caption. Number-to-factor spacing, sizes and other layout remain unchanged; `contentOffsetY` records this small local adjustment. No new visual proof requested; user confirmation follows.

**Latest8November vertical-spacing correction (current):** user supplies a live screenshot showing the board too low and explicitly asks to close the excessive gaps. Warm returns to390×680; board y370→280 (same360px board/60px cells). Companion center y113, bubble y61, score caption/number100/120, level baseline240/factor246, bar y205 with landing346/220. The smaller0.88× level and225×30 bar remain. This supersedes the taller portrait/vertical coordinates below. Sparse background hills follow the screen bottom; dialogs already use the active screen bounds. Bubble outline/text/glints move together. Actual Pixi [start/middle/MAX proof](../../docs/handoffs/assets/2026-11-08-rowshift-compact-layout.png) inspected; synthetic scores/progression. No gameplay/clock/input-cell changes.

**Earlier8November sizing follow-up (sizes retained; y/landing superseded by compact correction above):** user asks “level and bar should be a bit smaller”. Warm level group now renders at0.88× and the factor at15px; the bar is225×30 at132.5/283, retaining its previous center245/298. Count/star/glints shrink proportionally; the flight landing moves to346/298. These supersede the larger dimensions in the reference correction below. Score, companion, screen and board geometry are unchanged.

**8 November spacing/graphics correction (current):** direct user feedback supplies the [707px header crop](art/warm-morning-v1/header-spacing-reference.png) and rejects the compressed layout. Warm now uses a390×760 logical portrait, with the unchanged360px/60px-cell board at y370. `WarmLayout.ts` records reference proportions: companion54/157,size124; compact bubble92/75,145×57; score centered288; level centered59, baseline318, exact factor below; bar120/281,250×34. Numerals use a soft vertical color gradient/offset depth. The rounded coral/level-colored fill carries a white count and separate gold star, without the old cream pill. Empty track uses dark count; MAX remains violet/gold and denominator-free. The companion ground shadow stays removed under the earlier user correction. Warm flight rendering translates canonical origins135px downward and lands358/298; replay clocks/domain coordinates are unchanged. Other skins keep their existing screen/board geometry. This explicitly supersedes the older fixed-header/current-board-location and arrival-point guidance below for Warm only. [Current rendered proof](../../docs/handoffs/assets/2026-11-08-rowshift-header-spacing.png).

Current8November correction: the user explicitly identifies the attached **A · Growing Number** image as the intended selection, superseding the folded-banner interpretation. Use a large standalone colored numeral with increasing size, subtle offset depth and a pale oval ground shadow. Keep LEVEL above, exact `Score: …x` directly below, and a fine gold underline only at MAX. No ribbon/crown/enclosing badge remains. The adjacent count bar keeps actual data and the existing star-arrival point; Warm MAX uses a full violet bar/gold edge with no denominator. [Corrected approved reference](art/warm-morning-v1/level-number-approved.png). The replay, flight, landing, celebration, reduced-motion and lifecycle contracts remain unchanged.

Use code-native Pixi badges with a readable number, level-specific accent colors and progressively added trim/wings/stars/crown details, bounded within the existing header. Number growth remains moderate so level 10 and long scores fit. Preserve the 360px board at its current location, warm surroundings, primary score, controls and other skin identities. All skins receive coherent progression feedback; only Soft Penguins has the existing companion.

Put a wider, readable count-bearing bar beside/below the badge, and the `Score: …x` label directly beneath the level. At max level use an honest MAX treatment rather than implying another requirement.

At each replayed clear, launch one pooled gold star from each cleared starred piece's pre-clear cell. Director target: roughly 450–550ms curved flight to the bar, with a readable landing pulse, glints and eased fill response. Draw stars above the board and below modal overlays. At a threshold, fill the old bar before revealing the next badge/count. A level-up blooms the badge and has the existing companion cheer with larger, level-colored `LEVEL N!` text; new-color information can follow without obscuring the count. Give level-up celebration priority over ordinary match remarks, while preserving star flights/pulses. No extra text labels over the board, no screen shake, no additional input delay.

These colors, badge ornaments, motion timing and wording are Director implementation choices under the user's request, not user-authored tuning. No new raster character assets or gameplay features are authorized.

## Replay and lifecycle contract

The authoritative `session.state` advances to the move's final result immediately, so it must not prematurely set the animated level/count. Drive visible progression from replayed clear and director events, ordered star arrivals and the existing domain-provided before/after progression. Reconcile to exact awarded totals, including carry, several stars in one clear/cascade, legitimate multi-level changes and MAX. Never let animation change star cadence, thresholds, multiplier math, lock pressure/cooldown, RNG, terminal detection or event durations.

Pause freezes flights, fill and celebration; same-session resume preserves them despite view teardown. Skin replacement must safely retain/reconcile progression without duplicate awards. Restart/menu/teardown remove obsolete display resources and observers. Use bounded pools and shared session-clock advancement; no independent timers, gameplay RNG, per-frame text/style changes or texture painting. Reduced motion uses immediate readable star/count feedback, static size/color hierarchy and celebration text without flights/bounce/particles.

## Focused acceptance

- Real replay: correct pre-clear star origins and arrival/count/fill order, then exact final badge/factor/count; no early final-state leak or double-award under large update deltas.
- Level badge size/color/decorations visibly differ across early/middle/MAX levels; bar count and exact factor are readable without header/control/board overlap.
- Companion level celebration remains prominent through subsequent ordinary match feedback; last-level MAX and carry remain correct.
- Pause/resume, skin switching, reduced motion, observer/pool cleanup, text density and modal ordering remain correct. Existing scoring/freezing/audio/controls remain intact.
- Affected presentation/application tests and typecheck only; no full suite/build unless actual scope requires it. One representative actual-Pixi level/star/celebration proof and one affected threshold/MAX/pause proof, explicitly synthetic when applicable. User/device feel remains open.

Outcome destination: `docs/handoffs/2026-11-08-rowshift-level-star-celebration.md`. Parent reviews the sole implementation owner's reported green checks without rerunning them, updates current records and reports the outcome to the authorized primary manager.

## Implementation evidence — 8 November

[Outcome](../../docs/handoffs/2026-11-08-rowshift-level-star-celebration.md) reports the shared all-skin badge/bar, exact below-badge factor, six pooled 500–550ms star flights, landing glints, 150ms full-threshold beat, queued carry and a two-second prioritized Warm companion celebration. Session-owned visual progression follows replay boundaries and survives actual view rebuilding on pause/skin changes. MAX uses `MAX · <count>★` without a denominator.

Six affected files / 37 tests and typecheck pass; no full suite/builds. Director inspected the [flight/full-bar/level-up contact sheet](../../docs/handoffs/assets/2026-11-08-rowshift-level-star-celebration.png) and [MAX/long-score/pause sheet](../../docs/handoffs/assets/2026-11-08-rowshift-level-star-max-pause.png), reusing green checks. Synthetic starting progression is followed by a real accepted move/replay; all twelve header-bound reports stay above the board, carry/counts are correct and paused/resumed flight ages agree. These are local software-WebGL proofs, not phone/hosted acceptance. Source/Vite is ahead of dist. User/device flight readability and threshold cadence remain open.

## 9 November — Stronger collection-flight refinement

Manager-relayed user request under CHZ-027 strengthens the existing collection event: cached 15px bright gold star/halo/glint, four short trailing glints per flight, eight landing glints/expanding ring, and bounded bar paint bounce/gold outline glow. Count and arrival anchor remain fixed. Reuse all pools; derive poses only from existing flight age/350ms landing clock. Preserve replay/count/threshold, companion priority, pause/rebuild, skins and domain/RNG. Reduced motion keeps static landing glow without travel/trails/burst/bounce. Exact geometry is implementation tuning; no bitmap assets or timers. Three focused test files/18 tests and typecheck pass; user visual confirmation follows, with no browser/full/build requested. See the existing outcome append.

## 9 November — Board-wide level-up achievement

[CHZ-034/A-010](ANIMATION.md#a-010--board-wide-level-up-achievement) now extends A-003 with a1400ms settled-board `LEVEL UP!`/`MAX LEVEL!` achievement, new level, exact before→after score multiplier, optional new-color footer and forty pooled stars. It supersedes only A-003's no-additional-input-delay condition and duplicate companion level wording: the companion now supplies a supporting cheer. Replay/flight/threshold/carry clocks remain; the new beat waits for their settled result and serializes before a simultaneous game-over exit. [Outcome](../../docs/handoffs/2026-11-09-rowshift-level-up-achievement.md) records focused56tests/typecheck, with user visual acceptance pending and no browser/full/build.

### 9 November — Transparent reward-first user correction

Manager-relayed user correction supersedes the card/dimmer and color-unlock footer above. Current CHZ-034/A-010 is transparent floating score-style text over the visible board: `LEVEL UP!`/`MAX LEVEL!`, central `SCORE` and exact `×old → ×new`, secondary level,64pooled stars and low-alpha rays/rings. No card/frame/dimmer or color-unlock wording exists in the celebration or companion. Warm companion adds an emphatic session-clock hop/tilt/shimmy/squash/stretch and10cached glints; reduced motion remains still/static. Gate/replay/domain/flight clocks stay unchanged. Two affected presentation files/18tests and typecheck pass; no preview/full/build. See current A-010 and the appended CHZ-034 outcome.

### 9 November — New multiplier only,1800ms reading beat

Latest manager-relayed user micro-correction replaces old→new comparison with only the newly earned exact `SCORE`/`×factor`. Gate duration is1800ms; the complete transparent text/star/ray/ring/companion choreography is uniformly stretched from its1400ms basis, preserving relative entry/read/exit and intensity. No panel/color-unlock copy returns. Replay/domain/hints/ads/lifecycle remain. Three focused files/24tests and typecheck pass; no preview/full/build. Current A-010/CHZ-034 and existing outcome reflect this supersession.

### 9 November — Achieved level and multiplier-first copy

Current manager-relayed user copy correction replaces prior LEVEL UP/MAX/SCORE headings with two rows only: large title-case `Level N` (including `Level 10`) and exact `×factor Score` beneath, for example `×1.15 Score`. No duplicate level label.64px headline/40px subtitle retain fitted304px width, transparent score-style rims, particles/rays/rings,1800ms gate and strong companion motion. One focused file/9tests and typecheck pass; prior unchanged lifecycle/application evidence reused. See current A-010/CHZ-034 and existing handoff append.

### 9 November — Shared level color and stronger readable outline

Achieved `Level N` now uses the badge's single shared `LEVEL_COLORS[level-1]`, including10, with a3px deeper tonal edge inside a7px cream outer rim. The smaller gold `×factor Score` uses coordinated2px tonal/4.8px cream outlines. No blur or duplicated palette; style changes occur only on new events. Copy/1800ms/transparent effects/companion and lifecycle remain. Two focused level-up/level-number files17tests and typecheck pass; no preview/full/build. Current A-010/CHZ-034 and existing handoff appended.

### 10 November — Approved soft medallion

Direct user approval replaces the Warm ice cube with a consistent 54px ivory circular medallion. A soft pastel field rises by one tenth per earned level, reaching a full violet face at 10. Flat numerals retain canonical hues. The bar uses a cream track, gentle shading and centered dark count/shared star; permanent decorative glints are removed. Layout, exact factors, counts, star arrivals, threshold order, carry, MAX and reduced-motion behavior remain. Paint changes only on replayed level changes.

Typecheck and 32 focused level-number, star-presentation, level-up and progression-playback tests pass. Automated Edge capture produced no screenshot in this environment; rendered visual acceptance remains open.


### 10 November - Artist animation integration

Supplied changes.patch adds session-clock ambient bar glow, masked sheen and four cached surrounding stars, plus brighter level-up rays/rings/particle entry and original-image companion dance. Approved medallion/current bar layout remain, including concurrent attained-level-beyond10 behavior with capped gameplay palette. Existing collection flight/landing authority, replay ordering and level-up reading gate remain. No checkpoint proposal integrated. See [artist motion outcome](handoffs/2026-11-10-artist-motion-patch.md) for195affected green checks/typecheck, separately recorded supplemental audio-test mismatch, reconciliation and pending human visual acceptance.
