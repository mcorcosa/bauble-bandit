import {
  attemptCampaignTurn, createCampaignAttempt, LAST_CAMPAIGN_LEVEL, retryCampaignAttempt,
  type CampaignAttempt, type CampaignShiftResult, type Shift,
} from '../domain/index';
import { campaignAttemptRevision, campaignDefinition, LEGACY_CAMPAIGN_REVISION } from '../domain/campaignDifficulty';
import type { CampaignStore } from '../platform/CampaignSave';
import { BOOSTER_KINDS, CAMPAIGN_BOOSTERS, placeRandomBooster, type BoosterKind } from '../domain/boosters';
import {
  asCampaignSaveError, awardCampaignAchievements, boosterCoinsSpent, EMPTY_BOOSTER_STOCK, BOW_TIE_COST, campaignAchievementBook, campaignProgress, campaignResume,
  type CampaignProgress, type CampaignResume, type CampaignSave, type CampaignSaveError, type CampaignWardrobeState,
} from './CampaignProgress';
import { campaignClearReward } from './CampaignReward';
import { achievementMoveMetrics, mergeAchievementMetrics, type CampaignAchievementEntry } from './CampaignAchievements';

export interface CampaignSnapshot {
  readonly revision: number;
  readonly progress: CampaignProgress;
  readonly resume: CampaignResume;
}
export type CampaignSaveObserver = (snapshot: CampaignSnapshot, terminalMove: boolean) => void;

export type CampaignAction =
  | { readonly status: 'saved'; readonly snapshot: CampaignSnapshot; readonly move?: CampaignShiftResult & { accepted: true } }
  | { readonly status: 'rejected'; readonly move: CampaignShiftResult & { accepted: false } }
  | { readonly status: 'stale' | 'superseded'; readonly snapshot: CampaignSnapshot }
  | { readonly status: 'save-failed'; readonly error: CampaignSaveError }
  | { readonly status: 'busy' | 'save-pending' | 'not-applicable' }
  | { readonly status: 'wardrobe-locked' | 'wardrobe-unowned' | 'insufficient-coins' | 'no-eligible-bauble' };

interface PendingSave {
  readonly next: CampaignSave;
  readonly operationId: string;
  readonly move?: CampaignShiftResult & { accepted: true };
}

/** Opt-in campaign controller. Animated replay can start after a saved move is returned. */
export class CampaignSession {
  private pending?: PendingSave;
  private saving = false;

  private constructor(
    private readonly store: CampaignStore,
    private save: CampaignSave,
    private readonly observeSavedAttempt?: CampaignSaveObserver,
  ) {}

  static async open(store: CampaignStore, observeSavedAttempt?: CampaignSaveObserver): Promise<CampaignSession> {
    try {
      const session = new CampaignSession(store, await store.read(), observeSavedAttempt);
      session.notifySavedAttempt(session.save, false);
      return session;
    } catch (error) {
      throw asCampaignSaveError(error);
    }
  }

  get snapshot(): CampaignSnapshot {
    return this.snapshotOf(this.save);
  }

  get achievementBook(): readonly CampaignAchievementEntry[] {
    return campaignAchievementBook(this.save);
  }

  get pendingAchievementIds(): readonly string[] {
    return [...this.save.achievements.pending];
  }

