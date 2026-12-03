export interface ScoringGroup { readonly ids: readonly string[]; readonly locksCleared: number }
export interface GroupScore extends ScoringGroup { readonly base: number }
export interface ClearScore {
  readonly cascade: number;
  readonly groups: readonly GroupScore[];
  readonly base: number;
  readonly simultaneousMultiplier: number;
  readonly simultaneousBonus: number;
  readonly lockBonus: number;
  readonly cascadeMultiplier: number;
  readonly cascadeBonus: number;
  readonly levelMultiplier: number;
  readonly levelBonus: number;
  readonly delta: number;
}

/** Point stages round half up: simultaneous subtotal first, cascade subtotal second. */
export function calculateScore(groups: readonly ScoringGroup[], cascade: number): ClearScore {
  if (!Number.isSafeInteger(cascade) || cascade < 1 || groups.length === 0) throw new Error('Invalid scoring round');
  const seen = new Set<string>();
  const scored = groups.map(group => {
    if (group.ids.length < 3 || !Number.isSafeInteger(group.locksCleared) || group.locksCleared < 0 || group.locksCleared > group.ids.length) throw new Error('Invalid scoring group');
    for (const id of group.ids) { if (seen.has(id)) throw new Error('Duplicate scored piece'); seen.add(id); }
    return { ids: [...group.ids], locksCleared: group.locksCleared, base: 100 * group.ids.length + 50 * (group.ids.length - 3) ** 2 };
  });
  const base = scored.reduce((sum, group) => sum + group.base, 0);
  const simultaneousMultiplier = Math.min(2, 1 + 0.25 * (groups.length - 1));
  const simultaneousBonus = Math.round(base * simultaneousMultiplier) - base;
  const lockBonus = scored.reduce((sum, group) => sum + group.locksCleared * 250, 0);
  const subtotal = base + simultaneousBonus + lockBonus;
  const cascadeMultiplier = Math.min(3, 1 + 0.5 * (cascade - 1));
  const delta = Math.round(subtotal * cascadeMultiplier);
  if (!Number.isSafeInteger(delta)) throw new Error('Score overflow');
  return { levelMultiplier: 1, levelBonus: 0, cascade, groups: scored, base, simultaneousMultiplier, simultaneousBonus, lockBonus, cascadeMultiplier, cascadeBonus: delta - subtotal, delta };
}
