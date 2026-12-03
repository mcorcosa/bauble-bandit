# Cartoon v2 — stronger proposed audition

User found v1 insufficiently cartoonish. This is ONE stronger candidate, pending listening; no auditory review or user acceptance claimed. Production license remains unverified. Same supplied ElevenLabs penguin and complete two-honk performance; no TTS, replacement voice or additional sounds. Runtime, original masters, v1 and rejection histories remain unchanged.

## Auditions and timeline

- `penguin-cartoon-v2-voice-audition.mp3`: stronger voice alone.
- `penguin-cartoon-v2-icy-audition.mp3`: stronger voice with unchanged icy jingle.
- `penguin-cartoon-v2-v1-then-v2-ab.mp3`: v1 combined 0–1.208167s, silence 1.208167–1.808167s, v2 combined 1.808167–3.016333s. No spoken labels. Both sides use their PCM masters at original gain with a common final MP3 encode.

Matching WAVs, `create-cartoon-v2.cjs` and `cartoon-v2-provenance.json` are included here. All new files are confined to this directory. Before work git showed only the existing untracked cartoon-v1 directory; it is preserved. No commit.

## Exact processing

Derived directly from the existing voice master, not from the v1 derivative. Preserve the same two region anchors, 0 and 0.640s, and complete source intervals 0–0.490s / 0.640–1.208167s. Variable playback-rate linear interpolation changes both pitch and natural formants, intended to produce a brighter, squeakier cartoon timbre. Calls finish earlier into their existing quiet tails; no source envelopes are replaced. Final cue stays 28,996 frames, 1.208166667s.

Additional pitch relative to approved master: first base scoop +3.0→+6.2 semitones, second +3.4→+6.7. Each uses smoothstep u²(3−2u), plus 0.9*sin(6*pi*u)*sin(pi*u) semitone bounce and a +0.8*exp(-((u−0.68)/0.10)^2) semitone overshoot. Here u is normalized source position within each call. Actual contour ranges approximately +2.858→+6.877 and +3.273→+7.360 semitones. The master already has approximately +1 semitone relative to the source. Playback ratio is 2^(semitones/12). Same 96-sample/4ms cosine boundary taper as v1, unity voice gain, no normalization, added filter, distortion or independent formant processor. Emotional and character similarity require listening.

Jingle is exact original combined-minus-voice integer PCM at unity gain, unchanged notes/onsets/samples. This residual equals the isolated original 0.90s jingle (zero LSB difference), then silence. Candidate mixed PCM minus candidate voice reproduces that residual with zero LSB error. Lossy audition MP3s are for listening; exact preservation applies to WAV PCM.

Reproduce from project root with `FFMPEG` set to an installed executable: `node art/audio/level-up-penguin/cartoon-v2/create-cartoon-v2.cjs`. Reuses the previously available temporary FFmpeg 9.0.2; no install, dependency or application changes. Writes only within this directory. JSON records original source SHA256, master/runtime hashes, all 125 protected existing audio-file hashes, exact settings, output WAV/MP3 SHA256s, statistics and A/B timeline.

## Focused evidence

Voice and combined WAVs are stereo 24kHz/16-bit, 116,028 bytes each, 28,996 frames, exact zero first/last stereo frames. Voice peak −5.1100dBFS/RMS −23.1473dBFS; combined peak −5.1516dBFS/RMS −22.8176dBFS. Their MP3s decode successfully to exactly 28,996 frames with peaks −5.5345/−5.5581dBFS. No sample clipping.

A/B is 72,392 frames / 3.016333333s, exact zero WAV endpoints; WAV peak −4.6105dBFS, decoded MP3 peak −5.0443dBFS, decoded length exactly 72,392 frames.

All 125 pre-existing files under art/audio and public/assets/audio passed before/after SHA256 equality, including v1, sources, masters, current M4A, refusal/escape assets and rejected material. No suites, builds, device tests or gameplay changes. User listening and production license clearance remain pending.
