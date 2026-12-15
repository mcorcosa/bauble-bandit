import { CampaignSaveError, asCampaignSaveError, decodeCampaignSave, emptyCampaignSave, type CampaignSave } from '../application/CampaignProgress';
import { IndexedDbCampaignStore, type CampaignCommit, type CampaignStore } from './CampaignSave';
import type { FacebookCampaignSDK, facebookCampaignScope } from './FacebookCampaignHost';

type Scope = ReturnType<typeof facebookCampaignScope>;
const SAVE_KEY = 'current'; // The existing Facebook IndexedDB campaign record.
const SYNC_KEY = 'facebook-cloud-v1';
const HISTORY_LIMIT = 128;
const MOVE_SYNC_DELAY_MS = 650;
export const FACEBOOK_CAMPAIGN_BYTES = 800_000;

type Receipt = readonly [revision: number, operationId: string];
type Head = { readonly revision: number; readonly digest: string };
type Checkpoint = {
  readonly version: 1;
  readonly scope: string;
  readonly save: CampaignSave;
  readonly head: Head;
  readonly ancestors: readonly Head[];
  readonly receipts: readonly Receipt[];
};
type Sync = { readonly base?: Head | null; readonly pending?: Head; readonly conflict?: true };
type LocalState = { readonly save: CampaignSave; readonly receipts: readonly Receipt[]; readonly sync: Sync };
const OPERATION_ID = /^[a-zA-Z0-9.:_-]{1,128}$/;
interface LocalCheckpoint extends CampaignStore {
  checkpoint(): Promise<LocalState>;
  updateCheckpoint(current: LocalState, sync: Sync, remote?: Checkpoint): Promise<void>;
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
    : item);
}

async function headOf(save: CampaignSave): Promise<Head> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(save)));
  return { revision: save.revision, digest: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('') };
}

function same(a: Head | null | undefined, b: Head | null | undefined): boolean {
  return a === b || (!!a && !!b && a.revision === b.revision && a.digest === b.digest);
}

function validHead(value: unknown): value is Head {
  if (!value || typeof value !== 'object' || !('revision' in value) || !('digest' in value)) return false;
  return typeof value.revision === 'number' && Number.isSafeInteger(value.revision) && value.revision >= 1 &&
    typeof value.digest === 'string' && /^[a-f0-9]{64}$/.test(value.digest);
}

function corrupt(): never {
  throw new CampaignSaveError('corrupt', 'Facebook campaign data could not be verified. Your device save is preserved.');
}

function validReceipts(value: unknown, revision: number): value is Receipt[] {
  return Array.isArray(value) && value.length <= HISTORY_LIMIT && value.every((receipt, index) =>
    Array.isArray(receipt) && receipt.length === 2 && Number.isSafeInteger(receipt[0]) &&
    receipt[0] > (value[index - 1]?.[0] ?? 0) && receipt[0] <= revision &&
    typeof receipt[1] === 'string' && OPERATION_ID.test(receipt[1]));
}

function assertSize(key: string, value: unknown): void {
  if (new TextEncoder().encode(JSON.stringify({ [key]: value })).length > FACEBOOK_CAMPAIGN_BYTES) {
    throw new CampaignSaveError('unavailable', 'This campaign is too large to sync to Facebook. Your device save is preserved.');
  }
}

async function decodeCheckpoint(value: unknown, key: string, scope: string): Promise<Checkpoint> {
  if (!value || typeof value !== 'object' || !('version' in value)) corrupt();
  if (typeof value.version === 'number' && value.version > 1) {
    throw new CampaignSaveError('unsupported', 'This Facebook campaign requires a newer game version.');
  }
  if (value.version !== 1 || !('scope' in value) || value.scope !== scope || !('save' in value) ||
      !('head' in value) || !validHead(value.head) || !('ancestors' in value) || !Array.isArray(value.ancestors) ||
      !('receipts' in value)) corrupt();
  assertSize(key, value);
  const save = decodeCampaignSave(value.save);
  const head = await headOf(save);
  if (!same(head, value.head) || !validReceipts(value.receipts, save.revision) ||
      value.ancestors.length > HISTORY_LIMIT || !value.ancestors.every((item, index, list) =>
        validHead(item) && item.revision > (list[index - 1]?.revision ?? 0) && item.revision < head.revision)) corrupt();
  return { version: 1, scope, save, head, receipts: value.receipts, ancestors: value.ancestors };
}

