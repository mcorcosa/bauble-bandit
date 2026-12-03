# Facebook integration transfer instructions

10 November 2026. Responsible lead: Facebook SDK Integration Manager, chat `01a1c5c1-72a4-7ba1-a626-c22fb48ec62f`. Inspected base: `7dd8448`, plus concurrent working changes. This is not a claim about the eventual transfer commit. No new tests, builds, features, commits, pushes, uploads or dashboard changes were performed for this handoff.

The Facebook adapter is a locally tested foundation. Gameplay saves are still missing; current JavaScript SDK compliance, real ads and hosted/device behavior remain unverified. No Facebook implementation task is active under this lead.

## Role and authority

- Remain lead-only: investigate, specify contracts, prioritize, delegate authorized implementation, and review evidence. Do not implement game code/configuration/assets yourself. Owned audit/handoff documentation may be written directly.
- Focused implementation chats are authorized within established scope, normally `gpt-6.1-sol` with low thinking; use another manager only for genuinely large scope. Do not launch new chats just to transfer documentation. Preserve shared work and agree file ownership before overlapping `Boot`, `main`, `PlaySession`, `PixiShell`, platform or progression changes.
- Route product decisions through the primary PM. All game-owned UI stays Pixi; approved Facebook-owned SDK surfaces are allowed. No invented dashboard state, credentials, hosted verification or public-release approval.
- User now authorizes the parent to commit/push all transfer material, including audition/patch/scratch archives. This handoff does not perform that operation or claim it has completed. Do not discard previously untracked archives. A push to main can trigger the existing GitHub Pages workflow; that is distinct from Meta upload/submission.

## Current source behavior

Source paths below are relative to the repository; use them instead of the old machine-specific links in the original audit.

**Bootstrap and capabilities — implemented.** `vite.config.ts` injects async `https://connect.facebook.net/en_US/fbinstant.8.0.js` only in Facebook mode and selects `__FACEBOOK__`; outputs are `dist` and `dist-facebook`, with relative asset base. `src/main.ts` creates Pixi and preloads art, then composes the platform/Boot. SDK download waits up to 10 seconds. `src/application/Boot.ts` orders initialize → start → preferences → privacy/gameplay, with 15-second deadlines for awaited platform operations. `src/platform/FacebookPlatform.ts` memoizes initialize/start, registers SDK pause, reports loading 100%, and normalizes optional `FBInstant.` capability prefixes. Empty/absent capability metadata means optimistic attempts; a nonempty list excludes unlisted APIs. SDK version/currency and that compatibility policy have not been officially JS-verified.

**Preferences and analytics — implemented, narrow scope.** `src/platform/Platform.ts` defines only `rowshift.preferences = { version:1, analyticsConsent:boolean|null }`; this is not a gameplay save. Unknown/corrupt data is refused without overwrite. Facebook uses player get/set/flush, serializing writes; local mode uses localStorage. Fresh null consent shows standalone Pixi choice then direct gameplay; saved choices start directly. Pause has Resume/New Game/Privacy, with Privacy returning to the same paused session. Analytics remains disabled until consent is loaded or a new choice is saved/flushed; revocation disables it immediately in the running client even if persistence fails. The only app event is provisional `rowshift_ready` after saving a choice; SDK `logEvent` is optional/nonblocking and local mode sends no telemetry. Delivery/taxonomy, deletion of past events and cross-client revocation are not implemented/verified. Skin/sound device keys are separate cosmetic preferences. `src/application/features.ts` currently enables direct start/privacy and hides skin selection.

**Lifecycle — implemented locally; hosted ambiguity remains.** `src/application/browserLifecycle.ts` combines visibility and blur/focus: cancel unfinished drag, stop sound/ticker, best-effort preference flush, retain scene/session, restart ticker on return. `PixiShell.background` owns presentation suspension. Manual pause remains paused. LocalPlatform no longer emits platform pause for document hiding. Facebook SDK `onPause` still opens the pause menu through Boot except during `hintPending`, when the session is already suspended for reward. If Facebook emits `onPause` on ordinary tab switching, it can still reintroduce the menu; no hosted callback trace or reason/resume contract exists yet.

