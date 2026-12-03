# Companion dialogue transfer — 10 November 2026

## Ownership and working rules

This dedicated lead owns companion dialogue diagnosis, policy, delegation and acceptance. The user required leads to delegate implementation rather than write source themselves. The user approved the latest policy and explicitly requested delegation, an in-chat playable game, and retained logs. Implementation was delegated to `companion_logging`; documentation here is directly authorized lead work. Do not create extra management layers or new chats without authorization. Coordinate ownership of `WarmMorningHud.ts` before any edit: Animation Director also owns puppet/motion work in that file. Preserve unrelated art, audio, platform and gameplay changes. No commits/pushes were performed by this owner. PM reports transfer base `7dd8448`; this document does not claim a subsequent transfer hash.

The current user authorization allows PM to commit/push everything, including previously untracked audition/patch/scratch archives. Such archives are historical material, not proof of runtime integration. This handoff itself does not perform that operation.

## Status and exact feedback history

Human acceptance is **pending**. Earlier green tests repeatedly failed user acceptance. Do not call the dialogue fixed solely from tests.

1. User said companion was too chatty and replies too short. An earlier overcorrection removed ordinary/strong praise and lengthened holds; that was not a final accepted policy.
2. User explicitly requested animated blue `Press for a hint!` during pre-hint button attention. Implemented; preserve it.
3. User said combos stayed stuck through subsequent turns. Accepted-move invalidation was added.
4. User then said only “let’s play” appeared apart from combos. Routine praise and per-move neutral fallback were restored. This historical approach is superseded below.
5. User requested this dedicated owner, then timestamp logging and their own play session. They identified messages visible for very short periods and asked us to observe/investigate.
6. Logs confirmed neutral filler flashes and routine praise interrupted by cascades. User approved the proposed one-result-per-completed-move policy, then requested delegated implementation and another playable test with logs retained.
7. Implemented and reopened in the in-app browser. Latest direct response from this owner invited user to play and say “check logs.” No explicit user acceptance or new post-fix complaint has been received in this chat. The exact previously unspecified issue was resolved diagnostically as the short-lived transitions below; no additional symptom should be invented.

## Approved policy and actual current implementation

All speech remains Pixi canvas content. `WarmMorningHud` keeps session-owned state in a WeakMap and aggregates clear events per authoritative `acceptedMoves` identity.

- New accepted move silently retires the preceding move-local response and clears greeting/idle text when no critical hold owns it. Empty text hides both bubble and balloon. No neutral filler is inserted.
- During shift/cascade replay, clear callbacks aggregate results without speaking. `frame.preview` / `frame.transition` mark replay boundaries; `settleMoveReply()` runs from HUD advance/update after replay ends. No PlaySession edits were needed for this dialogue fix.
- At settlement, emit at most one result: any locked-piece clear gives ice-break praise; otherwise a combo gives its final maximum magnitude; otherwise strong praise when the first clear scores at least 800, ordinary praise otherwise. Combo magnitude remains maximum of cascade depth and simultaneous connected-group count, never a sum.
- No preliminary ordinary praise on a move that later cascades; no incremental numeric combo announcements. Ordinary/strong pools still rotate across eligible completed moves.
- A result suppressed at settlement by hint transaction, terminal state, promotion/level gate or an active higher-priority hold is consumed, not queued for later stale delivery.
- Routine/ice-break holds are 5000 ms; combo hold is `5000 + min(combo - 2, 4) * 400` ms (5000–6600). A new accepted move can end a move-local hold earlier. These are maximum relevance holds, not unconditional minimum reading guarantees. Expiry silently hides the bubble rather than displaying a neutral fallback.
- Idle cadence is 20000 ms, reset on accepted moves/reactions; encouragement is gated out during preview/transition, active reaction, promotion, hint transaction and ready terminal state. Startup still says `Let's play!`. Rejected/full-wrap gestures do not create a new accepted-move identity or clear the current reply.
- Pre-hint exact `Press for a hint!` remains transient, approved blue `0x397bd3`, bounded 1200 ms scale/lift attention animation and static reduced-motion treatment. Actual clues, hint/ad transactions, active critical replies, promotions and terminal dialogue retain priority. Button art/motion is separate ownership.
- Preserve pause/rebuild/session-clock/cleanup behavior and all domain/RNG/scoring/replay/hint/reward/audio contracts. No timers or deferred speech queue were added.

