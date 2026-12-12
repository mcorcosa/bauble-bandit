// Render one recorded, downward-bending loss meow with Node and FFmpeg.
// Kerzoven, "Cat Purr & Meow" (CC0): https://opengameart.org/content/cat-purr-meow
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('recordings/cat_mewpurr.wav', import.meta.url));
const output = fileURLToPath(new URL('../../../public/assets/audio/christmas-cat/retry.wav', import.meta.url));
const rate = 32000;
const duration = 1.67;

// Analyze some extra sound on each side so the first and last vowel cycles are complete.
// Center the audible grains on the voiced passage at 0.325–0.633 s.
const contextStart = .29;
function decode(extraFilters = '') {
  const filters = 'atrim=start=0.29:end=0.71,asetpts=PTS-STARTPTS,aresample=32000,' +
    'highpass=f=195,treble=f=3200:g=-2.3,lowpass=f=5300' + extraFilters;
  const bytes = execFileSync('ffmpeg', ['-v', 'error', '-i', source, '-af', filters,
    '-ar', String(rate), '-ac', '1', '-f', 'f32le', '-']);
  return Float64Array.from({ length: bytes.length / 4 }, (_, i) => bytes.readFloatLE(i * 4));
}

const voice = decode();
const tracking = decode(',bandpass=f=525:t=h:w=120,bandpass=f=525:t=h:w=120');
const marks = [];
for (let i = 1; i < tracking.length; i++) {
  if (tracking[i - 1] <= 0 && tracking[i] > 0) {
    // Fractional positive crossings mark the same phase of the recorded vowel.
    marks.push(i - tracking[i] / (tracking[i] - tracking[i - 1]));
  }
}

function smoothstep(fraction) {
  const x = Math.max(0, Math.min(1, fraction));
  return x * x * (3 - 2 * x);
}

// Pitch-synchronous overlap-add. Each short grain plays at its original sample rate,
// retaining the mouth resonances. Spacing those grains sets pitch independently of length.
const samples = new Float64Array(Math.round(duration * rate));
const weights = new Float64Array(samples.length);
let mark = 1;
let center = 0;
while (center < samples.length) {
  const t = center / rate;
  const sourcePos = rate * (.325 - contextStart + t / duration * (.633 - .325));
  while (mark + 2 < marks.length && sourcePos > (marks[mark] + marks[mark + 1]) / 2) mark++;
  const period = (marks[mark + 1] - marks[mark - 1]) / 2;
  if (!(period >= rate / 680 && period <= rate / 360)) throw new Error('Unreliable vowel pitch mark');

  const pitchRatio = .965 - .212 * smoothstep((t - .39) / 1.02);
  const outputPeriod = period / pitchRatio;
  const radius = 1.34 * outputPeriod;
  for (let j = Math.max(0, Math.ceil(center - radius)); j <= Math.min(samples.length - 1, center + radius); j++) {
    const offset = j - center;
    const sourceIndex = marks[mark] + offset;
    const i = Math.floor(sourceIndex);
    const value = voice[i] + (sourceIndex - i) * (voice[i + 1] - voice[i]);
    const weight = .5 + .5 * Math.cos(Math.PI * offset / radius);
    samples[j] += weight * value;
    weights[j] += weight;
  }
  center += outputPeriod;
}

const pcm = Buffer.alloc(samples.length * 4);
for (let i = 0; i < samples.length; i++) {
  const t = i / rate;
  const attack = smoothstep(t / .073);
  const release = smoothstep((duration - t) / .42);
  pcm.writeFloatLE(samples[i] / weights[i] * attack * release, i * 4);
}

// Center the sole voice on both channels to match the game's stereo playback path.
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(rate), '-ac', '1',
  '-i', 'pipe:0', '-af', 'acompressor=threshold=0.19:ratio=1.6:attack=10:release=100,' +
  'volume=-4.07dB,pan=stereo|c0=c0|c1=c0', '-c:a', 'pcm_s16le', '-map_metadata', '-1', output],
  { input: pcm });
