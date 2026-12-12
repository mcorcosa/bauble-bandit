// Render the campaign effect masters with Node and FFmpeg. Lengths and timing are in seconds.
// impact/*.ogg by Kenney, Impact Sounds (CC0), https://kenney.nl/assets/impact-sounds.
// Source mirror: https://cc0-sounds.exi.software/download/kenney_impactsounds/
// The bauble fracture uses the isolated user-supplied glass break in ice-break-penguin.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const directory = new URL('../../../public/assets/audio/christmas-cat/', import.meta.url);
mkdirSync(directory, { recursive: true });
const rate = 32000;
const tau = 2 * Math.PI;

function randomSequence(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function part(name, seconds, seed) {
  const frames = Math.round(seconds * rate);
  return { name, frames, random: randomSequence(seed), dry: new Float64Array(frames) };
}

function layer(part, onset, duration, signal) {
  const first = Math.round(onset * rate);
  const count = Math.min(part.frames - first, Math.round(duration * rate));
  for (let i = 0; i < count; i++) part.dry[first + i] += signal(i / rate, i);
}

// Decode each original once. Start at its first contact, preserving its attack and fine texture.
const originals = new Map();
function readImpact(filename) {
  if (originals.has(filename)) return originals.get(filename);
  const path = fileURLToPath(new URL(filename, import.meta.url));
  const bytes = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-ac', '1',
    '-ar', String(rate), '-f', 'f32le', '-']);
  const samples = Float64Array.from({ length: bytes.length / 4 }, (_, i) => bytes.readFloatLE(i * 4));
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  if (peak < .0001) throw new Error('Empty impact recording: ' + filename);
  const first = Math.max(0, samples.findIndex(x => Math.abs(x) > peak * .015) - 24);
  const trimmed = samples.subarray(first);
  for (let i = 0; i < trimmed.length; i++) trimmed[i] /= peak;
  originals.set(filename, trimmed);
  return trimmed;
}

// Playback speed, bandwidth and tail damping give each recorded contact its physical scale.
function contact(part, onset, filename, speed, gain, low, high, tail) {
  const src = readImpact(filename);
  const duration = Math.min((src.length - 1) / (speed * rate), tail * 7);
  const fast = 1 - Math.exp(-tau * high / rate);
  const slow = 1 - Math.exp(-tau * low / rate);
  let lo = 0, hi = 0;
  layer(part, onset, duration, (t, i) => {
    const pos = i * speed;
    const k = Math.floor(pos);
    const input = src[k] + (pos-k) * (src[Math.min(k+1, src.length-1)] - src[k]);
    lo += slow * (input - lo);
    hi += fast * (input - hi);
    const end = Math.min(1, (duration - t) / .004);
    return gain * (hi-lo) * Math.exp(-t/tail) * end;
  });
}

// Narrow, independently damped resonances give glass, brass and wood different bodies.
function ring(part, onset, hz, gain, tail, attack = .001) {
  const phase = part.random() * .24;
  layer(part, onset, tail * 9, t => gain * (1 - Math.exp(-t/attack)) *
    Math.exp(-t/tail) * Math.sin(tau * hz * t + phase));
}

// A friction or air stroke sweeps a noise band over time. The envelope carries the gesture.
function stroke(part, onset, duration, lowStart, lowEnd, highStart, highEnd, envelope) {
  let lo = 0, hi = 0;
  layer(part, onset, duration, (t) => {
    const u = t / duration;
    const noise = 2 * part.random() - 1;
    const low = lowStart * (lowEnd / lowStart) ** u;
    const high = highStart * (highEnd / highStart) ** u;
    lo += (1 - Math.exp(-tau * low / rate)) * (noise - lo);
    hi += (1 - Math.exp(-tau * high / rate)) * (noise - hi);
    return (hi-lo) * envelope(u);
  });
}

const arc = u => Math.sin(Math.PI * u) ** 2;

// One short room impulse shared by every performance, with darker late reflections.
function room(dry) {
  const wet = new Float64Array(dry.length + Math.round(.28 * rate));
  wet.set(dry);
  const dull = new Float64Array(dry.length);
  let state = 0;
  for (let i = 0; i < dry.length; i++) {
    state += .34 * (dry[i] - state);
    dull[i] = state;
  }
  const scatter = randomSequence(3242);
  const reflections = [[.014, .124], [.0217, .093], [.0334, -.079], [.0461, .066]];
  for (let i = 0; i < 48; i++) {
    const time = .049 + (i + scatter()) * .0045;
    reflections.push([time, (scatter() < .5 ? -1 : 1) * .046 * Math.exp(-(time - .049) / .069)]);
  }
  for (const [seconds, gain] of reflections) {
    const delay = Math.round(seconds * rate);
    for (let i = 0; i < dull.length; i++) wet[i + delay] += gain * dull[i];
  }
  return wet;
}

