import {
  LAST_CAMPAIGN_LEVEL, SIZE, assertBoard, attemptCampaignTurn, createCampaignAttempt, findMatches, legalMoves,
  nextRandom, type Board, type CampaignAttempt, type CampaignLevelId, type Shift,
} from '../domain/index';
import {
  campaignBoosterCeiling, campaignDefinition, campaignPolicy, campaignReplenishesStars, hasCampaignDefinition, isCampaignDefinitionRevision,
  CAMPAIGN_BOOSTERS_REVISION, CAMPAIGN_STARS_REVISION, LATE_CAMPAIGN_REVISION, LEGACY_CAMPAIGN_REVISION, REVISED_CAMPAIGN_REVISION,
  type CampaignDefinition, type CampaignDefinitionRevision,
} from '../domain/campaignDifficulty';
import { BOOSTER_KINDS, CAMPAIGN_BOOSTERS, placeRandomBooster, type BoosterActivation, type BoosterKind } from '../domain/boosters';
import { PRE_EXPANSION_LAST_LEVEL, PRE_EXTENSION_LAST_LEVEL } from '../domain/campaignLevels';
import { campaignClearReward, FIRST_CLEAR_BASE_COINS } from './CampaignReward';
import { achievementBook, isValidAchievementMetrics, totalAchievementMetrics, type AchievementMetrics, type CampaignAchievementEntry } from './CampaignAchievements';
import { RED_BOW_TIE, wardrobeItem, WARDROBE_CATALOG, type WardrobeItemId, type WardrobeLoadout } from './CampaignWardrobeCatalog';
import { withRetryGift, type OpeningRetryGift } from './CampaignRetryGift';

export const CAMPAIGN_SAVE_VERSION = 7;

const LEGACY_LAST_LEVEL = 5;
export const WARDROBE_UNLOCK_LEVEL = RED_BOW_TIE.unlockAfter;
export const BOW_TIE_COST = RED_BOW_TIE.cost;
export type BoosterStock = Readonly<Record<BoosterKind, number>>;
export const EMPTY_BOOSTER_STOCK: BoosterStock = Object.freeze({ bomb: 0, 'color-sweep': 0, crossburst: 0 });
// V2 pouches written before purchase amounts were recorded used these prices.
const ORIGINAL_BOOSTER_COST = { bomb: 20, crossburst: 30, 'color-sweep': 40 } as const;
const PREVIOUS_BOOSTER_COST = { bomb: 100, crossburst: 150, 'color-sweep': 200 } as const;
// Storage ceiling above the maximum reward allowed by the authored move budgets and score validation.
const MAX_BONUS_COINS_PER_CLEAR = 100_000_000;

interface SavedPlacement { readonly afterTurn: number; readonly kind: BoosterKind; readonly id: string }

export interface SavedCampaignAttempt {
  readonly openingGift?: OpeningRetryGift;
  /** The committed revision that created this attempt. */
  readonly id: number;
  readonly state: CampaignAttempt;
  /** Swipe history can include direct activations saved by the earlier inventory shop. */
  readonly shifts?: readonly (Shift | BoosterActivation)[];
  /** Placements are interleaved before the next slide or historical direct activation. */
  readonly placements?: readonly SavedPlacement[];
  /** Historical stock-only purchases and direct activations made during this attempt. */
  readonly purchases?: number;
  readonly boosterUses?: number;
  /** The active first-clear payout. Its metrics live on the settled attempt. */
  readonly clearReceipt?: { readonly attemptId: number; readonly coins: number };
}

export interface CampaignWardrobeState {
  readonly owned: readonly WardrobeItemId[];
  readonly equipped: WardrobeLoadout;
  readonly unseen: readonly WardrobeItemId[];
  readonly bowTieOwned: boolean;
  readonly bowTieEquipped: boolean;
}

export interface SavedWardrobe {
  readonly purchases: readonly { readonly id: WardrobeItemId; readonly paid: number }[];
  readonly equipped: WardrobeLoadout;
  /** Highest clearance covered by the player's last Wardrobe visit. */
  readonly seenThrough: number;
}

export interface CampaignAchievementLedger {
  /** Best totals for each metric on each entered level, including the current attempt. */
  readonly levelBests: Readonly<Record<string, AchievementMetrics>>;
  readonly currentAttempt: AchievementMetrics;
  readonly earned: readonly string[];
  /** Tiers earned under V3–V6 requirements before the player reached their retuned targets. */
  readonly originalGoalIds?: readonly string[];
  /** Earned IDs awaiting a manual claim, in earning order. */
  readonly pending: readonly string[];
  /** Claim writes during this attempt, including any historical V3 notice dismissals. */
  readonly attemptAcknowledgements: number;
}

