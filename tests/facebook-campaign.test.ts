import { afterEach, expect, it, vi } from 'vitest';
import { bindFacebookCampaignLifecycle } from '../src/application/facebookCampaignLifecycle';
import { emptyCampaignSave, type CampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { attemptCampaignShift, legalMoves } from '../src/domain';
import { FacebookCampaignHost, FacebookStartupTimeout, facebookCampaignScope, type FacebookCampaignSDK } from '../src/platform/FacebookCampaignHost';
import { FacebookCampaignStore } from '../src/platform/FacebookCampaignSave';

afterEach(() => vi.useRealTimers());

function fixture() {
  let pause = () => {}, resume = () => {};
  const api: FacebookCampaignSDK = {
    initializeAsync: vi.fn(async () => {}), startGameAsync: vi.fn(async () => {}),
    setLoadingProgress: vi.fn(), getSupportedAPIs: () => ['FBInstant.onResume'],
    onPause: callback => { pause = callback; }, onResume: callback => { resume = callback; },
    player: { getID: () => 'p1' },
  };
  return { api, pause: () => pause(), resume: () => resume() };
}

it.each(['initializeAsync', 'startGameAsync'] as const)('bounds a stalled %s without spawning a second raw SDK call', async phase => {
  vi.useFakeTimers();
  const { api } = fixture();
  let finish!: () => void;
  api[phase] = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const host = new FacebookCampaignHost(async () => api, 20);
  const act = () => phase === 'initializeAsync' ? host.initialize() : host.ready(api);
  const first = expect(act()).rejects.toBeInstanceOf(FacebookStartupTimeout);
  await vi.advanceTimersByTimeAsync(20);
  await first;
  const second = act();
  finish();
  await second;
  expect(api[phase]).toHaveBeenCalledOnce();
});

it('retries an explicit failure and emits monotonic measured milestones', async () => {
  const { api } = fixture();
  vi.mocked(api.initializeAsync).mockRejectedValueOnce(new Error('offline'));
  const host = new FacebookCampaignHost(async () => api);
  await expect(host.initialize()).rejects.toThrow('offline');
  await host.initialize();
  for (const progress of [10, 20, 10, 20, 100]) host.report(api, progress);
  await host.ready(api);
  expect(vi.mocked(api.setLoadingProgress).mock.calls).toEqual([[10], [20], [100]]);
  expect(api.initializeAsync).toHaveBeenCalledTimes(2);
  expect(api.startGameAsync).toHaveBeenCalledOnce();
});

it.each(['native', 'absent', 'unadvertised'] as const)('fences embedded focus transfers and returns from a host-only pause (%s)', mode => {
  const { api, pause, resume } = fixture();
  if (mode === 'absent') delete api.onResume;
  if (mode !== 'native') api.getSupportedAPIs = () => [];
  const page = Object.assign(new EventTarget(), { hidden: false });
  const host = Object.assign(new EventTarget(), { parent: {} });
  const states = vi.fn();
  const lifecycle = bindFacebookCampaignLifecycle(page as Document, host as Window, states);
  lifecycle.connect(api);
  const handoff = () => { host.dispatchEvent(new Event('blur')); host.dispatchEvent(new Event('focus')); };
  handoff();
  expect(states).not.toHaveBeenCalled();
  pause();
  handoff();
  expect(states).toHaveBeenCalledExactlyOnceWith(true, mode !== 'native');
  if (mode === 'native') resume(); else lifecycle.resumeFromGame();
  expect(states).toHaveBeenLastCalledWith(false, false);
  pause();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  resume();
  expect(lifecycle.inactive).toBe(true);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(lifecycle.inactive).toBe(false);
  host.dispatchEvent(new Event('pagehide'));
  expect(lifecycle.inactive).toBe(true);
  host.dispatchEvent(new Event('pageshow'));
  expect(lifecycle.inactive).toBe(false);
});

it('keeps Facebook app and player scopes distinct and rejects unavailable or changed accounts', async () => {
  const { api } = fixture();
  let identity: string | null = 'player/one';
  api.player.getID = () => identity;
  const a = facebookCampaignScope(api, 'app/123');
  const otherApp = facebookCampaignScope(api, 'app/456');
  expect(otherApp.key).not.toBe(a.key);
  const { disk, cloud } = saveFixture();
  const store = new FacebookCampaignStore(a, cloud(api), disk());
  const session = await CampaignSession.open(store);
  expect((await session.start()).status).toBe('saved');
  identity = 'player/two';
  expect(facebookCampaignScope(api, 'app/123').key).not.toBe(a.key);
  await expect(store.read()).rejects.toThrow('player changed');
  identity = null;
  expect(() => facebookCampaignScope(api, 'app/123')).toThrow('verify');
});

type Device = NonNullable<ConstructorParameters<typeof FacebookCampaignStore>[2]>;
type Disk = Awaited<ReturnType<Device['checkpoint']>>;

function saveFixture() {
  const remote = new Map<string, unknown>();
  const gates = { offline: false };
  const fetch = vi.fn(async (keys: string[]) => {
    if (gates.offline) throw new Error('SDK read failed');
    return Object.fromEntries(keys.filter(key => remote.has(key)).map(key => [key, structuredClone(remote.get(key))]));
  });
  const set = vi.fn(async (keys: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(keys)) remote.set(key, structuredClone(value));
  });
  const flush = vi.fn(async () => {});
  const cloud = (api = fixture().api) => {
    Object.assign(api.player, { getDataAsync: fetch, setDataAsync: set, flushDataAsync: flush });
    return api;
  };
  const disk = (initial?: Disk): Device => {
    let checkpoint = initial ? structuredClone(initial) : { save: emptyCampaignSave(), receipts: [], sync: {} };
    return {
      read: async () => checkpoint.save,
      checkpoint: async () => structuredClone({ ...checkpoint, receipts: checkpoint.receipts.slice(-128) }),
      updateCheckpoint: async (before, sync, restored) => {
        expect(before.sync).toEqual(checkpoint.sync);
        if (restored) expect(before.save).toEqual(checkpoint.save);
        checkpoint = {
          save: restored?.save ?? checkpoint.save,
          receipts: [...new Map([...checkpoint.receipts, ...(restored?.receipts ?? [])])],
          sync,
        };
      },
      commit: async (revision, id, next) => {
        expect(revision).toBe(checkpoint.save.revision);
        checkpoint = { ...checkpoint, save: next, receipts: [...checkpoint.receipts, [next.revision, id]] };
        return { status: 'committed', save: next };
      },
    };
  };
  const store = (device: Device, app = 'x-mas-bandit', ttl = 200) => {
    const api = cloud();
    return new FacebookCampaignStore(facebookCampaignScope(api, app), api, device, ttl);
  };
  return { disk, cloud, store, gates, fetch, set, flush, remote };
}

