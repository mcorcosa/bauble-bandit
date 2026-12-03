# End-game manager transfer - 10 November 2026

## Status and authority

Base inspected: `7dd8448` (`Add endless progression and refine companion, motion, and lifecycle feedback`). This is not a claim about the eventual transfer commit.

This subsystem is **investigation/proposal only**. No end-game rework implementation has started, and no implementation task has been dispatched by this lead. The user's latest product instruction is: **"of ccourse, dont implement yet. show me your proposal for implementation"**. The later transfer request authorizes this handoff document only; it does not approve the proposal or lift the implementation hold.

Responsible role: End-Game Manager, lead only. Own investigation, product/interaction contracts, scope, coordination, acceptance and review. Never implement source/config/assets directly. After the user approves a sufficiently concrete direction, use visible focused implementation chats in the local Penguins project under the standing delegation workflow, normally Sol Low (`gpt-6.1-sol`, low reasoning); no hidden subagents. Coordinate existing Art, Animation, Sound, Facebook and companion leads instead of duplicating ownership. This owned transfer document is the explicit exception allowing direct documentation work. No GitHub issues, external communications, commits, pushes or new chats from this transfer task.

The PM relays new user authorization to commit/push everything, including previously untracked archives. Packaging/commit/push belongs to the PM; this lead does not execute it. `art/audio/level-up-penguin/cartoon-v1/`, `cartoon-v2/`, `good graphics/changes.patch` and `scratch/` are archival/reference/audition material, not proof of runtime integration or approved assets. Preserve them and all concurrent work.

## Actual current implementation

- Game ends when the stable board has no permitted match-producing move (`legalMoves`/`isGameOver` in `src/domain/index.ts`). No automatic reshuffle. Presentation never changes scoring, identity, domain RNG or termination.
- `PlaySession` commits the move's final authoritative state before its ordered visual replay. Board gestures are rejected while terminal. Do not expose final totals/level before their visual rewards settle.
- After replay, `ProgressionPlayback.advance` withholds terminal-clock time for star flights/arrivals, full-threshold carry and the settled level-up gate (`LEVEL_UP_MS = 1800`). Large update deltas preserve residual time. The visible terminal frame gives way to a pending level-up presentation.
- `TerminalPlayback.ts` still has the existing 4150ms timeline: settled board 0-650ms; score-style `No moves left` headline from 650ms; fall begins 2150ms; no visible pieces from 3600ms; headline gone at 4000ms; popup at 4150ms. Normal motion is deterministic identity/cell-based fall with attached locks/stars; reduced motion uses static text and board fade with the same gate.
- Pause freezes the session clock; rebuilding a view uses session-owned presentation state. `PixiBoard` reuses its bounded tile pool, removes board clipping during normal terminal fall and cleans listeners/observers on teardown.
- `PixiShell.endGame` is one shared Pixi overlay with full-screen static hit area, dimmer, horizontal Pearl & Ice logo and panel. It shows `No moves left`, final authoritative score, `New Game` and `Menu`. It has no level/combo statistics, Continue or leaderboard. Warm styling remaps text to warm brown; do not infer its appearance from the literal cream color arguments.
- New Game starts a fresh seed; Menu destroys the old session and opens the existing menu. Explicit restart-same-seed exists on another presentation route and is not the current popup action.
- `ScorePlayback` advances alongside replay and exposes `pendingGroups` and `displayed`. The terminal-ready check does **not** explicitly test these. The long current sequence gives score awards time to finish; any shortened replacement needs an explicit settlement contract and focused regression, not an assumption.
- Numeric levels now continue beyond 10. In a monotonically advancing run, final authoritative `director.level` is its maximum reached level. No `MAX 10` copy. Difficulty/art/score multiplier plateau at 10 is independent of numeric progress.
- Existing combo display is based on max(cascade depth, simultaneous scoring-group count). Current companion state is presentation-owned and move-local; it is **not** a persistent whole-run max-combo statistic.
- `Platform` currently exposes preferences/consent, analytics and rewarded **hints** only. Facebook/private save and local storage currently persist `rowshift.preferences` with analytics consent, not run records, personal bests or friend leaderboards. `FacebookPlatform` has a narrow rewarded-video flow but no Continue endpoint, leaderboard or identity integration. Local rewarded hints simulate completion; do not silently reuse that as a production free Continue.
- Existing deterministic `reshuffle(state)` preserves pieces/colors and seeks a stable board with a legal move, up to 10000 attempts, then throws. It does not remove ice and is not wired as a recovery. A rewarded recovery requires a new explicit domain/application contract and failure handling.
- Ordinary browser tab loss stops ticker/audio and cancels drag while retaining the view. Manual pause remains separate. Facebook `onPause` currently bypasses the menu only for `session.hintPending`; a Continue transaction must be integrated deliberately. Hosted interruption behavior is unverified.

