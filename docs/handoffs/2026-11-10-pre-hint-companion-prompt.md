# Pre-hint companion prompt - 10 November 2026

Implemented the manager-relayed exact user request in WarmMorningHud. The existing session.hintAttention controls a transient `Press for a hint!` display; actual clues are excluded. The prompt never enters stored dialogue, react(), a copy pool or a deferred queue.

Motion choice: 1200ms cosine cycle from scale 1.00 to 1.06 with at most 2 logical px upward lift, centered on the existing balloon text anchor. Same font/size/wrapping/balloon placement; semibold 600, shared approved button-face blue 0x397bd3. No fade, blink or rotation. Reduced motion is static scale 1, zero lift and the same blue semibold text. Phase derives from the existing session observer age, including same-session reconstruction.

Priority/reset: explicit hint/ad strings, actual clue, achievement, terminal and active noteworthy/blocked/new-lock reading holds override the prompt. Existing hintAttention handles pause, accepted moves, disposal and board lifecycle. Paused reconstruction cannot show it; resumed reconstruction derives the current phase. Text/style/scale/offset restore on the next normal HUD update; reactions restore immediately through paintBubble. This HUD already receives the shell's normal update after lifecycle/input changes. No shell/platform/domain edits were needed.

One guarded display-text owner prevents base-copy/prompt toggling each frame. A cached style key changes text styling only on semantic transitions; frame work changes existing transforms. No timers, display objects, textures or graphics allocated per frame. Existing circular button paint/motion is preserved, except substituting its identical face color with the narrowly scoped shared constant. Ordinary-match silence, idle rotation at 20s, 5s+ noteworthy holds, hint/reward rules and audio remain unchanged.

Verification:
- `npm test -- --run tests/pre-hint-companion.test.ts tests/warm-morning.test.ts`: 22/22 passed after final source edit.
- Unchanged `tests/hint-attention.test.ts` and `tests/warm-companion-copy.test.ts`: 9/9 passed during the four-file focused run; reused after display-only cleanup.
- `npm run typecheck`: passed.
- New regressions cover exact copy/blue/weight, normal phase and bounds, reduced static pose, bounded child count, no stable-frame text writes, rebuild phase, pause/rebuild/resume, fresh session, accepted move and actual clue, noteworthy/blocked/new-lock holds, transactions, celebration, terminal and style reset.

No full suite, build, install, dev-server restart, browser proof or physical-device checks. Existing Vite extensionless branding import warning remains. Human playtest for readability, attention strength and phone feel is outstanding. No commits. Preserve unrelated active changes in this shared checkout.

## Director review

Director final review accepts the technical implementation and focused verification after inspecting paintBubble/update/advance, the shared blue constant, regression tests and this handoff. The single guarded text owner resolves the interim frame-churn finding; priority/reset, reduced motion and session-phase behavior match the authorized scope. Review reuses the final 22 HUD tests, 9 unchanged attention/copy tests and passing typecheck; no reruns or source changes were required. Human readability, attention strength and phone feel remain pending. No rendered proof is claimed.