async function opened(store: Device | FacebookCampaignStore) {
  const session = await CampaignSession.open(store);
  expect((await session.start()).status).toBe('saved');
  return session;
}

const first = { axis: 'row', index: 2, offset: 1 } as const;
const second = { axis: 'row', index: 1, offset: 2 } as const;

it('migrates the same-device checkpoint once, restores a fresh device and pulls the subsequent descendant back', async () => {
  const f = saveFixture(), a = f.disk(), b = f.disk();
  const legacySession = await opened(a);
  await legacySession.shift(first);
  const migrated = await a.checkpoint();
  const firstDevice = f.store(a);
  expect(await firstDevice.read()).toEqual(migrated.save);
  expect((await a.checkpoint()).receipts).toEqual(migrated.receipts);
  expect(f.set).toHaveBeenCalledOnce();
  expect(f.flush).toHaveBeenCalledOnce();
  const secondDevice = f.store(b);
  expect(await secondDevice.read()).toEqual(migrated.save);
  expect((await b.checkpoint()).receipts).toEqual(migrated.receipts);
  expect(f.set).toHaveBeenCalledOnce();
  const sessionB = await CampaignSession.open(secondDevice);
  expect((await sessionB.shift(second)).status).toBe('saved');
  await secondDevice.sync();
  const win = await b.checkpoint();
  expect(win.save.attempt?.clearReceipt?.coins).toBeGreaterThan(0);
  expect(await firstDevice.read()).toEqual(win.save);
  expect((await a.checkpoint()).receipts).toEqual(win.receipts);
  expect(f.set).toHaveBeenCalledTimes(2);
  const [revision, operation] = win.receipts.at(-1)!;
  expect(await firstDevice.commit(revision - 1, operation, win.save)).toMatchObject({ status: 'committed' });
  expect(f.set).toHaveBeenCalledTimes(2);
});

