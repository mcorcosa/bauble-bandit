# V3 — derived from the supplied pop recording

This replaces the rejected procedural interpretation with the user's actual recording as source material. **Derived from user-supplied recording; production license unverified.** No game integration; sonic acceptance pending. The agent has inspected waveforms/envelopes numerically, not listened.

Source: `local-inputs/Downloads/dragon-studio-pop-402324.mp3`, copied byte-identically as `user-supplied-dragon-studio-pop-402324.mp3` (23,040 bytes). SHA256 `bb343a49535045ee3350f30fe01848ce8f933b1394710a71069c96435116af54`. Stereo 48kHz source decodes to 720ms. Main pop begins around 188ms. The selected 172–375ms region preserves the transient, body and quiet tail (203ms); a later isolated near-703ms low-level artifact after substantial silence is excluded. Five-millisecond RMS blocks at −60dBFS identify activity; 40ms continuous quiet ends the event. An 8ms lead and 20ms tail margin plus 1ms/5ms boundary fades protect edges.

Reference and variants share the same gain reduction to accommodate source decoded overshoots, rather than independently peak-normalizing them. Per-color level changes are within 0.46dB; speed/pitch changes are only −2 to +2 semitones (maximum speed 1.1225×). These deliberately stay near the real recording. The lowest color retains a little more weight, highest colors a slightly tighter pop. No new synthesizer timbre, chime or reverb.

Listen: `reference-pop-v3-audition.mp3`, 22 seconds. Stereo 48kHz individual WAVs and full WAV reel also included.

- 0.50s: `reference-trimmed.wav` (203ms), actual supplied pop, safely gain-adjusted.
- 2.00s: `pop-red.wav`, unchanged pitch.
- 3.25s: `pop-orange.wav`, +0.7 semitones.
- 4.50s: `pop-yellow.wav`, +2 semitones.
- 5.75s: `pop-green.wav`, −0.5 semitones.
- 7.00s: `pop-blue.wav`, −1.5 semitones.
- 8.25s: `pop-purple.wav`, −1 semitone.
- 9.50s: `pop-cyan.wav`, +1.5 semitones.
- 10.75s: `pop-pink.wav`, +1 semitone.
- 12.00s: `pop-gray.wav`, −2 semitones.
- 14.50s: `combo-2.wav`, original-pop layers offset 35ms.
- 16.00s: `combo-3.wav`, offsets 0/30/65ms.
- 17.50s: `combo-4plus.wav`, offsets 0/25/55/90ms.
- 20.00s: trimmed reference again; silence to 22s.

Color IDs match inspected domain DEFAULT_COLORS and presentation palettes, including ninth color `gray` (art `piece_grey`). Exact durations/peaks/gain/mapping appear in `render-stats.json`. Combo sums are capped at −2.05dBFS; no melodic ladder. Reference maximum is −4.15dBFS and variants remain close in gain. No source audio was synthesized or replaced.

Recreate with `node compose.cjs` (Node and ffmpeg on PATH). The script reads the preserved source copy; original download is needed only if that copy is absent. It performs decoding, envelope trim, interpolation for mild pitch/speed shifts, bounded combo mixing, WAV writing and MP3 export. Audition and select before runtime implementation; no production licensing conclusion is made.
