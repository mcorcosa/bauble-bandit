import {
  LAST_CAMPAIGN_LEVEL, SIZE, assertBoard, attemptCampaignShift, createCampaignAttempt, findMatches, legalMoves,
  nextRandom, type Board, type CampaignAttempt, type CampaignLevelId, type Shift,
} from '../domain/index';
import {
  campaignBoosterCeiling, campaignDefinition, campaignPolicy, campaignReplenishesStars, hasCampaignDefinition, isCampaignDefinitionRevision,
  CAMPAIGN_BOOSTERS_REVISION, CAMPAIGN_STARS_REVISION, LATE_CAMPAIGN_REVISION, LEGACY_CAMPAIGN_REVISION, REVISED_CAMPAIGN_REVISION,
  type CampaignDefinition, type CampaignDefinitionRevision,
} from '../domain/campaignDifficulty';
import { BOOSTER_KINDS, type BoosterKind } from '../domain/boosters';
import { PRE_EXPANSION_LAST_LEVEL } from '../domain/campaignLevels';
import { campaignClearReward, FIRST_CLEAR_BASE_COINS } from './CampaignReward';

export const CAMPAIGN_SAVE_VERSION = 2;

const LEGACY_LAST_LEVEL = 5;
export const WARDROBE_UNLOCK_LEVEL = 5;
export const BOW_TIE_COST = 100;
// Storage ceiling above the maximum reward allowed by the authored move budgets and score validation.
const MAX_BONUS_COINS_PER_CLEAR = 100_000_000;

export interface SavedCampaignAttempt {
  /** The committed revision that created this attempt. */
  readonly id: number;
  readonly state: CampaignAttempt;
  /** Accepted shifts let revised saves verify the settled state against the original refill stream. */
  readonly shifts?: readonly Shift[];
  /** The active first-clear payout. Its metrics live on the settled attempt. */
  readonly clearReceipt?: { readonly attemptId: number; readonly coins: number };
}

export interface CampaignWardrobeState {
  readonly bowTieOwned: boolean;
  readonly bowTieEquipped: boolean;
}

export interface CampaignSave {
  readonly version: typeof CAMPAIGN_SAVE_VERSION;
  readonly levelDefinitionVersion: CampaignDefinitionRevision;
  readonly revision: number;
  /** Each consecutive first clear contributes one reward. */
  readonly clearedThrough: 0 | CampaignLevelId;
  /** Coins earned above the historical 20 per clear. Older saves omit this field. */
  readonly bonusCoins?: number;
  readonly attempt: SavedCampaignAttempt | null;
  readonly wardrobe: CampaignWardrobeState;
  /** Cosmetic writes since this attempt was created. Its identity and state stay intact. */
  readonly attemptCosmeticWrites: number;
}

export interface CampaignProgress {
  readonly clearedThrough: CampaignSave['clearedThrough'];
  readonly coinBalance: number;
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
    wardrobe: { bowTieOwned: false, bowTieEquipped: false },
    attemptCosmeticWrites: 0,
  };
}

