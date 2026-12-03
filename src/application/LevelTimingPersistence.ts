import type { LevelTimingRow } from './LevelTiming';
export type TimingEnvelope = LevelTimingRow & { pageId: string; rowId: string; source: 'browser' | 'fixture' };
export const TIMING_STORAGE_KEY = 'rowshift.levelTiming.pending.v1';
/** Bounded outbox; acknowledgment is required before removing a row. */
export class LevelTimingOutbox {
  private pending: TimingEnvelope[] = [];
  private busy = false;
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly deliver: (row: TimingEnvelope) => Promise<boolean>,
    private readonly retry: (run: () => void) => void) {
    try { const raw = storage.getItem(TIMING_STORAGE_KEY) ?? '[]';
      if (raw.length > 2_000_000) throw new Error('Oversized backup');
      const saved = JSON.parse(raw);
      if (Array.isArray(saved)) this.pending = saved.filter(row => row && typeof row.rowId === 'string').slice(-500);
    } catch { /* Storage can be denied or corrupt. */ }
  }
  private save(): void { try { this.storage.setItem(TIMING_STORAGE_KEY, JSON.stringify(this.pending)); } catch { /* Memory queue still works. */ } }
  add(row: TimingEnvelope): void { this.pending.push(row); this.pending = this.pending.slice(-500); this.save(); void this.flush(); }
  async flush(): Promise<void> {
    if (this.busy || !this.pending.length) return;
    this.busy = true;
    try {
      while (this.pending.length) {
        const row = this.pending[0];
        if (!await this.deliver(row)) throw new Error('Not acknowledged');
        this.pending = this.pending.filter(item => item.rowId !== row.rowId); this.save();
      }
    } catch { this.retry(() => { void this.flush(); }); }
    finally { this.busy = false; }
  }
}
let outbox: LevelTimingOutbox | undefined;
const pageId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
let sequence = 0;
export function persistLevelTiming(row: LevelTimingRow): void {
  try {
    if (!outbox) {
      outbox = new LevelTimingOutbox({ getItem: key => window.localStorage.getItem(key), setItem: (key, value) => window.localStorage.setItem(key, value) }, async entry => {
        const response = await fetch('/__debug/level-timing', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry), signal: AbortSignal.timeout(5000) });
        return response.ok && (await response.json()).ack === entry.rowId;
      }, run => { setTimeout(run, 5000); });
      window.addEventListener('online', () => { void outbox?.flush(); });
    }
    outbox.add({ ...row, pageId, rowId: `${pageId}:${++sequence}`, source: 'browser' });
  } catch { /* Logging cannot interrupt gameplay. */ }
}
