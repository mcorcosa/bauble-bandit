# Sound Director transfer — 10 November 2026

## Responsibility and authority

The Sound Director owns audio direction, cue specifications, priorities, acceptance criteria, provenance assessment and implementation review. This is a lead-only role: do not implement code or generate/edit audio in the director chat. Delegate an actual scoped implementation task to a visible project sub-chat using `gpt-6.1-sol`, thinking `low` (Sol Light/Low). The user authorized those implementation chats; do not create speculative tasks. Give each chat narrow files, preserved decisions, focused checks and a reviewable handoff. Overall scope/release priorities belong to the project manager. All game-owned UI remains Pixi canvas.

Keep proposed processing separate from user approval. Technical verification is not listening acceptance, commercial clearance or release readiness. Do not repeat full suites/builds/device matrices/broad research without authorization. For the machine transfer, the user explicitly authorized archiving/committing/pushing everything, including previously untracked auditions, patch and scratch material. That permission does not integrate or approve archival media at runtime. The project manager owns transfer commit/push; this handoff does neither.

Observed repository base: `7dd8448`. At writing, the concurrent-audio source/decision/test/outcome changes and cartoon-v1/v2 directories were still working-tree changes. No future transfer commit hash is claimed. Preserve other owners' active edits.

## Current runtime and confirmed direction

Authority: `docs/DECISIONS.md`, especially CHZ-037 through CHZ-042 and the 10 November concurrent-match entry; current source overrides obsolete packaging details. Root README and old preview README claims can be superseded.

- Match pops: exactly the nine approved V3 recording-derived colors, red/orange/yellow/green/blue/purple/cyan/pink/gray. One pop per authoritative connected scoring group, including separate groups of the same color. No combo-specific cue, pitch ladder or background music. Rejected procedural pop sets and combo previews are history only.
- New lock: approximately 380ms supplied-recording freezing cue, only at actual new-lock application, aligned with the existing visual. Not blocked dragging, restored lock, rebuild or ice break.
- Level achievement: supplied same-character two-honk penguin voice plus original short 0.90s icy jingle, combined master 1.208167s. Trigger once per achievement at settled celebration onset after the star/threshold gate, not early domain promotion or resume/rebuild. Current progression is endless numeric levels; historic MAX wording in older audio records is not authority to restore MAX behavior.
- Locked clear: one 620ms crack/escape mix per wave at rupture after existing 260ms stress, alongside ordinary pops. Crack is 300ms; revised rising 359ms same-source escape call starts 100ms into the mix. Earlier sad delivery was rejected. The replacement's happy/relieved emotion still awaits listening approval.
- Frozen-line refusal: approximately 365ms same-source nonverbal penguin double-accent call at actual resistance creation. Human Zira TTS was rejected. Character similarity takes precedence over literal human words; do not describe this as intelligible speech. No pointermove repetition or restored/rebuilt reaction replay.
- Collection: shine only at actual visual star land (normally after 500ms flight; reduced motion follows immediate land). Full useful 3.5s master decay; star entry is removed. Earlier 700ms truncation/entry variants are archival. A playing collect is not stolen or abruptly gain-ducked by later effects. Explicit mute/pause/background/exit/destroy still stops it.

`src/presentation/GameSound.ts` currently fetches M4A, not WAV, beneath `public/assets/audio/`: `color-pops-v3/pop-<color>.m4a`, `lock-freeze-v1/lock-freeze.m4a`, `level-up-penguin-icy-v1/level-up-penguin-icy.m4a`, `ice-break-penguin-v1/ice-break-penguin.m4a`, `blocked-nuh-uh-v1/blocked-nuh-uh.m4a`, and `star-cues-v1/star-collect.m4a`. Earlier byte-identical WAV packaging assertions do not describe these encoded runtime files. WAV masters/source copies/recipes remain under `art/audio`.

## Latest concurrent-audio trial

Direct request: “Sound - on combos and multiple matches the sound is sequential. lets try to hear them altogether”. User subsequently selected **“Overlap, timed to each cascade”**. This choice is confirmed: each wave's group pops start together; later waves start at their own visible clear while earlier sources may continue. Never collect all future cascade pops at the first clear.

Inspection found baseline concurrency already existed in intent: one `GameSound.clear` call per authoritative wave, one immediate `source.start()` loop, no source-end queue. `ScorePlayback`'s staggered group awards are independent of audio. Loading/decode uses shared parallel loading; each request can await loading/resume, not prior sound completion.

