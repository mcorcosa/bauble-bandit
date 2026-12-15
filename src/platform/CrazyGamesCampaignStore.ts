import type { Persistence } from '@playbridge/core';
import { CampaignSaveError, asCampaignSaveError, decodeCampaignSave, emptyCampaignSave, type CampaignSave } from '../application/CampaignProgress';
import type { CampaignCommit, CampaignStore } from './CampaignSave';

export const CRAZYGAMES_CAMPAIGN_KEY = 'x-mas-bandit.crazygames.campaign.v1';
export const CRAZYGAMES_MIGRATION_KEY = 'x-mas-bandit.crazygames.sdk-import.v1';
const RECEIPT_LIMIT = 2048;
// Reserve headroom for SDK JSON wrapping and future preferences within the 1MiB host budget.
const MAX_CAMPAIGN_BYTES = 900_000;
interface Envelope { version: 1; save: CampaignSave; receipts: string[]; receiptStart?: number }
function corrupt(): never { throw new CampaignSaveError('corrupt', 'The saved campaign or its write receipts are malformed.'); }
function decode(value: unknown): Envelope {
  if (!value || typeof value !== 'object' || !('version' in value) ||
      !Number.isSafeInteger(value.version) || Number(value.version) < 1) corrupt();
  if (value.version !== 1) throw new CampaignSaveError('unsupported', 'This saved campaign requires a newer game version.');
  if (!('save' in value) || !('receipts' in value) || !Array.isArray(value.receipts)) corrupt();
  const save = decodeCampaignSave(value.save);
  const start = 'receiptStart' in value ? value.receiptStart : 0;
  if (typeof start !== 'number' || !Number.isSafeInteger(start) || start < 0 || start > save.revision ||
      value.receipts.length !== save.revision - start || !value.receipts.every(id => typeof id === 'string' && id.length > 0)) corrupt();
  return { version: 1, save, receipts: value.receipts, receiptStart: start };
}
function bounded(envelope: Envelope): Envelope {
  const receipts = envelope.receipts.slice(-RECEIPT_LIMIT);
  const next = { ...envelope, receipts, receiptStart: envelope.save.revision - receipts.length };
  const bytes = new TextEncoder().encode(JSON.stringify({ [CRAZYGAMES_CAMPAIGN_KEY]: JSON.stringify(next) })).length;
  if (bytes > MAX_CAMPAIGN_BYTES) throw new CampaignSaveError('unavailable', 'Campaign storage is full. Your previous save is preserved.');
  return next;
}

/** SDK Data is the only campaign authority. No standalone database or browser write fallback. */
export class CrazyGamesCampaignStore implements CampaignStore {
  private queue: Promise<unknown> = Promise.resolve();
  private migrationChecked = false;
  constructor(private readonly persistence: Persistence,
    private readonly legacyStorage: () => Pick<Storage, 'getItem' | 'setItem'> | undefined = () => globalThis.localStorage) {}

  private exclusive<T>(run: () => Promise<T>): Promise<T> {
    const operation = async () => {
      try {
        const locks = globalThis.navigator?.locks;
        return locks ? await locks.request(CRAZYGAMES_CAMPAIGN_KEY, { mode: 'exclusive' }, run) : await run();
      } catch (error) { throw asCampaignSaveError(error); }
    };
    const result = this.queue.then(operation, operation);
    this.queue = result.catch(() => {});
    return result;
  }
  private async envelope(): Promise<Envelope> {
    const value = await this.persistence.get(CRAZYGAMES_CAMPAIGN_KEY);
    // Even malformed/nonempty/future account data must never be replaced by a local import.
    if (value !== undefined) {
      const current = decode(value);
      this.markMigrationConsidered();
      return current;
    }
    if (!this.migrationChecked) {
      let storage: ReturnType<CrazyGamesCampaignStore['legacyStorage']>;
      try { storage = this.legacyStorage(); } catch { storage = undefined; }
      if (storage && storage.getItem(CRAZYGAMES_MIGRATION_KEY) !== 'considered') {
        const raw = storage.getItem(CRAZYGAMES_CAMPAIGN_KEY);
        if (raw !== null) {
          let legacy: Envelope | undefined;
          try { legacy = bounded(decode(JSON.parse(raw))); } catch { /* Invalid legacy bytes remain untouched. */ }
          if (legacy) {
            // Prove marker storage is writable before importing. Retry always re-reads SDK first.
            storage.setItem(CRAZYGAMES_MIGRATION_KEY, 'pending');
            await this.persistence.set(CRAZYGAMES_CAMPAIGN_KEY, legacy);
            storage.setItem(CRAZYGAMES_MIGRATION_KEY, 'considered');
            this.migrationChecked = true;
            return legacy;
          }
        }
        storage.setItem(CRAZYGAMES_MIGRATION_KEY, 'considered');
      }
      this.migrationChecked = true;
    }
    return { version: 1, save: emptyCampaignSave(), receipts: [], receiptStart: 0 };
  }
  private markMigrationConsidered(): void {
    if (this.migrationChecked) return;
    try { this.legacyStorage()?.setItem(CRAZYGAMES_MIGRATION_KEY, 'considered'); } catch { /* SDK account data remains authoritative. */ }
    this.migrationChecked = true;
  }
  read(): Promise<CampaignSave> { return this.exclusive(async () => (await this.envelope()).save); }
  commit(expectedRevision: number, operationId: string, next: CampaignSave): Promise<CampaignCommit> {
    return this.exclusive(async () => {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
          next.revision !== expectedRevision + 1 || typeof operationId !== 'string' || !operationId) corrupt();
      const proposed = decodeCampaignSave(structuredClone(next));
      const current = await this.envelope();
      const { save, receipts } = current;
      if (save.revision === expectedRevision) {
        await this.persistence.set(CRAZYGAMES_CAMPAIGN_KEY, bounded({ ...current, save: proposed, receipts: [...receipts, operationId] }));
        return { status: 'committed', save: proposed };
      }
      const index = expectedRevision - (current.receiptStart ?? 0);
      if (save.revision < expectedRevision || index < 0 || receipts[index] !== operationId) return { status: 'stale', save };
      return { status: save.revision === proposed.revision ? 'committed' : 'superseded', save };
    });
  }
}
