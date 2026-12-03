import { decodeRecords, LocalPersonalRecords, mergeRecords, RECORDS_KEY, recordsForRun,
  type PersonalRecords, type PersonalRecordsStore, type RecordsResult, type RunSummary } from './PersonalRecords';

interface PlayerData {
  getID?(): string | null;
  getDataAsync(keys: string[]): Promise<Record<string, unknown>>;
  setDataAsync(data: Record<string, unknown>): Promise<void>;
  flushDataAsync(): Promise<void>;
}
export class FacebookPersonalRecords implements PersonalRecordsStore {
  private queue: Promise<unknown> = Promise.resolve();
  private pending = false;
  constructor(private readonly player: () => PlayerData, private readonly storage?: Storage) {}
  private local(): LocalPersonalRecords | undefined {
    const id = this.player().getID?.();
    // Never mix standalone saves, or two Facebook players sharing a browser.
    return id && this.storage ? new LocalPersonalRecords(this.storage, `${RECORDS_KEY}.facebook.${encodeURIComponent(id)}`) : undefined;
  }
  private enqueue<T>(action: () => Promise<T>): Promise<T> {
    const task = this.queue.catch(() => {}).then(action);
    this.queue = task;
    return task;
  }
  private async read(): Promise<RecordsResult> {
    const playerId = this.player().getID?.();
    const local = this.local();
    let cached: PersonalRecords | undefined;
    try { cached = (await local?.load())?.records; } catch { /* Cloud remains usable when device storage is denied or corrupt. */ }
    let raw: unknown;
    try { raw = (await this.player().getDataAsync([RECORDS_KEY]))[RECORDS_KEY]; }
    catch (error) {
      if (cached) return { records: cached, source: 'local' };
      throw error;
    }
    // Unsupported/corrupt cloud schemas must never become a fresh writable record.
    const cloud = decodeRecords(raw);
    if (playerId !== this.player().getID?.()) throw new Error('Facebook player changed while loading records.');
    const records = cached ? mergeRecords(cloud, cached) : cloud;
    if (JSON.stringify(records) !== JSON.stringify(cloud)) this.pending = true;
    return { records, source: 'facebook' };
  }
  load(): Promise<RecordsResult> {
    return this.enqueue(async () => {
      const result = await this.read();
      if (result.source === 'facebook') {
        try {
          const local = this.local();
          if (local) { await local.load(); local.save(result.records); }
        } catch { /* Preserve corrupt/denied local storage. */ }
      }
      return result;
    });
  }
  recordRun(run: RunSummary): Promise<RecordsResult> {
    const addition = recordsForRun(run);
    return this.enqueue(async () => {
      const current = await this.read();
      const records = mergeRecords(current.records, addition);
      const local = this.local();
      let cached = false;
      // Verify the cache before replacing it, including unknown future versions.
      try { if (local) { await local.load(); local.save(records); cached = true; } } catch { /* Cloud can still save. */ }
      this.pending = true;
      if (current.source === 'local') return { records, source: 'local' };
      try { await this.player().setDataAsync({ [RECORDS_KEY]: records }); }
      catch (error) { if (cached) return { records, source: 'local' }; throw error; }
      return { records, source: 'facebook' };
    });
  }
  /** Includes accepted writes; flush failures reject and retain pending cache for retry. */
  flush(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.pending) return;
      const current = await this.read();
      if (current.source !== 'facebook') throw new Error('Personal records are pending Facebook synchronization.');
      await this.player().setDataAsync({ [RECORDS_KEY]: current.records });
      await this.player().flushDataAsync();
      this.pending = false;
    });
  }
}
