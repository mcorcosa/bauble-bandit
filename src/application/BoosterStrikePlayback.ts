import { SIZE, type Board, type Cell, type Piece, type ResolutionEvent } from '../domain';
import type { BoosterBlast } from '../domain/boosters';

const RING_MS = 100;
const KEY_TWIST_MS = 100;
const KEY_HOLD_MS = 90;
export const KEY_CELL_MS = 46;
const KEY_STATIC_CELL_MS = 30;
const KEY_STATIC_LEAD_MS = 50;
const ORTHOGONAL_FLIGHT_MS = 132;
const DIAGONAL_FLIGHT_MS = 158;
const HOLD_MS = 120;
const STATIC_RING_MS = 90;
const STATIC_HOLD_MS = 140;
const LANTERN_TWIRL_MS = 270;
const LANTERN_STATIC_LEAD_MS = 300;
const LANTERN_BATCH_SIZE = 4;
const SHAKE_MS = 116;

export interface StrikeTarget {
  readonly cell: Cell;
  readonly flightMs: number;
  readonly delayMs?: number;
}

export interface StrikeBeat {
  readonly blast: BoosterBlast;
  readonly startMs: number;
  readonly endMs: number;
  readonly windupMs: number;
  readonly targets: readonly StrikeTarget[];
  readonly arms: readonly StrikeTarget[];
}

export interface BoosterStrike {
  readonly cascade: number;
  readonly beats: readonly StrikeBeat[];
  readonly revealMs: number;
  readonly holdMs: number;
  readonly reduced: boolean;
  readonly hits: readonly StrikeHit[];
  readonly earlyRemoved: ReadonlySet<string>;
  readonly relayUntil: ReadonlyMap<string, number>;
}

export interface StrikeHit {
  readonly piece: Piece;
  readonly cell: Cell;
  readonly atMs: number;
  readonly source: BoosterBlast['kind'];
  readonly dx: number;
  readonly dy: number;
}

export interface BoosterStrikeFrame {
  readonly strike: BoosterStrike;
  readonly age: number;
}

export function planBoosterStrike(board: Board, event: ResolutionEvent, reduced: boolean): BoosterStrike | undefined {
  const blasts = event.boosterBlasts;
  if (!blasts?.length) return;
  const includesBell = blasts.some(blast => blast.kind === 'bomb');
  const removed = new Map(event.removed.map(piece => [piece.id, piece]));
  const struckCells = new Set<number>();
  let endMs = 0;
  const beats = blasts.map(blast => {
    const bell = blast.kind === 'bomb', key = blast.kind === 'crossburst';
    const targets = bell || key ? strikeTargets(board, blast, reduced) : lanternTargets(board, removed, blast, struckCells, reduced);
    const arms = key ? keyArmEnds(blast.origin, targets) : [];
    let windupMs = reduced ? LANTERN_STATIC_LEAD_MS : LANTERN_TWIRL_MS;
    let travelMs = Math.max(0, ...targets.map(target => target.flightMs + (target.delayMs ?? 0)));
    if (bell) {
      windupMs = reduced ? STATIC_RING_MS : RING_MS;
      travelMs = reduced ? 0 : DIAGONAL_FLIGHT_MS;
    } else if (key) {
      windupMs = reduced ? KEY_STATIC_LEAD_MS : KEY_TWIST_MS;
      travelMs = Math.max(0, ...arms.map(({ flightMs }) => flightMs));
    }
    const startMs = endMs;
    endMs += windupMs + travelMs;
    for (const cell of blast.cells) struckCells.add(indexOf(cell));
    return { blast, startMs, endMs, windupMs, targets, arms };
  });
  const hits = planStrikeHits(board, removed, beats);
  const hitTimes = new Map(hits.map(hit => [hit.piece.id, hit.atMs]));
  const relayUntil = new Map<string, number>();
  for (const { blast, startMs, endMs, windupMs } of beats) {
    const id = board.cells[indexOf(blast.origin)];
    const launch = startMs + windupMs;
    if (id && (hitTimes.get(id) ?? Infinity) < launch) {
      relayUntil.set(id, Math.min(endMs, launch + 36));
    }
  }
  return { cascade: event.cascade, beats, revealMs: endMs, holdMs: reduced ? STATIC_HOLD_MS : includesBell ? HOLD_MS : KEY_HOLD_MS,
    reduced, hits, earlyRemoved: new Set(hitTimes.keys()), relayUntil };
}

function strikeTargets(board: Board, blast: BoosterBlast, reduced: boolean): StrikeTarget[] {
  return blast.cells.flatMap(cell => {
    const dy = Math.abs(cell.row - blast.origin.row), dx = Math.abs(cell.column - blast.origin.column);
    if ((!dx && !dy) || !board.cells[indexOf(cell)]) return [];
    if (blast.kind === 'crossburst') return dx && dy ? [] : [{ cell, flightMs: (dx + dy) * (reduced ? KEY_STATIC_CELL_MS : KEY_CELL_MS) }];
    return [{ cell, flightMs: reduced ? 0 : dx && dy ? DIAGONAL_FLIGHT_MS : ORTHOGONAL_FLIGHT_MS }];
  });
}

