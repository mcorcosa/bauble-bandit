# Ice Lobby — synthesized draft

Original instrumental preview for Project Rowshift: 84 BPM, 4/4, 32 bars, 91.428571 seconds. Mellow electric-piano extended chords, rounded bass, understated kick/brush/shaker, soft icy pads and sparse glass phrases. Four eight-bar passes have small rhythmic and voicing variations. No reference audio, samples or copied melodies were used. This is a procedural synthesis draft, not a recorded performance or final mastered soundtrack.

- `ice-lobby-synthesized-draft.mp3`: convenient listening preview.
- `ice-lobby-synthesized-draft.ogg`: compact mobile candidate; exact declared duration, stereo Vorbis.
- `ice-lobby-synthesized-draft.wav`: stereo 44.1 kHz / 16-bit PCM loop master.
- `compose.cjs`: deterministic dependency-free Node composer and DSP renderer.
- `render-stats.json`: numerical render evidence.

Run `node compose.cjs` here to recreate the WAV and statistics. Encode previews with:

```powershell
ffmpeg -y -i ice-lobby-synthesized-draft.wav -c:a libmp3lame -b:a 160k ice-lobby-synthesized-draft.mp3
ffmpeg -y -i ice-lobby-synthesized-draft.wav -c:a libvorbis -q:a 3 ice-lobby-synthesized-draft.ogg
```

Notes and effects are accumulated circularly across the complete loop; pad/reverb/delay tails wrap rather than being cut off. Do not add a start/end fade to the loop master. Actual gapless playback depends on the decoder/player; MP3 is a listening preview. No game integration or settings changes are included. Audition on speakers/headphones and in a repeating player before accepting tone, loudness or the loop by ear.