/** Reuse the existing database and strict transaction for snapshot, receipts and sync metadata. */
class FacebookDeviceCheckpoint extends IndexedDbCampaignStore implements LocalCheckpoint {
  checkpoint(): Promise<LocalState> {
    return this.transact('readwrite', (store, listen, finish) => {
      listen(store.openCursor(SAVE_KEY), cursor => {
        const save = cursor ? decodeCampaignSave(cursor.value) : emptyCampaignSave();
        if (cursor && cursor.value.version !== save.version) cursor.update(save);
        listen(store.get(SYNC_KEY), sync => {
          if (sync !== undefined && (!sync || typeof sync !== 'object' ||
              (sync.base !== undefined && sync.base !== null && !validHead(sync.base)) ||
              (sync.pending !== undefined && !validHead(sync.pending)) ||
              (sync.conflict !== undefined && sync.conflict !== true))) corrupt();
          const receipts: Receipt[] = [];
          const done = () => finish({ save, sync: sync ?? {}, receipts });
          if (!save.revision) { done(); return; }
          const range = IDBKeyRange.bound(Math.max(1, save.revision - HISTORY_LIMIT + 1), save.revision);
          listen(store.openCursor(range), receipt => {
            if (!receipt) { done(); return; }
            if (typeof receipt.key !== 'number' || typeof receipt.value !== 'string' || !receipt.value) corrupt();
            receipts.push([receipt.key, receipt.value]);
            receipt.continue();
          });
        });
      });
    });
  }

  updateCheckpoint(current: LocalState, sync: Sync, remote?: Checkpoint): Promise<void> {
    return this.transact('readwrite', (store, listen, finish) => {
      listen(store.get(SAVE_KEY), raw => {
        const save = raw === undefined ? emptyCampaignSave() : decodeCampaignSave(raw);
        if (save.revision < current.save.revision || ((remote || save.revision === current.save.revision) &&
            canonical(save) !== canonical(current.save))) {
          throw new CampaignSaveError('unavailable', 'Campaign changed in another tab. Try again.');
        }
        listen(store.get(SYNC_KEY), prior => {
          if (canonical(prior ?? {}) !== canonical(current.sync)) throw new CampaignSaveError('unavailable', 'Campaign sync changed in another tab. Try again.');
          if (remote) {
            store.put(remote.save, SAVE_KEY);
            for (const [revision, operation] of remote.receipts) store.put(operation, revision);
          }
          store.put(sync, SYNC_KEY);
          finish();
        });
      });
    });
  }
}

class RemoteUnavailable extends CampaignSaveError {
  constructor(cause?: unknown) {
    super('unavailable', 'Facebook campaign sync is unavailable. Try again when online.', { cause });
  }
}
class FacebookCampaignConflict extends CampaignSaveError {
  constructor() {
    super('unavailable', 'Facebook and this device have different campaign saves. Both were kept. Retry after checking your other device.');
  }
}

function deadline<T>(operation: Promise<T>, ttl: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new RemoteUnavailable()), ttl);
    void operation.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Local writes are atomic. Facebook only provides get/set/flush, so remote ancestry is checked on both sides of each write. */
export class FacebookCampaignStore implements CampaignStore {
  private localQueue: Promise<unknown> = Promise.resolve();
  private cloudQueue: Promise<unknown> = Promise.resolve();
  private opened = false;
  private syncRequested = false;
  private syncTimer?: ReturnType<typeof setTimeout>;
  private syncing?: Promise<void>;
  private reading?: Promise<Record<string, unknown>>;
  private mutation?: Promise<void>;
  private readonly key: Promise<string>;

  constructor(private readonly scope: Scope, private readonly api: FacebookCampaignSDK,
    private readonly device: LocalCheckpoint = new FacebookDeviceCheckpoint(scope.key, 5500),
    private readonly timeoutMs = 4000) {
    this.key = crypto.subtle.digest('SHA-256', new TextEncoder().encode(scope.key)).then(bytes =>
      'xmasCampaignV1_' + Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join(''));
  }

  read(): Promise<CampaignSave> {
    return this.withCloud(async () => {
      const state = await this.reconcile();
      this.opened = true;
      return state.save;
    });
  }