## Direct user requirements received in this chat

1. The ending feels abrupt after a move. Improve the animation/transition while preserving the gameplay reason for ending.
2. Rework the entire popup, including a **Continue** action rewarded by watching a Facebook ad, **once per game**. Recovery removes all ice and shuffles the board.
3. Include a **Restart** button, current run score, maximum level reached and maximum combo in that game.
4. Split leaderboard content into **Personal Bests** and **Friends**. Use Facebook saved data and SDK/API when hosted there; keep personal bests in local storage outside Facebook.
5. Show at most 10 score entries. If the current ended game is below top 10, show ranks 1-9, then an ellipsis and the actual current rank, e.g. `31. 123455`, with name for friends.
6. Clearly highlight the current run so its score is identifiable.
7. **Do not implement yet; provide the implementation proposal.**

These are approved feature requirements, not approval of the detailed design below. This request explicitly introduces rewarded revival; the old absence of revival authorization is superseded only within this stated scope. It does not authorize unrelated monetization, automatic reshuffles or checkpoint trails.

## Proposal presented, awaiting user response

Nothing in this section is a confirmed decision.

- Replace the falling-board exit with a gentle roughly 2s transition after all rewards settle: about 0.8s breathing beat, subtle penguin settling and modest no-moves message, eased board dimming and results entry. Keep the board visible to support possible Continue. Reduced motion stays static/gentle fade. Exact choreography/timing needs Animation review and user acceptance.
- Results hierarchy: small branding and proposed `Nice run!`, largest score, Level reached and Max combo beneath; Continue/watch-ad with once-per-game/remove-ice/shuffle explanation, Restart, then Personal Bests/Friends **tabs**. Tabs and internal scrolling are a proposal for portrait readability, not the user's explicit selection of tabs. No Menu decision has been received.
- Continue preserves score, level, star progress, existing piece identities/stars, run identity and whole-run stats. Remove every lock and create a stable playable shuffle without awarding points/stars for recovery. Animate back into play. One allowance consumed only on successful recovery; cancelled/unavailable/failed ads grant nothing and retain eligibility. Final failure/second termination has Restart without another Continue. These exact transaction and preservation semantics need approval.
- Outside Facebook, proposed normal behavior is Continue unavailable; a clearly labelled development simulation could test it. User only explicitly requested local fallback for personal best storage, not free local Continue.
- Track whole-run max combo using the existing visible definition, across the continued segment. This definition and the no-match/1x display need a recorded contract.
- One record keyed by run identity: pre-Continue and post-Continue results update the same run rather than create duplicate personal records. Exact save/finalization/submission timing, retries, idempotency and what occurs if the user exits at the offer are still design work.
- Personal leaderboard lists historical runs. Friends proposal is best score per player plus a clearly distinguished current-run comparison when it is lower than that player's own best. This is **not** an asserted Facebook API guarantee.
- Inside top 10: ranks 1-10 with current run highlighted. Outside top 10: 1-9, ellipsis, actual current rank. Proposed highlighting uses `This run`, background and border. Loading/save failures/unavailable friends never block Restart.