export interface CampaignAchievementBookEntry extends CampaignAchievementEntry {
  readonly claimed: boolean;
}

export interface CampaignSave {
  readonly retryStreak?: { readonly level: CampaignLevelId; readonly losses: number; readonly lastLossAttempt: number };
  readonly version: typeof CAMPAIGN_SAVE_VERSION;
  readonly levelDefinitionVersion: CampaignDefinitionRevision;
  readonly revision: number;
  /** Each consecutive first clear contributes one reward. */
  readonly clearedThrough: 0 | CampaignLevelId;
  /** Coins earned above the historical 20 per clear. Older saves omit this field. */
  readonly bonusCoins?: number;
  readonly pouch?: {
    readonly stock: BoosterStock;
    readonly bought: BoosterStock;
    readonly spent?: BoosterStock;
    /** Counts of purchases at the 150/300/500 price schedule. Absent in older saves. */
    readonly currentBought?: BoosterStock;
  };
  readonly attempt: SavedCampaignAttempt | null;
  readonly wardrobe: SavedWardrobe;
  /** Cosmetic writes since this attempt was created. Its identity and state stay intact. */
  readonly attemptCosmeticWrites: number;
  readonly achievements: CampaignAchievementLedger;
}

export interface CampaignProgress {
  readonly clearedThrough: CampaignSave['clearedThrough'];
  readonly coinBalance: number;
  readonly stock: BoosterStock;
  readonly wardrobe: CampaignWardrobeState;
  readonly unlocks: { readonly mainMenu: boolean; readonly catWardrobe: boolean };
  readonly nextLevel: CampaignLevelId | null;
}

export type CampaignResume =
  | { readonly kind: 'attempt'; readonly attempt: SavedCampaignAttempt }
  | { readonly kind: 'level'; readonly level: CampaignLevelId }
  | { readonly kind: 'complete' };

export type CampaignSaveErrorCode = 'corrupt' | 'unsupported' | 'unavailable';

export class CampaignSaveError extends Error {
  constructor(readonly code: CampaignSaveErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CampaignSaveError';
  }
}

export function asCampaignSaveError(error: unknown): CampaignSaveError {
  return error instanceof CampaignSaveError
    ? error
    : new CampaignSaveError('unavailable', 'Campaign storage is unavailable.', { cause: error });
}

export function emptyCampaignSave(): CampaignSave {
  return {
    version: CAMPAIGN_SAVE_VERSION,
    levelDefinitionVersion: LEGACY_CAMPAIGN_REVISION,
    revision: 0,
    clearedThrough: 0,
    attempt: null,
    wardrobe: { purchases: [], equipped: {}, seenThrough: 0 },
    attemptCosmeticWrites: 0,
    achievements: { levelBests: {}, currentAttempt: {}, earned: [], pending: [], attemptAcknowledgements: 0 },
  };
}

function reachedLevel(save: CampaignSave): number {
  return Math.max(save.clearedThrough, save.attempt?.state.level ?? 0);
}

export function campaignAchievementBook(save: CampaignSave): readonly CampaignAchievementBookEntry[] {
  const { levelBests, earned, pending } = save.achievements;
  const unclaimed = new Set(pending);
  return achievementBook(totalAchievementMetrics(Object.values(levelBests)), reachedLevel(save), earned, save.achievements.originalGoalIds)
    .map(entry => ({ ...entry, claimed: entry.earned && !unclaimed.has(entry.id) }));
}

export function awardCampaignAchievements(save: CampaignSave): CampaignSave {
  const newlyEarned = campaignAchievementBook(save).filter(entry => !entry.earned && entry.progress >= entry.target).map(entry => entry.id);
  if (!newlyEarned.length) return save;
  const ledger = save.achievements;
  return { ...save, achievements: { ...ledger, earned: [...ledger.earned, ...newlyEarned], pending: [...ledger.pending, ...newlyEarned] } };
}

const achievementCoins = new Map(achievementBook({}, 0, []).map(entry => [entry.id, entry.coins]));