it('allows established offline progress without allowing an empty or foreign scope to write on unknown cloud state', async () => {
  const f = saveFixture(), local = f.disk();
  await opened(local);
  f.gates.offline = true;
  await expect(f.store(f.disk()).read()).rejects.toThrow('sync is unavailable');
  expect(f.set).not.toHaveBeenCalled();
  const player = await CampaignSession.open(f.store(local));
  expect((await player.shift(first)).status).toBe('saved');
  f.gates.offline = false;
  const fresh = f.disk();
  await f.store(local).read();
  expect(await f.store(fresh).read()).toEqual(await local.read());
  expect(await f.store(f.disk(), 'separate-app').read()).toEqual(emptyCampaignSave());
  expect(f.set).toHaveBeenCalledOnce();
});

it('fences equal-revision forks and stale cloud reads, keeping the separate device and cloud states', async () => {
  const f = saveFixture(), a = f.disk(), b = f.disk();
  const firstDevice = f.store(a);
  await opened(firstDevice);
  await firstDevice.sync();
  const priorCloud = structuredClone(f.remote);
  await f.store(b).read();
  const fork = await CampaignSession.open(b);
  const attempt = fork.snapshot.resume.kind === 'attempt' ? fork.snapshot.resume.attempt.state : undefined;
  const alternative = legalMoves(attempt!.board).find(move => {
    const result = attemptCampaignShift(attempt!, move);
    return result.accepted && JSON.stringify(result.state) !== JSON.stringify(attemptCampaignShift(attempt!, first).state);
  })!;
  await fork.shift(alternative);
  const playerA = await CampaignSession.open(firstDevice);
  await playerA.shift(first);
  await firstDevice.sync();
  const cloudBeforeFork = structuredClone(f.remote);
  const writes = f.set.mock.calls.length;
  await expect(f.store(b).read()).rejects.toThrow('different campaign saves');
  expect(f.remote).toEqual(cloudBeforeFork);
  expect(f.set).toHaveBeenCalledTimes(writes);
  f.gates.offline = true;
  await expect(f.store(b).read()).rejects.toThrow('sync is unavailable');
  f.gates.offline = false;
  for (const [key, value] of priorCloud) f.remote.set(key, value);
  await expect(f.store(a).read()).rejects.toThrow('different campaign saves');
  expect(f.set).toHaveBeenCalledTimes(writes);
});

it.each(['set', 'flush'] as const)('leaves a timed-out %s fenced, then recovers the checkpoint with its original receipt', async phase => {
  const f = saveFixture(), a = f.disk();
  await opened(a);
  const operation = phase === 'set' ? f.set : f.flush;
  const ordinary = operation.getMockImplementation()!;
  let release!: () => void;
  operation.mockImplementationOnce((...args: [Record<string, unknown>]) =>
    new Promise<void>(resolve => { release = () => { void ordinary(...args).then(resolve); }; }));
  const store = f.store(a, 'x-mas-bandit', 20);
  const local = await a.checkpoint();
  expect(await store.read()).toEqual(local.save);
  expect(await store.read()).toEqual(local.save);
  expect(f.set).toHaveBeenCalledOnce();
  release();
  await vi.waitFor(async () => expect((await store.read()).revision).toBe(local.save.revision));
  const other = f.disk();
  expect(await f.store(other).read()).toEqual(local.save);
  expect((await other.checkpoint()).receipts).toEqual(local.receipts);
});

