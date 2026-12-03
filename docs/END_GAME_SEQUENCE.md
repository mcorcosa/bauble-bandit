# Deliberate end-game exit — A-004

Status: implemented and locally reviewed after A-003 completion, 8 November 2026. Animation Director retained ownership and used the same single Sol Low implementation owner. CHZ-028 records authority. Human/device pacing acceptance remains open.

## Required sequence

After all final cascades settle: settled dead board → large animated board-local `No moves left` text, visually related to score numbers → staggered gravity-driven character fall with slight rotation/variation → short empty-board beat → existing popup. Popup retains final score, New Game and Menu. Remove the board-local message before the popup appears so the heading is not duplicated.

## Director timing direction

Use one session-owned terminal presentation clock, with a total target of 4150ms after final replay completion, deliberately longer than the previous direct 2000ms hold:

- 0–650ms: hold the settled dead board; no premature fall or overlay.
- 650–1150ms: board-local Fredoka headline enters with the restrained cream/tonal edging used by score numbers and a readable pop/settle.
- 1150–2150ms: readable headline/board hold.
- 2150–3600ms: all remaining characters fall with acceleration, bounded stagger (roughly 0–425ms) and about 1000ms travel per piece. Small rotation/lateral variation comes from stable cell/identity math, never gameplay RNG. Locks and stars travel with their character, including gray and every skin.
- 3600–4150ms: empty-board beat; headline fades away before the popup gate.
- At 4150ms: existing popup appears with its existing actions/final score; no remaining duplicate headline.

These timing/easing details are Director choices under delegated user authorization, not additional user-authored numbers. Prefer deterministic closed-form accelerated motion over a frame-integrated physics simulation. Keep the board/frame identity; use existing pooled tile views and a bounded text effect. Do not create textures, graphics or timers per frame. The domain remains terminal immediately; animation changes no state, outcome, scoring or RNG.

Reduced motion retains a readable headline followed by character/board fade and the empty beat, without falling or rotation. Keep an exact documented popup gate. Pause freezes every stage, including stagger, headline/fade and beat; same-session view replacement resumes from the session clock. Restart/menu/skin replacement clean resources and prevent duplicated observers/messages.

## Acceptance and evidence

Verify boundary times, large replay overshoot/residual time, pause in every phase, exact popup gate, reduced motion, bounded pool/teardown and all-skin locked/starred/gray exit projection. Inspect one representative normal and one reduced-motion local Pixi proof, labeled synthetic where appropriate. Affected tests and typecheck only; full/build only for a justified shared contract/release requirement. Do not duplicate unchanged green checks.

Outcome destination: `docs/handoffs/2026-11-08-rowshift-end-game-exit.md`. Report compact outcome to authorized primary manager; librarian delivery follows only an authorized route.

## Implementation evidence

[Outcome](../../docs/handoffs/2026-11-08-rowshift-end-game-exit.md) reports renderer-free session timeline/pose helpers, reusable two-layer score-style headline and the existing 42-slot character pool with deterministic accelerated fall/rotation. The session exposes terminal time only after final replay completion, preserving exact residual overshoot/pause. Normal fall releases board clipping and hides the mask graphic; locks, stars and gray remain attached. Reduced motion uses static text/fade with the same 4150ms popup gate. The legacy `GAME_OVER_HOLD_MS` export now aliases the complete sequence duration.

Seven affected files / 53 tests and typecheck pass; no full suite/builds. Director reviewed the [normal](../../docs/handoffs/assets/2026-11-08-rowshift-end-game-normal.png) and [reduced-motion](../../docs/handoffs/assets/2026-11-08-rowshift-end-game-reduced.png) six-stage local Pixi sheets. At 3750ms the board has no visible characters; at 4150ms only the modal heading is visible. The initial normal capture exposed the released-mask rectangle, corrected before final proof/checks. These are synthetic terminal boards in software WebGL, not naturally reached loss/phone/hosted evidence. Source/Vite is ahead of dist. Human/device acceptance remains the next step.