  async acknowledgeAchievement(id: string): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const ledger = this.save.achievements;
    if (!ledger.pending.includes(id)) return { status: 'not-applicable' };
    return this.write({
      ...this.save, revision: this.save.revision + 1,
      achievements: { ...ledger, pending: ledger.pending.filter(pending => pending !== id),
        attemptAcknowledgements: this.save.attempt ? ledger.attemptAcknowledgements + 1 : 0 },
    });
  }

  private snapshotOf(save: CampaignSave): CampaignSnapshot {
    return {
      revision: save.revision,
      progress: campaignProgress(save),
      resume: structuredClone(campaignResume(save)),
    };
  }

  /** Materializes the initial board or a legacy continuation. */
  async start(): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const resume = campaignResume(this.save);
    if (resume.kind !== 'level') return { status: 'not-applicable' };
    return this.replaceAttempt(createCampaignAttempt(resume.level));
  }

  buyBooster(kind: BoosterKind): Promise<CampaignAction> {
    return this.placeBooster(kind, 'coins');
  }

  useStoredBooster(kind: BoosterKind): Promise<CampaignAction> {
    return this.placeBooster(kind, 'stock');
  }

  private async placeBooster(kind: BoosterKind, payment: 'coins' | 'stock'): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const { attempt } = this.save;
    if (!attempt || attempt.state.outcome.status !== 'playing' || !BOOSTER_KINDS.includes(kind)) return { status: 'not-applicable' };
    const { stock, coinBalance } = campaignProgress(this.save);
    const { level, cost } = CAMPAIGN_BOOSTERS[kind];
    if (attempt.state.level < level || (payment === 'stock' && !stock[kind])) return { status: 'not-applicable' };
    if (payment === 'coins' && coinBalance < cost) return { status: 'insufficient-coins' };
    const { state, placements = [] } = attempt;
    const placed = placeRandomBooster(state.board, kind, state.rng, attempt.id, placements.length);
    if (!placed) return { status: 'no-eligible-bauble' };
    const budget = campaignDefinition(state.level, campaignAttemptRevision(state)).moveBudget;
    const afterTurn = budget - state.movesRemaining + (attempt.boosterUses ?? 0);
    const bought = this.save.pouch?.bought ?? EMPTY_BOOSTER_STOCK;
    const spent = boosterCoinsSpent(this.save.pouch);
    return this.write({
      ...this.save, revision: this.save.revision + 1,
      pouch: payment === 'coins' ? { stock, bought: { ...bought, [kind]: bought[kind] + 1 },
        spent: { ...spent, [kind]: spent[kind] + cost } }
        : { ...this.save.pouch, bought, stock: { ...stock, [kind]: stock[kind] - 1 } },
      attempt: { ...attempt, state: { ...state, board: placed.board },
        placements: [...placements, { afterTurn, kind, id: placed.id }] },
    });
  }

  async shift(shift: Shift): Promise<CampaignAction> {
    const turn = { axis: shift.axis, index: shift.index, offset: shift.offset };
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const { attempt, revision } = this.save;
    if (!attempt) return { status: 'not-applicable' };
    const move = attemptCampaignTurn(attempt.state, turn);
    if (!move.accepted) return { status: 'rejected', move: structuredClone(move) };

    const firstClear = move.state.outcome.status === 'won' && move.state.level > this.save.clearedThrough;
    const reward = firstClear ? campaignClearReward(move.state.score, move.state.movesRemaining) : undefined;
    const ledger = this.save.achievements;
    const currentAttempt = mergeAchievementMetrics(ledger.currentAttempt, achievementMoveMetrics(move), 'accumulate');
    const level = move.state.level;
    const best = mergeAchievementMetrics(ledger.levelBests[level] ?? {}, currentAttempt, 'best');
    return this.write(awardCampaignAchievements({
      ...this.save,
      revision: revision + 1,
      achievements: { ...ledger, currentAttempt, levelBests: { ...ledger.levelBests, [level]: best } },
      attempt: {
        ...attempt, state: move.state,
        ...(attempt.shifts ? { shifts: [...attempt.shifts, turn] } : {}),
        ...(reward ? { clearReceipt: { attemptId: attempt.id, coins: reward.coins } } : {}),
      },
      ...(reward ? {
        clearedThrough: move.state.level,
        bonusCoins: (this.save.bonusCoins ?? 0) + reward.scoreCoins + reward.moveCoins,
      } : {}),
    }), move);
  }

  async retryAttempt(): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    const attempt = this.save.attempt;
    if (!attempt || this.save.clearedThrough === LAST_CAMPAIGN_LEVEL) return { status: 'not-applicable' };
    return this.replaceAttempt(retryCampaignAttempt(attempt.state));
  }

  /** Advances a settled win or exits the final board to the campaign results. */
  async advance(): Promise<CampaignAction> {
    const blocked = this.blockedAction();
    if (blocked) return blocked;
    if (this.save.attempt?.state.outcome.status !== 'won') return { status: 'not-applicable' };
    const level = campaignProgress(this.save).nextLevel;
    return this.replaceAttempt(level === null ? null : createCampaignAttempt(level));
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
      if (result.status !== 'stale') {
        const terminal = !!pending.move && pending.move.state.outcome.status !== 'playing';
        this.notifySavedAttempt(pending.next, terminal);
      }
      if (result.status !== 'committed') this.notifySavedAttempt(result.save, false);
      const snapshot = this.snapshot;
      if (result.status !== 'committed') return { status: result.status, snapshot };
      return { status: 'saved', snapshot, move: structuredClone(pending.move) };
    } catch (error) {
      return { status: 'save-failed', error: asCampaignSaveError(error) };
    } finally {
      this.saving = false;
    }
  }

  private notifySavedAttempt(save: CampaignSave, terminalMove: boolean): void {
    try { this.observeSavedAttempt?.(this.snapshotOf(save), terminalMove); } catch { /* Local playtest capture is observational. */ }
  }

  private blockedAction(): CampaignAction | undefined {
    if (this.saving) return { status: 'busy' };
    if (this.pending) return { status: 'save-pending' };
  }

  private replaceAttempt(state: CampaignAttempt | null): Promise<CampaignAction> {
    const revision = this.save.revision + 1;
    const levelDefinitionVersion = state ? campaignAttemptRevision(state) : this.save.levelDefinitionVersion;
    const attempt = state ? {
      id: revision, state, ...(levelDefinitionVersion !== LEGACY_CAMPAIGN_REVISION ? { shifts: [] } : {}),
    } : null;
    return this.write(awardCampaignAchievements({
      ...this.save, revision, levelDefinitionVersion, attempt, attemptCosmeticWrites: 0,
      achievements: { ...this.save.achievements, currentAttempt: {}, attemptAcknowledgements: 0 },
    }));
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
