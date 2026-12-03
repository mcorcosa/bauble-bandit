import type { AdHistoryStore } from '../platform/FullscreenAds';
export const VISIT_IDLE_MS = 30 * 60_000;
export const AD_GAP_MS = 180_000;
interface History { version: 1; visitId: string; firstVisit: boolean; lastSeen: number; creditMs: number; exposed: boolean }
function decode(value: unknown): History | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') throw Error('Unknown history');
  const row = value as History;
  if (row.version !== 1 || typeof row.visitId !== 'string' || row.visitId.length > 100
    || typeof row.firstVisit !== 'boolean' || typeof row.exposed !== 'boolean'
    || !Number.isSafeInteger(row.lastSeen) || row.lastSeen < 0
    || !Number.isFinite(row.creditMs) || row.creditMs < 0 || row.creditMs > AD_GAP_MS) throw Error('Unknown history');
  return { version: 1, visitId: row.visitId, firstVisit: row.firstVisit, lastSeen: row.lastSeen, creditMs: row.creditMs, exposed: row.exposed };
}
/** Unknown history fails closed. Startup never waits for optional ad history. */
export class AdVisit {
  private value?: History;
  private ready = false;
  private initialized = false;
  private saving = false;
  private pendingSnapshot?: History;
  private lastCache = 0;
  constructor(private readonly store: AdHistoryStore, private readonly now = Date.now,
    private readonly id: () => string = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`) {}
  async initialize(): Promise<void> {
    if (this.initialized) return; this.initialized = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const remote = decode(await Promise.race([this.store.load(), new Promise<never>((_r, reject) => { timer = setTimeout(() => reject(Error('History timeout')), 5000); })]));
      clearTimeout(timer);
      const cache = decode(this.store.readCache());
      // Only a cache of this authoritative visit may extend liveness/play credit.
      let history = remote;
      if (history && cache?.visitId === history.visitId && cache.lastSeen >= history.lastSeen) history = cache;
      else if (cache && (!history || cache.visitId !== history.visitId)) throw Error('Conflicting history');
      const now = this.now();
      if (history && now < history.lastSeen) throw Error('Clock moved backwards');
      this.value = history && now - history.lastSeen < VISIT_IDLE_MS ? { ...history, lastSeen: now }
        : { version: 1, visitId: this.id(), firstVisit: !history, lastSeen: now, creditMs: 0, exposed: false };
      this.store.writeCache(this.value);
      await Promise.race([this.store.save(this.value), new Promise<never>((_r, reject) => { timer = setTimeout(() => reject(Error('History timeout')), 5000); })]);
      this.ready = true; this.lastCache = now;
    } catch { this.ready = false; } finally { clearTimeout(timer); }
  }
  get eligible(): boolean { return this.ready && !!this.value && !this.value.firstVisit && (!this.value.exposed || this.value.creditMs >= AD_GAP_MS); }
  credit(milliseconds: number): void {
    if (!this.ready || !this.value) return;
    this.value = { ...this.value, lastSeen: this.now(), creditMs: Math.min(AD_GAP_MS, this.value.creditMs + Math.max(0, milliseconds)) };
    if (this.now() - this.lastCache >= 15_000) this.cache();
  }
  private cache(): void {
    if (!this.ready || !this.value) return;
    try { this.store.writeCache(this.value); this.lastCache = this.now(); } catch { this.ready = false; }
  }
  checkpoint(): void {
    if (!this.ready || !this.value) return;
    this.value = { ...this.value, lastSeen: this.now() }; this.cache();
    if (!this.ready) return;
    this.pendingSnapshot = this.value;
    if (!this.saving) void this.drain();
  }
  private async drain(): Promise<void> {
    this.saving = true;
    try {
      while (this.ready && this.pendingSnapshot) {
        const snapshot = this.pendingSnapshot; this.pendingSnapshot = undefined;
        await this.store.save(snapshot);
      }
    } catch { this.ready = false; this.pendingSnapshot = undefined; }
    finally { this.saving = false; }
  }
  exposure(): void {
    if (!this.value) return;
    this.value = { ...this.value, exposed: true, creditMs: 0, lastSeen: this.now() }; this.checkpoint();
  }
}
