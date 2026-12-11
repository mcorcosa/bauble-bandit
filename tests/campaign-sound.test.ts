import { afterEach, expect, test, vi } from 'vitest';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { attemptCampaignShift, createCampaignAttempt, type CampaignAttempt, type Shift } from '../src/domain';
import { CampaignBoardAudio } from '../src/presentation/campaignAudio';
import { GameSound } from '../src/presentation/GameSound';

afterEach(() => vi.unstubAllGlobals());
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });

function fixture() {
  const storage = new Map<string, string>();
  const preference = () => ({ getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  class Source {
    buffer = ''; loop = false; playbackRate = { value: 1 };
    start = vi.fn<(at?: number) => void>(); stop = vi.fn(); disconnect = vi.fn();
    gain?: { value: number };
    connect(node: { gain: { value: number } }) { this.gain = node.gain; }
  }
  const sources: Source[] = [];
  const contexts: Context[] = [];
  class Context {
    currentTime = 3; state = 'running'; destination = {}; onstatechange?: () => void;
    constructor() { contexts.push(this); }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
    createBufferSource() { const source = new Source(); sources.push(source); return source; }
    async decodeAudioData(bytes: ArrayBuffer) { return new TextDecoder().decode(bytes); }
    async resume() { this.state = 'running'; }
    async close() {}
  }
  vi.stubGlobal('AudioContext', Context);
  const fetcher = vi.fn(async (url: string) => ({
    ok: true, arrayBuffer: async () => new TextEncoder().encode(url.split('/').pop()).buffer,
  }));
  vi.stubGlobal('fetch', fetcher);
  const sound = new GameSound(preference, true);
  const named = (filename: string) => sources.filter(source => source.buffer === filename);
  return { sound, fetcher, preference, sources, named, contexts };
}

test('one gesture owns one loop across screen changes, explicit mute, overlapping gestures and reload', async () => {
  const { sound, sources, preference, fetcher } = fixture();
  sound.setInterrupted(true); sound.setInterrupted(false);
  expect(fetcher).not.toHaveBeenCalled();
  sound.unlock(); sound.unlock(); await settle();
  expect(sources.map(s => [s.buffer, s.loop])).toEqual([['ambience.wav', true]]);
  expect(fetcher).toHaveBeenCalledTimes(21);
  expect(fetcher.mock.calls.flat().join(' ')).not.toMatch(/penguin|blocked-nuh/);
  sound.stopEffects(); sound.unlock();
  expect(sources[0].stop).not.toHaveBeenCalled();
  sound.setInterrupted(true); sound.unlock(); sound.campaignCue('key');
  expect(sources[0].stop).toHaveBeenCalledOnce();
  sound.setInterrupted(false); sound.setInterrupted(false);
  expect(sources.map(s => s.buffer)).toEqual(['ambience.wav', 'ambience.wav']);
  sound.toggle(); sound.destroy();
  const reopened = new GameSound(preference, true);
  reopened.unlock(); await settle();
  expect(sources).toHaveLength(2);
  reopened.toggle(); await settle();
  expect(sources).toHaveLength(3);
  reopened.destroy();
  expect(sources.every(source => source.stop.mock.calls.length === 1)).toBe(true);
});

test('interruption discards pending action sounds and blocks late loop startup', async () => {
  const { sound, sources, fetcher } = fixture();
  const fetchAsset = fetcher.getMockImplementation()!;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  fetcher.mockImplementation(async url => { await gate; return fetchAsset(url); });
  sound.unlock();
  sound.blocked(() => true);
  sound.campaignWin(() => true);
  sound.setInterrupted(true); release(); await settle();
  expect(sources).toHaveLength(0);
  sound.setInterrupted(false);
  expect(sources.map(s => s.buffer)).toEqual(['ambience.wav']);
  sound.destroy();
});

test('a device interruption cancels playing and scheduled voices, returning with only one ambience', async () => {
  const { sound, named, contexts } = fixture(); sound.unlock(); await settle();
  sound.campaignWin(() => true);
  const [ctx] = contexts;
  ctx.state = 'interrupted'; ctx.onstatechange!();
  expect(named('mrrp.wav')[0].stop).toHaveBeenCalledOnce();
  expect(named('ambience.wav')[0].stop).toHaveBeenCalledOnce();
  ctx.state = 'running'; ctx.onstatechange!(); ctx.onstatechange!();
  expect(named('ambience.wav')).toHaveLength(2);
  expect(named('mrrp.wav')).toHaveLength(1);
  sound.destroy();
});

test('one glass accent per wave rises two semitones, and dense color groups duck under ice and activations', async () => {
  const { sound, named } = fixture();
  sound.unlock(); await settle();
  const event = attemptCampaignShift(createCampaignAttempt(1), row(2, 1)).events.find(e => e.type === 'clear')!;
  const groups = Array(3).fill(event.score!.groups[0]);
  sound.campaignCue('bell');
  for (const cascade of [1, 2, 3, 4]) sound.clear({ ...event, cascade, score: { ...event.score!, groups },
    removed: event.removed.map(piece => ({ ...piece, locked: true })) });
  expect(named('glass.wav').map(s => s.playbackRate.value)).toEqual([1, 2 ** (1 / 12), 2 ** (2 / 12), 2 ** (2 / 12)]);
  expect(named('ice.wav')).toHaveLength(4);
  expect(named('pop-red.m4a')).toHaveLength(12);
  const pops = named('pop-red.m4a').filter(s => !s.stop.mock.calls.length);
  expect(pops.reduce((sum, s) => sum + s.gain!.value, 0)).toBeLessThan(named('bell.wav')[0].gain!.value);
  sound.blocked(() => false); sound.blocked(() => true);
  expect(named('blocked.wav')).toHaveLength(1);
  sound.destroy();
});

test.each([false, true])('a Bell hands off to a Key on the actual second beat, without firing for individual hits (reduced = %s)', async reduced => {
  const { sound, named } = fixture(); sound.unlock(); await settle();
  const initial = createCampaignAttempt(9);
  const state = [column(2, 1), row(2, -1)].reduce((s, move) => attemptCampaignShift(s, move).state, initial);
  const result = attemptCampaignShift(state, row(3, -1));
  const playback = new CampaignPlayback(state, () => true, () => {}, reduced);
  const audio = new CampaignBoardAudio(playback, sound, () => true, () => {});
  playback.observePlayback(audio.observer);
  playback.replay(result);
  while (playback.replaying && !playback.frame.boosterStrike) playback.update(1);
  const frame = playback.frame.boosterStrike!;
  expect(named('bell.wav')).toHaveLength(1); expect(named('key.wav')).toHaveLength(0);
  playback.update(frame.strike.beats[1].startMs - frame.age - 1);
  expect(named('key.wav')).toHaveLength(0);
  playback.update(1); expect(named('key.wav')).toHaveLength(1);
  playback.update(30_000);
  expect(named('key.wav')).toHaveLength(result.events.flatMap(e => e.boosterBlasts ?? []).filter(b => b.kind === 'crossburst').length);
  sound.destroy();
});

test('announces newly completed visible checklist slots once, combining simultaneous slots and suppressing final completion', async () => {
  const { sound, named } = fixture(); sound.unlock(); await settle();
  const opening = createCampaignAttempt(3);
  const first = opening.goals[0];
  const withCounts = (...counts: number[]): CampaignAttempt => ({ ...opening,
    goals: counts.map(collected => ({ ...first, target: 5, collected })) });
  const initial = withCounts(5, 2, 3, 1);
  const playback = new CampaignPlayback(initial, () => true, () => {});
  const audio = new CampaignBoardAudio(playback, sound, () => true, () => {});
  for (const attempt of [initial, withCounts(5, 4, 4, 1), withCounts(5, 5, 5, 2), withCounts(5, 5, 5, 3), withCounts(5, 5, 5, 5)]) {
    audio.display(attempt); audio.display(attempt);
  }
  expect(named('objective.wav')).toHaveLength(1);
  sound.destroy();
});

test('a Lantern activates once and the first frozen victim cracks at contact, with no second crack at wave clear', async () => {
  const { sound, named } = fixture(); sound.unlock(); await settle();
  const state = attemptCampaignShift(createCampaignAttempt(99), column(4, 3)).state;
  const move = attemptCampaignShift(state, row(2, 2));
  const playback = new CampaignPlayback(state, () => true, () => {});
  const audio = new CampaignBoardAudio(playback, sound, () => true, () => {});
  playback.observePlayback(audio.observer);
  playback.replay(move);
  while (playback.replaying && !playback.frame.boosterStrike) playback.update(1);
  const { strike, age } = playback.frame.boosterStrike!;
  const frozen = strike.hits.find(hit => hit.piece.locked)!;
  const earlierCracks = named('ice.wav').length;
  playback.update(frozen.atMs - age - 1);
  expect(named('ice.wav')).toHaveLength(earlierCracks);
  playback.update(1); expect(named('ice.wav')).toHaveLength(earlierCracks + 1);
  playback.update(30_000);
  expect(named('ice.wav')).toHaveLength(move.events.filter(e => e.type === 'clear' && e.removed.some(piece => piece.locked)).length);
  expect(named('lantern.wav')).toHaveLength(1);
  sound.destroy();
});

test.each([false, true])('fresh win and retry each sound once after settlement and terminal restores stay quiet (reduced = %s)', async reduced => {
  const { sound, named } = fixture(); sound.unlock(); await settle();
  const opening = createCampaignAttempt(1);
  for (const moves of [[row(2, 1)], [column(3, -1), row(1, -1), row(0, -1), column(0, -1)]]) {
    const playback = new CampaignPlayback(opening, () => true, () => {}, reduced);
    const audio = new CampaignBoardAudio(playback, sound, () => true, () => {});
    for (const move of moves) {
      playback.replay(attemptCampaignShift(playback.state, move));
      audio.display(playback.state); playback.update(30_000); audio.display(playback.state);
    }
    audio.display(playback.state);
    const reopened = new CampaignBoardAudio(playback, sound, () => true, () => {});
    reopened.display(playback.state);
  }
  expect(named('star-collect.m4a')).toHaveLength(1);
  expect(named('mrrp.wav')).toHaveLength(1);
  expect(named('star-collect.m4a')[0].start).toHaveBeenCalledWith(3);
  expect(named('mrrp.wav')[0].start.mock.calls[0][0]).toBeCloseTo(3.28);
  expect(named('retry.wav')).toHaveLength(1);
  sound.destroy();
});
