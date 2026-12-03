import {
  CAMPAIGN_LEVELS, DEFAULT_COLORS, SIZE, assertBoard, findMatches, legalMoves,
  type Board, type CampaignAttempt, type CampaignLevelId,
} from '../domain/index';

export const CAMPAIGN_SAVE_VERSION = 2;
// Bump when authored levels or resolver behavior change incompatibly with a saved attempt.
export const CAMPAIGN_LEVEL_DEFINITION_VERSION = 1;

const LAST_LEVEL = 5;
const COINS_PER_FIRST_CLEAR = 20;
export const BOW_TIE_COST = 100;
const CAMPAIGN_COLORS: readonly string[] = DEFAULT_COLORS.slice(0, 6);

export interface SavedCampaignAttempt {
  /** The committed revision that created this attempt. */
  readonly id: number;
  readonly state: CampaignAttempt;
}

export interface CampaignWardrobeState {
  readonly bowTieOwned: boolean;
  readonly bowTieEquipped: boolean;
}

export interface CampaignSave {
  readonly version: typeof CAMPAIGN_SAVE_VERSION;
  readonly levelDefinitionVersion: typeof CAMPAIGN_LEVEL_DEFINITION_VERSION;
  readonly revision: number;
  /** Each consecutive first clear contributes one reward. */
  readonly clearedThrough: 0 | CampaignLevelId;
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
  readonly nextLevel: CampaignLevelId | 6;
}

export type CampaignResume =
  | { readonly kind: 'attempt'; readonly attempt: SavedCampaignAttempt }
  | { readonly kind: 'level'; readonly level: CampaignLevelId }
  | { readonly kind: 'route'; readonly level: 6 };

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
    levelDefinitionVersion: CAMPAIGN_LEVEL_DEFINITION_VERSION,
    revision: 0,
    clearedThrough: 0,
    attempt: null,
    wardrobe: { bowTieOwned: false, bowTieEquipped: false },
    attemptCosmeticWrites: 0,
  };
}

export function campaignProgress(save: CampaignSave): CampaignProgress {
  const { clearedThrough } = save;
  const unlocked = clearedThrough === LAST_LEVEL;
  return {
    clearedThrough,
    coinBalance: clearedThrough * COINS_PER_FIRST_CLEAR - (save.wardrobe.bowTieOwned ? BOW_TIE_COST : 0),
    wardrobe: { ...save.wardrobe },
    unlocks: { mainMenu: unlocked, catWardrobe: unlocked },
    nextLevel: (clearedThrough + 1) as CampaignProgress['nextLevel'],
  };
}

export function campaignResume(save: CampaignSave): CampaignResume {
  if (save.attempt) return { kind: 'attempt', attempt: save.attempt };
  const level = campaignProgress(save).nextLevel;
  return level === 6 ? { kind: 'route', level } : { kind: 'level', level };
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

function validateAttempt(value: unknown, revision: number, clearedThrough: number, cosmeticWrites: number): void {
  if (!isRecord(value) || !isInteger(value.id, 1, revision) || !isRecord(value.state)) corrupt();
  const state = value.state;
  if (!isInteger(state.level, 1, LAST_LEVEL) || state.level < clearedThrough || state.level > clearedThrough + 1) corrupt();
  const definition = CAMPAIGN_LEVELS[state.level as CampaignLevelId];
  if (!isInteger(state.movesRemaining, 0, definition.moveBudget) ||
      revision - value.id - cosmeticWrites !== definition.moveBudget - state.movesRemaining ||
      !isInteger(state.rng, 1, 0xffffffff) || !isInteger(state.nextId, SIZE * SIZE) ||
      !isInteger(state.score, 0) || !Array.isArray(state.goals) || state.goals.length !== definition.goals.length ||
      !isRecord(state.outcome)) corrupt();

  const goals = state.goals;
  const clearedPieces = state.nextId - SIZE * SIZE;
  let collected = 0;
  let metGoals = true;
  definition.goals.forEach((goal, index) => {
    const saved = goals[index];
    if (!isRecord(saved) || saved.color !== goal.color || saved.target !== goal.target ||
        !isInteger(saved.collected, 0, clearedPieces)) corrupt();
    collected += saved.collected;
    metGoals &&= saved.collected >= goal.target;
  });
  const spent = definition.moveBudget - state.movesRemaining;
  if (collected > clearedPieces || clearedPieces < 3 * spent ||
      (spent === 0 ? clearedPieces !== 0 || state.score !== 0 : state.score === 0)) corrupt();

  const board = validateBoard(state.board, state.nextId);
  if (spent === 0 && (state.rng !== definition.refillSeed || definition.opening.flat().some(
    (color, index) => board.cells[index] !== 'p' + index || board.pieces['p' + index].color !== color,
  ))) corrupt();

  const outcome = state.outcome;
  if (metGoals) {
    if (outcome.status !== 'won' || outcome.reason !== undefined || state.level !== clearedThrough) corrupt();
    return;
  }
  if (state.movesRemaining === 0) {
    if (outcome.status !== 'retry' || outcome.reason !== 'out-of-moves') corrupt();
  } else if (legalMoves(board).length === 0) {
    if (outcome.status !== 'retry' || outcome.reason !== 'no-legal-shifts') corrupt();
  } else if (outcome.status !== 'playing' || outcome.reason !== undefined) corrupt();
}

function validateBoard(value: unknown, nextId: number): Board {
  if (!isRecord(value) || !Array.isArray(value.cells) || !isRecord(value.pieces)) corrupt();
  for (const id of value.cells) {
    if (typeof id !== 'string' || !/^p(0|[1-9]\d*)$/.test(id) || Number(id.slice(1)) >= nextId) corrupt();
    const piece = value.pieces[id];
    if (!isRecord(piece) || typeof piece.color !== 'string' || !CAMPAIGN_COLORS.includes(piece.color) ||
        piece.locked !== undefined || piece.starred !== undefined || !Array.isArray(piece.footprint) ||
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
  if (value.levelDefinitionVersion !== CAMPAIGN_LEVEL_DEFINITION_VERSION) {
    throw new CampaignSaveError('unsupported', 'This campaign save uses an unsupported level definition version.');
  }
  if (!isInteger(value.revision, 1) || !isInteger(value.clearedThrough, 0, LAST_LEVEL)) corrupt();
  const legacy = value.version === 1;
  const { wardrobe, attemptCosmeticWrites } = legacy ? emptyCampaignSave() : value;
  if (!isRecord(wardrobe) || typeof wardrobe.bowTieOwned !== 'boolean' ||
      typeof wardrobe.bowTieEquipped !== 'boolean' ||
      (wardrobe.bowTieEquipped && !wardrobe.bowTieOwned) ||
      (wardrobe.bowTieOwned && value.clearedThrough !== LAST_LEVEL) ||
      !isInteger(attemptCosmeticWrites, 0, value.revision - 1) ||
      (attemptCosmeticWrites > 0 && !wardrobe.bowTieOwned)) corrupt();

  if (value.attempt === null) {
    if (value.clearedThrough !== LAST_LEVEL || attemptCosmeticWrites !== 0) corrupt();
  } else {
    validateAttempt(value.attempt, value.revision, value.clearedThrough, attemptCosmeticWrites);
  }

  return legacy
    ? { ...value, version: CAMPAIGN_SAVE_VERSION, wardrobe, attemptCosmeticWrites } as unknown as CampaignSave
    : value as unknown as CampaignSave;
}