function claimedAchievementCoins(ledger: CampaignAchievementLedger): number {
  const unclaimed = new Set(ledger.pending);
  return ledger.earned.reduce((sum, id) => sum + (unclaimed.has(id) ? 0 : achievementCoins.get(id)!), 0);
}

export function boosterCoinsSpent(pouch: CampaignSave['pouch']): BoosterStock {
  if (!pouch) return EMPTY_BOOSTER_STOCK;
  if (pouch.spent) return pouch.spent;
  const spent = { ...EMPTY_BOOSTER_STOCK };
  for (const kind of BOOSTER_KINDS) spent[kind] = pouch.bought[kind] * ORIGINAL_BOOSTER_COST[kind];
  return spent;
}

function walletAfterWardrobe(clearedThrough: number, bonusCoins: number | undefined, achievements: CampaignAchievementLedger, wardrobe: SavedWardrobe) {
  return clearedThrough * FIRST_CLEAR_BASE_COINS + (bonusCoins ?? 0) + claimedAchievementCoins(achievements)
    - wardrobe.purchases.reduce((sum, purchase) => sum + purchase.paid, 0);
}

export function campaignProgress(save: CampaignSave): CampaignProgress {
  const { clearedThrough, wardrobe } = save;
  const unlocked = clearedThrough >= WARDROBE_UNLOCK_LEVEL;
  const owned = wardrobe.purchases.map(purchase => purchase.id);
  const unseen = WARDROBE_CATALOG.filter(item => item.unlockAfter > wardrobe.seenThrough &&
    item.unlockAfter <= clearedThrough && !owned.includes(item.id)).map(item => item.id);
  return {
    clearedThrough,
    coinBalance: walletAfterWardrobe(clearedThrough, save.bonusCoins, save.achievements, save.wardrobe)
      - Object.values(boosterCoinsSpent(save.pouch)).reduce((sum, coins) => sum + coins, 0),
    stock: { ...(save.pouch?.stock ?? EMPTY_BOOSTER_STOCK) },
    wardrobe: { owned, equipped: { ...wardrobe.equipped }, unseen, bowTieOwned: owned.includes('red-bow-tie'),
      bowTieEquipped: wardrobe.equipped.neck === 'red-bow-tie' },
    unlocks: { mainMenu: unlocked, catWardrobe: unlocked },
    nextLevel: clearedThrough === LAST_CAMPAIGN_LEVEL ? null : (clearedThrough + 1) as CampaignLevelId,
  };
}