it('keeps damaged SDK records intact', async () => {
  const f = saveFixture(), device = f.disk();
  const store = f.store(device);
  await opened(store);
  await store.sync();
  const [key, original] = [...f.remote][0] as [string, { save: CampaignSave }];
  const damaged = { ...original, save: { ...original.save, revision: original.save.revision + 1 } };
  f.remote.set(key, damaged);
  await expect(f.store(device).read()).rejects.toMatchObject({code:'corrupt'});
  expect(f.remote.get(key)).toEqual(damaged);
  expect(f.set).toHaveBeenCalledOnce();
});

it('commits another legal turn while a cloud read is stalled', async () => {
  const f = saveFixture(), disk = f.disk(), store = f.store(disk);
  const session = await opened(store);
  await store.sync();
  let release!: () => void;
  f.fetch.mockImplementationOnce(keys => new Promise(resolve => {
    release = () => resolve(Object.fromEntries(keys.map(key => [key, f.remote.get(key)])));
  }));
  const reading = store.sync();
  await vi.waitFor(() => expect(release).toBeDefined());
  expect((await session.shift(first)).status).toBe('saved');
  expect((await disk.read()).attempt?.shifts).toEqual([first]);
  // The promise can only finish here, after the local turn is already playable.
  release();
  await reading;
  await store.sync();
  expect(await f.store(f.disk()).read()).toEqual(await disk.read());
});

it('restores a previously synced clean device after its ancestor ages out of the bounded history', async () => {
  const f = saveFixture(), a = f.disk(), b = f.disk();
  const firstDevice = f.store(a);
  await opened(firstDevice);
  await firstDevice.sync();
  const secondDevice = f.store(b);
  const sessionB = await CampaignSession.open(secondDevice);
  for (let index = 0; index < 130; index++) {
    expect((await sessionB.retryAttempt()).status).toBe('saved');
    await secondDevice.sync();
  }
  const [cloud] = [...f.remote.values()] as [{ ancestors: {revision: number}[]; receipts: unknown[] }];
  expect(cloud.ancestors).toHaveLength(128);
  expect(cloud.receipts).toHaveLength(128);
  expect(cloud.ancestors[0].revision).toBeGreaterThan(1);
  expect(await firstDevice.read()).toEqual(await b.read());
  expect(await a.read()).toEqual(await b.read());
});

it('does not flush staged progress after the SDK changes player mid-upload', async () => {
  const f = saveFixture(), local = f.disk();
  await opened(local);
  const sdk = f.cloud();
  let identity = 'first-player';
  sdk.player.getID = () => identity;
  const scope = facebookCampaignScope(sdk, 'x-mas-bandit');
  const store = new FacebookCampaignStore(scope, sdk, local);
  let release!: () => void;
  f.set.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  const loading = expect(store.read()).rejects.toThrow('player changed');
  await vi.waitFor(() => expect(release).toBeDefined());
  identity = 'other-player';
  release();
  await loading;
  expect(f.flush).not.toHaveBeenCalled();
  expect((await local.read()).revision).toBe(1);
  expect(await f.store(f.disk()).read()).toEqual(emptyCampaignSave());
});

it('keeps an existing device playable when the SDK rejects player data as unsupported', async () => {
  const f = saveFixture(), existing = f.disk();
  await opened(existing);
  f.fetch.mockRejectedValue({ code: 'CLIENT_UNSUPPORTED_OPERATION' });
  const session = await CampaignSession.open(f.store(existing));
  expect((await session.shift(first)).status).toBe('saved');
  await expect(f.store(f.disk()).read()).rejects.toThrow('sync is unavailable');
  expect(f.set).not.toHaveBeenCalled();
});
