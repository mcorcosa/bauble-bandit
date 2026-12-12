export const WARDROBE_SLOTS = ['head', 'neck', 'glasses', 'tail'] as const;
export type WardrobeSlot = typeof WARDROBE_SLOTS[number];

// Keep previously charged prices when changing a price. The final entry is the current offer.
function item<Id extends string>(id: Id, slot: WardrobeSlot, label: string, ...prices: [number, ...number[]]) {
  return { id, slot, label, cost: prices[prices.length - 1], prices: Object.freeze(prices) } as const;
}

const originalBowTie = item('red-bow-tie', 'neck', 'Red Bow Tie', 100);

export const WARDROBE_CATALOG = [
  item('paper-party-crown', 'head', 'Paper Party Crown', 75),
  item('stocking-cap', 'head', 'Stocking Cap', 125),
  item('bauble-crown', 'head', 'Bauble Crown', 200),
  item('midnight-bandana', 'neck', 'Midnight Bandana', 80),
  originalBowTie,
  item('evergreen-scarf', 'neck', 'Evergreen Scarf', 120),
  item('jingle-collar', 'neck', 'Jingle Collar', 150),
  item('crooked-monocle', 'glasses', 'Crooked Monocle', 85),
  item('lookout-specs', 'glasses', 'Lookout Specs', 110),
  item('frost-frames', 'glasses', 'Frost Frames', 140),
  item('peppermint-tail-cuff', 'tail', 'Peppermint Tail Cuff', 90),
  item('gift-ribbon-tail-bow', 'tail', 'Gift-Ribbon Tail Bow', 115),
  item('stolen-star', 'tail', 'Stolen Star', 175),
] as const;

export type WardrobeItem = typeof WARDROBE_CATALOG[number];
export type WardrobeItemId = WardrobeItem['id'];
export type WardrobeLoadout = Readonly<Partial<Record<WardrobeSlot, WardrobeItemId>>>;
export const RED_BOW_TIE: WardrobeItem = originalBowTie;

export function wardrobeItem(id: unknown): WardrobeItem | undefined {
  return WARDROBE_CATALOG.find(entry => entry.id === id);
}
