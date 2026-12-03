# Cartoon v1 — proposed level-up audition

One candidate for Sound Director/user listening. Not accepted or integrated. No auditory review claimed. Production license unverified, inherited from the supplied ElevenLabs penguin recording. No new source, synthetic voice or TTS.

## Auditions

- `penguin-cartoon-v1-voice-audition.mp3`: revised voice alone.
- `penguin-cartoon-v1-icy-audition.mp3`: revised voice with unchanged icy jingle.
- `penguin-cartoon-v1-current-then-candidate-ab.mp3`: 0.000–1.208s current runtime M4A decoded; 1.208–1.808s quiet gap; 1.808–3.016167s candidate. No spoken labels. A retains current AAC coloration; B is derived from the PCM masters. MP3 encoding is common to the reel.

Matching uniquely named WAVs are included for review. All new files are confined to this directory. Existing sources, masters, previews, refusal/escape histories, runtime audio and code are unchanged. Initial git status was clean; no commit made.

## Recipe and provenance

`create-cartoon-v1.cjs` reads the preserved voice master (source recording 8.140–9.420s; existing approximately +1-semitone treatment), then applies linear-interpolated variable playback-rate scoops to two complete call regions. First region 0–0.490s: additional +0.35 to +2.10 semitones; second region 0.640–1.208167s: additional +0.50 to +2.50 semitones. Contour is smoothstep u²(3−2u), evaluated at normalized source position, ratio 2^(semitones/12). Both original call onsets stay fixed; the calls shorten slightly into their existing quiet tails. 96-sample/4ms cosine boundary tapers, unity voice gain, no additional filtering, normalization or formant shaping. This is restrained processing intended to retain the supplied character; its emotional success requires listening.

The jingle is taken as the original combined-master-minus-voice integer PCM residual, preserving its exact samples, gain, notes and onset. This residual equals the isolated original 0.90s jingle PCM exactly (zero LSB error), with zero padding thereafter. Candidate combined-minus-candidate voice also equals that residual exactly. The original files themselves are unchanged. Lossy MP3 previews cannot retain bit-exact stems; preservation is verified in the WAV masters.

Reproduce with Node and FFmpeg: set `FFMPEG` to the executable, then run `node art/audio/level-up-penguin/cartoon-v1/create-cartoon-v1.cjs` from the project root. It writes only the files in this directory. Tool used: temporary imageio-ffmpeg 0.8.1 distribution, FFmpeg 9.0.2; no project dependency changes. Full source/master/runtime SHA256s, protected-file hash inventory, processing settings, output WAV hashes, exact statistics and A/B timeline are in `cartoon-v1-provenance.json`.

## Focused verification

Both candidate masters: stereo 24kHz, 16-bit PCM, 28,996 frames, 1.208166667s, 116,028 bytes, exact-zero first/last stereo frames. Voice peak −5.0780dBFS, RMS −22.3002dBFS; combined peak −4.6105dBFS, RMS −22.0273dBFS. MP3s decode to exactly 28,996 frames, peaks −5.5431/−5.0443dBFS respectively. No sample clipping.

A/B: 72,388 frames, 3.016166667s; WAV peak −4.5137dBFS; decoded MP3 peak −4.9651dBFS. Its first stereo samples are −3/−4 LSB from the unchanged decoded runtime AAC, far below audibility; final samples are zero. This is retained to keep A exact.

SHA256 comparison confirms all 116 pre-existing files under art/audio and public/assets/audio unchanged, including supplied source, level-up masters/current runtime, refusal and escape assets and rejection histories. No full build, suites or device tests were run for this isolated art audition. No emotional acceptance, device listening or production licensing conclusion is implied.
