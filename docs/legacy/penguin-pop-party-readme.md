# Penguin Pop Party (Project Rowshift)

<img src="public/assets/brand-pearl-ice-v1/penguin-pop-party-stacked.png" width="240" alt="Penguin Pop Party — Pearl &amp; Ice logo" />

Public title: **Penguin Pop Party**. Source root and internal codename remain `rowshift` / Project Rowshift; see [CHZ-036](../DECISIONS.md#chz-036--public-name-penguin-pop-party).

Current gameplay milestone (8 November, CHZ-022): stars carried by pieces drive visible levels1–10, score multipliers and6→7→8→9 future-refill colors. All three skins show a pooled gold star and Pixi level bar; hidden lock pressure retains safe/simple-triple/grace/cap/game-over rules. See [current domain contract](../../src/domain/README.md) and [outcome](../handoffs/2026-11-08-rowshift-star-level-progression.md). Earlier timed/eight-color/gray-reserve wording below is historical.

Start with the [workspace documentation router](../README.md) for current product decisions and open questions. This file describes the implementation; it does not confirm new product choices.

Soft Penguins now uses the approved **Warm Morning** surrounding UI (CHZ-025): relaxing peach background, reactive companion/speech bubble, large score, domain-driven level progress and menu/sound icons. Its menu pauses/resumes the same session; restart/instruction text is removed from gameplay. Other skins remain selectable. Sound is a separate safe device-local preference with gesture-unlocked synthesized chimes. [Art and implementation provenance](../art/warm-morning-v1/README.md).

## Run and verify

Warm geometry in `src/presentation/WarmLayout.ts`:390×680 portrait, board360×360 at15/280,54px level ice cube centered49/220 and280×30 bar at88/205. Combined cube/bar nominal bounds22…368 are horizontally centered. Companion/score/input positions remain. Other skins retain their existing compact level UI and board y235. Warm flight positions are translated only in presentation; application progression coordinates/clocks remain unchanged. Development proof: `/scripts/level-number-proof.html` (synthetic start/middle/MAX levels/score, real Pixi shell/assets).

The current Warm level badge is an ice cube carrying the colored number, with LEVEL above and exact score factor below. This supersedes its earlier standalone Growing Number treatment. Actual collected/required count and MAX semantics remain; legacy skins and star-flight/replay rules are unchanged.

Temporary playtest routing is centralized in `src/application/features.ts`: direct new-game startup, skin selectors hidden and privacy UI hidden. Existing skin/privacy code and saved data are retained for restoration. Missing consent stays analytics-denied without a preference write; stored consent behavior is preserved. Gameplay Menu provides Resume/New Game/Main menu. Soft Penguins / Warm Morning remains the fallback; valid saved skin choices still win.

Use Node 22.12+ (verified here with Node 25.6.0 and npm 8.19.4). From this directory:

```powershell
npm ci
npm run dev
npm test
npm run build
npm run build:facebook
```

`npm run preview` serves the local production build. `dist/` is local-only; `dist-facebook/` injects Meta's SDK 8.0 host script and selects the Facebook adapter at compile time. SDK 8.0 follows the inspected Carrot Craver host as local evidence per manager review; current official JavaScript verification remains pending. Both use relative asset URLs. These are build directories, not validated upload archives or release approvals. The project-scoped `.npmrc` uses the legacy peer resolver because this workstation's npm 8 crashed resolving optional Vitest peers; it does not change global configuration. Dependencies are locked in `package-lock.json`.

## Boundaries

Rewarded Hint and Continue use separate placements in `.env.facebook`. L1–2 and automatic idle clues remain free. Facebook L3+ manual Hint and terminal Continue require successful rewarded video completion. Unavailable inventory, cancellation, and failure grant neither benefit. Standalone Hint and Continue retain local completion simulation.

The ordinary interstitial uses its own placement in `.env.facebook`. The first visit is protected across runs and reloads. Returning players can see an ad after a settled L3+ celebration or between qualifying runs, with 180 seconds of additional foreground play between full-screen exposures. Ordinary interstitials grant no gameplay benefit. Standalone has no automatic interstitials. [Placement handoff](../handoffs/2026-11-11-interstitials.md#verified-meta-placement-wiring--13-november-2026)

**Remove Interstitials** is a Facebook Instant Games non-consumable with SKU `remove_interstitials_forever`. The in-game Menu displays the price from Meta's catalog. The game uses Meta's purchase list to restore ownership at startup and reconcile it after checkout. Automatic interstitials are eligible only after Meta confirms the player does not own the item. Rewarded Hint and Continue stay available. Checkout and cross-device restore still need hosted testing. [Purchase handoff](../handoffs/2026-11-13-remove-interstitials-iap.md#meta-client-sdk-only--13-november-2026)


Three complete skins are available through the Pixi menu/Pause Skin control: Penguins, Bubbles and Soft Penguins (CHZ-020/021). Device-local selection is remembered; fresh devices default to Penguins. Soft Penguins lazily loads eight128px character PNGs and creates its ivory/charcoal UI textures once; its ninth gray character is source-only reserve art. Changing a paused skin preserves the PlaySession and rules. Source/provenance: [Soft Penguins art](../art/soft-penguins-v1/README.md).

- `src/domain/`: deterministic puzzle engine, owned by the separate engine work unit. Foundation does not modify it or its tests.
- `src/application/Boot.ts`: startup, consent persistence, pause/resume, session ownership and navigation via `Shell` and `Platform` contracts. No renderer or SDK imports.
- `src/application/PlaySession.ts`: authoritative domain state, gesture mapping and ordered event playback using a caller-driven clock. No renderer or SDK imports.
- `src/presentation/PixiShell.ts` and `PixiBoard.ts`: PixiJS 8 loading, retry, consent, menu, pause and playable 6×6 board using user-supplied good-v1 crops. Text and interaction treatments stay in Pixi; pause/home/retry use the supplied icon art.
- `src/presentation/PolarArt.ts`: explicit semantic texture mapping, manifest validation, renderer-first asset preload and source-pixel nine-slice sizing. Shared textures belong to the Pixi cache rather than individual screens.
- `src/presentation/playProjection.ts`: pure identity-based tile and HUD projection used directly by Pixi, including lock overlays, domain score/feedback and terminal visibility.
- `src/platform/`: local storage/document lifecycle and a narrow Facebook SDK adapter with optional rewarded hint video. No payments or leaderboards. The SDK type deliberately includes only the consumed API surface.
- `src/main.ts`: composition root and the sole canvas query. The HTML host contains one canvas plus bootstrap scripts; all visible game content belongs to Pixi.

Boot order is renderer → good-v1 asset preload → platform initialize → platform start → preference read → consent/menu. Preload failure offers an in-canvas Retry and prevents gameplay from starting with partial textures. The Facebook host script loads asynchronously so its download cannot block creation of the Pixi loading/error shell; SDK availability waits have a 10-second timeout. SDK startup never waits for consent. Successful SDK initialize/start promises are reused on retry; rejected calls can retry. Application waits time out after 15 seconds without cancelling the underlying operation; a still-pending Facebook lifecycle call is reused to avoid overlapping SDK initialization. A permanently stalled SDK or failed SDK script download may require a page reload.

Preferences use the `rowshift.preferences` key and `{ version: 1, analyticsConsent: boolean | null }`. Unknown/corrupt versions fail without writes. This schema owns only privacy preferences; gameplay persistence, migrations and cross-device conflict handling need an integration contract. Writes serialize before explicit flush; flush failures reach the Pixi error screen. Pause-triggered flush is best effort. Optional analytics is disabled until consent is loaded or a new choice is successfully saved and flushed; revocation disables telemetry immediately. Local mode sends no events.

Facebook capability detection accepts API names with or without the `FBInstant.` prefix. An absent or empty supported-API list means metadata is unknown, so the adapter attempts its narrow SDK calls. A nonempty list excludes unlisted APIs. Actual SDK failures still reach application recovery; optional telemetry errors remain nonblocking. This compatibility behavior follows the inspected reference adapter and does not enable additional product features.

## Playable contract

New game and restart use the fixed seed `0x524f5753`, so restarting reproduces the same stable playable board. There is no gameplay persistence yet. Drag coordinates are measured in board cells: at 0.14 cells the larger displacement chooses the axis (ties choose row); the originating row/column remains fixed. Additional pointers are ignored. Travel is bounded to ±6 cells, previews wrap continuously, and release rounds the absolute displacement with its sign to the nearest nonzero integer (half steps away from zero). A tap below threshold does nothing. A full wrap is a rejected unchanged attempt under the existing domain rules.

Normal Classic uses the domain's accepted 6→7→8 color progression and one conditional refill redraw (CHZ-013). Pixi maps all eight temporary IDs, including distinct cyan and pink, and keeps color introductions as brief `New color!` notices without exposing seeded windows or pressure. The domain contract owns the tuning and RNG policy.

Accepted moves commit the complete domain result synchronously; presentation then replays intermediate boards from atomic ordered domain events, never from the final board. The shift snaps for130ms; clear lasts190ms, gravity/refill230ms and lock application240ms. Director/game-over metadata is consumed without extra delay. Rejected no-match attempts snap then roll back for200ms without changing authoritative state/RNG/IDs. Input stays blocked for the full queue. The lock step fades/scales centered ice73.6→64px while slightly desaturating the unchanged60px body; it adds no domain rule or snowflake.

The gameplay HUD shows `GameState.score` directly, including the accepted move's complete authoritative score as soon as it commits. Clear events supply brief `+N` feedback; subsequent cascades display `Combo ×N` using the domain-provided cascade multiplier. Pixi never calculates score. Director color activations show `New color!`; lock introduction fades the delivered ice band onto the same piece ID. Notifications last 1200ms of active session time, freeze during pause, and never gate input. Exact pressure and director windows remain hidden.

The domain's lock-aware line predicate prevents preview after axis selection on a blocked row or column, cancels that gesture and briefly displays blocked feedback. Lock metadata follows its piece ID through gravity and disappears with the piece on clear. Metadata replacement is rendered once in place; it is not a refill spawn. Gameplay never automatically reshuffles: terminal domain state disables input immediately, finishes ordered visual playback, then displays a Pixi game-over overlay with final score, New Game (the same stable seed) and Menu. The full-canvas overlay intercepts input behind it and is destroyed with the screen.

Pause/background cancels an unsubmitted gesture and freezes an accepted queue. Resume retains the same session and intermediate frame; it does not generate a new board. Restart/back destroy the old session, while screen changes remove board pointer listeners and the exact ticker callback. `Boot.destroy()` also unsubscribes platform pause and destroys the shell, including its resize listener. No independent animation timers or promises survive navigation.

## Verification limits

### Reversible cosmetic skins

Locked Bubbles keep their full body saturation, including during application; Penguins retains its85% final saturation. The Bubbles lock is a centered translucent36×44source-pixel padlock on the128px texture, with38% outline opacity and no opaque bottom badge. Common60px body/64px overlay,1.15× entry and240ms lock application/input gate remain unchanged.

Bubble finishes differ consistently by color: polished red, matte orange, satin yellow, wet green with small beads, glass blue, frosted purple, soap-like cyan and pearly pink. Broad volume shading stays under each surface treatment, including matte pieces. Reflection/grain details are painted once into128px textures; they use no gameplay RNG and introduce no per-frame painting.

The menu and Pause screen include a Pixi `Skin` button cycling **Penguins**, **Bubbles** and **Soft Penguins / Warm Morning**. Soft Penguins is the fresh-device fallback, including missing/invalid/denied cosmetic storage; every valid saved skin preference still wins. Penguins retains the delivered good-v1 artwork. Bubbles uses `BubbleArt.ts` to create cached radial-gradient spheres, a quiet background, simple board/controls and a small locked-bubble marker through Pixi's offscreen canvas adapter. It adds no image downloads or game-owned HTML UI. Procedural textures are created on first selection, reused across switches and released when the shell is destroyed; cached penguin textures retain their existing ownership.

`skinPreference.ts` stores only the cosmetic choice in local device storage under `rowshift.skin.v1`; denied/unavailable storage does not stop play. This is separate from platform consent/player-data. Switching from Pause changes presentation and resumes the same session without rerolling the board or score. Existing lock size/desaturation/application timing, input geometry and gameplay rules are unchanged. Color-only bubble accessibility and phone GPU/memory acceptance remain open. See the [outcome](../handoffs/2026-11-07-rowshift-bubble-skin.md).

Good-v1 copies the eight CHZ-018 approved generative sprites byte-for-byte from `docs/art/rounded-shapes-v1/assets`; other art uses deterministic supplied sources/supporting art. Mandatory source/hash preflight prevents sheet fallback. See the [asset notes](../../public/assets/good-v1/README.md). Bodies use128px sources, baseline122px and60px display canvases. Input/mask are360×360 with a390px foreground frame, navy glass below and no old blue well. A fixed42-slot pool covers pieces/circular copies. Locked bodies stay60px and centered, interpolating to85% saturation through cached color matrices. Centered64px ice directly resizes complete original1000098291.png without masks/repaint. Final layers are shadow/body/ice; no snowflake. Only shadow retains active polar provenance. Originals/approved archive remain intact; manual visual/performance acceptance remains user-owned.

The board has a pre-rendered frosted glass sprite behind the pieces/frame. The pipeline crops the exact displayed portrait region, blurs/desaturates and blends it toward reference-sampled navy while retaining blurred variation, then masks it to the frame's enclosed opening. It adds no runtime blur/filter; the original background/frame remain unchanged. Glass depth is-1, tiles0, mask1, frame2, with360px input/mask. See the [asset notes](../../public/assets/good-v1/README.md) for source geometry and treatment.

Pixi text raster density follows logical content scale × renderer resolution on screen layout, resize and renderer resolution changes. It rounds up to integer tiers, minimum 1 and maximum 4, to retain crisp labels/buttons while bounding mobile texture memory and resize churn. New HUD/overlay text inherits the current tier; responsive dimensions/fonts stay unchanged. Extremely enlarged/high-DPI views beyond the cap can retain some softness. See the [text-resolution handoff](../handoffs/2026-11-07-rowshift-text-resolution.md) for the regression and controlled rendered comparison.

Unit checks cover boot ordering, recovery, pause during boot, consent persistence failures, SDK capability detection, save/flush ordering, schema validation, local storage and source/HTML UI boundaries. They do not establish rendered appearance, accessibility, hosted Facebook behavior or device support. Canvas controls currently support pointer/touch only; keyboard and assistive interaction remain future presentation work.

Pixi initialization failure occurs before Pixi can render error UI. The current behavior logs a diagnostic and leaves the canvas host without UI; no HTML or browser-popup fallback is introduced. The manager must resolve the pre-renderer recovery question before release.

Official references inspected 6 November 2026: [Pixi quick start](https://pixijs.com/8.x/guides/getting-started/quick-start) and [Meta-owned Unity API reference](https://github.com/facebook/meta-instant-games-unity-plugin/blob/main/documentation/API_REFERENCE.md) (lifecycle and persistence concepts only). The [Meta JavaScript SDK reference](https://developers.facebook.com/docs/games/instant-games/sdk/fbinstant7.1) and SDK script URL were inaccessible through browsing. The JavaScript integration also uses inspected `carrot_craver/src/platform/FacebookInstantPlatform.ts` as local evidence; Carrot Craver remains unchanged. Recheck current JavaScript signatures/support and hosted loader/consent behavior before release.