export function campaignProgress(save: CampaignSave): CampaignProgress {
  const { clearedThrough } = save;
  const unlocked = clearedThrough >= WARDROBE_UNLOCK_LEVEL;
  return {
    clearedThrough,
    coinBalance: clearedThrough * FIRST_CLEAR_BASE_COINS + (save.bonusCoins ?? 0)
      - (save.wardrobe.bowTieOwned ? BOW_TIE_COST : 0),
    wardrobe: { ...save.wardrobe },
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
  value: unknown, revision: number, clearedThrough: number, cosmeticWrites: number, definitionRevision: CampaignDefinitionRevision,
  bonusCoins: number | undefined,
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
  if (!isInteger(state.movesRemaining, 0, definition.moveBudget) ||
      revision - value.id - cosmeticWrites !== definition.moveBudget - state.movesRemaining ||
      !isInteger(state.rng, 1, 0xffffffff) || !isInteger(state.nextId, SIZE * SIZE) ||
      !isInteger(state.score, 0) || !Array.isArray(state.goals) || state.goals.length !== definition.goals.length ||
      !isRecord(state.outcome)) corrupt();

  const goals = state.goals;
  const clearedPieces = state.nextId - SIZE * SIZE;
  const spent = definition.moveBudget - state.movesRemaining;
  const policy = campaignPolicy(level, definitionRevision);
  const replenishesStars = campaignReplenishesStars(level, definitionRevision);
  const boosterCeiling = campaignBoosterCeiling(level, definitionRevision);
  const board = validateBoard(state.board, state.nextId, definition, policy.colors, replenishesStars, boosterCeiling);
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
  if (colorsCollected > clearedPieces || clearedPieces < 3 * spent || clearedPieces > SIZE * SIZE * 1000 * spent ||
      state.score < clearedPieces * 100 || state.score > clearedPieces * 10_000) corrupt();
  if (revised) {
    validateRevisedReplay(level, definitionRevision, value.shifts, spent, state as unknown as CampaignAttempt);
  } else {
    if (spent === 0 && board.cells.some((id, index) => id !== 'p' + index)) corrupt();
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
  level: CampaignLevelId, definitionRevision: CampaignDefinitionRevision, shifts: unknown, spent: number, state: CampaignAttempt,
): void {
  if (!Array.isArray(shifts) || shifts.length !== spent) corrupt();
  let replayed = createCampaignAttempt(level, definitionRevision);
  for (const shift of shifts) {
    if (!isRecord(shift) || (shift.axis !== 'row' && shift.axis !== 'column') ||
        !isInteger(shift.index, 0, SIZE - 1) || !isInteger(shift.offset, Number.MIN_SAFE_INTEGER) || shift.offset === 0) corrupt();
    const turn = attemptCampaignShift(replayed, { axis: shift.axis, index: shift.index, offset: shift.offset });
    if (!turn.accepted) corrupt();
    replayed = turn.state;
  }
  if (replayed.nextId !== state.nextId || replayed.rng !== state.rng || replayed.score !== state.score ||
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
  boosterCeiling?: BoosterKind,
): Board {
  if (!isRecord(value) || !Array.isArray(value.cells) || !isRecord(value.pieces)) corrupt();
  const opening = definition.opening.flat();
  for (const id of value.cells) {
    if (typeof id !== 'string' || !/^p(0|[1-9]\d*)$/.test(id) || Number(id.slice(1)) >= nextId) corrupt();
    const index = Number(id.slice(1));
    const piece = value.pieces[id];
    const validateOpeningStar = index < opening.length || !replenishesStars;
    if (!isRecord(piece) || typeof piece.color !== 'string' || !palette.includes(piece.color) ||
        (index < opening.length && (piece.color !== opening[index] || piece.booster !== undefined)) ||
        (piece.booster !== undefined && !BOOSTER_KINDS.some((kind, order) =>
          kind === piece.booster && boosterCeiling !== undefined && order <= BOOSTER_KINDS.indexOf(boosterCeiling))) ||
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

/** Valid V1 saves normalize in memory. The store persists V2 on the next committed write. */
export function decodeCampaignSave(value: unknown): CampaignSave {
  if (!isRecord(value) || !isInteger(value.version, 1)) corrupt();
  if (value.version !== 1 && value.version !== CAMPAIGN_SAVE_VERSION) {
    throw new CampaignSaveError('unsupported', 'This campaign save uses an unsupported format version.');
  }
  if (!isInteger(value.levelDefinitionVersion, 1)) corrupt();
  const legacy = value.version === 1;
  const definitionRevision = value.levelDefinitionVersion;
  if (!isCampaignDefinitionRevision(definitionRevision) || (legacy && definitionRevision !== LEGACY_CAMPAIGN_REVISION)) {
    throw new CampaignSaveError('unsupported', 'This campaign save uses an unsupported level definition version.');
  }
  if (!isInteger(value.revision, 1) || !isInteger(value.clearedThrough, 0, LAST_CAMPAIGN_LEVEL)) corrupt();
  const { wardrobe, attemptCosmeticWrites } = legacy ? emptyCampaignSave() : value;
  if (!isRecord(wardrobe) || typeof wardrobe.bowTieOwned !== 'boolean' ||
      typeof wardrobe.bowTieEquipped !== 'boolean' ||
      (wardrobe.bowTieEquipped && !wardrobe.bowTieOwned) ||
      (wardrobe.bowTieOwned && value.clearedThrough < WARDROBE_UNLOCK_LEVEL) ||
      !isInteger(attemptCosmeticWrites, 0, value.revision - 1) ||
      (attemptCosmeticWrites > 0 && !wardrobe.bowTieOwned)) corrupt();

  const { bonusCoins } = value;
  if (bonusCoins !== undefined && (legacy || !isInteger(bonusCoins, 0, value.clearedThrough * MAX_BONUS_COINS_PER_CLEAR))) corrupt();

  if (value.attempt === null) {
    const historicalEnd = (value.clearedThrough === LEGACY_LAST_LEVEL || value.clearedThrough === PRE_EXPANSION_LAST_LEVEL) &&
      definitionRevision <= REVISED_CAMPAIGN_REVISION;
    const currentEnd = value.clearedThrough === LAST_CAMPAIGN_LEVEL &&
      (definitionRevision === LATE_CAMPAIGN_REVISION || definitionRevision === CAMPAIGN_STARS_REVISION ||
        definitionRevision === CAMPAIGN_BOOSTERS_REVISION);
    if ((!historicalEnd && !currentEnd) || attemptCosmeticWrites !== 0) corrupt();
  } else {
    validateAttempt(value.attempt, value.revision, value.clearedThrough, attemptCosmeticWrites, definitionRevision, bonusCoins);
  }

  return legacy
    ? { ...value, version: CAMPAIGN_SAVE_VERSION, wardrobe, attemptCosmeticWrites } as unknown as CampaignSave
    : value as unknown as CampaignSave;
}
