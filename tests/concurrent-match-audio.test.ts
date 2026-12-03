import { afterEach, expect, it, vi } from 'vitest';
import { GameSound } from '../src/presentation/GameSound';
import { createGame } from '../src/domain';
import type { ResolutionEvent } from '../src/domain';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const wave = (colors: string[]) => ({ type: 'clear', removed: colors.map((color, i) => ({ id: String(i), color })), score: { groups: colors.map((_, i) => ({ ids: [String(i)] })) } } as unknown as ResolutionEvent);
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
function fixture() {
  let clock = 10;
  const sources: { buffer: unknown; start: ReturnType<typeof vi.fn<(when: number) => void>>; stop: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; onended?: () => void }[] = [];
  const gains: { value: number }[] = [];
  class Audio {
    state = 'running'; destination = {};
    get currentTime() { return clock++; }
    createGain() { const gain = { value: 1 }; gains.push(gain); return { gain, connect: vi.fn(), disconnect: vi.fn() }; }
    createBufferSource() {
      const source = { buffer: null as unknown, start: vi.fn((_when: number) => { expect(gains.slice(1).every(g => g.value <= 1)).toBe(true); }), stop: vi.fn(() => { if (!source.start.mock.calls.length) throw new Error('stop before start'); }), connect: vi.fn(), disconnect: vi.fn(), onended: undefined as (() => void) | undefined };
      sources.push(source); return source;
    }
    async decodeAudioData() { return {}; }
    resume = vi.fn(async () => { this.state = 'running'; });
    close = vi.fn(async () => {});
  }
  const contexts: Audio[] = [];
  vi.stubGlobal('AudioContext', class extends Audio { constructor() { super(); contexts.push(this); } });
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  return { sound: new GameSound(), sources, gains, contexts };
}
it('balances every group including duplicate colors before a shared timestamp; later waves overlap', async () => {
  const f = fixture(); f.sound.unlock(); await settle();
  f.sound.clear(wave(['red', 'blue', 'red']));
  expect(f.sources.map(s => s.start.mock.calls[0][0])).toEqual([10, 10, 10]);
  expect(f.gains.slice(1).map(g => g.value)).toEqual([1/3, 1/3, 1/3]);
  f.sound.clear(wave(['blue']));
  expect(f.sources[3].start).toHaveBeenCalledWith(11);
  expect(f.sources.every(s => s.stop.mock.calls.length === 0)).toBe(true);
  f.sound.destroy();
});
it.each([['decode', false], ['decode', true], ['resume', false], ['resume', true]] as const)('cancels pending %s clears, foreground stop=%s', async (pending, stop) => {
  const f = fixture(); f.sound.unlock(); await settle(); const ctx = f.contexts[0];
  let finish!: () => void;
  if (pending === 'decode') {
    // A fresh instance keeps its initial decode pending.
    f.sound.destroy(); f.sound = new GameSound();
    const resolvers: (() => void)[] = [];
    vi.spyOn(AudioContext.prototype, 'decodeAudioData').mockImplementation(() => new Promise<AudioBuffer>(resolve => { resolvers.push(() => resolve({} as AudioBuffer)); }));
    f.sound.unlock(); await settle(); finish = () => resolvers.forEach(resolve => resolve());
  } else {
    ctx.state = 'suspended'; ctx.resume.mockImplementationOnce(() => new Promise<void>(resolve => { finish = () => { ctx.state = 'running'; resolve(); }; })); f.sound.unlock();
  }
  let current = true; f.sound.clear(wave(['red']), () => current); current = false;
  if (stop) { f.sound.clear(wave(['blue'])); f.sound.stop(); }
  finish(); await settle();
  expect(f.sources).toHaveLength(0); f.sound.destroy();
});
it('bounds dense waves while preserving collections and essential cues with normalized headroom', async () => {
  const f = fixture(); f.sound.unlock(); await settle();
  f.sound.starCollect(() => true); f.sound.starCollect(() => true);
  f.sound.levelUp(() => true); f.sound.blocked(() => true);
  const board = createGame(1).board;
  f.sound.lock(board, { type: 'lock', added: [{ ...Object.values(board.pieces)[0], locked: true }] } as unknown as ResolutionEvent);
  f.sound.clear({ ...wave(['red']), removed: [{ id: '0', color: 'red', locked: true }] } as unknown as ResolutionEvent);
  f.sound.clear(wave(Array(30).fill('blue')));
  const live = f.sources.filter(s => s.start.mock.calls.length && !s.stop.mock.calls.length);
  expect(live).toHaveLength(16);
  expect(f.sources.slice(0, 6).every(s => !s.stop.mock.calls.length)).toBe(true);
  expect(f.gains.slice(1, 3).map(g => g.value)).toEqual([.45, .45]);
  const ordinaryGain = live.reduce((sum, s) => sum + (f.sources.indexOf(s) < 2 ? 0 : f.gains[f.sources.indexOf(s) + 1].value), 0);
  expect(ordinaryGain).toBeCloseTo(.64);
  f.sound.destroy();
});


it.each(['decode', 'resume'] as const)('starts two still-current waves after shared %s without waiting for source ends', async pending => {
  const f = fixture();
  const resolvers: (() => void)[] = [];
  vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { resolvers.push(() => resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })); })));
  if (pending === 'resume') {
    f.sound.unlock(); resolvers.forEach(resolve => resolve()); await settle(); resolvers.length = 0;
    const ctx = f.contexts[0]; ctx.state = 'suspended';
    ctx.resume.mockImplementationOnce(() => new Promise<void>(resolve => { resolvers.push(() => { ctx.state = 'running'; resolve(); }); }));
  }
  f.sound.unlock(); f.sound.clear(wave(['red', 'red'])); f.sound.clear(wave(['blue', 'green']));
  expect(f.sources).toHaveLength(0); resolvers.forEach(resolve => resolve()); await settle();
  expect(f.sources.map(source => source.start.mock.calls[0][0])).toEqual([10, 10, 11, 11]);
  expect(f.sources.every(source => !source.stop.mock.calls.length)).toBe(true); f.sound.destroy();
});