function lanternTargets(board: Board, removed: ReadonlyMap<string, Piece>, blast: BoosterBlast,
  struckCells: ReadonlySet<number>, reduced: boolean): StrikeTarget[] {
  const origin = indexOf(blast.origin);
  const range = ({ row, column }: Cell) => Math.hypot(row - blast.origin.row, column - blast.origin.column);
  return blast.cells.filter(cell => {
    const index = indexOf(cell), id = board.cells[index];
    return index !== origin && !!id && removed.has(id) && !struckCells.has(index);
  }).sort((a, b) => range(a) - range(b) || indexOf(a) - indexOf(b)).map((cell, index, cells) => {
    const batch = Math.floor(index / LANTERN_BATCH_SIZE);
    const lastBatch = Math.max(1, Math.floor((cells.length - 1) / LANTERN_BATCH_SIZE));
    return { cell, flightMs: reduced ? 0 : Math.round(650 + 230 * range(cell) / Math.hypot(SIZE - 1, SIZE - 1)),
      delayMs: reduced ? Math.round(45 * batch / lastBatch) : batch * 40 + index % LANTERN_BATCH_SIZE * 7 };
  });
}

/** Time each Key or Lantern victim once, including earlier contact from an overlapping Bell. */
function planStrikeHits(board: Board, removed: ReadonlyMap<string, Piece>, beats: readonly StrikeBeat[]): StrikeHit[] {
  const timedCells = new Set<number>();
  for (const { blast, targets } of beats) {
    if (blast.kind === 'color-sweep') {
      for (const cell of blast.cells) timedCells.add(indexOf(cell));
    } else if (blast.kind === 'crossburst') {
      timedCells.add(indexOf(blast.origin));
      for (const { cell } of targets) timedCells.add(indexOf(cell));
    }
  }
  if (!timedCells.size) return [];
  const earliest = new Map<string, StrikeHit>();
  for (const { blast, targets, startMs, windupMs } of beats) {
    const { origin } = blast;
    const impacts: readonly StrikeTarget[] = [{ cell: origin, flightMs: 0 }, ...targets];
    for (const { cell, flightMs, delayMs = 0 } of impacts) {
      const index = indexOf(cell);
      if (!timedCells.has(index)) continue;
      const id = board.cells[index];
      const piece = id ? removed.get(id) : undefined;
      const atMs = startMs + windupMs + delayMs + flightMs;
      if (!piece || (earliest.get(piece.id)?.atMs ?? Infinity) <= atMs) continue;
      earliest.set(piece.id, { piece, cell, atMs, source: blast.kind,
        dx: Math.sign(cell.column - origin.column), dy: Math.sign(cell.row - origin.row) });
    }
  }
  return [...earliest.values()].sort((a, b) => a.atMs - b.atMs);
}

function keyArmEnds(origin: Cell, targets: readonly StrikeTarget[]): StrikeTarget[] {
  const ends = new Map<number, StrikeTarget>();
  for (const target of targets) {
    const direction = 2 * Math.sign(target.cell.row - origin.row) + Math.sign(target.cell.column - origin.column);
    if ((ends.get(direction)?.flightMs ?? 0) < target.flightMs) ends.set(direction, target);
  }
  return [...ends.values()];
}

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
const indexOf = ({ row, column }: Cell) => row * SIZE + column;

export function firingBellPose(age: number, ringMs: number) {
  const swell = 1 - (1 - clamp(age / 46)) ** 3;
  const settle = smooth(clamp((age - ringMs - 94) / (DIAGONAL_FLIGHT_MS - 94)));
  return { scale: 1 + .38 * swell * (1 - settle),
    rotation: age < ringMs ? .23 * Math.sin(Math.PI * age / ringMs) : 0 };
}

interface StrikePose {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly rotation: number;
}

/** Paint the pre-clear effect on the existing tile poses so ice and star badges follow their piece. */
export function boosterStrikeTilePoses({ strike, age }: BoosterStrikeFrame): ReadonlyMap<number, StrikePose> {
  const poses = new Map<number, StrikePose>();
  const active = strike.beats.find(beat => age >= beat.startMs && age < beat.endMs);
  if (strike.reduced) {
    const staged = active ?? strike.beats.at(-1);
    if (staged) {
      poses.set(indexOf(staged.blast.origin), { x: 0, y: 0, scale: 1.34, rotation: 0 });
    }
    return poses;
  }
  for (const { blast, startMs, windupMs, targets } of strike.beats) {
    if (age < startMs) break;
    if (blast.kind !== 'bomb') continue;
    for (const { cell, flightMs } of targets) {
      const progress = (age - startMs - windupMs - flightMs) / SHAKE_MS;
      if (progress < 0 || progress >= 1) continue;
      const dx = cell.column - blast.origin.column, dy = cell.row - blast.origin.row;
      const lean = (cell.row + cell.column) % 2 ? -1 : 1;
      const oscillation = Math.sin(progress * Math.PI * 4) * Math.sqrt(1 - progress);
      poses.set(indexOf(cell), { x: oscillation * (dx ? dx * .106 : lean * .083),
        y: oscillation * (dy ? dy * .06 : -lean * .037), rotation: oscillation * lean * .16, scale: 1 });
    }
  }
  // The newly firing booster owns its stamp while an earlier hit is still settling.
  if (active?.blast.kind === 'bomb') {
    poses.set(indexOf(active.blast.origin), { x: 0, y: 0, ...firingBellPose(age - active.startMs, active.windupMs) });
  } else if (active?.blast.kind === 'crossburst') {
    const progress = clamp((age - active.startMs) / active.windupMs);
    const swell = smooth(clamp(progress / .63));
    const twist = progress < .63 ? swell : 1 - smooth((progress - .63) / .37);
    poses.set(indexOf(active.blast.origin), { x: 0, y: 0, scale: 1 + .38 * swell, rotation: twist * Math.PI / 12 });
  } else if (active?.blast.kind === 'color-sweep') {
    const progress = clamp((age - active.startMs) / active.windupMs);
    poses.set(indexOf(active.blast.origin), { x: 0, y: 0, scale: 1 + .36 * smooth(clamp(progress / .6)),
      rotation: 2 * Math.PI * smooth(progress) });
  }
  return poses;
}