Earlier A/B options (retain shorter fall at ~2.5s versus direct results) were superseded by this fuller proposal after the Continue requirement. The user selected neither. No new assets or sound substitutions were proposed/approved. Existing implementation is not deleted or technically rejected; the user rejected its abrupt feel and requested a rework.

## Decisions still required before implementation

The last question presented to the user, unanswered: **Friends model - each friend's best score with a separate current-run comparison (recommended), or a history of individual runs from all friends?**

- Verify current official Meta capabilities with the Facebook lead before promising friend visibility, exact friend-scoped ranks, pagination, name/identity fields or score submission behavior. A best-per-player leaderboard does not automatically provide an independent official rank for a lower current run. Never invent one.
- Exact personal rank outside top 10 requires enough retained history/index information; saving just 10 records cannot compute rank 31 accurately for arbitrary future scores. Select retention/schema and capacity policy with the Facebook lead. Friend run-history service, if chosen, is broader than a standard best-score leaderboard and may need backend architecture.
- Confirm popup layout/copy, tabs, action priority/Menu, transition direction, Restart fresh versus same seed, Continue transaction semantics, local Continue behavior and run-record finalization. Avoid asking every routine implementation detail as a separate question; present a coherent reviewable contract.
- Leaderboard tie ordering, duplicate/equal scores and highlighting must use identity, not score equality. Continue/rebuild/retry must not duplicate records or consume another allowance. Decide handling for an impossible/failed shuffle after ad completion before implementation.

## Changed files and verification

This lead's **only file change** is this handoff. No source, config, assets, shared bootstrap or DECISIONS edits. No implementation chats created or leads messaged during the proposal-only work. Read-only inspection covered current source, tests and local handoffs. No new tests, builds, browser/server/device work or installations run for this subsystem.

Existing evidence, not rerun or freshly certified here:

- `docs/END_GAME_SEQUENCE.md` reports the historical A-004 seven-file/53-test pass and typecheck, plus synthetic normal/reduced-motion Pixi proof sheets. Its linked external `../../docs/handoffs/2026-11-08-rowshift-end-game-exit.md` and historical proof sheets were **not available/inspected** in this checkout; the local expected outcome path is missing. Treat that as reported historical evidence, not new portable rendered proof.
- Current `tests/end-game-exit.test.ts` contains exact 4150ms boundaries, input rejection, pause across phases, reduced motion, stable fall variation and pooled locked/starred/gray layers across skins. `tests/level-up.test.ts` contains level-up-before-terminal ordering. Reading test source is not running it.
- `docs/handoffs/2026-11-10-endless-progression.md` records 55 progression and 18 Classic tests with green evidence after isolated timeout reruns, and typecheck. It also records three unrelated legacy WAV/M4A fixture failures; no full-suite green claim.
- Artist-motion handoff records its focused checks and later 8/8 expressive/ice-fall checks for the final trigger tuning; companion implementation/settlement evidence remains owned by its lead. These are integration context, not acceptance of the proposed end-game.
- Latest shared audio edits and `tests/concurrent-match-audio.test.ts`/its handoff appeared during transfer inspection. They belong to Sound, not this lead; preserve and consult that handoff for current verification instead of inheriting older audio results blindly.

Suggested **future**, scoped commands after an actual approved implementation: `npm run typecheck`; `npm test -- --run tests/end-game-exit.test.ts tests/level-up.test.ts tests/score-playback.test.ts` plus only affected domain/reward/platform/new-stat tests. Coordinate ownership and reuse current green evidence. Do not run these simply to transfer this document. No full suite/build/release/device matrix without authorized scope.

## Next-machine instructions and acceptance gates

