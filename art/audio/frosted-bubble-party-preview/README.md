# Frosted Bubble Party — synthesized SFX preview

Original procedural sounds selected for preview by the user; sonic acceptance and game integration are pending. No reference audio or samples were used. Recreate WAVs with `node compose.cjs` (dependency-free Node), then encode the reel:

```powershell
ffmpeg -y -i frosted-bubble-party-audition.wav -c:a libmp3lame -b:a 160k frosted-bubble-party-audition.mp3
```

Listen to `frosted-bubble-party-audition.mp3` (28 seconds). Sections are separated by silence; this README supplies labels rather than adding spoken announcements:

- 01.0, 02.0, 03.0: ordinary three-match variants A/B/C (115/125/105ms).
- 05.0, 06.2, 07.4: larger four / five-plus / four matches (165/195/165ms).
- 09.5, 10.8: simultaneous three groups, three accents 27ms apart, shared peak cap (190ms total).
- 13.0–15.0, 16.0–18.0: combo ladder 0,+2,+4,+7,+7 semitones, 400ms accent spacing. Rounded body remains fixed; only added tonal layer climbs. Final repetition demonstrates the ceiling.
- 19.5, 20.7: star collection, soft ting then rounded lup (240ms).
- 23.0, 24.5: ice break, muted tonal stress then filtered granular crunch/settling (340ms).
- 26.0: ordinary three-match again for comparison; silence through 28.0.

Individual mono 44.1kHz/16-bit WAVs use those labels: `ordinary-3-a/b/c.wav`, `larger-4.wav`, `larger-5plus.wav`, `simultaneous-3-groups.wav`, `combo-ladder.wav`, `star-collection.wav`, `ice-break.wav`. WAV reel also included.

The palette combines a rounded falling midrange bubble body, quiet short icy tonal accents and softened noise. No long ringing tail. Local deterministic cosmetic seed 110984; ordinary synthesis varies pitch within ±3% and level within ±1dB independently of gameplay. The simultaneous group envelope sums at most three accents and caps the complete sum; all exported clips are capped below −6dBFS. Small endpoint fades reach zero within one PCM least-significant bit. Actual statistics: `render-stats.json`.

These are synthesized drafts. Numerical verification is not an auditory review: test on phone speakers/headphones and alongside music before accepting timbre, perceived loudness or repetition fatigue.
