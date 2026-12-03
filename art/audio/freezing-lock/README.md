# Lock-freeze cue

Derived from the user's actual `tanweraman-ice-freezing-445024.mp3` recording; **production license unverified**. Source preserved byte-identically here (54,720bytes, stereo24kHz/2.736s). SHA256 `80aad7373286f2515c562a5f56ab2e3b9349ded01e1accd2e0d11e63a9fa4a11`.

Preview: `lock-freeze-preview.mp3`. Runtime/master: `lock-freeze.wav`, **380ms**, stereo24kHz/16-bit, **36,524bytes**. Source segment **0.700–1.080s**, natural speed, no synthesis. Selected after100ms RMS inspection: this denser freezing material is around−30 to−27dBFS versus the sparse initial0.15–0.53s region at roughly−48 to−37dBFS. Selection is based on envelope evidence, not claimed listening.

Processing: trim,90Hz highpass,7.5kHz lowpass,4ms attack/35ms exit fades, shared amplitude scaling with−7dBFS peak ceiling (actual RMS−29.06dBFS), exact zero stereo endpoints. No chime/wood/pop replacement. Reproduce with `node process.cjs` (Node/ffmpeg). Script writes preview/runtime WAV and provenance; source path is needed only if preserved copy is absent.

Runtime copied byte-identically to `public/assets/audio/lock-freeze-v1/lock-freeze.wav`. Exact hashes/settings: `provenance.json`. Used only at new-lock replay onset, aligned with400ms freeze animation; no blocked-drag/break/restored-lock/rebuild sound. Existing saved mute, gesture unlock and cancellation apply. Human listening/device loudness acceptance remains pending.
