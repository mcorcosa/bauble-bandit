import { PUBLIC_TITLE } from '../branding';

export const SKINS = ['penguins', 'bubbles', 'soft-penguins', 'bauble-bandit'] as const;
export type SkinId = typeof SKINS[number];
export const SKIN_NAMES: Record<SkinId, string> = { penguins: 'Penguins', bubbles: 'Bubbles', 'soft-penguins': 'Soft Penguins', 'bauble-bandit': PUBLIC_TITLE };
export const SKIN_KEY = 'rowshift.skin.v1';
type CosmeticStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Cosmetic device preference only; never modifies platform consent or puzzle saves. */
export function readSkin(storage: () => CosmeticStorage | undefined = () => globalThis.localStorage, fallback: SkinId = 'soft-penguins'): SkinId {
  try {
    const saved = storage()?.getItem(SKIN_KEY);
    return SKINS.find(skin => skin === saved) ?? fallback;
  }
  catch { return fallback; }
}
export function rememberSkin(skin: SkinId, storage: () => CosmeticStorage | undefined = () => globalThis.localStorage): void {
  try { storage()?.setItem(SKIN_KEY, skin); }
  catch { /* A denied cosmetic preference must not interrupt play. */ }
}
