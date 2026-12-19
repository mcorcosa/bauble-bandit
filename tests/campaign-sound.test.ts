import { afterEach, expect, test, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { attemptCampaignShift, createCampaignAttempt, type CampaignAttempt, type Shift } from '../src/domain';
import { LEGACY_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
import { CampaignBoardAudio } from '../src/presentation/campaignAudio';
import { GameSound } from '../src/presentation/GameSound';
import { projectTiles } from '../src/presentation/playProjection';
import { eventDuration } from '../src/application/PlaySession';
import { SHELL_SPLIT_MS } from '../src/presentation/baubleBreakTiming';

afterEach(() => vi.unstubAllGlobals());
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });

function fixture() {
  const storage = new Map<string, string>();
  const preference = () => ({ getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  class Source {
    context = { currentTime: 3 };
    buffer = ''; loop = false; playbackRate = { value: 1 };
    onended?: () => void;
    start = vi.fn<(at?: number) => void>(); stop = vi.fn(); disconnect = vi.fn();
    gain?: { value: number };
    connect(node: { gain: { value: number } }) { this.gain = node.gain; }
  }
  const sources: Source[] = [];
  class Media {
    private url = '';
    get src() { return this.url; }
    set src(url: string) { this.url = url; this.ended = false; this.currentTime = 0; this.paused = true; }
    ended = false; paused = true; currentTime = 0;
    onended?: () => void;
    play = vi.fn(async () => { this.paused = false; });
    pause() { this.paused = true; }
    load() {}
    removeAttribute() { this.src = ''; }
    end() { this.paused = true; this.ended = true; this.onended?.(); }
    constructor() { media.push(this); }
  }
  const media: Media[] = [];
  vi.stubGlobal('Audio', Media);
  const contexts: Context[] = [];
  class Context {
    currentTime = 3; state = 'running'; destination = {}; onstatechange?: () => void;
    targets: { value: number; timeConstant: number }[] = [];
    outputGain?: { value: number };
    constructor() { contexts.push(this); }
    createGain() {
      const { targets } = this;
      const gain = { value: 1, setTargetAtTime(value: number, _time: number, timeConstant: number) {
        this.value = value; targets.push({ value, timeConstant });
      },
        setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
      return { gain, connect: (to: unknown) => { if (to === this.destination) this.outputGain = gain; }, disconnect() {} };
    }
    musicNode?: Source;
    createMediaElementSource() { return this.musicNode = new Source(); }
    createBufferSource() { const source = new Source(); sources.push(source); return source; }
    async decodeAudioData(bytes: ArrayBuffer) { return new TextDecoder().decode(bytes); }
    async resume() { this.state = 'running'; }
    async close() {}
  }
  vi.stubGlobal('AudioContext', Context);
  const fetcher = vi.fn(async (url: string) => ({
    ok: true, arrayBuffer: async () => new TextEncoder().encode(new URL(url, 'http://localhost').pathname.split('/').pop()).buffer,
  }));
  vi.stubGlobal('fetch', fetcher);
  const sound = new GameSound(preference, true);
  const named = (filename: string) => sources.filter(source => source.buffer === filename);
  return { sound, fetcher, preference, sources, named, contexts, media };
}

test('one streamed player advances on natural ends and preserves position through menus, interruption and mute', async () => {
  const { sound, sources, media, preference, fetcher } = fixture();
  sound.setInterrupted(true); sound.setInterrupted(false);
  expect(media).toHaveLength(0);
  sound.unlock(); sound.unlock(); await settle();
  const [player] = media;
  expect(player.src).toMatch(/stock-6\.m4a\?v=.+$/);
  expect(sources).toHaveLength(0);
  const requests = fetcher.mock.calls.map(([url]) => url);
  expect(requests).toHaveLength(15);
  for (const id of ['win', 'retry', 'bell', 'key', 'lantern', 'landing-bell', 'landing-key', 'landing-lantern']) {
    const path = '/assets/audio/christmas-cat/' + id + '.wav';
    const version = createHash('sha256').update(readFileSync('public' + path)).digest('hex').slice(0, 8);
    expect(requests).toContain(path + '?v=' + version);
  }
  const material = requests.filter(url => url.endsWith('?v=4333ddbc')).sort();
  expect(material).toHaveLength(7);
  expect(material.every(url => url.includes('/christmas-cat/') && url.endsWith('.wav?v=4333ddbc'))).toBe(true);
  const hash = createHash('sha256');
  for (const url of material) hash.update(readFileSync('public' + url.split('?')[0]));
  expect(hash.digest('hex').slice(0, 8)).toBe('4cfe99e4');
  player.end();
  expect(player.src).toMatch(/stock-7\.m4a/);
  player.onended!(); // A stale event while track seven is playing.
  player.currentTime = 71;
  sound.stopEffects(); sound.unlock();
  expect(player.paused).toBe(false);
  sound.setInterrupted(true); sound.unlock();
  expect(player.paused).toBe(true);
  sound.setInterrupted(false); sound.toggle();
  expect(player.paused).toBe(true);
  sound.toggle();
  expect(player.currentTime).toBe(71);
  expect(player.src).toMatch(/stock-7\.m4a/);
  player.end();
  expect(player.src).toMatch(/stock-6\.m4a/);
  expect(media).toHaveLength(1);
  sound.toggle(); sound.destroy();
  const reopened = new GameSound(preference, true);
  reopened.unlock();
  expect(media).toHaveLength(1);
  reopened.toggle();
  expect(media).toHaveLength(2);
  expect(media[1].src).toMatch(/stock-6\.m4a/);
  reopened.destroy();
});

test('interruption discards pending action sounds and a late ended handler cannot restart muted music', async () => {
  const { sound, sources, fetcher, media } = fixture();
  const fetchAsset = fetcher.getMockImplementation()!;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  fetcher.mockImplementation(async url => { await gate; return fetchAsset(url); });
  sound.unlock(); sound.blocked(() => true); sound.campaignIdle('bulb');
  sound.setInterrupted(true); media[0].end(); release(); await settle();
  expect(sources).toHaveLength(0);
  expect(media[0].paused).toBe(true);
  sound.setInterrupted(false);
  expect(media[0].src).toMatch(/stock-7\.m4a/);
  expect(media[0].paused).toBe(false);
  const staleHandler = media[0].onended!;
  sound.destroy(); media[0].ended = true; staleHandler();
  expect(media).toHaveLength(1); expect(media[0].paused).toBe(true);
});

test('first swipe can play independently of media readiness and unlock retries denied playback', async () => {
  const { sound, media, named } = fixture();
  sound.unlock();
  media[0].paused = true;
  media[0].play.mockRejectedValueOnce(new Error('autoplay blocked'));
  sound.unlock(); await settle();
  const clear = attemptCampaignShift(createCampaignAttempt(1), row(2, 1)).events.find(event => event.type === 'clear')!;
  sound.clear(clear);
  expect(named('glass.wav')).toHaveLength(1);
  sound.unlock(); await settle();
  expect(media[0].paused).toBe(false);
  sound.destroy();
});

test('both -19.1 LUFS songs reach the calm idle level and recover their dip after the last special', async () => {
  const { sound, named, contexts } = fixture(); sound.unlock(); await settle();
  const music = contexts[0].musicNode!;
  const idle = music.gain!.value;
  expect(-19.1 + 20 * Math.log10(idle * contexts[0].outputGain!.value)).toBeCloseTo(-27.9, 1);
  sound.campaignCue('glass');
  expect(music.gain!.value).toBe(idle);
  sound.campaignCue('ice'); sound.campaignCue('bell');
  expect(music.gain!.value).toBeCloseTo(idle * .8);
  named('ice.wav')[0].onended!();
  expect(music.gain!.value).toBeCloseTo(idle * .8);
  named('bell.wav')[0].onended!();
  expect(music.gain!.value).toBe(idle);
  sound.destroy();
});

test.each(['win', 'retry'] as const)('the %s dip takes priority through overlaps and track changes, then releases to the remaining mix', async result => {
  const { sound, named, contexts, media } = fixture(); sound.unlock(); await settle();
  const { targets } = contexts[0];
  sound.campaignCue('bell');
  sound.campaignCue(result);
  media[0].end();
  named('bell.wav')[0].onended!();
  sound.campaignCue('objective');
  sound.campaignCue('glass');
  expect(media[0].src).toMatch(/stock-7\.m4a/);
  expect(targets).toEqual([
    { value: .56 * .8, timeConstant: .025 }, { value: .56 * .25, timeConstant: .025 },
  ]);
  named(result + '.wav')[0].onended!();
  expect(targets.at(-1)).toEqual({ value: .56 * .8, timeConstant: .16 });
  named('objective.wav')[0].onended!();
  expect(targets.at(-1)).toEqual({ value: .56, timeConstant: .16 });
  sound.destroy();
});

test.each(['natural end', 'mute', 'background'] as const)('one active loss survives a board rebuild until %s', async end => {
  const { sound, named, contexts, media } = fixture(); sound.unlock(); await settle();
  sound.campaignCue('retry');
  const [loss] = named('retry.wav');
  sound.stopEffects();
  expect(loss.stop).not.toHaveBeenCalled();
  expect(loss.gain!.value).toBe(.90);
  expect(contexts[0].musicNode!.gain!.value).toBeCloseTo(.14);
  if (end === 'mute') sound.toggle();
  if (end === 'background') sound.setInterrupted(true);
  if (end === 'natural end') loss.onended!();
  else expect(loss.stop).toHaveBeenCalledOnce();
  expect(contexts[0].targets.at(-1)).toEqual({ value: .56, timeConstant: .16 });
  expect(media[0].paused).toBe(end !== 'natural end');
  if (end === 'mute') sound.toggle();
  if (end === 'background') sound.setInterrupted(false);
  loss.onended!();
  expect(named('retry.wav')).toHaveLength(1);
  expect(media).toHaveLength(1);
  sound.destroy();
});

test.each(['mute', 'background', 'leave result'] as const)('ending a win early via %s releases the dip and ignores late completion', async exit => {
  const { sound, named, contexts, media } = fixture(); sound.unlock(); await settle();
  sound.campaignWin(() => false);
  expect(contexts[0].targets).toEqual([]);
  sound.campaignWin(() => true);
  const [win] = named('win.wav');
  expect(contexts[0].musicNode!.gain!.value).toBeCloseTo(.14);
  if (exit === 'mute') sound.toggle();
  else if (exit === 'background') sound.setInterrupted(true);
  else sound.stopEffects();
  expect(win.stop).toHaveBeenCalledOnce();
  expect(contexts[0].targets.at(-1)).toEqual({ value: .56, timeConstant: .16 });
  expect(media[0].paused).toBe(exit !== 'leave result');
  if (exit === 'mute') sound.toggle();
  if (exit === 'background') sound.setInterrupted(false);
  sound.campaignCue('key');
  win.onended!();
  expect(contexts[0].musicNode!.gain!.value).toBeCloseTo(.56 * .8);
  expect(media).toHaveLength(1);
  expect(named('win.wav')).toHaveLength(1);
  sound.destroy();
});

test('device interruption stops the idle voice, then resumes only the current song', async () => {
  const { sound, named, contexts, media } = fixture(); sound.unlock(); await settle();
  const cancel = sound.campaignIdle('doze');
  const [ctx] = contexts;
  ctx.state = 'interrupted'; ctx.onstatechange!();
  cancel();
  expect(named('idle-purr.wav')[0].stop).toHaveBeenCalledOnce();
  expect(media[0].paused).toBe(true);
  ctx.state = 'running'; ctx.onstatechange!(); ctx.onstatechange!();
  expect(media).toHaveLength(1); expect(media[0].paused).toBe(false);
  expect(named('idle-purr.wav')).toHaveLength(1);
  const endBulb = sound.campaignIdle('bulb');
  const duplicate = sound.campaignIdle('bulb');
  duplicate();
  expect(named('idle-meow.wav')).toHaveLength(1);
  expect(named('idle-meow.wav')[0].stop).not.toHaveBeenCalled();
  endBulb(); endBulb();
  expect(named('idle-meow.wav')[0].stop).toHaveBeenCalledOnce();
  expect(named('idle-meow.wav')[0].stop).toHaveBeenCalledWith(3.045);
  const endPocket = sound.campaignIdle('pocket');
  sound.stopEffects(); endPocket();
  expect(named('idle-chirp.wav')[0].stop).toHaveBeenCalledOnce();
  sound.destroy();
});

test.each([false, true])('three simultaneous refill stamps sound at visible contact, share headroom and leave the music steady (reduced = %s)', async reduced => {
  const { sound, named, contexts } = fixture(); sound.unlock(); await settle();
  const initial = createCampaignAttempt(1);
  const move = attemptCampaignShift(initial, row(2, 1));
  const refill = move.events.find(e => e.type === 'refill')!;
  const kinds = ['bomb', 'crossburst', 'color-sweep'] as const;
  const marked = { ...refill, added: refill.added.map((piece, i) => ({ ...piece, booster: kinds[i] })) };
  const playback = new CampaignPlayback(initial, () => true, () => {}, reduced);
  const audio = new CampaignBoardAudio(playback, sound, () => true, () => {});
  playback.replay({ ...move, events: move.events.map(e => e === refill ? marked : e) });
  while (playback.replaying && playback.frame.transition?.event !== marked) playback.update(1);
  const draw = () => audio.visibleLandings(projectTiles(playback.frame, reduced));
  draw();
  expect(named('landing-bell.wav')).toHaveLength(0);
  playback.update(eventDuration(marked) * .63); draw();
  expect(named('landing-bell.wav')).toHaveLength(reduced ? 1 : 0);
  playback.update(eventDuration(marked) * .17); draw(); draw();
  for (const [file, volume] of [['bell', .68], ['key', .81], ['lantern', .82]] as const) {
    const voices = named('landing-' + file + '.wav');
    expect(voices).toHaveLength(1);
    expect(voices[0].gain!.value).toBeCloseTo(volume / 3);
    expect(named(file + '.wav')).toHaveLength(0);
  }
  expect(contexts[0].targets).toEqual([]);
  sound.destroy();
});

test('a plain purchased stamp and an earned spotlight both keep one sound per identity, including on redraw and restore', async () => {
  const { sound, named } = fixture(); sound.unlock(); await settle();
  const opening = createCampaignAttempt(8);
  const id = opening.board.cells[0]!;
  const state = { ...opening, board: { ...opening.board, pieces: { ...opening.board.pieces,
    [id]: { ...opening.board.pieces[id], booster: 'crossburst' as const } } } };
  const playback = new CampaignPlayback(state, () => true, () => {}, false);
  const audio = new CampaignBoardAudio(playback, sound, () => true, () => {}, id);
  const tiles = projectTiles(playback.frame);
  audio.visibleLandings(tiles); audio.visibleLandings(tiles);
  expect(named('landing-key.wav')).toHaveLength(1);
  const restored = new CampaignBoardAudio(playback, sound, () => true, () => {});
  restored.visibleLandings(tiles);
  expect(named('landing-key.wav')).toHaveLength(1);
  const spotlight = new CampaignBoardAudio(playback, sound, () => true, () => {}, id);
  spotlight.visibleLandings(tiles, { presenting: piece => piece === id });
  expect(named('landing-key.wav')).toHaveLength(1);
  spotlight.land(id, 'crossburst', () => true);
  spotlight.visibleLandings(tiles);
  expect(named('landing-key.wav')).toHaveLength(2);
  sound.destroy();
});

test('one glass fracture per wave rises by 0, 2 and 4 semitones, even for mixed or booster-only clears', async () => {
  const { sound, named } = fixture();
  sound.unlock(); await settle();
  const event = attemptCampaignShift(createCampaignAttempt(1), row(2, 1)).events.find(e => e.type === 'clear')!;
  const blue = event.removed.map(piece => ({ ...piece, id: 'blue-' + piece.id, color: 'blue' }));
  const groups = [event.score!.groups[0], { ...event.score!.groups[0], ids: blue.map(piece => piece.id) }];
  sound.campaignCue('bell');
  for (const cascade of [1, 2, 3, 4]) sound.clear({ ...event, cascade, score: { ...event.score!, groups },
    removed: [...event.removed.map(piece => ({ ...piece, locked: true })), ...blue] });
  const cells = event.cells.map(change => change.cell);
  sound.clear({ ...event, score: { ...event.score!, groups: [] }, cascade: 5,
    boosterBlasts: [{ kind: 'bomb', origin: cells[0], cells }] });
  expect(named('glass.wav').map(s => s.playbackRate.value)).toEqual([1, 2 ** (2 / 12), 2 ** (4 / 12), 2 ** (4 / 12), 2 ** (4 / 12)]);
  expect(named('ice.wav')).toHaveLength(4);
  expect(named('pop-red.m4a')).toHaveLength(0);
  expect(named('pop-blue.m4a')).toHaveLength(0);
  expect(named('glass.wav')[0].gain!.value).toBeLessThan(named('bell.wav')[0].gain!.value);
  sound.blocked(() => false); sound.blocked(() => true);
  expect(named('blocked.wav')).toHaveLength(1);
  sound.destroy();
});

test.each(['full', 'reduced', 'interrupted', 'muted'] as const)('ordinary match glass follows the rendered split once (%s)', async mode => {
  const reduced = mode === 'reduced';
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const { sound, named } = fixture(); sound.unlock(); await settle();
  const initial = createCampaignAttempt(1);
  const playback = new CampaignPlayback(initial, () => true, () => {}, reduced);
  const audio = new CampaignBoardAudio(playback, sound, () => true, () => {});
  playback.observePlayback(audio.observer);
  playback.replay(attemptCampaignShift(initial, row(2, 1)));
  while (playback.replaying && playback.frame.transition?.event.type !== 'clear') playback.update(1);
  expect(named('glass.wav')).toHaveLength(reduced ? 1 : 0);
  playback.update(SHELL_SPLIT_MS - 1);
  expect(named('glass.wav')).toHaveLength(reduced ? 1 : 0);
  if (mode === 'interrupted') { sound.setInterrupted(true); sound.setInterrupted(false); }
  if (mode === 'muted') { sound.toggle(); sound.toggle(); }
  playback.update(1); playback.update(16);
  expect(named('glass.wav')).toHaveLength(mode === 'full' || reduced ? 1 : 0);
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

test('star contact coalesces overlapping credits, with silent redraw and restore', async () => {
  const { sound, named } = fixture(); sound.unlock(); await settle();
  const opening = createCampaignAttempt(3);
  const state = { ...opening, goals: [{ kind: 'stars' as const, target: 5, collected: 0 }] };
  const playback = new CampaignPlayback(state, () => true, () => {});
  const audio = new CampaignBoardAudio(playback, sound, () => true, () => {});
  for (const collected of [0, 1, 2, 2]) {
    audio.display({ ...state, goals: [{ ...state.goals[0], collected }] });
  }
  expect(named('landing-lantern.wav')).toHaveLength(1);
  const restored = { ...state, goals: [{ ...state.goals[0], collected: 2 }] };
  new CampaignBoardAudio(new CampaignPlayback(restored, () => true, () => {}), sound, () => true, () => {}).display(restored);
  expect(named('landing-lantern.wav')).toHaveLength(1);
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
  const opening = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION);
  for (const moves of [[row(2, 1)], [column(3, -1), row(1, -1), row(0, -1), column(0, -1)]]) {
    const playback = new CampaignPlayback(opening, () => true, () => {}, reduced);
    const audio = new CampaignBoardAudio(playback, sound, () => true, () => {});
    for (const move of moves) {
      playback.replay(attemptCampaignShift(playback.state, move));
      audio.display(playback.state); playback.update(30_000); audio.display(playback.state);
    }
    audio.display(playback.state);
    const expectedLosses = playback.state.outcome.status === 'retry' ? 1 : 0;
    expect(named('retry.wav')).toHaveLength(expectedLosses);
    const reopened = new CampaignBoardAudio(playback, sound, () => true, () => {});
    reopened.display(playback.state);
    expect(named('retry.wav')).toHaveLength(expectedLosses);
  }
  expect(named('star-collect.m4a')).toHaveLength(0);
  expect(named('win.wav')).toHaveLength(1);
  expect(named('mrrp.wav')).toHaveLength(0);
  expect(named('win.wav')[0].start).toHaveBeenCalledWith(3);
  expect(named('retry.wav')).toHaveLength(1);
  sound.destroy();
});