The implemented trial prepares/balances all admitted voices, captures `AudioContext.currentTime` once, and uses that timestamp for the batch. Ordinary clears now forward the supplied validity closure, matching locked clears, so stale events cannot play after deferred decode/resume. Later waves do not stop all older voices.

Capacity remains 16 voices. Pressure evicts oldest ordinary pops only, protecting collection/level/lock/break/refusal; if no ordinary slot can be reclaimed, incoming voices are skipped. Oversized batches release unstarted evictions without calling invalid pre-start `stop()`. Collection is capped at two layers, fixed per-voice gain 0.65, with reserved peak headroom; other effects share normalized weight (ice break 3, others 1), leaving at least 0.48 of that bus budget with two collects. Master gain is 0.65. Bounds can suppress/steal some ordinary pops under extreme load.

**Audible limitation:** no physical old/new listening comparison establishes improvement. Reference pop durations are roughly 181–221ms. Clear animation plus intervening gravity/refill can exceed those durations, so cascades may still sound sequential because earlier pops have naturally ended. No assets were stretched or moved early. Current encoded M4A onset silence was not measured in this trial; no decoder was available in its narrow check. Do not manufacture an audible-fix claim from shared timestamps.

## Lifecycle and ownership boundaries

`PixiShell` captures ordinary pointer down/up to unlock Web Audio, uses shared `PlaySession.observePlayback` across skins and passes producer validity checks. Preference `rowshift.sound.v1` remains device-local. Decode failures/rejected resume can retry on later gestures; unavailable audio never gates gameplay. Mute/screen change/stop invalidate deferred work; destroy aborts fetch, stops sources and closes context. Pause clears sound through shell scene handling.

Ordinary browser hide/blur stops current/pending audio and ticker through `PixiShell.background`; foreground return does not replay old cues and may need the next gesture on mobile. Manual pause remains manual. Facebook SDK-owned interruptions retain separate existing safety behavior; hosted verification remains pending. See the seamless-browser-return handoff. Domain/RNG, scoring, visual/replay clocks, achievement gate and runtime assets were unchanged by this audio trial.

## Files and archival auditions

Latest implementation changes: `src/presentation/GameSound.ts`, `tests/concurrent-match-audio.test.ts`, appended `docs/DECISIONS.md`, and `docs/handoffs/2026-11-10-concurrent-match-audio.md`. Older integration owners include `src/presentation/PixiShell.ts`, `src/application/PlaySession.ts`, progression playback and `tests/game-sound.test.ts` / `tests/star-audio.test.ts`; they were not modified for this trial.

User asked for a more cartoony level voice, then “more cartoonish”. Two art-only candidates exist:

- `art/audio/level-up-penguin/cartoon-v1/`: restrained pitch scoops; user requested a stronger treatment afterward. **Unapproved historical candidate, not runtime.** Contains voice-only and voice+jingle WAV/MP3, current-runtime-then-candidate A/B, `create-cartoon-v1.cjs`, README and provenance JSON. A/B: current 0–1.208s, candidate 1.808–3.016167s.
- `art/audio/level-up-penguin/cartoon-v2/`: stronger elastic pitch scoops/wobble from the same voice, unchanged jingle. **Unapproved candidate; no active-runtime acceptance.** Same artifact types, with v1-then-v2 comparison at 0–1.208167s / 1.808167–3.016333s. Primary audition is `penguin-cartoon-v2-icy-audition.mp3`.

Both candidates keep the 1.208167s combined duration and exact jingle PCM residual. V1 combined peak -4.61dBFS; v2 -5.15dBFS; zero candidate WAV endpoints, successful MP3 decode/no clipping. Recorded before/after hash checks preserved 116 existing audio files for v1 and 125 for v2. Those are prior implementer evidence, not rerun during transfer. MP3 encoding itself is lossy; PCM preservation claims refer to WAV stems/mixes.

Older READMEs describe `art/audio/blocked-nuh-uh/rejected-human-zira`, `art/audio/ice-break-penguin/rejected-sad-v1` and `art/audio/star-cues/superseded-short-collect-v1`, but **those three directories are absent from this checkout**. Their historical preservation cannot be verified or promised for transfer. The user's rejections remain authoritative despite missing files. Existing art-only history includes the star-entry WAV/preview, earlier procedural V1/V2/V3 combo previews and `art/audio/ice-lobby-preview`; do not preload/integrate it. `good graphics/changes.patch` and `scratch/` belong to the broader archival transfer, not sound runtime approval.

