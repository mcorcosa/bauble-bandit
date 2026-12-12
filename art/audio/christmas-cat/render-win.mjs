// Render only the level-win cue with Node and FFmpeg.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const publicAudio = new URL('../../../public/assets/audio/christmas-cat/', import.meta.url);
const song = fileURLToPath(new URL('stock-7.m4a', publicAudio));
const purr = fileURLToPath(new URL('recordings/cat_purrsleepy_loop.wav', import.meta.url));
const output = fileURLToPath(new URL('win.wav', publicAudio));

// 2:18.428–2:25.428 of the approved stereo master, starting just before the pickup.
// The bass rises through C-sharp and D to G. Preserve the recorded final chord and room.
const cadence = [
  'atrim=start=138.428:duration=7', 'asetpts=PTS-STARTPTS',
  'afade=t=in:d=0.018:curve=hsin', 'afade=t=out:st=6.84:d=0.16:curve=hsin',
];

// Kerzoven, Cat Purr & Meow (CC0), https://opengameart.org/content/cat-purr-meow.
// Center one continuous take. Its throat harmonics remain audible on small speakers.
const breathing = [
  'atrim=start=0.075:duration=5.44', 'asetpts=PTS-STARTPTS',
  'highpass=f=58', 'equalizer=f=238:t=o:w=1.8:g=6.5',
  'equalizer=f=630:t=o:w=1.5:g=4.0', 'lowpass=f=5200',
  'afade=t=in:d=0.28:curve=hsin', 'afade=t=out:st=4.80:d=0.64:curve=hsin',
  'volume=0.64', 'pan=stereo|c0=c0|c1=c0', 'adelay=1500:all=1',
];

const mix = [
  '[0:a]' + cadence.join(',') + '[cadence]',
  '[1:a]' + breathing.join(',') + '[cat]',
  '[cadence][cat]amix=inputs=2:duration=first:normalize=0[win]',
].join(';');

execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', song, '-i', purr,
  '-filter_complex', mix, '-map', '[win]', '-ar', '32000', '-c:a', 'pcm_s16le',
  '-map_metadata', '-1', output]);