Concurrent artist changes retain `CompanionPuppet`, `CompanionMotion`, speech/motion state and `react`'s fifth dance argument. Those are animation work, not this owner's dialogue redesign. Ice-break calls the dance form; current routine result sets a gentler motion power. Check the artist handoff for its acceptance state. Combo multiplication sign is encoded as `\u00d7` in source/tests after concurrent writers introduced mojibake. Do not replace it with a matching corrupted glyph just to make tests pass.

## Diagnosis and retained evidence

Original instrumented page ID: `2026-11-10T14:34:37.770Z`. ISO log timestamps are UTC; local user timezone is Europe/Bucharest.

- Move 2: `You’ve got this!` appeared at `14:38:31.368Z`, replaced by `2× Combo!` at `14:38:31.486Z`: **118 ms**.
- Five neutral interjections lasted **117–119 ms**. Cause: `PlaySession.end()` commits acceptedMoves before the 130 ms shift replay; old `syncAcceptedMove()` immediately restored neutral before the next clear.
- Move 3: `Nice match!` at `14:38:33.738Z` became `2× Combo!` at `14:38:34.388Z`: **650 ms**. Move 6's `Lovely slide!` likewise lasted about 652 ms.
- Cause: old routine-to-combo upgrade bypassed the nominal five-second hold. A normal next-wave cadence was 190 ms clear + 230 ms collapse + 230 ms refill = 650 ms. Longer hold values alone could not fix these transitions.

The latest test page was reloaded with logging at page ID `2026-11-10T14:48:21.439Z`. Subsequent raw entries show the user played up to move 19; this was discovered while preparing transfer, not yet reviewed with the user. Example: move 19 `2× Combo!` at `14:51:52.518Z`, then empty text at `14:51:57.523Z`, consistent with a five-second expiry. Move 18 shows blank during resolution then `Brilliant!`. These samples support the new flow but are not comprehensive acceptance or a guarantee that every priority transition is readable. Later page IDs contain fresh startup entries; distinguish reloads from dialogue changes within one page.

## Diagnostics and portability

Start local Vite and open `/?companionLog=1`. Logging is DEV-only and opt-in. `CompanionDebugLog.ts` records actual selected/displayed text transitions, including initial/empty text: ISO timestamp, pageId/sequence, sessionMs, previous/new text, acceptedMoves, source, moveReply, reactionMs, combo and hint/promotion/terminal flags.

- Browser console prefix: `[companion]`.
- Browser buffer: `window.__companionLog`, bounded to 1000 entries.
- Local dev endpoint: `POST /__debug/companion-log`; Vite appends JSONL to repository-root `.devserver-companion.log`. Payload bounded to 8 KB; file rotates by truncating above roughly 2 MB. Failures are isolated from gameplay. Endpoint is development middleware, absent from production builds.
- Empty text means intentional hidden balloon, even though diagnostic `source` may say `neutral`; do not count it as a flashed neutral phrase.
- Group by pageId and sort sequence before comparing transitions. SessionMs is the relevant active-session clock; wall time may include background suspension. Same-page adjacent timestamps reveal visible durations only while the page is active.

**Transfer-critical local-only artifact:** `.devserver-companion.log` is ignored by `.gitignore`'s `.devserver*.log` rule. A normal push, even one adding untracked archives, will not transfer it automatically. PM should explicitly preserve/transfer this log if raw before/after evidence is needed. This handoff embeds the essential original evidence so diagnosis survives without it. Browser buffers, console histories and live server sessions are also machine-local. No outside-repository asset is required for dialogue runtime. Artist scratch backup `scratch/artist-motion-patch-backup` is archival, not an active source dependency.

