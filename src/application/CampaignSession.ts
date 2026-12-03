import {
  attemptCampaignShift, createCampaignAttempt, retryCampaignAttempt,
  type CampaignAttempt, type CampaignShiftResult, type Shift,
} from '../domain/index';
import type { CampaignStore } from '../platform/CampaignSave';
import {
  asCampaignSaveError, BOW_TIE_COST, campaignProgress, campaignResume,
  type CampaignProgress, type CampaignResume, type CampaignSave, type CampaignSaveError, type CampaignWardrobeState,
} from './CampaignProgress';

export interface CampaignSnapshot {
  readonly revision: number;
  readonly progress: CampaignProgress;
  readonly resume: CampaignResume;
}

export type CampaignAction =
  | { readonly status: 'saved'; readonly snapshot: CampaignSnapshot; readonly move?: CampaignShiftResult & { accepted: true } }
  | { readonly status: 'rejected'; readonly move: CampaignShiftResult & { accepted: false } }
  | { readonly status: 'stale' | 'superseded'; readonly snapshot: CampaignSnapshot }
  | { readonly status: 'save-failed'; readonly error: CampaignSaveError }
  | { readonly status: 'busy' | 'save-pending' | 'not-applicable' }
  | { readonly status: 'wardrobe-locked' | 'wardrobe-unowned' | 'insufficient-coins' };

interface PendingSave {
  readonly next: CampaignSave;
  readonly operationId: string;
  readonly move?: CampaignShiftResult & { accepted: true };
}

/** Opt-in campaign controller. Animated replay can start after a saved move is returned. */
export class CampaignSession {
  private pending?: PendingSave;
  private saving = false;

  private constructor(private readonly store: CampaignStore, private save: CampaignSave) {}

  static async open(store: CampaignStore): Promise<CampaignSession> {
    try {
      return new CampaignSession(store, await store.read());
    } catch (error) {
      throw asCampaignSaveError(error);
    }
  }

  get snapshot(): CampaignSnapshot {
    return {
      revision: this.save.revision,
      progress: campaignProgress(this.save),
      resume: structuredClone(campaignResume(this.save)),
    };
  }

  /** Materializes the first attempt for a fresh profile. */
  async start(): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const resume = campaignResume(this.save);
    if (resume.kind !== 'level') return { status: 'not-applicable' };
    return this.replaceAttempt(createCampaignAttempt(resume.level));
  }

  async shift(shift: Shift): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const { attempt, revision } = this.save;
    if (!attempt) return { status: 'not-applicable' };
    const move = attemptCampaignShift(attempt.state, shift);
    if (!move.accepted) return { status: 'rejected', move: structuredClone(move) };

    const clearedThrough = move.state.outcome.status === 'won' && move.state.level > this.save.clearedThrough
      ? move.state.level : this.save.clearedThrough;
    return this.write({
      ...this.save,
      revision: revision + 1,
      attempt: { ...attempt, state: move.state },
      clearedThrough,
    }, move);
  }

  async retryAttempt(): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const attempt = this.save.attempt;
    if (!attempt) return { status: 'not-applicable' };
    return this.replaceAttempt(retryCampaignAttempt(attempt.state));
  }

  /** Advances a settled win, exposing Level 6 as a route when the campaign ends. */
  async advance(): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    if (this.save.attempt?.state.outcome.status !== 'won') return { status: 'not-applicable' };
    const level = campaignProgress(this.save).nextLevel;
    return this.replaceAttempt(level === 6 ? null : createCampaignAttempt(level));
  }

  /** Buying spends the reward balance once. The item can be equipped separately. */
  async buyBowTie(): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const { wardrobe, coinBalance, unlocks } = campaignProgress(this.save);
    if (!unlocks.catWardrobe) return { status: 'wardrobe-locked' };
    if (wardrobe.bowTieOwned) return { status: 'not-applicable' };
    if (coinBalance < BOW_TIE_COST) return { status: 'insufficient-coins' };
    return this.writeWardrobe({ bowTieOwned: true, bowTieEquipped: false });
  }

  async setBowTieEquipped(equipped: boolean): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const { wardrobe, unlocks } = campaignProgress(this.save);
    if (!unlocks.catWardrobe) return { status: 'wardrobe-locked' };
    if (!wardrobe.bowTieOwned) return { status: 'wardrobe-unowned' };
    if (wardrobe.bowTieEquipped === equipped) return { status: 'not-applicable' };
    return this.writeWardrobe({ ...wardrobe, bowTieEquipped: equipped });
  }

  /** Reuses the same revision, operation ID and settled result after an uncertain write. */
  async retryPendingSave(): Promise<CampaignAction> {
    if (this.saving) return { status: 'busy' };
    const pending = this.pending;
    if (!pending) return { status: 'not-applicable' };

    this.saving = true;
    try {
      const result = await this.store.commit(this.save.revision, pending.operationId, pending.next);
      this.save = result.save;
      this.pending = undefined;
      const snapshot = this.snapshot;
      if (result.status !== 'committed') return { status: result.status, snapshot };
      return { status: 'saved', snapshot, move: structuredClone(pending.move) };
    } catch (error) {
      return { status: 'save-failed', error: asCampaignSaveError(error) };
    } finally {
      this.saving = false;
    }
  }

  private blockedAction(): CampaignAction | undefined {
    if (this.saving) return { status: 'busy' };
    if (this.pending) return { status: 'save-pending' };
  }

  private replaceAttempt(state: CampaignAttempt | null): Promise<CampaignAction> {
    const revision = this.save.revision + 1;
    return this.write({ ...this.save, revision, attempt: state ? { id: revision, state } : null, attemptCosmeticWrites: 0 });
  }

  private writeWardrobe(wardrobe: CampaignWardrobeState): Promise<CampaignAction> {
    return this.write({
      ...this.save,
      revision: this.save.revision + 1,
      wardrobe,
      attemptCosmeticWrites: this.save.attempt ? this.save.attemptCosmeticWrites + 1 : 0,
    });
  }

  private async write(next: CampaignSave, move?: PendingSave['move']): Promise<CampaignAction> {
    try {
      const nonce = globalThis.crypto.getRandomValues(new Uint32Array(4));
      const operationId = Array.from(nonce, word => word.toString(16).padStart(8, '0')).join('');
      this.pending = { operationId, next, move };
    } catch (error) {
      return { status: 'save-failed', error: asCampaignSaveError(error) };
    }
    return this.retryPendingSave();
  }
}