function master(part, peakLevel, wings) {
  const dryChannels = wings ? wings.map((wing, channel) =>
    part.dry.map((center, i) => center + wing.dry[i] + .23 * wings[1 - channel].dry[i]))
    : [part.dry];
  const channels = dryChannels.map(dry => room(dry).subarray(0, part.frames));
  const fade = Math.round(.025 * rate);
  let peak = 0;
  for (const samples of channels) {
    for (let i = 0; i < fade; i++) {
      samples[samples.length - fade + i] *= .5 + .5 * Math.cos(Math.PI * i / (fade - 1));
    }
    for (let i = 0; i < samples.length; i++) {
      // Ease only the highest contact transients and remove any boundary discontinuity.
      const attack = Math.min(1, i / (.00065 * rate));
      samples[i] = Math.tanh(1.45 * samples[i]) * attack;
      peak = Math.max(peak, Math.abs(samples[i]));
    }
  }
  const frameBytes = 2 * channels.length;
  const data = Buffer.alloc(44 + part.frames * frameBytes);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(channels.length, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * frameBytes, 28);
  data.writeUInt16LE(frameBytes, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(data.length - 44, 40);
  for (let i = 0; i < part.frames; i++) {
    for (let ch = 0; ch < channels.length; ch++) {
      data.writeInt16LE(Math.round(channels[ch][i] * peakLevel / peak * 32767), 44 + i * frameBytes + 2 * ch);
    }
  }
  writeFileSync(new URL(part.name + '.wav', directory), data);
}

const breakRecording = '../ice-break-penguin/user-supplied-glass-breaking.mp3';
const glassA = 'impact/impactGlass_light_000.ogg';
const glassB = 'impact/impactGlass_light_002.ogg';
const metal = 'impact/impactMetal_light_001.ogg';
const wood = 'impact/impactWood_light_000.ogg';
const felt = 'impact/footstep_carpet_000.ogg';
const snow = 'impact/footstep_snow_000.ogg';
const soft = 'impact/impactSoft_medium_000.ogg';
const jingler = 'impact/impactBell_heavy_001.ogg';

// The real fracture carries the first two impacts. Small, irregular reflections of
// two glass takes land after it, with a lightly pitched rim audible through a cascade.
const glass = part('glass', .439, 113);
contact(glass, 0, breakRecording, 1.10, 1.0, 170, 6600, .22);
ring(glass, .005, 1174.66, .092, .039);
for (const [t, file, speed, level, ringHz] of [
  [.131, glassB, 1.20, .38, 1760], [.198, glassA, 1.04, .27, 2317],
  [.286, glassB, 1.44, .20, 2090], [.349, glassA, 1.29, .105, 2638],
]) {
  contact(glass, t, file, speed, level, 670, 5900, .050);
  ring(glass, t, ringHz, level * .24, .025);
}
master(glass, .57);

// A paw presses down, drags the nap of a mitten, and releases with a tiny felt rebound.
const blocked = part('blocked', .244, 256);
contact(blocked, 0, felt, .88, .91, 85, 1400, .057);
contact(blocked, .010, soft, 1.48, .40, 120, 1150, .029);
stroke(blocked, .006, .148, 150, 320, 1100, 690,
  u => .50 * arc(u) * (.78 + .22 * Math.cos(tau * (4 * u + 2 * u * u))));
ring(blocked, .005, 213, .22, .031, .0045);
master(blocked, .51);

// A single loaded ice sheet splits. The low snap and short noisy micro-cracks are
// quickly damped; the ice has no long high-pitched falling glass fragments.
const ice = part('ice', .231, 74);
contact(ice, 0, wood, 1.78, .92, 130, 7800, .018);
contact(ice, .009, snow, 1.89, .80, 450, 7100, .068);
ring(ice, .001, 308, .30, .014, .0007);
for (const [t, length, level] of [[.001,.008,1.3],[.008,.014,1],[.030,.015,.85],
  [.052,.010,.62],[.079,.012,.50],[.098,.009,.29]]) {
  stroke(ice, t, length, 520, 1320, 8750, 4500, u => level * (1-u)**3);
}
master(ice, .585);

// Blast Bell. The shell speaks first; its swinging pellet and padded low impact
// arrive at the 100 ms ring-to-blast beat, then settle into a short sleigh jingle.
const bell = part('bell', .742, 840);
contact(bell, 0, jingler, 1.32, .95, 140, 5400, .23);
ring(bell, .003, 542, .33, .18, .004);
ring(bell, .004, 1095, .15, .12, .005);
contact(bell, .097, soft, .84, .93, 65, 1750, .060);
layer(bell, .10, .183, t => .32 * (1 - Math.exp(-t / .0035)) *
  Math.exp(-t / .040) * Math.sin(tau * (109*t + 1.35*(1 - Math.exp(-t/.029)))));
for (const [t, speed, touch] of [[.096, 2.67, .38], [.124, 3.19, .43],
  [.179, 2.94, .30], [.237, 2.54, .17]]) {
  contact(bell, t, jingler, speed, touch, 660, 7600, .090);
  ring(bell, t, 693 * speed, touch * .29, .065, .002);
}
ring(bell, .104, 542, .24, .16, .006);
master(bell, .64);

// Cross Key. Close, uneven metal contacts trace the twist. At 100 ms the brass
// ward clicks home; the cross arms then sweep out in opposed directions.
const key = part('key', .451, 532);
contact(key, 0, metal, .69, .66, 310, 4600, .031);
ring(key, .003, 690, .17, .039);
stroke(key, .006, .085, 240, 680, 1250, 3600,
  u => .43 * arc(u) * (.65 + .35 * Math.cos(tau * 3.2 * u)));
contact(key, .040, metal, .84, .24, 590, 3300, .014);
contact(key, .071, metal, .97, .30, 550, 3950, .015);
contact(key, .100, metal, 1.03, 1.05, 380, 6500, .050);
contact(key, .102, wood, 1.30, .41, 90, 1820, .035);
ring(key, .102, 1170, .24, .047);
ring(key, .103, 1675, .13, .036);
const keyArms = [part('left arm', .451, 311), part('right arm', .451, 612)];
for (const [i, arm] of keyArms.entries()) {
  const offset = .108 + i * .023;
  stroke(arm, offset, .182, 380, 1230, 1650, 5400,
    u => .78 * Math.sin(Math.PI * u) ** 1.6);
  stroke(arm, offset + .07, .140, 1350, 330, 4900, 1350, u => .37 * arc(u));
}
master(key, .60, keyArms);

// Swirl Lantern. An ignition puff opens the center. A warm glass bowl sings
// during the twirl, then small, brighter glass reflections fan out at 270 ms.
const lantern = part('lantern', .914, 952);
contact(lantern, 0, soft, 1.13, .56, 95, 2050, .029);
contact(lantern, .006, glassB, .79, .29, 620, 4200, .043);
stroke(lantern, .002, .202, 145, 300, 2280, 920,
  u => .81 * (1 - Math.exp(-29 * u)) * Math.exp(-3.7 * u) * (1-u));
ring(lantern, .017, 392, .28, .17, .033);
ring(lantern, .036, 785, .22, .21, .049);
stroke(lantern, .059, .355, 210, 900, 830, 3200,
  u => .54 * arc(u) * (.76 + .24 * Math.cos(tau * 2.4 * u)));
const reflections = [part('left glass', .914, 802), part('right glass', .914, 953)];
for (const [i, side] of reflections.entries()) {
  const launch = .270 + i * .012;
  for (const [delay, hz, speed, gain] of [[0, 987.8, .83, .39],
    [.065, 1568, 1.01, .28], [.137, 2093, 1.24, .20]]) {
    const t = launch + delay * (1 + .18 * i);
    const detune = 1 + .0034 * i;
    contact(side, t, i ? glassA : glassB, speed * detune, gain * .66, 760, 5500, .063);
    ring(side, t, hz * detune, gain * .75, .132, .012);
    ring(side, t, hz * 2.63 * detune, gain * .14, .056, .005);
  }
  stroke(side, launch, .33, 490, 1580, 1850, 5100, u => .32 * arc(u));
}
master(lantern, .62, reflections);

// The same small felt/wood contact sits under each board entry. Only the sound of
// the moving object changes. Each has one onset and a much shorter tail than its activation.
function boardContact(name, length, seed) {
  const sound = part(name, length, seed);
  contact(sound, 0, felt, 1.18, .51, 140, 1750, .027);
  contact(sound, .004, wood, 1.30, .46, 180, 2600, .032);
  ring(sound, .004, 478, .20, .026, .0028);
  return sound;
}

const landedBell = boardContact('landing-bell', .162, 421);
contact(landedBell, .012, jingler, 2.62, .46, 590, 5100, .039);
contact(landedBell, .031, jingler, 3.07, .26, 810, 4900, .025);
ring(landedBell, .016, 1375, .21, .031);
master(landedBell, .33);

const landedKey = boardContact('landing-key', .119, 422);
contact(landedKey, .009, metal, 1.13, .58, 640, 4800, .022);
ring(landedKey, .011, 1650, .26, .023);
master(landedKey, .255);

const landedLantern = boardContact('landing-lantern', .151, 423);
contact(landedLantern, .012, glassB, 1.12, .52, 690, 4800, .037);
ring(landedLantern, .013, 1568, .32, .036, .002);
master(landedLantern, .241);

// A single small collar tag strikes its ring. Keep its silhouette much shorter than the bell.
const objective = part('objective', .202, 202);
contact(objective, 0, metal, 1.55, .91, 1600, 7800, .047);
ring(objective, .001, 2924, .44, .036);
ring(objective, .0018, 3082, .14, .026);
master(objective, .48);

await import('./render-retry.mjs');

// Render the soundtrack-derived win independently or with the board effects.
await import('./render-win.mjs');