  async commit(revision: number, operationId: string, next: CampaignSave): Promise<CampaignCommit> {
    if (!this.opened) await this.read();
    let urgent = false;
    const write = () => this.withDevice<CampaignCommit>(async () => {
      if (!Number.isSafeInteger(revision) || revision < 0 || typeof operationId !== 'string' || !OPERATION_ID.test(operationId) ||
          next.revision !== revision + 1) corrupt();
      const current = await this.device.checkpoint();
      if (current.sync.conflict) throw new FacebookCampaignConflict();
      if (current.save.revision !== revision) {
        if (current.receipts.some(([at, id]) => at === next.revision && id === operationId)) {
          return { status: current.save.revision === next.revision ? 'committed' : 'superseded', save: current.save };
        }
        return { status: 'stale', save: current.save };
      }
      urgent = !revision || next.clearedThrough !== current.save.clearedThrough ||
        canonical(next.pouch) !== canonical(current.save.pouch);
      return this.device.commit(revision, operationId, next);
    });
    let result: CampaignCommit;
    try { result = await write(); }
    catch (error) {
      if (!(error instanceof FacebookCampaignConflict)) throw error;
      await this.read();
      result = await write();
    }
    if (result.status === 'committed') {
      if (urgent) void this.sync();
      else {
        clearTimeout(this.syncTimer);
        this.syncTimer = setTimeout(() => { void this.sync(); }, MOVE_SYNC_DELAY_MS);
      }
    }
    return result;
  }

  /** Coalesce cloud writes behind the durable device transaction. This never delays a settled move. */
  sync(): Promise<void> {
    clearTimeout(this.syncTimer);
    this.syncTimer = undefined;
    this.syncRequested = true;
    if (!this.syncing) {
      this.syncing = this.drainSync().finally(() => {
        this.syncing = undefined;
        if (this.syncRequested) void this.sync();
      });
    }
    return this.syncing;
  }

  private async drainSync(): Promise<void> {
    while (this.syncRequested) {
      this.syncRequested = false;
      try { await this.withCloud(() => this.reconcile()); }
      catch { /* The local checkpoint survives. Conflicts are fenced inside reconcile. */ }
    }
  }

  private withDevice<T>(run: () => Promise<T>): Promise<T> {
    const result = this.localQueue.then(() => this.exclusive('device', run));
    this.localQueue = result.catch(() => {});
    return result;
  }

  private withCloud<T>(run: () => Promise<T>): Promise<T> {
    const result = this.cloudQueue.then(() => this.exclusive('cloud', run));
    this.cloudQueue = result.catch(() => {});
    return result;
  }

  private async exclusive<T>(lane: 'device' | 'cloud', run: () => Promise<T>): Promise<T> {
    const guarded = async () => {
      this.scope.verify();
      const result = await run();
      this.scope.verify();
      return result;
    };
    const locks = globalThis.navigator?.locks;
    try { return locks ? await locks.request(`${this.scope.key}:${lane}`, guarded) : await guarded(); }
    catch (error) { throw asCampaignSaveError(error); }
  }

  private player(): Required<Pick<FacebookCampaignSDK['player'], 'getDataAsync' | 'setDataAsync' | 'flushDataAsync'>> {
    const { player } = this.api;
    const methods = ['getDataAsync', 'setDataAsync', 'flushDataAsync'] as const;
    if (!player || methods.some(method => typeof player[method] !== 'function')) {
      throw new RemoteUnavailable();
    }
    return player as ReturnType<FacebookCampaignStore['player']>;
  }

  private async readCloud(): Promise<Checkpoint | null> {
    const key = await this.key;
    this.scope.verify();
    const player = this.player();
    if (!this.reading) {
      const request = Promise.resolve().then(() => player.getDataAsync([key]));
      this.reading = request;
      const clear = () => { if (this.reading === request) this.reading = undefined; };
      void request.then(clear, clear);
    }
    let response: Record<string, unknown>;
    try { response = await deadline(this.reading, this.timeoutMs); }
    catch (error) { this.scope.verify(); throw new RemoteUnavailable(error); }
    this.scope.verify();
    if (!response || typeof response !== 'object' || Array.isArray(response)) corrupt();
    return Object.hasOwn(response, key) ? decodeCheckpoint(response[key], key, key) : null;
  }