## Changed files and existing verification

Dialogue/logging work touched `src/presentation/WarmMorningHud.ts`, added `src/presentation/CompanionDebugLog.ts`, and added DEV middleware in `vite.config.ts`. Affected tests: `tests/companion-move-relevance.test.ts`, `tests/warm-morning.test.ts`, `tests/pre-hint-companion.test.ts`; copy-pool coverage remains in `tests/warm-companion-copy.test.ts`. No new image/audio assets. Shared files include concurrent owners' changes; do not attribute their entire git diff to this task.

Implementer reported final checks after policy repair and coordinated file freeze:

```sh
npm run typecheck
npm test -- --run tests/companion-move-relevance.test.ts tests/warm-morning.test.ts tests/pre-hint-companion.test.ts tests/warm-companion-copy.test.ts
```

Typecheck passed; four focused files **38/38 passed**. Coverage includes real multiwave replay quiet until one final result, ordinary-before-combo prevention, smaller subsequent combo, ordinary pool rotation without neutral draws, silent expiry/idle cadence, rejected gestures, pause/rebuild aggregation, ice-break precedence and priority discards. Earlier 36/36 contextual-replies evidence describes a superseded policy. No full suite, production build, device matrix or Facebook/hosted verification was run by this owner. The lead visually verified the reloaded in-app board and fresh log entry. Concurrent later source edits may require narrow revalidation; reported results are a point-in-time record, not certification of all transfer changes.

## Next-machine instructions and remaining decisions

1. Read this handoff and current source, then coordinate HUD ownership with Animation Director. Previous overlapping writes erased a settlement call and corrupted Unicode; both owners paused overlap for the final check. Do not replay archived patches over current code.
2. Use the project's documented Node/dependency setup. Start `npm run dev -- --port 5180 --strictPort` (or another free port); open the printed URL with `?companionLog=1` in a visible in-chat browser. Port 5180 was used here, not a required machine setting. Local server must be reachable from that browser; this machine required running Vite outside sandbox networking after an initial connection timeout. Existing server processes/ports do not transfer.
3. Confirm fresh initial JSONL entry before asking user to play. Preserve existing log rather than deleting it; pageId separates runs. Let the user drive. Do not reload/HMR their active session or overlap writes while collecting acceptance evidence.
4. On “check logs,” inspect complete transitions for their page ID, active-time durations and replacements. Verify no neutral prose interjections, no preliminary routine reply followed by combo in one move, only one final result per accepted move, silent expiry and correct priorities. Existing blank intervals during resolution are intentional. Examine actual behavior before changing hold durations.
5. Obtain explicit human acceptance of the settled-result policy as experienced in play. No additional behavior change is authorized solely because a test is green. If the user still sees a problem, identify the exact transition first; distinguish new accepted-move retirement, priority interruption, background time and idle prompting.

Remaining product questions: whether quiet resolution/bubble hiding feels right; whether maximum reading holds are comfortable under fast play; and whether critical/hint/achievement interruptions need separate refinement. No new values or redesign were approved for those questions. No known implementation blocker remains for this subsystem; acceptance and transfer of ignored raw diagnostics remain open.

Related records: `docs/PROJECT_MANAGER_HANDOFF.md`; `docs/handoffs/2026-11-10-companion-pacing.md`; `docs/handoffs/2026-11-10-companion-move-relevance.md`; `docs/handoffs/2026-11-10-companion-contextual-replies.md` (all earlier dialogue policies superseded where conflicting); `docs/handoffs/2026-11-10-pre-hint-companion-prompt.md`; `docs/handoffs/2026-11-10-artist-motion-patch.md`. Current source and this approved policy take precedence over stale descriptions of immediate routine replies and neutral restoration in shared records.
