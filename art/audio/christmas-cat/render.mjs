// Render the original mono masters with Node. All oscillators and noise are generated here.
import { mkdirSync, writeFileSync } from 'node:fs';

const directory = new URL('../../../public/assets/audio/christmas-cat/', import.meta.url);
mkdirSync(directory, { recursive: true });
const tau = 2 * Math.PI;
const sine = cycles => Math.sin(tau * cycles);
const decay = (time, constant) => Math.exp(-time / constant);
const rise = (time, constant) => 1 - decay(time, constant);

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function track(seconds, rate = 32000) {
  return { rate, samples: new Float64Array(Math.round(seconds * rate)) };
}

function layer({ rate, samples }, onset, duration, signal) {
  const start = Math.round(onset * rate);
  const count = Math.min(samples.length - start, Math.round(duration * rate));
  for (let i = 0; i < count; i++) samples[start + i] += signal(i / rate);
}

// Each mode is a separate frequency, relative strength and decay time in seconds.
function strike(sound, onset, base, gain, attack, modes) {
  for (const [ratio, weight, tail] of modes) {
    layer(sound, onset, sound.samples.length / sound.rate, t =>
      gain * weight * rise(t, attack) * decay(t, tail) * sine(t * base * ratio));
  }
}

function bandNoise(rate, low, high, seed) {
  const random = randomSource(seed);
  const slowStep = rise(1 / rate, 1 / (tau * low));
  const fastStep = rise(1 / rate, 1 / (tau * high));
  let slow = 0;
  let fast = 0;
  return () => {
    const white = random() * 2 - 1;
    slow += slowStep * (white - slow);
    fast += fastStep * (white - fast);
    return fast - slow;
  };
}

function brush(sound, onset, duration, gain, band, attack, tail, seed) {
  const noise = bandNoise(sound.rate, ...band, seed);
  layer(sound, onset, duration, t =>
    gain * rise(t, attack) * decay(t, tail) * Math.min(1, (duration - t) / .004) * noise());
}

function write(name, { samples, rate }, ceiling, loop = false) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    if (!loop) {
      const endFade = Math.min(1, (samples.length - 1 - i) / (.018 * rate));
      samples[i] *= .5 - .5 * Math.cos(Math.PI * endFade);
    }
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); // Linear PCM
  data.writeUInt16LE(1, 22); // Mono
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(data.length - 44, 40);
  for (let i = 0; i < samples.length; i++) {
    data.writeInt16LE(Math.round(samples[i] * ceiling / peak * 32767), 44 + 2 * i);
  }
  writeFileSync(new URL(name + '.wav', directory), data);
}

// The first sample continues the filters from the final sample of the loop.
function circularNoise(length, rate, low, high, seed) {
  const next = bandNoise(rate, low, high, seed);
  const noise = Float64Array.from({ length }, next);
  // Blend that continuation back into the original noise over a quarter second.
  const overlap = Math.round(.25 * rate);
  for (let i = 0; i < overlap; i++) {
    const angle = Math.PI * .5 * i / (overlap - 1);
    noise[i] = Math.cos(angle) * next() + Math.sin(angle) * noise[i];
  }
  return noise;
}

function ambience() {
  const sound = track(12, 24000);
  const { samples, rate } = sound;
  const hearth = circularNoise(samples.length, rate, 65, 680, 6);
  const wind = circularNoise(samples.length, rate, 190, 1320, 19);
  const breath = circularNoise(samples.length, rate, 210, 1700, 43);
  for (let i = 0; i < samples.length; i++) {
    const u = i / samples.length;
    const breathing = sine(4 * u + .10 * sine(u) + .06 * sine(2 * u));
    const pressure = .42 + .58 * Math.abs(breathing);
    const phase = 306 * u + .59 * sine(4 * u) + .30 * sine(3 * u) + .11 * sine(9 * u);
    let throat = 0;
    for (let h = 2; h <= 15; h++) {
      const resonance = .20 + Math.exp(-((h - 5.2 - .8 * breathing) ** 2) / 8);
      throat += resonance * sine(h * phase + .016 * h * h) / (1 + .21 * h);
    }
    const pulse = .5 + .5 * sine(phase);
    samples[i] = pressure * (.26 * throat + .36 * pulse * breath[i])
      + (.48 + .10 * sine(3 * u + .12)) * hearth[i]
      + (.12 + .075 * sine(u) + .035 * sine(3 * u)) * wind[i];
  }
  const random = randomSource(90);
  for (let i = 0; i < 38; i++) {
    const onset = .18 + 11.55 * random();
    brush(sound, onset, .064, .035 + random() * .11, [430, 2700], .0014,
      .005 + .009 * random(), 180 + i);
  }
  // Rotate the intact cycle to a quiet sample pair for a soft initial start, too.
  const cost = i => Math.abs(samples[i - 1]) + Math.abs(samples[i]);
  let start = 1;
  for (let i = 2; i < rate / 4; i++) {
    if (cost(i) < cost(start)) start = i;
  }
  sound.samples = Float64Array.from(samples, (_, i) => samples[(i + start) % samples.length]);
  write('ambience', sound, .145, true);
}

