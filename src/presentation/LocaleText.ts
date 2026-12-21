import { DOMAdapter, type Text } from 'pixi.js';
import { ARABIC_FONT, HINDI_FONT, type Language } from '../localization/GameLocale';

const scripts = { ar: [ARABIC_FONT, 'NotoSansArabic'], hi: [HINDI_FONT, 'NotoSansDevanagari'] } as const;
const pending = new Map<Language, Promise<void>>();
export const LOCALE_FONT_TIMEOUT_MS = 3000;
export function preloadLocaleFont(language: Language): Promise<void> {
  if ((language !== 'ar' && language !== 'hi') || typeof FontFace === 'undefined') return Promise.resolve();
  const existing = pending.get(language); if (existing) return existing;
  const [family, file] = scripts[language];
  let expired = false;
  let timer: ReturnType<typeof setTimeout>;
  const font = Promise.resolve().then(() => new FontFace(family, `url("${import.meta.env.BASE_URL}assets/fonts/${file}.woff2")`, { weight: '100 900' }).load());
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { expired = true; reject(new Error('Locale font timed out')); }, LOCALE_FONT_TIMEOUT_MS); });
  const load = Promise.race([font, timeout]).then(font => { if (!expired) DOMAdapter.get().getFontFaceSet()?.add(font); })
    .catch(() => { pending.delete(language); }).finally(() => clearTimeout(timer));
  pending.set(language, load); return load;
}
/** Fit text inside its allotted cream-UI area without changing the hit target. */
export function fitText(text: Text, width: number, height = Infinity): void {
  text.scale.set(1);
  const scale = Math.max(0, Math.min(1, width / Math.max(text.width, 1), height / Math.max(text.height, 1)));
  if (scale < 1) text.scale.set(scale);
}