  private async reconcile(): Promise<LocalState> {
    const local = await this.device.checkpoint();
    try {
      if (this.mutation) throw new RemoteUnavailable();
      const cloud = await this.readCloud();
      return await this.compare(local, cloud);
    } catch (error) {
      this.scope.verify();
      if (error instanceof RemoteUnavailable && local.save.revision > 0 && !local.sync.conflict) return local;
      if (error instanceof CampaignSaveError && (error.code === 'corrupt' || error.code === 'unsupported') && !local.sync.conflict) {
        await this.device.updateCheckpoint(local, { ...local.sync, conflict: true });
      }
      throw error;
    }
  }

  private async compare(local: LocalState, cloud: Checkpoint | null): Promise<LocalState> {
    const head = local.save.revision ? await headOf(local.save) : null;
    const cloudHead = cloud?.head ?? null;
    this.scope.verify();
    if (cloud) {
      const localReceipts = new Map(local.receipts);
      if (cloud.receipts.some(([revision, operation]) =>
        localReceipts.has(revision) && localReceipts.get(revision) !== operation)) return this.fork(local);
    }
    if (same(head, cloudHead)) {
      if (cloud && same(local.sync.pending, cloud.head)) await this.flushAndVerify(local, cloud);
      return this.mark(local, cloudHead, cloud ?? undefined);
    }
    if (cloud && (!head || cloud.ancestors.some(parent => same(parent, head)) ||
        (!local.sync.pending && same(head, local.sync.base) && cloud.head.revision > head.revision))) {
      return this.mark(local, cloud.head, cloud);
    }
    if (head && ((cloud === null && local.sync.base == null) ||
        (cloud !== null && same(cloud.head, local.sync.base)))) {
      return this.publish(local, head, cloud);
    }
    if (head && cloud && same(local.sync.pending, cloud.head) && cloud.head.revision < head.revision) {
      await this.flushAndVerify(local, cloud);
      return this.publish(await this.mark(local, cloud.head), head, cloud);
    }
    return this.fork(local);
  }

  private async mark(local: LocalState, base: Head | null, remote?: Checkpoint): Promise<LocalState> {
    const sync = { base };
    if (!local.sync.pending && !local.sync.conflict && same(local.sync.base, base) &&
      (!remote || remote.save.revision === local.save.revision)) return local;
    this.scope.verify();
    await this.device.updateCheckpoint(local, sync, remote);
    return remote ? this.device.checkpoint() : { ...local, sync };
  }

  private async fork(local: LocalState): Promise<never> {
    if (!local.sync.conflict) {
      this.scope.verify();
      await this.device.updateCheckpoint(local, { ...local.sync, conflict: true });
    }
    throw new FacebookCampaignConflict();
  }

  private async publish(local: LocalState, head: Head, previous: Checkpoint | null): Promise<LocalState> {
    const ancestors = previous ? [...previous.ancestors, previous.head].slice(-HISTORY_LIMIT) : [];
    const key = await this.key;
    const checkpoint: Checkpoint = { version: 1, scope: key, save: local.save, head, ancestors, receipts: local.receipts };
    try { assertSize(key, checkpoint); }
    catch (error) { throw new RemoteUnavailable(error); }
    const sync = { ...local.sync, pending: head };
    this.scope.verify();
    await this.device.updateCheckpoint(local, sync);
    const staged = { ...local, sync };
    const observed = await this.readCloud();
    if (canonical(observed) !== canonical(previous)) return this.fork(staged);
    await this.mutate(async () => {
      await this.player().setDataAsync({ [key]: checkpoint });
      this.scope.verify();
      await this.player().flushDataAsync();
    });
    const confirmed = await this.readCloud();
    if (canonical(confirmed) !== canonical(checkpoint)) return this.fork(staged);
    return this.mark(staged, head);
  }

  private async flushAndVerify(local: LocalState, cloud: Checkpoint): Promise<void> {
    await this.mutate(() => this.player().flushDataAsync());
    if (canonical(await this.readCloud()) !== canonical(cloud)) await this.fork(local);
  }

  private async mutate(action: () => Promise<void>): Promise<void> {
    this.scope.verify();
    const operation = Promise.resolve().then(action);
    this.mutation = operation;
    const clear = () => { if (this.mutation === operation) this.mutation = undefined; };
    void operation.then(clear, clear);
    try { await deadline(operation, this.timeoutMs); }
    catch (error) { this.scope.verify(); throw new RemoteUnavailable(error); }
    this.scope.verify();
  }
}