**Rewarded hints — implemented contract; local simulation only.** L1–2 manual hints are immediate; L3+ attempts video. Adapter preloads after start without blocking startup, then load/show; duplicate requests are guarded and consumed videos replenish. Completed or specifically unavailable grants; deliberate cancellation and ambiguous failures do not. Missing placement/support or preparation/load failure is unavailable; show `ADS_NO_FILL`/`ADS_NOT_LOADED` is unavailable; `USER_INPUT`/`ADS_USER_CANCELLED` is cancelled; unknown show rejection is failed. Explicit pause/destroy suppresses late session grants. `LocalPlatform.rewardedHint()` always simulates completed. The sole integration environment name is `VITE_FB_REWARDED_HINT_PLACEMENT_ID`; no values/credentials were inspected. Its actual placement ownership/configuration and current JS error semantics remain external verification gates.

**Persistence, identity and records — missing.** Boot still creates new seeded sessions; Platform has no gameplay snapshot/restore contract. JSON-compatible deterministic domain state and a `PlaySession(GameState)` constructor are ingredients, not a validated persistence boundary. No save schema/migration/conflict handling, personal best, aggregate statistics, leaderboard, friends, profile or payment integration exists. Current run scores are not persisted records. No identity/profile API is currently requested.

**Packaging — configured only.** `package.json` has `build` and `build:facebook`, but no Meta upload/archive/size-validation task. Neither output directory exists at inspection. No Meta bundle configuration/submission package was found; texture manifests are art inventories. `.github/workflows/deploy-pages.yml` builds `npm run build` → `dist` on main/manual dispatch, hence LocalPlatform, not a Facebook-hosted proof. Do not infer the deployed URL/status from that file. Current Vite also contains a separate development-only companion-log middleware; it belongs to companion diagnostics, not this SDK analytics contract.

## Approved, proposed and excluded scope

Approved authority is in `docs/DECISIONS.md`: CHZ-004 player saves and consent-gated analytics; CHZ-005 platform-owned surfaces for approved features; CHZ-033 rewarded manual hints with unavailable fallback, superseding the old ad exclusion narrowly; CHZ-043 fresh privacy routing and intended general 13+ positioning. The latter is product intent, not legal/Meta classification. Ordinary browser return without a pause menu is also a confirmed user decision recorded on 10 November.

Still proposed: a separate versioned gameplay record; stable authoritative checkpoints; settled restore without replaying score/star/audio/ad rewards; bounded recovery and late-result handling; separate manual/browser/SDK/ad holds; conflict recovery preserving divergent candidates. These audit recommendations were not implemented or silently recorded as product decisions. Cross-device conflict policy, save UX/migration, analytics provider/events, personal-best/statistics definitions and required release/package configuration remain decisions to resolve.

No Facebook implementation was rejected by the user in this lead's work. Forbidden/unapproved approaches must not be confused with shipped behavior: game-owned DOM/popups, treating local ad completion as hosted evidence, ignoring every SDK pause to force seamless return, silently migrating old game state, or expanding into leaderboards/friends/payments/sharing/profile collection. Checkpoint trails remain proposals; the requested end-game maximum-level popup belongs to a separate later task, not this SDK lead.

## Save compatibility with endless progression

Use `docs/handoffs/2026-11-10-endless-progression.md`, `src/domain/README.md` and current domain source as the contract. This implementation is complete/reviewed, with human balance/appearance acceptance pending. Canonical visible level is a safe positive integer, including values above 10; `stars < starsRequired(level)` and `difficultyStage = min(level,10)-1`. At/above level 10: nine colors, lock cap 8, multiplier ×3, star cadence 6. Numeric fields/events are unchanged; progression added no platform or save schema. Domain validation belongs to the progression owner; do not add competing fields or a level-10/MAX ceiling.

