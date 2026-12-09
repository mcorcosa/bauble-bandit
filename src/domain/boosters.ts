import { SIZE, type Board, type Cell, type PieceId, type Shift } from './index';

export type BoosterKind = 'bomb' | 'crossburst' | 'color-sweep';
export const BLAST_POINTS = 100;
export const BOOSTER_KINDS = ['bomb', 'crossburst', 'color-sweep'] as const;

export type BoosterRules =
  | { readonly campaignCeiling: BoosterKind }
  | { readonly swipeStart?: number };

interface BoosterReward {
  readonly kind: BoosterKind;
  readonly anchor: Cell;
}

export interface BoosterBlast {
  readonly kind: BoosterKind;
  readonly origin: Cell;
  readonly cells: readonly Cell[];
}

export function boosterForGroup(size: number): BoosterKind | undefined {
  if (size >= 7) return 'color-sweep';
  if (size === 6) return 'crossburst';
  if (size === 5) return 'bomb';
}

export function boosterRewards(board: Board, groups: readonly (readonly PieceId[])[], shift: Shift, rules: BoosterRules): BoosterReward[] {
  const rowShift = shift.axis === 'row';
  // Campaign anchors use the lane midpoint with a row-major tie break. Sandbox anchors follow the pointer.
  const campaign = 'campaignCeiling' in rules;
  const start = campaign ? SIZE / 2 : rules.swipeStart ?? (shift.offset > 0 ? 0 : SIZE);
  const maxSize = campaign ? 5 + BOOSTER_KINDS.indexOf(rules.campaignCeiling) : Infinity;
  return groups.flatMap(group => {
    const kind = boosterForGroup(Math.min(group.length, maxSize));
    if (!kind) return [];
    const lineCells = group.map(id => board.cells.indexOf(id)).map(toCell)
      .filter(cell => (rowShift ? cell.row : cell.column) === shift.index);
    const distance = (cell: Cell) => Math.abs((rowShift ? cell.column : cell.row) + .5 - start);
    const anchor = lineCells.sort((a, b) => distance(a) - distance(b))[0];
    return anchor ? [{ kind, anchor }] : [];
  });
}

/** Resolve the entire chain from the pre-clear board. Queue each identity at most once. */
export function chainedBoosterBlasts(board: Board, matched: ReadonlySet<PieceId>): BoosterBlast[] {
  const queue = board.cells.flatMap((id, i) => id !== null && matched.has(id) && board.pieces[id].booster ? [i] : []);
  const queued = new Set(queue);
  const blasts: BoosterBlast[] = [];
  for (const index of queue) {
    const { booster: kind, color } = board.pieces[board.cells[index]!];
    const origin = toCell(index);
    const cells = board.cells.flatMap((target, i) => {
      if (target === null) return [];
      const cell = toCell(i);
      const row = Math.abs(cell.row - origin.row), column = Math.abs(cell.column - origin.column);
      const hit = kind === 'bomb' ? row <= 1 && column <= 1
        : kind === 'crossburst' ? row === 0 || column === 0 : board.pieces[target].color === color;
      if (!hit) return [];
      if (board.pieces[target].booster && !queued.has(i)) {
        queue.push(i);
        queued.add(i);
      }
      return [cell];
    });
    blasts.push({ kind: kind!, origin, cells });
  }
  return blasts;
}

function toCell(index: number): Cell {
  return { row: Math.floor(index / SIZE), column: index % SIZE };
}