## Existing verification and limits

- Final `npm test -- --run tests/concurrent-match-audio.test.ts`: **8/8 pass**. Covers warm same-wave timestamp/duplicate colors, later overlap, cold decode and suspended resume success, stale validity/stop cancellation, dense budget/headroom/essential protection and strict pre-start-stop handling.
- Final `npm run typecheck`: **pass**. Diff check also passed per implementation handoff.
- Earlier affected run `npm test -- --run tests/concurrent-match-audio.test.ts tests/game-sound.test.ts`: existing game-sound **27/30 pass**, with three known stale WAV/M4A fixture failures left untouched: expected WAV fetch, missing runtime level-up WAV, missing runtime collect WAV. These do not justify reverting M4A or blindly changing expectations; a future scoped fixture update must test encoded behavior appropriately.
- Existing extensionless branding-import Vite warning remains. No full suite, new builds, browser/device/hosted run or server restart for this trial. No tests rerun for the user-choice documentation update or transfer handoff. Existing dist outputs may lag source.

## Next-machine instructions and open work

1. Obtain the final transfer revision from the project manager; do not assume base `7dd8448` contains these working changes or auditions. Inspect `git status`, this handoff, the concurrent-audio outcome and latest decisions. Preserve concurrent work.
2. Use the project-required Node version (bootstrap specifies 22.12+), `npm ci`, then start the normal dev server with `npm run dev`. Use its reported URL. For an explicitly requested phone check, bind Vite with `--host 0.0.0.0` and use the new machine's reachable address; old URLs are not portable.
3. Enable sound and make an ordinary board gesture. Audition multiple disconnected groups (including two groups of one color), then a cascade. Confirm visible-wave timing, no delayed stale burst after loading, collection decay beneath later effects, mute/pause/exit, and hide/foreground behavior. Cold start and resumed/suspended audio matter. Human/device judgments remain pending.
4. For changed scheduling code, use the focused concurrent test and typecheck commands above; reuse unchanged green evidence. Do not start release matrices or rebuild old masters implicitly. The known three fixture failures remain separate work.
5. If resuming the cartoony voice request, play existing v2 combined/voice and v1-v2 comparison first. Obtain explicit sonic selection before integrating any candidate; then delegate a narrow M4A integration task preserving jingle, timing, other cues and lifecycle. Do not auto-install v2 from this archival transfer.
6. Commercial provenance remains unresolved for all supplied recordings, including the shared ElevenLabs penguin used in three cues. Hashes/recipes establish lineage, not rights. Assess actual source/licence/account evidence under a scoped task; no clearance is implied by user supply, numeric checks or original jingle composition. Current happy escape/refusal character, loudness/fatigue and device playback also need human acceptance.

## Portable evidence and external dependencies

Current supplied recording copies, masters, previews, recipes and provenance are repository-local under the relevant `art/audio/*/README.md` trees. Runtime M4As and cartoon auditions are repository-local. No critical current sound media is known to exist only outside this repository; commercial-rights evidence is not established here. The three missing historical rejection/supersession directories above would require the old machine/archive to recover, if historical completeness is needed; their external existence is not confirmed. This does not block current runtime or audition transfer. Some old scripts retain original download-path fallbacks: use preserved source copies rather than depending on those obsolete paths.

FFmpeg was a temporary external tool (v1 records imageio-ffmpeg distribution / FFmpeg 9.0.2); that executable is not a portable repository dependency. Existing auditions play without it. If regeneration is later authorized, provide an installed executable via `FFMPEG` for candidate scripts; no need to transfer a machine-specific binary path. **Do not run older `process.cjs` / `compose-jingle.cjs` casually:** some write obsolete runtime WAV copies/provenance into `public/assets/audio`. Modern M4A integration requires a scoped reviewed task.

Related evidence: `docs/PROJECT_MANAGER_HANDOFF.md`; `docs/DECISIONS.md`; `docs/handoffs/2026-11-10-concurrent-match-audio.md`; `docs/handoffs/2026-11-10-seamless-browser-return.md`; `docs/handoffs/2026-11-10-artist-motion-patch.md`; and provenance READMEs under `art/audio`. Historical 9 November links to the old workspace's `../../docs/handoffs` were not transferred; do not claim those reports or proof files are locally available. Their summarized results are historical reports, not fresh validation.