Old capped-L10 snapshots with banked stars ≥7 require an explicit compatibility policy before validation. Do not silently invoke collection/normalization: target sampling, RNG consumption and grace changes need a deliberate migration decision. Preserve unreadable/newer records. Include original seed separately if restoring the existing Restart same seed behavior; full GameState alone does not preserve Boot's original session seed.

## Known risks and useful reproduction targets

These are source-derived failure cases unless explicitly described as existing test evidence:

1. Never settle SDK initialize/start. Boot times out, but retry reuses the adapter's same pending promise; no effective recovery. SDK script Retry does not recreate a failed download, and load/error may have fired during earlier art preload.
2. Never settle player setData. The serialized queue and future flush/write attempts remain blocked; Boot's timeout does not cancel underlying work or define safe late-result generations.
3. Never settle rewarded get/load/show. Adapter preparing/showing and session hintBusy can remain stuck. Recovery must never award an ambiguous timeout or resume play over an active Facebook surface.
4. Trigger SDK onPause during ordinary hosted tab switch outside hintPending: current Boot opens the menu. Capture actual callback/visibility/ad ordering before changing it; browser foreground is not proof an unknown SDK hold has ended.
5. Verify loading/error visibility inside the real Facebook host: only 100% loading is reported, assets preload before initialize, asset requests lack a deadline, and native loader occlusion is unknown. Renderer creation failure logs only; Q-004 remains open with no approved DOM workaround.

## Existing verification and limitations

This lead's earlier audit run passed `npm test -- --run tests/platform.test.ts tests/boot.test.ts tests/rewarded-hint.test.ts tests/browser-lifecycle.test.ts`: **68/68 tests, four files**; `npm run typecheck` passed. That was against `926b924` plus then-current working changes, not a fresh test run of base `7dd8448` or pending audio changes. Fixtures validate local contracts, not Meta behavior. Existing warning: Vite's extensionless `./src/branding` config import.

Reused owner evidence: seamless-browser-return handoff reports 84 unique affected tests across its focused passes plus typecheck, including real-Pixi fixtures; no live/hosted/device run. Endless-progression handoff reports all 55 focused progression and 18 Classic tests have green evidence, using isolated reruns for combined-run default timeouts, plus typecheck. That handoff separately reported three sound failures from WAV/M4A expectations/missing WAV fixtures. Concurrent audio work may supersede them: consult its newest outcome rather than treating those failures or their resolution as verified by this lead.

No full suite, fresh builds, browser/device matrix, hosted ads/storage, dashboard access, upload or deployment was performed by this lead. No new checks were run for transfer beyond narrow source/history reads and existence checks.

## External blockers and next-machine sequence

1. Read `docs/PROJECT_MANAGER_HANDOFF.md`, `docs/README.md`, current decisions/questions/domain contract, this handoff and the related outcomes below. Root README/older records contain stale statements; original audit absolute-path links are historical, so locate source by repo-relative path and symbol. Inspect the actual transferred HEAD/status; do not assume the parent transfer commit hash.
2. Restore Node 22.12+ and run `npm ci` using the lockfile. For a first code work unit, use typecheck plus its focused tests; do not launch full suites/both builds/device matrices merely to resume management. `npm run dev` binds localhost; use `--host 0.0.0.0` only for authorized LAN testing. Dependency/build outputs and process environment are machine-local, not transfer evidence.
3. Resume audit unit A first: obtain readable current official Meta JavaScript references and a developer-only hosted session with the app owner. Record actual SDK version/API capabilities, initialize/start/loading, tab return and ad callback traces without personal data/secrets. During the audit, SDK reference/index, quickstart, ads, bundle config and terms returned inaccessible/internal errors; Developer Policies and data-deletion callback returned HTTP 429. No current JS signatures/version, ad errors, pause/resume semantics, storage guarantees/limits or package-size/schema requirements were certified. Old adapters, another game and Meta Unity docs are not a substitute.
4. Define then delegate small recovery/save/ad work units from the audit. Agree migration/conflict policy and progression ownership before implementing gameplay saves; do not promise compare-and-swap or conflict-free multi-device writes from unverified get/set semantics. Personal-best max merging is distinct from exactly-once aggregate counters.
5. Obtain owner/PM inputs: target Meta app/test access, actual placement and nonsecret build configuration; controller/contact, policy/support/deletion URLs and process, event/provider contract, audience classification and commercial asset rights. No dashboard state or credentials have been inventoried here. Do not paste secrets into source or handoffs.
6. Once source is stable and appropriate work is authorized, build a measured, hashed Facebook candidate with verified package requirements, then private hosted smoke, scoped physical Android/iOS interruption/audio/touch/performance checks and two-client save/consent tests. Final full checks, submission and rollback are later release gates; transfer push alone does not establish them.

