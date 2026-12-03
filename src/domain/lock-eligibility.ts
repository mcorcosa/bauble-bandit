/** Complete-move clear summaries; the geometry was already resolved by CHZ-008. */
export interface ClearGroups { readonly groups: readonly { readonly ids: readonly string[] }[] }

/** Exactly one connected triple, with no simultaneous group or later clear round. */
export function isLockPlacementEligible(clears: readonly ClearGroups[]): boolean {
  return clears.length === 1 && clears[0].groups.length === 1 && clears[0].groups[0].ids.length === 3;
}
