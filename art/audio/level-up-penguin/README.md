# Level-up penguin voice

Current addition9November2026: user requests a SHORT happy ICY jingle alongside existing voice. Current runtime route is `public/assets/audio/level-up-penguin-icy-v1/level-up-penguin-icy.wav`; voice-only asset below remains preserved history. `compose-jingle.cjs` creates original four-note E-major-pentatonic E5/G#5/B5/C#6 glass/mallet flourish at0/.12/.25/.40s, softened by double4.3kHz lowpass, no reverb. Isolated jingle0.90s: `icy-jingle-preview.mp3`; combined1.208167s: `level-up-penguin-icy-preview.mp3`.

Voice gain stays exactly1. Jingle peak−20.32dBFS supports honk; combined peak−4.50dBFS/RMS−21.63dBFS,116,028bytes. PCM sum matches unchanged voice plus jingle within1LSB; original honk SHA unchanged. Reproduce with `node compose-jingle.cjs`. Full inherited provenance/hashes in jingle-provenance.json. Existing hook/timing/pops/freeze/lifecycle unchanged; human auditory acceptance pending.

Actual user-supplied ElevenLabs male penguin `Hoooonk!` recording, preserved byte-identically as `user-supplied-penguin-honk.mp3` (321,036bytes). **Production license unverified.** Source SHA256 `91bc684f566e426bd70dfadf4efd98fa008c1163f0b6cba1ec97744e98ba29bb`. Exact original download path is retained in `process.cjs`; no prefix/first-match lookup.

Listen: `level-up-penguin-preview.mp3`. Master/runtime: `level-up-penguin.wav`, **1.208167s**, stereo24kHz/16-bit, **116,028bytes**. Source region **8.140–9.420s** includes two adjacent complete voiced envelopes at8.159–8.599s and8.859–9.369s separated by a natural quiet beat. These bounds come from source silence/envelope analysis, not claimed auditory listening. Both voice rises/falls and second accent remain; no random transient or synthetic replacement.

Recipe: natural source excerpt, gentle **+1semitone /1.05946×** rate, resample24kHz,100Hz highpass/6.5kHz lowpass,8ms entry/40ms exit fades. Peak−5.04dBFS, RMS−21.88dBFS, exact zero stereo endpoints. Reproduce with `node process.cjs` (Node/ffmpeg). Writes WAV, MP3, runtime copy and provenance hashes; preserved source copy is sufficient after original download disappears.

Installed at `public/assets/audio/level-up-penguin-v1/level-up-penguin.wav`. Plays only when settled board-wide level/MAX presentation actually begins after star/threshold work; session-owned identity prevents pause/rebuild repetition. Saved sound preference and gesture/decode-resume safeguards apply; late decoding after visual expiry is discarded. No ordinary-match/MAX-star-repeat sound or combo/music change. Human/device listening/relative-loudness acceptance pending.
