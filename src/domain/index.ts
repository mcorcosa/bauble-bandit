/** Deterministic Rowshift rules. Coordinates are zero-based; positive shifts go right/down. */
import { nextRandom } from './random';
import { advanceDirector, applyPressure, createDirector, DEFAULT_STARTING_COLORS, recordLock, collectStars, starSpawnCadence, levelMultiplier, colorsForLevel, lockCapForLevel, effectiveGameplayLevel, starsRequired, STAR_LEVEL_TUNING, type DirectorState, type StartingColorCount, type MaximumColorCount } from './director';
import { calculateScore, type ClearScore } from './scoring';
import { isLockPlacementEligible } from './lock-eligibility';
import { BLAST_POINTS, BOOSTER_KINDS, CAMPAIGN_BOOSTERS, boosterRewards, chainedBoosterBlasts, type BoosterActivation, type BoosterBlast, type BoosterKind, type BoosterRules } from './boosters';
import type { CampaignGoal, CampaignLevelId } from './campaignLevels';
import {
  campaignAttemptRevision, campaignBoosterCeiling, campaignDefinition, campaignPolicy, campaignReplenishesStars,
  currentCampaignRevision, LEGACY_CAMPAIGN_REVISION,
  type CampaignDefinition, type CampaignDefinitionRevision,
} from './campaignDifficulty';
export { CAMPAIGN_LEVELS } from './campaignDifficulty';
export { LAST_CAMPAIGN_LEVEL } from './campaignLevels';
export type { CampaignColor, CampaignGoal, CampaignLevelDefinition, CampaignLevelId } from './campaignLevels';
export { isLockPlacementEligible } from './lock-eligibility';
export type { ClearGroups } from './lock-eligibility';
export { nextRandom } from './random';
export { advanceDirector, applyPressure, createDirector, DEFAULT_STARTING_COLORS } from './director';
export type { DirectorState, MovePerformance, StartingColorCount, MaximumColorCount, ActiveColorCount } from './director';
export { collectStars, starSpawnCadence, levelMultiplier, colorsForLevel, lockCapForLevel, starsRequired, effectiveGameplayLevel, STAR_LEVEL_TUNING } from './director';
export { calculateScore } from './scoring';
export type { ClearScore, GroupScore, ScoringGroup } from './scoring';
export const SIZE = 6;
export const DEFAULT_COLORS = Object.freeze(['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'cyan', 'pink', 'gray'] as const);
export type RefillRerolls = 0 | 1 | 2 | 3;
// Selected by the deterministic balance measurement; explicit zero retains controls.
export const DEFAULT_REFILL_REROLLS: RefillRerolls = 1;
export type PieceId = string;
export interface Cell { readonly row: number; readonly column: number }
/** Occupancy is separate from identity. Multi-cell pieces can later claim several cells. */
export interface Piece {
  readonly id: PieceId;
  readonly color: string;
  readonly kind: 'base';
  readonly locked?: boolean;
  readonly starred?: boolean;
  readonly booster?: BoosterKind;
  readonly footprint: readonly Cell[];
}
export interface Board {
  readonly cells: readonly (PieceId | null)[];
  readonly pieces: Readonly<Record<PieceId, Piece>>;
}
export interface GameState {
  readonly board: Board;
  readonly colors: readonly string[];
  readonly rng: number;
  readonly nextId: number;
  readonly score: number;
  readonly director: DirectorState;
  readonly gameOver: boolean;
  readonly refillRerolls: RefillRerolls;
}
/** Six-color ceiling and zero rerolls retain historical balance controls, not normal Classic. */
export interface GameOptions {
  readonly startingColors?: StartingColorCount;
  readonly maxColors?: MaximumColorCount;
  readonly refillRerolls?: RefillRerolls;
}
export interface Shift { readonly axis: 'row' | 'column'; readonly index: number; readonly offset: number }
export interface CellDiff { readonly cell: Cell; readonly before: PieceId | null; readonly after: PieceId | null }
export interface Movement { readonly id: PieceId; readonly from: Cell; readonly to: Cell }
export interface ResolutionEvent {
  readonly type: 'shift' | 'clear' | 'gravity' | 'refill' | 'reshuffle' | 'lock' | 'director' | 'game-over';
  readonly cascade: number;
  readonly cells: readonly CellDiff[];
  readonly movements: readonly Movement[];
  readonly removed: readonly Piece[];
  readonly added: readonly Piece[];
  readonly scoreDelta: number;
  readonly score?: ClearScore;
  readonly boosterBlasts?: readonly BoosterBlast[];
  readonly blastBonus?: number;
  readonly starsCollected?: number;
  readonly scoreTotal?: number;
  readonly directorBefore?: DirectorState;
  readonly directorAfter?: DirectorState;
  readonly gameOver?: boolean;
}
export type ShiftResult =
  | { readonly accepted: false; readonly state: GameState; readonly attempted: Board; readonly events: readonly ResolutionEvent[]; readonly scoreDelta: 0; readonly reason: 'no-match' | 'locked' | 'game-over' }
  | { readonly accepted: true; readonly state: GameState; readonly events: readonly ResolutionEvent[]; readonly cascades: number; readonly scoreDelta: number; readonly lockEligible: boolean };

export type BoardState = Pick<GameState, 'board' | 'rng' | 'nextId' | 'score'>;

export type CampaignGoalProgress = CampaignGoal & {
  readonly collected: number;
};

export type CampaignOutcome =
  | { readonly status: 'playing' }
  | { readonly status: 'won' }
  | { readonly status: 'retry'; readonly reason: 'out-of-moves' | 'no-legal-shifts' };

export interface CampaignAttempt extends BoardState {
  readonly level: CampaignLevelId;
  readonly definitionRevision?: Exclude<CampaignDefinitionRevision, typeof LEGACY_CAMPAIGN_REVISION>;
  readonly movesRemaining: number;
  readonly goals: readonly CampaignGoalProgress[];
  readonly outcome: CampaignOutcome;
}

export type CampaignShiftResult =
  | { readonly accepted: false; readonly state: CampaignAttempt; readonly attempted: Board; readonly events: readonly ResolutionEvent[];
      readonly reason: 'no-match' | 'locked' | 'invalid-shift' | 'invalid-target' | 'finished' }
  | { readonly accepted: true; readonly state: CampaignAttempt; readonly events: readonly ResolutionEvent[]; readonly cascades: number };

const cell = (index: number): Cell => ({ row: Math.floor(index / SIZE), column: index % SIZE });
const at = (row: number, column: number): number => row * SIZE + column;
const wrap = (value: number): number => ((value % SIZE) + SIZE) % SIZE;
function palette(colors: readonly string[]): void {
  if (colors.length !== 9 || new Set(colors).size !== 9 || colors.some(c => typeof c !== 'string' || !c.length)) {
    throw new Error('Exactly nine distinct nonempty colors are required');
  }
}

/** Validates occupancy and identity; holes are permitted during a resolution. */
export function assertBoard(board: Board, full = false): void {
  if (board.cells.length !== SIZE * SIZE) throw new Error('Board must be 6 by 6');
  const occupied = new Set<string>();
  for (const id of board.cells) {
    if (id === null) { if (full) throw new Error('Board contains a hole'); continue; }
    if (occupied.has(id) || !Object.hasOwn(board.pieces, id)) throw new Error('Invalid occupancy');
    occupied.add(id);
    const p = board.pieces[id];
    if (p.id !== id || p.kind !== 'base' || (p.locked !== undefined && typeof p.locked !== 'boolean') || (p.starred !== undefined && typeof p.starred !== 'boolean') || p.footprint.length !== 1 || p.footprint[0].row !== 0 || p.footprint[0].column !== 0) {
      throw new Error('Unsupported piece shape or identity');
    }
  }
  if (Object.keys(board.pieces).length !== occupied.size) throw new Error('Unoccupied piece');
}

/** Qualifying components and their members are ordered by row-major occupancy. */
export function findMatchGroups(board: Board): readonly (readonly PieceId[])[] {
  const groups: PieceId[][] = [];
  const visited = new Set<number>();
  for (let start = 0; start < board.cells.length; start++) {
    const id = board.cells[start];
    if (id === null || visited.has(start)) continue;
    const color = board.pieces[id].color;
    const pending = [start], component: number[] = [];
    visited.add(start);
    while (pending.length) {
      const position = pending.pop()!;
      component.push(position);
      const { row, column } = cell(position);
      for (const [r, c] of [[row - 1, column], [row + 1, column], [row, column - 1], [row, column + 1]]) {
        if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) continue;
        const neighbor = at(r, c), next = board.cells[neighbor];
        if (next === null || visited.has(neighbor) || board.pieces[next].color !== color) continue;
        visited.add(neighbor);
        pending.push(neighbor);
      }
    }
    if (component.length >= 3) groups.push(component.sort((a, b) => a - b).map(i => board.cells[i]!));
  }
  return groups;
}

/** Returns all matched IDs globally row-major, including interleaved components. */
export function findMatches(board: Board): readonly PieceId[] {
  const matched = new Set(findMatchGroups(board).flat());
  return board.cells.filter((id): id is PieceId => id !== null && matched.has(id));
}

export function scoreMatches(board: Board, cascade = 1): ClearScore {
  return scoreGroups(board, findMatchGroups(board), cascade);
}

function scoreGroups(board: Board, groups: readonly (readonly PieceId[])[], cascade: number): ClearScore {
  return calculateScore(groups.map(ids => ({ ids, locksCleared: ids.filter(id => board.pieces[id].locked).length })), cascade);
}

export function isValidShift(shift: Shift): boolean {
  return (shift.axis === 'row' || shift.axis === 'column') && Number.isInteger(shift.index) && shift.index >= 0 && shift.index < SIZE &&
    Number.isSafeInteger(shift.offset) && shift.offset !== 0;
}
function validateShift(shift: Shift): void {
  if (!isValidShift(shift)) throw new Error('Invalid shift');
}
export function shiftBoard(board: Board, shift: Shift): Board {
  validateShift(shift);
  if (isLineLocked(board, shift)) throw new Error('Line is locked');
  const cells = [...board.cells];
  const offset = wrap(shift.offset);
  for (let n = 0; n < SIZE; n++) {
    const from = shift.axis === 'row' ? at(shift.index, n) : at(n, shift.index);
    const to = shift.axis === 'row' ? at(shift.index, wrap(n + offset)) : at(wrap(n + offset), shift.index);
    cells[to] = board.cells[from];
  }
  return { cells, pieces: board.pieces };
}

export function isLineLocked(board: Board, line: Pick<Shift, 'axis' | 'index'>): boolean {
  validateShift({ ...line, offset: 1 });
  return board.cells.some((id, i) => id !== null && board.pieces[id].locked && (line.axis === 'row' ? Math.floor(i / SIZE) : i % SIZE) === line.index);
}

export function legalMoves(board: Board): readonly Shift[] {
  assertBoard(board, true);
  if (findMatches(board).length) throw new Error('Legal move search requires a stable board');
  return [...matchingShifts(board)];
}

function* matchingShifts(board: Board): Generator<Shift> {
  for (const axis of ['row', 'column'] as const) for (let index = 0; index < SIZE; index++) for (let offset = 1; offset < SIZE; offset++) {
    const move = { axis, index, offset };
    if (isLineLocked(board, move)) continue;
    if (findMatches(shiftBoard(board, move)).length) yield move;
  }
}

function diff(type: ResolutionEvent['type'], before: Board, after: Board, cascade = 0): ResolutionEvent {
  const previous = new Map(before.cells.flatMap((id, i) => id === null ? [] : [[id, i] as const]));
  const movements: Movement[] = [];
  after.cells.forEach((id, i) => {
    if (id !== null && previous.has(id) && previous.get(id) !== i) movements.push({ id, from: cell(previous.get(id)!), to: cell(i) });
  });
  return {
    type, cascade, movements,
    cells: before.cells.flatMap((id, i) => id === after.cells[i] ? [] : [{ cell: cell(i), before: id, after: after.cells[i] }]),
    removed: Object.values(before.pieces).filter(p => after.pieces[p.id] !== p),
    added: Object.values(after.pieces).filter(p => before.pieces[p.id] !== p),
    scoreDelta: 0,
  };
}
export const piece = (id: string, color: string): Piece => ({ id, color, kind: 'base', footprint: [{ row: 0, column: 0 }] });

/** Creates a stable board with a legal move, consuming only the supplied RNG state. */
export function createGame(seed: number, colors: readonly string[] = DEFAULT_COLORS, options: GameOptions = {}): GameState {
  palette(colors);
  nextRandom(seed); // Validate even before sampling.
  let rng = seed;
  const refillRerolls = options.refillRerolls ?? DEFAULT_REFILL_REROLLS;
  if (![0, 1, 2, 3].includes(refillRerolls)) throw new Error('Refill rerolls must be 0 through 3');
  // Independent stream: stage timing never depends on how much refill randomness a move used.
  const director = createDirector((seed ^ 0xa511e9b3) >>> 0, options.startingColors, options.maxColors);
  for (let attempt = 0; attempt < 10000; attempt++) {
    const cells: (PieceId | null)[] = Array(SIZE * SIZE).fill(null);
    const pieces: Record<PieceId, Piece> = {};
    for (let i = 0; i < SIZE * SIZE; i++) {
      const id = `p${i}`;
      cells[i] = id;
      // Check the partial board with the same matcher used for moves and cascades.
      // At most the two previously filled neighbors can forbid a color.
      const available = colors.slice(0, director.activeColors).filter(color => {
        pieces[id] = piece(id, color);
        return !findMatches({ cells, pieces }).length;
      });
      const random = nextRandom(rng); rng = random.seed;
      pieces[id] = piece(id, available[Math.floor(random.value * available.length)]);
    }
    const board = { cells, pieces };
    if (legalMoves(board).length) return { board, colors: [...colors], rng, nextId: SIZE * SIZE, score: 0, director, gameOver: false, refillRerolls };
  }
  throw new Error('Unable to generate a playable board');
}

function assertState(state: GameState): void {
  palette(state.colors); assertBoard(state.board, true); nextRandom(state.rng);
  if (!Number.isSafeInteger(state.nextId) || state.nextId < 0 || Object.values(state.board.pieces).some(p => !state.colors.slice(0, state.director.activeColors).includes(p.color))) throw new Error('Invalid state');
  if (Object.keys(state.board.pieces).some(id => /^p(0|[1-9]\d*)$/.test(id) && Number(id.slice(1)) >= state.nextId)) throw new Error('Invalid piece ID sequence');
  if (findMatches(state.board).length) throw new Error('Operation requires a stable board');
  if (!Number.isSafeInteger(state.score) || state.score < 0 || typeof state.gameOver !== 'boolean') throw new Error('Invalid score/status');
  const d = state.director;
  nextRandom(d.rng);
  if (!Number.isInteger(d.lockCooldownMovesRemaining) || d.lockCooldownMovesRemaining < 0 || d.lockCooldownMovesRemaining > 2) throw new Error("Invalid lock cooldown");
  if (d.maxColors === 9) {
    if (d.startingColors !== 6 || !Number.isSafeInteger(d.level) || d.level < 1 ||
        !Number.isSafeInteger(d.stars) || d.stars < 0 || d.stars >= starsRequired(d.level) ||
        !Number.isSafeInteger(d.starCharge) || d.starCharge < 0 || !Number.isSafeInteger(d.acceptedMoves) || d.acceptedMoves < 0 ||
        d.activeColors !== colorsForLevel(d.level) || d.difficultyStage !== effectiveGameplayLevel(d.level) - 1 || d.lockCap !== lockCapForLevel(d.level) || d.movesUntilStage !== null ||
        !Number.isInteger(d.graceMovesRemaining) || d.graceMovesRemaining < 0 || d.graceMovesRemaining > 2 || !Number.isFinite(d.pressure) || d.pressure < 0 ||
        (d.lockCap === 0 ? d.lockTarget !== null : !Number.isInteger(d.lockTarget) || d.lockTarget! < 3 || d.lockTarget! > 8) ||
        ![0,1,2,3].includes(state.refillRerolls) || Object.values(state.board.pieces).filter(p => p.starred).length > STAR_LEVEL_TUNING.starCap) throw new Error('Invalid star director');
    return;
  }
  const colorStages = d.maxColors - d.startingColors, maxStage = colorStages + 7;
  if (![0, 1, 2, 3].includes(state.refillRerolls) || ![6, 8].includes(d.maxColors) || ![4, 5, 6].includes(d.startingColors) || !Number.isSafeInteger(d.acceptedMoves) || d.acceptedMoves < 0 || !Number.isInteger(d.difficultyStage) || d.difficultyStage < 0 || d.difficultyStage > maxStage ||
      d.activeColors !== Math.min(d.maxColors, d.startingColors + d.difficultyStage) || d.lockCap !== (d.difficultyStage <= colorStages ? 0 : d.difficultyStage - colorStages + 1) ||
      (d.movesUntilStage === null ? d.difficultyStage !== maxStage : !Number.isInteger(d.movesUntilStage) || d.movesUntilStage < 1 || d.difficultyStage === maxStage) ||
      !Number.isInteger(d.graceMovesRemaining) || d.graceMovesRemaining < 0 || d.graceMovesRemaining > 2 || !Number.isFinite(d.pressure) || d.pressure < 0 ||
      (d.lockCap === 0 ? d.lockTarget !== null : !Number.isInteger(d.lockTarget) || d.lockTarget! < 3 || d.lockTarget! > 8)) throw new Error('Invalid director');
}

/** Stable shuffle preserves every piece and color. Failure is explicit, never silently destructive. */
export function reshuffle(state: GameState): { readonly state: GameState; readonly events: readonly ResolutionEvent[] } {
  assertState(state);
  let rng = state.rng;
  for (let attempt = 0; attempt < 10000; attempt++) {
    const cells = [...state.board.cells];
    for (let i = cells.length - 1; i > 0; i--) {
      const random = nextRandom(rng); rng = random.seed;
      const j = Math.floor(random.value * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    const board = { cells, pieces: state.board.pieces };
    if (!findMatches(board).length && legalMoves(board).length) {
      return { state: { ...state, board, rng, gameOver: false }, events: [diff('reshuffle', state.board, board)] };
    }
  }
  throw new Error('No playable reshuffle found within 10000 attempts');
}

/** Row-major candidates: adding a lock must retain at least one permitted legal move. */
export function safeLockCandidates(board: Board): readonly PieceId[] {
  assertBoard(board, true);
  if (findMatches(board).length) throw new Error('Lock placement requires a stable board');
  return board.cells.filter((id): id is PieceId => {
    if (id === null || board.pieces[id].locked) return false;
    const locked = { ...board.pieces[id], locked: true };
    return legalMoves({ cells: board.cells, pieces: { ...board.pieces, [id]: locked } }).length > 0;
  });
}

/** No candidate/no capacity/no pressure means no RNG consumption and no forced loss. */
export function tryPlaceSafeLock(board: Board, director: DirectorState): { board: Board; director: DirectorState; placedId?: PieceId } {
  if (director.lockTarget === null || director.graceMovesRemaining > 0 || director.lockCooldownMovesRemaining > 0 || director.pressure < director.lockTarget || Object.values(board.pieces).filter(p => p.locked).length >= director.lockCap) return { board, director };
  const candidates = safeLockCandidates(board);
  if (!candidates.length) return { board, director };
  const random = nextRandom(director.rng);
  const placedId = candidates[Math.floor(random.value * candidates.length)];
  return { board: { cells: board.cells, pieces: { ...board.pieces, [placedId]: { ...board.pieces[placedId], locked: true } } }, director: recordLock({ ...director, rng: random.seed }), placedId };
}

export function isGameOver(board: Board): boolean { return legalMoves(board).length === 0; }

/** Row-major refill. Rerolls are additional draws; never reject a final candidate. */
export function refillBoard(board: Board, colors: readonly string[], activeColors: number, seed: number, nextId: number, rerolls: RefillRerolls) {
  assertBoard(board); palette(colors); nextRandom(seed);
  if (!Number.isInteger(activeColors) || activeColors < 4 || activeColors > colors.length || ![0, 1, 2, 3].includes(rerolls)) throw new Error('Invalid refill policy');
  if (!Number.isSafeInteger(nextId) || nextId < 0) throw new Error('Invalid piece ID sequence');
  const cells = [...board.cells], pieces = { ...board.pieces };
  let rng = seed, draws = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i] === null) {
    const id = `p${nextId++}`;
    if (!Number.isSafeInteger(nextId) || Object.hasOwn(pieces, id)) throw new Error('Piece ID sequence exhausted or colliding');
    cells[i] = id;
    for (let attempt = 0; attempt <= rerolls; attempt++) {
      const random = nextRandom(rng); rng = random.seed; draws++;
      pieces[id] = piece(id, colors[Math.floor(random.value * activeColors)]);
      // Existing matches elsewhere, e.g. formed by gravity, do not veto this candidate.
      if (attempt === rerolls || !findMatches({ cells, pieces }).includes(id)) break;
    }
  }
  return { board: { cells, pieces } as Board, rng, nextId, draws };
}

/** Starts an independent attempt with the authored board and refill stream. */
export function createCampaignAttempt(level: CampaignLevelId, revision = currentCampaignRevision(level)): CampaignAttempt {
  return createCampaignOpeningAttempt(level, revision, campaignDefinition(level, revision));
}

/** Shared opening construction for authored definitions and offline candidate verification. */
export function createCampaignOpeningAttempt(
  level: CampaignLevelId, revision: CampaignDefinitionRevision, definition: CampaignDefinition,
): CampaignAttempt {
  const cells: PieceId[] = [];
  const pieces: Record<PieceId, Piece> = {};
  for (const [index, color] of definition.opening.flat().entries()) {
    const id = `p${index}`;
    cells.push(id);
    pieces[id] = {
      ...piece(id, color),
      ...(definition.locked?.includes(index) ? { locked: true } : {}),
      ...(definition.starred?.includes(index) ? { starred: true } : {}),
    };
  }
  return {
    level,
    ...(revision !== LEGACY_CAMPAIGN_REVISION ? { definitionRevision: revision } : {}),
    board: { cells, pieces },
    rng: definition.refillSeed,
    nextId: cells.length,
    score: 0,
    movesRemaining: definition.moveBudget,
    goals: definition.goals.map(goal => ({ ...goal, collected: 0 })),
    outcome: { status: 'playing' },
  };
}

export function retryCampaignAttempt(state: CampaignAttempt): CampaignAttempt {
  return createCampaignAttempt(state.level, campaignAttemptRevision(state));
}

/** Applies one slide. Counts every target removal before deciding the settled outcome. */
export function attemptCampaignShift(
  state: CampaignAttempt, shift: Shift, options?: { readonly disableBoosters: true },
): CampaignShiftResult {
  return attemptCampaignTurn(state, shift, options);
}

export function attemptCampaignTurn(
  state: CampaignAttempt, turn: Shift | BoosterActivation, options?: { readonly disableBoosters: true },
): CampaignShiftResult {
  if (state.outcome.status !== 'playing' || state.movesRemaining <= 0) {
    return { accepted: false, state, attempted: state.board, events: [], reason: 'finished' };
  }
  if ('booster' in turn) {
    const id = state.board.cells[turn.index];
    if (!Number.isInteger(turn.index) || !id || !BOOSTER_KINDS.includes(turn.booster) ||
        state.level < CAMPAIGN_BOOSTERS[turn.booster].level || state.board.pieces[id].locked || state.board.pieces[id].booster) {
      return { accepted: false, state, attempted: state.board, events: [], reason: 'invalid-target' };
    }
  } else if (!isValidShift(turn)) {
    return { accepted: false, state, attempted: state.board, events: [], reason: 'invalid-shift' };
  }

  const revision = campaignAttemptRevision(state);
  const policy = campaignPolicy(state.level, revision);
  const campaignCeiling = options?.disableBoosters ? undefined : campaignBoosterCeiling(state.level, revision);
  // The shared resolver takes a nine-color palette and draws only from its active prefix.
  const colors = [...policy.colors, ...DEFAULT_COLORS.filter(color => !policy.colors.includes(color))];
  const resolved = resolveTurn(state, turn, {
    colors, activeColors: policy.colors.length, refillRerolls: policy.refillRerolls,
    firePlacedBoosters: !options?.disableBoosters && !campaignCeiling && Object.values(state.board.pieces).some(piece => piece.booster),
    ...(campaignCeiling ? { boosters: { campaignCeiling } } : {}),
  });
  if (!resolved.accepted) {
    return { ...resolved, state };
  }

  const cleared = new Map(resolved.events.filter(event => event.type === 'clear')
    .flatMap(event => event.removed.map(piece => [piece.id, piece] as const)));
  const removed = [...cleared.values()];
  const goals = state.goals.map(goal => ({
    ...goal,
    collected: goal.kind === 'points' ? resolved.state.score : goal.collected + removed.filter(
      piece => goal.kind === 'stars' ? piece.starred : piece.color === goal.color,
    ).length,
  }));
  const movesRemaining = state.movesRemaining - ('axis' in turn ? 1 : 0);
  let outcome: CampaignOutcome = { status: 'playing' };
  if (goals.every(goal => goal.collected >= goal.target)) outcome = { status: 'won' };
  else if (movesRemaining === 0) outcome = { status: 'retry', reason: 'out-of-moves' };
  else if (matchingShifts(resolved.state.board).next().done) outcome = { status: 'retry', reason: 'no-legal-shifts' };

  const { events } = resolved;
  let { board } = resolved.state;
  const starGoal = goals.find(goal => goal.kind === 'stars');
  if (campaignReplenishesStars(state.level, revision) && outcome.status === 'playing' && starGoal) {
    const cap = state.level <= 50 ? 2 : 3;
    const id = campaignRefillStar(board, state.nextId, Math.min(cap, starGoal.target - starGoal.collected));
    if (id) {
      const starred = { ...board.pieces[id], starred: true };
      board = { ...board, pieces: { ...board.pieces, [id]: starred } };
      // Publish the badge with the event that created its identity, even if it fell in a later cascade.
      const refillIndex = events.findIndex(event => event.type === 'refill' && event.added.some(piece => piece.id === id));
      const refill = events[refillIndex];
      events[refillIndex] = { ...refill, added: refill.added.map(piece => piece.id === id ? starred : piece) };
    }
  }

  return {
    accepted: true,
    state: { ...state, ...resolved.state, board, movesRemaining, goals, outcome },
    events,
    cascades: resolved.cascades,
  };
}

/** Select a surviving refill identity, preferring a visible one-cell match. */
function campaignRefillStar(board: Board, firstRefillId: number, cap: number): PieceId | undefined {
  if (Object.values(board.pieces).filter(piece => piece.starred).length >= cap) return;
  const candidates = board.cells.filter((id): id is PieceId =>
    id !== null && Number(id.slice(1)) >= firstRefillId && !board.pieces[id].locked && !board.pieces[id].starred && !board.pieces[id].booster);
  if (!candidates.length) return;
  for (const axis of ['row', 'column'] as const) for (let index = 0; index < SIZE; index++) {
    const line = { axis, index };
    if (isLineLocked(board, line)) continue;
    for (const offset of [-1, 1]) {
      const matches = findMatches(shiftBoard(board, { ...line, offset }));
      const candidate = candidates.find(id => matches.includes(id));
      if (candidate) return candidate;
    }
  }
  return candidates[0];
}

/** Rejected attempts preserve the exact input state and RNG for rollback/replay. */
export function attemptShift(state: GameState, shift: Shift): ShiftResult {
  assertState(state);
  validateShift(shift);
  if (state.gameOver) return { accepted: false, state, attempted: state.board, events: [diff('shift', state.board, state.board)], scoreDelta: 0, reason: 'game-over' };
  const resolved = resolveShift(state, shift, state);
  if (!resolved.accepted) {
    const { attempted, events, reason } = resolved;
    return { accepted: false, state, attempted, events, scoreDelta: 0, reason };
  }

  let { director = state.director } = resolved;
  let { board } = resolved.state;
  const { events, cascades, totalCleared, locksCleared, starsCollected, groupCount, placementAllowed } = resolved;
  director = applyPressure(director, { totalCleared, cascadeCount: cascades, locksCleared, groupCount });
  const lockEligible = isLockPlacementEligible(events.filter(event => event.type === 'clear').map(event => event.score!));
  if (placementAllowed && lockEligible && collectStars(director, starsCollected).level === director.level) {
    const placement = tryPlaceSafeLock(board, director);
    if (placement.placedId) events.push(diff('lock', board, placement.board));
    board = placement.board; director = placement.director;
  }
  // Collected stars affect subsequent moves; transition move receives placement grace.
  director = collectStars(director, starsCollected);
  const gameOver = isGameOver(board);
  events.push({ ...diff('director', board, board), directorBefore: state.director, directorAfter: director, starsCollected, gameOver });
  if (gameOver) events.push({ ...diff('game-over', board, board), gameOver: true });
  const result: GameState = { ...state, ...resolved.state, board, director, gameOver };
  return { accepted: true, state: result, events, cascades, scoreDelta: result.score - state.score, lockEligible };
}

interface ShiftRules {
  readonly colors: readonly string[];
  readonly refillRerolls: RefillRerolls;
  readonly director?: DirectorState;
  readonly activeColors?: number;
  readonly boosters?: BoosterRules;
  readonly firePlacedBoosters?: boolean;
}

/** Resolves a slide through every clear, gravity, and refill round. */
export function resolveShift(state: BoardState, shift: Shift, rules: ShiftRules) {
  return resolveTurn(state, shift, rules);
}

function resolveTurn(state: BoardState, turn: Shift | BoosterActivation, rules: ShiftRules) {
  const shift = 'axis' in turn ? turn : undefined;
  let activation = 'booster' in turn ? turn : undefined;
  if (shift && isLineLocked(state.board, shift)) {
    return { accepted: false, attempted: state.board, events: [diff('shift', state.board, state.board)], reason: 'locked' } as const;
  }
  let board = shift ? shiftBoard(state.board, shift) : state.board;
  const events: ResolutionEvent[] = shift ? [diff('shift', state.board, board)] : [];
  let groups = shift ? findMatchGroups(board) : [];
  if (!groups.length && !activation) return { accepted: false, attempted: board, events, reason: 'no-match' } as const;
  const rewards = rules.boosters && shift ? boosterRewards(board, groups, shift, rules.boosters) : [];

  const advanced = rules.director && advanceDirector(rules.director);
  let director = advanced?.director;
  const activeColors = director?.activeColors ?? rules.activeColors ?? DEFAULT_STARTING_COLORS;
  const multiplier = rules.director?.maxColors === 9 ? levelMultiplier(rules.director.level) : 1;
  let rng = state.rng, nextId = state.nextId, cascades = 0, score = state.score, totalCleared = 0, locksCleared = 0, starsCollected = 0, groupCount = 0, starSpawned = false;
  while (groups.length || activation) {
    if (++cascades > 1000) throw new Error('Cascade limit exceeded');
    // Historical direct activations can start a clear without a match group.
    const baseScore: ClearScore = groups.length ? scoreGroups(board, groups, cascades) : {
      cascade: cascades, groups: [], base: 0, simultaneousMultiplier: 1, simultaneousBonus: 0,
      lockBonus: 0, cascadeMultiplier: 1, cascadeBonus: 0, levelMultiplier: 1, levelBonus: 0, delta: 0,
    };
    const delta = Math.round(baseScore.delta * Math.round(multiplier * 100) / 100);
    const breakdown: ClearScore = { ...baseScore, levelMultiplier: multiplier, levelBonus: delta - baseScore.delta, delta };
    groupCount += breakdown.groups.length;
    const removed = new Set(groups.flat());
    const genuineCount = removed.size;
    const boosterBlasts = rules.boosters || rules.firePlacedBoosters || activation ? chainedBoosterBlasts(board, removed, activation) : [];
    activation = undefined;
    for (const blast of boosterBlasts) {
      for (const { row, column } of blast.cells) removed.add(board.cells[at(row, column)]!);
    }
    const blastBonus = (removed.size - genuineCount) * BLAST_POINTS;
    const scoreDelta = breakdown.delta + blastBonus;
    const removedIds = [...removed];
    const roundStars = removedIds.filter(id => board.pieces[id].starred).length;
    starsCollected += roundStars;
    score += scoreDelta;
    if (!Number.isSafeInteger(score)) throw new Error('Score overflow');
    totalCleared += removed.size;
    locksCleared += removedIds.filter(id => board.pieces[id].locked).length;
    const clearedCells = board.cells.map(id => id !== null && removed.has(id) ? null : id);
    const clearedPieces = Object.fromEntries(Object.entries(board.pieces).filter(([id]) => !removed.has(id)));
    if (cascades === 1) {
      // The old bauble is scored and removed. Its replacement joins the board after this wave's blasts.
      for (const { kind, anchor } of rewards) {
        const index = at(anchor.row, anchor.column);
        const id = `p${nextId++}`;
        if (!Number.isSafeInteger(nextId) || Object.hasOwn(board.pieces, id)) throw new Error('Piece ID sequence exhausted or colliding');
        clearedCells[index] = id;
        clearedPieces[id] = { ...piece(id, board.pieces[board.cells[index]!].color), booster: kind };
      }
    }
    const cleared: Board = { cells: clearedCells, pieces: clearedPieces };
    events.push({ ...diff('clear', board, cleared, cascades), score: breakdown, starsCollected: roundStars, scoreDelta, scoreTotal: score,
      ...(boosterBlasts.length ? { boosterBlasts, blastBonus } : {}) });
    const cells: (PieceId | null)[] = Array(SIZE * SIZE).fill(null);
    for (let column = 0; column < SIZE; column++) {
      let target = SIZE - 1;
      for (let row = SIZE - 1; row >= 0; row--) {
        const id = cleared.cells[at(row, column)];
        if (id !== null) cells[at(target--, column)] = id;
      }
    }
    const fallen: Board = { cells, pieces: cleared.pieces };
    events.push(diff('gravity', cleared, fallen, cascades));
    const refill = refillBoard(fallen, rules.colors, activeColors, rng, nextId, rules.refillRerolls);
    board = refill.board; rng = refill.rng; nextId = refill.nextId;
    // Collection holds allocation for this move without spending charge or selection RNG.
    if (director && !starSpawned && starsCollected === 0) {
      const allocated = spawnRefillStar(fallen, board, director);
      starSpawned = allocated.board !== board;
      board = allocated.board; director = allocated.director;
    }
    events.push(diff('refill', fallen, board, cascades));
    groups = findMatchGroups(board);
  }
  return { accepted: true, state: { board, rng, nextId, score }, events, cascades, director,
    placementAllowed: advanced?.placementAllowed, totalCleared, locksCleared, starsCollected, groupCount } as const;
}

/** Only newly created refill identities can receive a star; survivor metadata never changes. */
export function spawnRefillStar(beforeRefill: Board, board: Board, director: DirectorState): { board: Board; director: DirectorState } {
  // Director level stays at move-start level through all clear/refill rounds.
  const cadence = starSpawnCadence(director.level);
  if (director.maxColors !== 9 || director.starCharge < cadence ||
      Object.values(board.pieces).filter(p => p.starred).length >= STAR_LEVEL_TUNING.starCap) return { board, director };
  const candidates = board.cells.filter((id): id is string => id !== null && !beforeRefill.pieces[id] && !board.pieces[id].locked && !board.pieces[id].starred);
  if (!candidates.length) return { board, director };
  const random = nextRandom(director.rng), id = candidates[Math.floor(random.value * candidates.length)];
  return { board: { ...board, pieces: { ...board.pieces, [id]: { ...board.pieces[id], starred: true } } },
    director: { ...director, rng: random.seed, starCharge: director.starCharge - cadence } };
}
