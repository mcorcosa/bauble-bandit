# Punchy color pops — V2 preview

User correction supersedes the rejected parent-folder sounds: short dry, punchy pops, distinct by actual game color and combo weight. No chimes, musical ladder, reverb or star/ice sounds. Original seeded noise and damped resonant pressure bodies, with sub-millisecond attack, broadband snap and fast decay. High-frequency noise is softened; body preserves phone-midrange presence. Audio has not been auditioned by the agent; acceptance remains pending.

Listen: `punchy-color-pops-v2-audition.mp3`, exactly 20 seconds. All nine colors once, selected repeats, then increasingly full tight double/triple combos. Individual WAVs are mono 44.1kHz/16-bit.

Actual color IDs and order are from `src/domain/index.ts` DEFAULT_COLORS; verified against `src/presentation/BubbleArt.ts`, `PixiBoard.ts` and `PolarArt.ts`. Ninth ID is **gray** (its art texture is named `piece_grey`).

- 0.70s red — `pop-red.wav`, 60ms, rounded medium-low pressure snap.
- 1.55s orange — `pop-orange.wav`, 52ms, tighter midrange snap.
- 2.40s yellow — `pop-yellow.wav`, 39ms, smallest brightest dry pop.
- 3.25s green — `pop-green.wav`, 55ms, hollow midrange body.
- 4.10s blue — `pop-blue.wav`, 67ms, deeper full pop.
- 4.95s purple — `pop-purple.wav`, 64ms, lower textured pop.
- 5.80s cyan — `pop-cyan.wav`, 41ms, tight light snap.
- 6.65s pink — `pop-pink.wav`, 46ms, compact upper-mid pop.
- 7.50s gray — `pop-gray.wav`, 73ms, heaviest lowest pop.
- 9.00/9.75/10.50/11.25s: repeat red/yellow/blue/gray.
- 13.00/14.00/15.00s: `combo-2.wav` / `combo-3.wav` / `combo-4plus.wav` (81/102/118ms).
- 16.40/17.20/18.00s: repeat combo 2/3/4+; silence to 20s.

Color pops cap at −4.44dBFS; combo sums cap at −2.16dBFS. Combo identity comes from tighter multiple pressure snaps and low-mid weight, never a melodic pitch ladder. Offline cosmetic RNG seed 19029, independent of gameplay.

Recreate with `node compose.cjs`, then:

```powershell
ffmpeg -y -i punchy-color-pops-v2-audition.wav -c:a libmp3lame -b:a 160k punchy-color-pops-v2-audition.mp3
```

`render-stats.json` records durations/peaks and exact timeline. Rejected V1 files remain intact one folder above. No runtime integration. Listen on phone/headphones before selecting or revising sounds.