1. Read this handoff, `docs/PROJECT_MANAGER_HANDOFF.md`, latest DECISIONS entries, domain contract and linked local outcomes below. Inspect current `git status`/history; other owners may have committed since base 7dd8448. Do not clean/reset archives or concurrent work.
2. Stay lead-only and **keep implementation paused**. Resume the unanswered friends-model discussion and obtain approval for a concrete revised contract. Historical handoff recommendations are not user decisions.
3. With Facebook lead, establish official API feasibility, persistence schema/retention, accurate ranking and stable run identity. Account for unlimited numeric levels; do not restore old MAX10 assumptions or claim stored records exist. Checkpoint trail proposals remain separate.
4. After approval, delegate focused visible implementers in order: contracts/stats/deterministic recovery; Facebook/local storage/reward/leaderboard; Pixi popup/transition with Art and Animation; focused integration/QA. Keep source edits with implementers. Coordinate shared PlaySession/Boot/platform/PixiShell/HUD ownership before writes.
5. Review evidence for: final score/level/star settlement; no premature totals; max combo across all waves/moves/Continue; legal stable ice-free recovery with preserved score/IDs/stars; once-only and ad cancellation/no-fill/error/duplicate/late callbacks; restart/dispose during async work; SDK pause and manual/tab lifecycle; local storage validation/failure; idempotent record updates/ties/exact rank/current-run highlight; loading/error Pixi states; reduced motion and pause/rebuild; pool/listener cleanup. No free Continue through the hint no-ad fallback.
6. Obtain actual rendered transition/popup proof with accurate synthetic labels, then human phone readability/pacing acceptance. Tests and synthetic proof do not certify real Facebook ads/friends/storage or hosted/device behavior. Never bypass the documented browser capture-policy restriction.
7. Record approved decisions and test limitations through implementers, then return a concise acceptance report to the PM via the authorized coordination route. No commits/push from this lead without a new task instruction assigning that responsibility.

## Related records and portability

- `docs/END_GAME_SEQUENCE.md`, `docs/ANIMATION.md`, `docs/LEVEL_STAR_FEEDBACK.md` (older portions include superseded MAX10/badge directions; newest source/decisions win).
- `docs/handoffs/2026-11-10-endless-progression.md`.
- `docs/handoffs/2026-11-10-facebook-sdk-audit.md` (current SDK/hosted capabilities not certified; save/leaderboard gaps documented).
- `docs/handoffs/2026-11-10-seamless-browser-return.md`.
- `docs/handoffs/2026-11-10-artist-motion-patch.md` and the later source/DECISIONS for final recoil tuning.
- `docs/handoffs/2026-11-10-companion-pacing.md`, `2026-11-10-companion-move-relevance.md`, `2026-11-10-companion-contextual-replies.md`; artist-motion handoff notes the newer settled-result/blank-expiry supersession. Do not restore older per-wave chatter/fallback behavior.
- `docs/handoffs/2026-11-10-level-up-score-glitch.md`: black score-area glitch remains unresolved; offline alpha audit is not a reproduced/fixed runtime defect. Prior Windows browser capture-policy stop must not be bypassed.
- `docs/handoffs/2026-11-10-concurrent-match-audio.md` for concurrent Sound-owned changes.

No new end-game artifact exists only outside the repo. The conversation's user requirements/proposal are preserved here. Historical external A-004 outcome/proof sheets remain a missing evidence dependency, not a runtime blocker and not a reason to invent visual acceptance. Reproduce scoped proof later through an authorized route if needed. The former localhost dev server is not portable; verify on the new machine before starting one, and do not assume old dist/build outputs or server state.

Coordination references (chat IDs, not filesystem requirements): PM `01a1c4fc-5d48-7191-aaa6-cc6d49d512f9`; this lead `01a1c5ff-ceeb-7433-9848-9f99ead7b20e`; Art `01a1c598-d712-7d51-bc3a-082a71d60d70`; Animation `01a1c5a8-6ef9-7801-92b2-fbcaead16e21`; Sound `01a1c4ff-3626-73d2-8832-db87a0e6e4d0`; Facebook `01a1c5c1-72a4-7ba1-a626-c22fb48ec62f`; companion `01a1c5d7-f85b-7a83-ac3b-39267ffa683b`; progression `01a1c5df-95c7-7a12-bed3-136e30e58f4c`; QA `01a1c5d6-5a33-73a2-83e7-8c5869dbba5b`.