ambience();

const glass = track(.239);
strike(glass, .003, 1568, 1, .0038, [[1, 1, .051], [1.009, .23, .046],
  [2.71, .29, .022], [4.06, .09, .011]]);
write('glass', glass, .41);

const blocked = track(.198);
layer(blocked, 0, .198, t => rise(t, .008) * decay(t, .036) *
  sine(92 * t + 3.5 * (1 - decay(t, .026))));
brush(blocked, .004, .138, 1.2, [260, 1450], .006, .031, 31);
brush(blocked, .044, .145, .54, [930, 3900], .012, .031, 17);
for (const onset of [.023, .034, .047, .076]) {
  brush(blocked, onset, .022, .3, [1500, 4900], .001, .004, Math.round(onset * 5000));
}
write('blocked', blocked, .48);

const ice = track(.31);
for (const [onset, pitch, strength] of [[0, 1010, 1], [.013, 1540, .73],
  [.032, 2030, .52], [.059, 2770, .39], [.113, 2310, .23], [.164, 3220, .14]]) {
  brush(ice, onset, .039, strength * 2, [900, 9200], .0006, .0048, pitch);
  strike(ice, onset, pitch, strength, .0007, [[1, .63, .014], [1.83, .4, .022],
    [2.48, .19, .013]]);
}
write('ice', ice, .57);

const landing = track(.183);
strike(landing, 0, 295, 1, .002, [[1, 1, .021], [2.33, .39, .012], [4.82, .22, .009]]);
brush(landing, .005, .081, .79, [660, 2400], .004, .020, 53);
strike(landing, .031, 1920, .38, .0013, [[1, 1, .023], [2.61, .22, .013]]);
write('landing', landing, .45);

const bell = track(.745);
const shell = [[1, 1, .17], [1.016, .34, .15], [2.37, .52, .12], [3.84, .28, .093],
  [5.64, .19, .061], [8.14, .12, .036]];
strike(bell, 0, 466.16, 1, .005, shell);
strike(bell, .027, 468, .245, .002, shell);
brush(bell, .004, .08, .35, [740, 3300], .003, .014, 199);
write('bell', bell, .55);

const key = track(.349);
strike(key, 0, 1130, 1, .0013, [[1, .9, .019], [1.53, .62, .017], [3.36, .31, .023]]);
strike(key, .011, 701, .42, .001, [[1, .8, .012], [4.09, .52, .014]]);
const ribbon = bandNoise(key.rate, 850, 5300, 107);
layer(key, .026, .285, t => {
  const sweep = Math.sin(Math.PI * t / .285) ** 2;
  return ribbon() * .85 * sweep * (.7 + .30 * sine(1800 * t + 3800 * t * t));
});
write('key', key, .52);

const lantern = track(.936);
for (const [onset, pitch, gain] of [[0, 880, .5], [.087, 1174.66, .64],
  [.158, 1479.98, .73], [.223, 1760, .82], [.281, 2349.32, .91]]) {
  strike(lantern, onset, pitch, gain, .005, [[1, 1, .136], [1.005, .19, .145],
    [2.57, .22, .068], [3.89, .10, .032]]);
}
brush(lantern, .021, .37, .23, [1200, 4100], .048, .11, 203);
write('lantern', lantern, .51);

const objective = track(.434);
strike(objective, 0, 2637, 1, .0018, [[1, 1, .084], [1.023, .38, .064],
  [1.71, .36, .046], [2.92, .16, .025]]);
write('objective', objective, .46);

const cat = track(.37);
const air = bandNoise(cat.rate, 360, 1900, 303);
let vocalPhase = 0;
layer(cat, 0, .37, t => {
  const arch = Math.exp(-((t - .203) ** 2) / .0043);
  const trill = sine(24 * t + .12 * sine(3 * t));
  const pitch = 304 + 235 * arch - 75 * t + 10 * trill;
  const opening = Math.sin(Math.PI * t / .37) ** 1.4;
  vocalPhase += pitch / cat.rate;
  let voice = 0;
  for (let harmonic = 1; harmonic <= 15; harmonic++) {
    const hz = harmonic * pitch;
    const muzzle = Math.exp(-((hz - 670 - 330 * opening) ** 2) / 63000);
    const nose = Math.exp(-((hz - 1600 - 480 * arch) ** 2) / 170000);
    voice += sine(vocalPhase * harmonic) * (.44 + .91 * muzzle + .49 * nose) / harmonic;
  }
  return opening * (.8 + .20 * trill) * (voice + .17 * air());
});
write('mrrp', cat, .47);

const retry = track(.726);
const felt = [[1, 1, .095], [2.98, .19, .045], [4.16, .13, .031], [6.8, .035, .019]];
strike(retry, 0, 523.25, 1, .006, felt);
strike(retry, .235, 392, .87, .007, felt);
write('retry', retry, .49);
