import { SIZE } from '../domain';

export const MAX_PARTICLES_PER_BAUBLE = 13;

const STYLES = ['burst', 'spiral', 'split'] as const;
export interface FracturePattern {
  readonly style: typeof STYLES[number];
  readonly axis: number;
  readonly direction: number;
}

export function baubleFracturePattern(cells: readonly number[], cascade: number, group: number): FracturePattern {
  const first = Math.min(...cells);
  const columns = cells.map(cell => cell % SIZE);
  const rows = cells.map(cell => Math.floor(cell / SIZE));
  const width = Math.max(...columns) - Math.min(...columns);
  const height = Math.max(...rows) - Math.min(...rows);
  const seed = first % SIZE + 2 * Math.floor(first / SIZE) + cascade + 2 * group;
  return {
    style: STYLES[seed % STYLES.length],
    axis: width >= height ? Math.PI / 2 : 0,
    direction: seed % 2 ? -1 : 1,
  };
}

export function baubleFracture(groupSize: number, groups: number, cascade: number) {
  const strength = Math.min(7, Math.max(0, groupSize - 3)
    + Math.min(2, Math.max(0, groups - 1)) + Math.min(3, Math.max(0, cascade - 1)));
  return {
    shellCount: strength >= 2 ? 5 as const : 4 as const,
    particleCount: Math.min(MAX_PARTICLES_PER_BAUBLE, (strength >= 2 ? 6 : 5) + strength),
    reach: 34 + 3 * strength,
    lifetimeMs: 250 + 12 * strength,
  };
}

function clamp(value: number): number { return Math.min(1, Math.max(0, value)); }

export function baubleShardPose(ageMs: number, lifetimeMs: number, i: number, chip: boolean) {
  const variation = (i * 7 % 11) / 10;
  const progress = clamp(ageMs / (lifetimeMs * (chip ? .86 + .14 * variation : .76 + .16 * variation)));
  const collapse = clamp((progress - .71) / .29);
  return {
    progress,
    scatter: 1 - (1 - progress) ** 2.45,
    scale: (1 - collapse ** 2 * (3 - 2 * collapse)) * (chip ? Math.min(1, progress * 10) : 1),
    glint: Math.sin(Math.PI * clamp((progress - .69) / .29)) ** 2,
  };
}

export function baubleShardPath(pattern: FracturePattern, angle: number, progress: number, scatter: number) {
  const arc = Math.sin(Math.PI * progress);
  if (pattern.style === 'spiral') {
    const turn = pattern.direction * (2.55 * progress + .25 * scatter);
    return {
      x: Math.cos(angle + turn), y: Math.sin(angle + turn), spread: .88 * scatter + .12 * progress,
      lift: 1.65 * arc, depth: 1.17 * arc, turn,
    };
  }
  const x = Math.cos(angle), y = Math.sin(angle);
  if (pattern.style === 'split') {
    const side = Math.cos(angle - pattern.axis) >= 0 ? 1 : -1;
    const fan = .62 * Math.max(0, (scatter - .28) / .72);
    return {
      x: (1 - fan) * side * Math.cos(pattern.axis) + fan * x,
      y: (1 - fan) * side * Math.sin(pattern.axis) + fan * y,
      spread: .82 * scatter + .18 * scatter ** 2, lift: .48 * arc, depth: .59 * arc,
      turn: side * .76 * progress,
    };
  }
  return { x, y, spread: scatter, lift: arc, depth: arc, turn: 0 };
}