Official verification targets: `https://developers.facebook.com/docs/games/instant-games/sdk/fbinstant8.0`, SDK index and quickstart under `/docs/games/instant-games/`, `/monetize/ads`, `/bundle-config/`, `/devpolicy/`, and `/docs/development/create-an-app/app-dashboard/data-deletion-callback/`. These are previously attempted targets, not fetched-rule citations. Re-resolve current official destinations if Meta redirects/reorganizes them.

## Files, archives and related handoffs

This lead changed only `docs/handoffs/2026-11-10-facebook-sdk-audit.md` and this transfer document in the repository. It implemented no SDK source/configuration/assets. Existing integration ownership spans `src/platform/{Platform,FacebookPlatform,LocalPlatform}.ts`, `src/application/{Boot,browserLifecycle,features}.ts`, `src/main.ts`, `src/presentation/PixiShell.ts`, `vite.config.ts`, `index.html`, package scripts and their focused tests; coordinate edits with their current owners.

At inspection, independent active work included `src/presentation/GameSound.ts`, `tests/concurrent-match-audio.test.ts`, its outcome and shared decisions. Separately, `art/audio/level-up-penguin/cartoon-v1/`, `cartoon-v2/`, `good graphics/changes.patch` and `scratch/` are transfer archives/auditions/patch evidence, not newly approved runtime integration. Preserve them under the user's all-files transfer instruction; their presence is not a deployment or asset-selection decision. Do not reapply patch/reject archives over current source.

Related repository evidence:

- `docs/handoffs/2026-11-10-facebook-sdk-audit.md`: full findings, source references and units A–G; historical snapshot plus progression addendum.
- `docs/handoffs/2026-11-10-seamless-browser-return.md`: lifecycle implementation and hosted ambiguity.
- `docs/handoffs/2026-11-10-endless-progression.md`: canonical post-10 rules, migration caveat and test details.
- `docs/handoffs/2026-11-10-concurrent-match-audio.md`: separate ongoing audio owner's evidence; consult its final transfer outcome when available.
- `docs/QUESTIONS.md` Q-003/Q-004/Q-005 and `docs/DECISIONS.md` CHZ-004/005/033/043 with later updates.

Only off-repository output from this lead is the optional 8,788-byte `facebook-sdk-audit.canvas.tsx`, at `local-inputs/.codex/visualizations/2026/11/10/01a1c5c1-72a4-7ba1-a626-c22fb48ec62f/facebook-sdk-audit.canvas.tsx` on the old machine. It duplicates the audit overview, has no credentials/network requests, and its preview was never verified. The legacy canvas directory was not provisioned for this workspace; a syntax-check attempt also failed because the installed TypeScript package did not expose the expected transpile API. This canvas is noncritical and will not transfer through the repository; recreate it from the full audit if wanted. No critical Facebook artifact exists only outside the repository.

Transfer documentation is complete. Implementation/release remains dependent on official JS access, owner/dashboard inputs, persistence/recovery decisions and actual hosted/device acceptance; none is fabricated as completed here.
