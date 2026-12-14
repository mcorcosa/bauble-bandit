export const WARDROBE_SLOTS = ['head', 'neck', 'glasses', 'tail'] as const;
export type WardrobeSlot = typeof WARDROBE_SLOTS[number];

// Keep previously charged prices when changing a price. The final entry is the current offer.
function item<Id extends string>(id: Id, slot: WardrobeSlot, label: string, unlockAfter: number, ...prices: [number, ...number[]]) {
  return { id, slot, label, unlockAfter, cost: prices[prices.length - 1], prices: Object.freeze(prices) } as const;
}

const originalBowTie = item('red-bow-tie', 'neck', 'Red Bow Tie', 5, 100);

export const WARDROBE_CATALOG = [
  item('paper-party-crown', 'head', 'Paper Party Crown', 7, 75),
  item('black-beanie', 'head', 'Black Beanie', 12, 95),
  item('stocking-cap', 'head', 'Stocking Cap', 24, 125),
  item('bauble-crown', 'head', 'Bauble Crown', 100, 200),
  item('midnight-bandana', 'neck', 'Midnight Bandana', 18, 80),
  originalBowTie,
  item('evergreen-scarf', 'neck', 'Evergreen Scarf', 48, 120),
  item('jingle-collar', 'neck', 'Jingle Collar', 75, 150),
  item('bandit-eye-mask', 'glasses', 'Black Bandit Mask', 8, 90),
  item('crooked-monocle', 'glasses', 'Crooked Monocle', 10, 85),
  item('lookout-specs', 'glasses', 'Lookout Specs', 30, 110),
  item('frost-frames', 'glasses', 'Frost Frames', 60, 140),
  item('peppermint-tail-cuff', 'tail', 'Peppermint Tail Cuff', 14, 90),
  item('gift-ribbon-tail-bow', 'tail', 'Gift-Ribbon Tail Bow', 38, 115),
  item('stolen-star', 'tail', 'Stolen Star', 90, 175),
] as const;

export type WardrobeItem = typeof WARDROBE_CATALOG[number];
export type WardrobeItemId = WardrobeItem['id'];
export type WardrobeLoadout = Readonly<Partial<Record<WardrobeSlot, WardrobeItemId>>>;
export const RED_BOW_TIE: WardrobeItem = originalBowTie;

export function wardrobeItem(id: unknown): WardrobeItem | undefined {
  return WARDROBE_CATALOG.find(entry => entry.id === id);
}