export function campaignResume(save: CampaignSave): CampaignResume {
  if (save.attempt) return { kind: 'attempt', attempt: save.attempt };
  const level = campaignProgress(save).nextLevel;
  return level === null ? { kind: 'complete' } : { kind: 'level', level };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

function isInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function corrupt(): never {
  throw new CampaignSaveError('corrupt', 'The saved campaign is malformed.');
}

function validateAttempt(
  value: unknown, revision: number, clearedThrough: number, nonTurnWrites: number, definitionRevision: CampaignDefinitionRevision,
  bonusCoins: number | undefined, historicalPurchases: number, used: BoosterStock, historicalUses: BoosterStock,
): void {
  if (!isRecord(value) || !isInteger(value.id, 1, revision) || !isRecord(value.state)) corrupt();
  const state = value.state;
  if (!isInteger(state.level, 1, LAST_CAMPAIGN_LEVEL) || state.level < clearedThrough || state.level > clearedThrough + 1) corrupt();
  const level = state.level as CampaignLevelId;
  const revised = definitionRevision !== LEGACY_CAMPAIGN_REVISION;
  if (!hasCampaignDefinition(level, definitionRevision) ||
      state.definitionRevision !== (revised ? definitionRevision : undefined) ||
      (!revised && value.shifts !== undefined)) corrupt();
  const definition = campaignDefinition(level, definitionRevision);
  const purchaseWrites = value.purchases ?? 0, boosterUses = value.boosterUses ?? 0;
  const placements = value.placements === undefined ? [] : value.placements;
  if (!Array.isArray(placements)) corrupt();
  if (!isInteger(purchaseWrites, 0, historicalPurchases) || !isInteger(boosterUses, 0)) corrupt();
  if (!isInteger(state.movesRemaining, 0, definition.moveBudget) ||
      revision - value.id - nonTurnWrites - purchaseWrites - boosterUses - placements.length !== definition.moveBudget - state.movesRemaining ||
      !isInteger(state.rng, 1, 0xffffffff) || !isInteger(state.nextId, SIZE * SIZE) ||
      !isInteger(state.score, 0) || !Array.isArray(state.goals) || state.goals.length !== definition.goals.length ||
      !isRecord(state.outcome)) corrupt();

  const goals = state.goals;
  const clearedPieces = state.nextId - SIZE * SIZE;
  const spent = definition.moveBudget - state.movesRemaining;
  const placedPieces = new Map<string, BoosterKind>();
  const openingGift = value.openingGift;
  if (openingGift !== undefined) {
    const expected = withRetryGift(createCampaignAttempt(level, definitionRevision), value.id).gift;
    if (!isRecord(openingGift) || Object.keys(openingGift).length !== 2 ||
        !expected || openingGift.kind !== expected.kind || openingGift.id !== expected.id) corrupt();
    placedPieces.set(expected.id, expected.kind);
  }
  const remainingUses = { ...used };
  let lastTurn = 0;
  for (const placement of placements) {
    if (!isRecord(placement) || !isInteger(placement.afterTurn, lastTurn, spent + boosterUses) ||
        typeof placement.id !== 'string' || !/^p(0|[1-9]\d*)$/.test(placement.id) ||
        Number(placement.id.slice(1)) >= state.nextId || placedPieces.has(placement.id)) corrupt();
    const kind = placement.kind as BoosterKind;
    if (!BOOSTER_KINDS.includes(kind) || CAMPAIGN_BOOSTERS[kind].level > level || --remainingUses[kind] < 0) corrupt();
    lastTurn = placement.afterTurn;
    placedPieces.set(placement.id, kind);
  }
  // Only an old stock charge could have paid for a historical direct activation.
  for (const kind of BOOSTER_KINDS) remainingUses[kind] = Math.min(remainingUses[kind], historicalUses[kind]);
  if (boosterUses > Object.values(remainingUses).reduce((a, b) => a + b, 0)) corrupt();
  const policy = campaignPolicy(level, definitionRevision);
  const replenishesStars = campaignReplenishesStars(level, definitionRevision);
  const boosterCeiling = campaignBoosterCeiling(level, definitionRevision);
  const board = validateBoard(state.board, state.nextId, definition, policy.colors, replenishesStars, placedPieces, boosterCeiling);
  const openingStarsRemoved = (definition.starred?.length ?? 0) - Object.values(board.pieces).filter(piece => piece.starred).length;
  let colorsCollected = 0;
  let metGoals = true;
  definition.goals.forEach((goal, index) => {
    const saved = goals[index];
    if (!isRecord(saved) || saved.kind !== goal.kind || saved.color !== goal.color || saved.target !== goal.target ||
        !isInteger(saved.collected, 0)) corrupt();
    if (goal.kind === 'points' && saved.collected !== state.score) corrupt();
    if (goal.kind === 'stars' && !replenishesStars && saved.collected !== openingStarsRemoved) corrupt();
    if (goal.color) colorsCollected += saved.collected;
    metGoals &&= saved.collected >= goal.target;
  });
  if (colorsCollected > clearedPieces || clearedPieces < 3 * spent + boosterUses ||
      clearedPieces > SIZE * SIZE * 1000 * (spent + boosterUses) ||
      state.score < clearedPieces * 100 || state.score > clearedPieces * 10_000) corrupt();
  if (revised) {
    validateRevisedReplay(level, definitionRevision, value.shifts, spent, boosterUses, remainingUses,
      state as unknown as CampaignAttempt, value.id, placements, openingGift as OpeningRetryGift | undefined);
  } else {
    if (spent + boosterUses === 0 && board.cells.some((id, index) => id !== 'p' + index)) corrupt();
    validateLegacyRng(definition.refillSeed, state.rng, clearedPieces, policy.refillRerolls);
  }

  const outcome = state.outcome;
  if (value.clearReceipt !== undefined) {
    const receipt = value.clearReceipt;
    const { coins, scoreCoins, moveCoins } = campaignClearReward(state.score, state.movesRemaining);
    const currentBonus = scoreCoins + moveCoins;
    if (!isRecord(receipt) || receipt.attemptId !== value.id || receipt.coins !== coins || bonusCoins === undefined ||
        !isInteger(bonusCoins - currentBonus, 0, (clearedThrough - 1) * MAX_BONUS_COINS_PER_CLEAR) || !metGoals) corrupt();
  }
  if (metGoals) {
    if (outcome.status !== 'won' || outcome.reason !== undefined || state.level !== clearedThrough) corrupt();
    return;
  }
  if (clearedThrough === LAST_CAMPAIGN_LEVEL) corrupt();
  if (state.movesRemaining === 0) {
    if (outcome.status !== 'retry' || outcome.reason !== 'out-of-moves') corrupt();
  } else if (legalMoves(board).length === 0) {
    if (outcome.status !== 'retry' || outcome.reason !== 'no-legal-shifts') corrupt();
  } else if (outcome.status !== 'playing' || outcome.reason !== undefined) corrupt();
}

function validateLegacyRng(seed: number, saved: number, pieces: number, rerolls: number): void {
  // Legacy saves lack shift history. Check the possible draw interval for their exact refill policy.
  for (let draws = 0; draws <= pieces * (1 + rerolls); draws++) {
    if (draws >= pieces && seed === saved) return;
    seed = nextRandom(seed).seed;
  }
  corrupt();
}

function validateRevisedReplay(
  level: CampaignLevelId, definitionRevision: CampaignDefinitionRevision, shifts: unknown, spent: number, boosterUses: number,
  used: BoosterStock, state: CampaignAttempt, attemptId: number, placements: readonly SavedPlacement[], openingGift?: OpeningRetryGift,
): void {
  if (!Array.isArray(shifts) || shifts.length !== spent + boosterUses) corrupt();
  let replayed = createCampaignAttempt(level, definitionRevision);
  if (openingGift) replayed = withRetryGift(replayed, attemptId).state;
  let uses = 0;
  const remainingUses = { ...used };
  let ordinal = 0;
  for (let turnIndex = 0; turnIndex <= shifts.length; turnIndex++) {
    while (placements[ordinal]?.afterTurn === turnIndex) {
      const { kind, id } = placements[ordinal];
      if (replayed.outcome.status !== 'playing') corrupt();
      const placement = placeRandomBooster(replayed.board, kind, replayed.rng, attemptId, ordinal++);
      if (!placement || placement.id !== id) corrupt();
      replayed = { ...replayed, board: placement.board };
    }
    if (turnIndex === shifts.length) break;
    const shift = shifts[turnIndex];
    if (!isRecord(shift)) corrupt();
    let action: Shift | BoosterActivation;
    if ('booster' in shift) {
      if (!BOOSTER_KINDS.includes(shift.booster as BoosterKind) || !isInteger(shift.index, 0, SIZE * SIZE - 1)) corrupt();
      action = { booster: shift.booster as BoosterKind, index: shift.index };
      if (--remainingUses[action.booster] < 0) corrupt();
      uses++;
    } else {
      if ((shift.axis !== 'row' && shift.axis !== 'column') || !isInteger(shift.index, 0, SIZE - 1) ||
          !isInteger(shift.offset, Number.MIN_SAFE_INTEGER) || shift.offset === 0) corrupt();
      action = { axis: shift.axis, index: shift.index, offset: shift.offset };
    }
    const turn = attemptCampaignTurn(replayed, action);
    if (!turn.accepted) corrupt();
    replayed = turn.state;
  }
  if (uses !== boosterUses || replayed.nextId !== state.nextId || replayed.rng !== state.rng || replayed.score !== state.score ||
      state.goals.some((goal, index) => goal.collected !== replayed.goals[index].collected) ||
      state.board.cells.some((id, index) => {
        if (id === null || id !== replayed.board.cells[index]) return true;
        const piece = state.board.pieces[id], expected = replayed.board.pieces[id];
        return piece.color !== expected.color || piece.starred !== expected.starred ||
          piece.locked !== expected.locked || piece.booster !== expected.booster;
      })) corrupt();
}

function validateBoard(
  value: unknown, nextId: number, definition: CampaignDefinition, palette: readonly string[], replenishesStars: boolean,
  placedPieces: ReadonlyMap<string, BoosterKind>, boosterCeiling?: BoosterKind,
): Board {
  if (!isRecord(value) || !Array.isArray(value.cells) || !isRecord(value.pieces)) corrupt();
  const opening = definition.opening.flat();
  for (const id of value.cells) {
    if (typeof id !== 'string' || !/^p(0|[1-9]\d*)$/.test(id) || Number(id.slice(1)) >= nextId) corrupt();
    const index = Number(id.slice(1));
    const piece = value.pieces[id];
    const validateOpeningStar = index < opening.length || !replenishesStars;
    if (!isRecord(piece) || typeof piece.color !== 'string' || !palette.includes(piece.color) ||
        (index < opening.length && piece.color !== opening[index]) ||
        (placedPieces.has(id) ? piece.booster !== placedPieces.get(id) || piece.locked === true
          : piece.booster !== undefined && (index < opening.length || !BOOSTER_KINDS.some((kind, order) =>
              kind === piece.booster && boosterCeiling !== undefined && order <= BOOSTER_KINDS.indexOf(boosterCeiling)))) ||
        piece.locked !== (definition.locked?.includes(index) ? true : undefined) ||
        (validateOpeningStar && piece.starred !== (definition.starred?.includes(index) ? true : undefined)) ||
        !Array.isArray(piece.footprint) ||
        piece.footprint.length !== 1 || !isRecord(piece.footprint[0])) corrupt();
  }

  const board = value as unknown as Board;
  try {
    assertBoard(board, true);
  } catch {
    corrupt();
  }
  if (findMatches(board).length) corrupt();
  return board;
}

function validateAchievementLedger(value: unknown, reached: number, activeLevel: number | undefined, originalCatalog: boolean): CampaignAchievementLedger {
  if (!isRecord(value) || !isRecord(value.levelBests) || !isValidAchievementMetrics(value.currentAttempt) ||
      !Array.isArray(value.earned) || !Array.isArray(value.pending) || value.earned.length > achievementCoins.size ||
      value.pending.length > value.earned.length) corrupt();
  for (const [level, best] of Object.entries(value.levelBests)) {
    if (!isInteger(Number(level), 1, reached) || String(Number(level)) !== level || !isValidAchievementMetrics(best) ||
        (best['last-move-wins'] ?? 0) > 1) corrupt();
  }
  const ledger = value as unknown as CampaignAchievementLedger;
  const activeBest = activeLevel === undefined ? undefined : ledger.levelBests[activeLevel];
  if (Object.entries(ledger.currentAttempt).some(([key, count]) => !activeBest || count > (activeBest[key] ?? 0))) corrupt();
  const earned = new Set(ledger.earned);
  if (earned.size !== ledger.earned.length || !isInteger(ledger.attemptAcknowledgements, 0,
      activeLevel === undefined ? 0 : earned.size - ledger.pending.length)) corrupt();
  // Players can claim any earned tier. Remaining IDs keep their original order.
  let nextPending = 0;
  for (const id of earned) {
    if (!achievementCoins.has(id)) corrupt();
    if (ledger.pending[nextPending] === id) nextPending++;
  }
  if (nextPending !== ledger.pending.length) corrupt();
  const { originalGoalIds } = ledger;
  if (originalGoalIds !== undefined && (originalCatalog || !Array.isArray(originalGoalIds) ||
      originalGoalIds.length > earned.size || new Set(originalGoalIds).size !== originalGoalIds.length ||
      originalGoalIds.some(id => !earned.has(id)))) corrupt();
  const totals = totalAchievementMetrics(Object.values(ledger.levelBests));
  const book = achievementBook(totals, reached, ledger.earned, originalCatalog ? 'all' : originalGoalIds);
  if (book.some(entry => earned.has(entry.id) !== (entry.progress >= entry.target))) corrupt();
  if (originalCatalog) {
    const carried = achievementBook(totals, reached, ledger.earned)
      .filter(entry => entry.earned && entry.progress < entry.target).map(entry => entry.id);
    if (carried.length) return { ...ledger, originalGoalIds: carried };
  }
  return ledger;
}

function decodeWardrobe(value: unknown, version: number, clearedThrough: number): SavedWardrobe {
  if (version === 1) return { purchases: [], equipped: {}, seenThrough: clearedThrough };
  if (!isRecord(value)) corrupt();
  if (version < 5) {
    if (typeof value.bowTieOwned !== 'boolean' || typeof value.bowTieEquipped !== 'boolean' ||
        (value.bowTieEquipped && !value.bowTieOwned)) corrupt();
    return {
      purchases: value.bowTieOwned ? [{ id: 'red-bow-tie', paid: RED_BOW_TIE.prices[0] }] : [],
      equipped: value.bowTieEquipped ? { neck: 'red-bow-tie' } : {},
      seenThrough: clearedThrough,
    };
  }
  const seenThrough = version === 5 ? clearedThrough : value.seenThrough;
  if (!isInteger(seenThrough, 0, clearedThrough)) corrupt();
  if (!Array.isArray(value.purchases) || value.purchases.length > WARDROBE_CATALOG.length || !isRecord(value.equipped)) corrupt();
  const owned = new Set<WardrobeItemId>();
  for (const purchase of value.purchases) {
    if (!isRecord(purchase)) corrupt();
    const item = wardrobeItem(purchase.id);
    if (!item || owned.has(item.id) || !isInteger(purchase.paid, 0) || !item.prices.includes(purchase.paid)) corrupt();
    owned.add(item.id);
  }
  for (const [slot, id] of Object.entries(value.equipped)) {
    const item = wardrobeItem(id);
    if (!item || item.slot !== slot || !owned.has(item.id)) corrupt();
  }
  return { ...value, seenThrough } as unknown as SavedWardrobe;
}

/** Validate the original wallet before awarding any historical level milestones. */
export function decodeCampaignSave(value: unknown): CampaignSave {
  if (!isRecord(value) || !isInteger(value.version, 1)) corrupt();
  if (value.version > CAMPAIGN_SAVE_VERSION) {
    throw new CampaignSaveError('unsupported', 'This campaign save uses an unsupported format version.');
  }
  if (!isInteger(value.levelDefinitionVersion, 1)) corrupt();
  const legacy = value.version === 1;
  const definitionRevision = value.levelDefinitionVersion;
  if (!isCampaignDefinitionRevision(definitionRevision) || (legacy && definitionRevision !== LEGACY_CAMPAIGN_REVISION)) {
    throw new CampaignSaveError('unsupported', 'This campaign save uses an unsupported level definition version.');
  }
  if (!isInteger(value.revision, 1) || !isInteger(value.clearedThrough, 0, LAST_CAMPAIGN_LEVEL)) corrupt();
  const wardrobe = decodeWardrobe(value.wardrobe, value.version, value.clearedThrough);
  const attemptCosmeticWrites = legacy ? 0 : value.attemptCosmeticWrites;
  const hasWardrobeActivity = wardrobe.purchases.length > 0 ||
    (value.version >= 6 && wardrobe.seenThrough >= WARDROBE_UNLOCK_LEVEL);
  if ((wardrobe.purchases.length > 0 && value.clearedThrough < WARDROBE_UNLOCK_LEVEL) ||
      !isInteger(attemptCosmeticWrites, 0, value.revision - 1) ||
      (attemptCosmeticWrites > 0 && !hasWardrobeActivity)) corrupt();

  const { bonusCoins } = value;
  if (bonusCoins !== undefined && (legacy || !isInteger(bonusCoins, 0, value.clearedThrough * MAX_BONUS_COINS_PER_CLEAR))) corrupt();
  let historicalPurchases = 0;
  const state = isRecord(value.attempt) ? value.attempt.state : null;
  const activeLevel = isRecord(state) && isInteger(state.level, 1, LAST_CAMPAIGN_LEVEL) ? state.level : undefined;
  const activeOutcome = isRecord(state) && isRecord(state.outcome) ? state.outcome : undefined;
  const streak = value.retryStreak;
  if (streak !== undefined) {
    if (!isRecord(streak) || Object.keys(streak).length !== 3 || streak.level !== activeLevel ||
        !isInteger(streak.level, Math.max(1, value.clearedThrough), LAST_CAMPAIGN_LEVEL) ||
        !isInteger(streak.losses, 1, value.revision) || !isInteger(streak.lastLossAttempt, 1, value.revision) ||
        !isRecord(value.attempt) || !isInteger(value.attempt.id, streak.lastLossAttempt, value.revision) ||
        (streak.lastLossAttempt === value.attempt.id && activeOutcome?.status !== 'retry')) corrupt();
  }
  if (isRecord(value.attempt) && value.attempt.openingGift !== undefined &&
      activeOutcome?.status !== 'won' &&
      (!isRecord(streak) || !isInteger(streak.losses, 3))) corrupt();
  if (isRecord(streak) && isInteger(streak.losses, 3) && isRecord(value.attempt) &&
      isInteger(value.attempt.id, 1) && isInteger(streak.lastLossAttempt, 1) && value.attempt.id > streak.lastLossAttempt &&
      value.attempt.openingGift === undefined && activeOutcome?.status !== 'won' &&
      activeLevel !== undefined && withRetryGift(createCampaignAttempt(activeLevel as CampaignLevelId, definitionRevision), value.attempt.id).gift) corrupt();
  const hasLedger = value.version >= 3;
  const sourceLedger = hasLedger
    ? validateAchievementLedger(value.achievements, Math.max(value.clearedThrough, activeLevel ?? 0), activeLevel, value.version <= 6)
    : emptyCampaignSave().achievements;
  if (!hasLedger && value.achievements !== undefined) corrupt();
  // V3 paid every earned tier immediately. Unread notices can already have funded purchases.
  const achievements = value.version === 3 ? { ...sourceLedger, pending: [] } : sourceLedger;
  let remaining = walletAfterWardrobe(value.clearedThrough, bonusCoins, achievements, wardrobe);
  if (remaining < 0) corrupt();
  const used = { ...EMPTY_BOOSTER_STOCK };
  const historicalUses = { ...EMPTY_BOOSTER_STOCK };
  if (value.pouch !== undefined) {
    const pouch = value.pouch;
    if (legacy || !isRecord(pouch) || !isRecord(pouch.bought) || !isRecord(pouch.stock)) corrupt();
    const spent = pouch.spent;
    if (spent !== undefined && (!isRecord(spent) || Object.keys(spent).length !== BOOSTER_KINDS.length)) corrupt();
    const currentBought = pouch.currentBought;
    if (currentBought !== undefined &&
        (!isRecord(currentBought) || Object.keys(currentBought).length !== BOOSTER_KINDS.length)) corrupt();
    for (const kind of BOOSTER_KINDS) {
      const count = pouch.stock[kind], bought = pouch.bought[kind];
      const { cost, level } = CAMPAIGN_BOOSTERS[kind];
      const oldCost = ORIGINAL_BOOSTER_COST[kind];
      if (!isInteger(bought, 0, Math.floor(remaining / oldCost)) || !isInteger(count, 0, bought) ||
          (bought > 0 && value.clearedThrough + 1 < level)) corrupt();
      const originalTotal = bought * oldCost;
      const paid = spent === undefined ? originalTotal : spent[kind];
      if (!isInteger(paid, originalTotal, remaining)) corrupt();
      const currentCount = currentBought === undefined ? 0 : currentBought[kind];
      if (!isInteger(currentCount, 0, bought - count) || (currentCount > 0 && spent === undefined)) corrupt();
      // Remove the explicitly recorded newest cohort before inferring the two older prices.
      // Only original stock purchases could leave charges or fund historical direct activations.
      const olderBought = bought - currentCount;
      const previousPurchases = (paid - currentCount * cost - olderBought * oldCost) /
        (PREVIOUS_BOOSTER_COST[kind] - oldCost);
      if (!isInteger(previousPurchases, 0, olderBought - count)) corrupt();
      const paidPlacements = previousPurchases + currentCount;
      remaining -= paid;
      historicalPurchases += bought - paidPlacements;
      used[kind] = bought - count;
      historicalUses[kind] = used[kind] - paidPlacements;
    }
  }

  if (value.attempt === null) {
    const historicalEnd = (value.clearedThrough === LEGACY_LAST_LEVEL || value.clearedThrough === PRE_EXPANSION_LAST_LEVEL) &&
      definitionRevision <= REVISED_CAMPAIGN_REVISION;
    const originalFinale = value.clearedThrough === PRE_EXTENSION_LAST_LEVEL &&
      (definitionRevision === LATE_CAMPAIGN_REVISION || definitionRevision === CAMPAIGN_STARS_REVISION ||
        definitionRevision === CAMPAIGN_BOOSTERS_REVISION);
    const currentEnd = value.clearedThrough === LAST_CAMPAIGN_LEVEL && hasCampaignDefinition(LAST_CAMPAIGN_LEVEL, definitionRevision);
    if ((!historicalEnd && !originalFinale && !currentEnd) || attemptCosmeticWrites !== 0) corrupt();
  } else {
    const nonTurnWrites = attemptCosmeticWrites + achievements.attemptAcknowledgements;
    validateAttempt(value.attempt, value.revision, value.clearedThrough, nonTurnWrites, definitionRevision, bonusCoins,
      historicalPurchases, used, historicalUses);
  }

  if (value.version === CAMPAIGN_SAVE_VERSION) return value as unknown as CampaignSave;
  const migrated = {
    ...value, version: CAMPAIGN_SAVE_VERSION, wardrobe, attemptCosmeticWrites, achievements,
  } as unknown as CampaignSave;
  return hasLedger ? migrated : awardCampaignAchievements(migrated);
}
