import { Localization, type LanguagePreference as Preference, type LanguageSettings, type LocaleStorage, type MessageValues } from '@playbridge/core';
import { messages } from './messages';

export const LANGUAGES = { en: 'English', es: 'Español', fr: 'Français', pt: 'Português', hi: 'हिन्दी', ar: 'العربية' } as const;
export type Language = keyof typeof LANGUAGES;
export type LanguagePreference = Preference<Language>;
const languages = { en: { formatLocale: 'en-US' }, es: {}, fr: {}, pt: { formatLocale: 'pt-BR' }, hi: {}, ar: { direction: 'rtl' } } satisfies Record<Language, LanguageSettings>;
const column = { es: 0, fr: 1, pt: 2, hi: 3, ar: 4 } as const;
export const ARABIC_FONT = 'Baubles Noto Arabic';
export const HINDI_FONT = 'Baubles Noto Devanagari';
export const LANGUAGE_KEY = 'bye-bye-baubles.language';

export class GameLocale extends Localization<Language> {
  private readonly binding: { storage?: LocaleStorage; readOnly: boolean };
  constructor(preferredLocales: readonly string[] = [], storage?: LocaleStorage) {
    const binding = { storage, readOnly: false };
    super({ languages, fallbackLanguage: 'en', preferredLocales,
      preferenceStore: { key: LANGUAGE_KEY, storage: {
        getItem: key => binding.storage?.getItem(key) ?? null,
        setItem: (key, value) => { if (!binding.readOnly) binding.storage?.setItem(key, value); },
      } },
      translate: (language, source) => language === 'en' ? undefined : messages[source]?.[column[language]],
    });
    this.binding = binding;
  }
  /** Rebind personal preferences without writing during startup or inheriting a previous player. */
  usePreferenceStorage(storage?: LocaleStorage): void {
    this.binding.storage = storage;
    let saved: string | null = null;
    try { saved = storage?.getItem(LANGUAGE_KEY) ?? null; } catch { /* Denied personal storage uses automatic. */ }
    this.binding.readOnly = true;
    try { super.select(saved && Object.hasOwn(LANGUAGES, saved) ? saved as Language : 'automatic'); }
    finally { this.binding.readOnly = false; }
  }
  override text(source: string, values?: MessageValues): string {
    const text = super.text(source, values);
    return this.rtl && /[\u0600-\u06ff]/u.test(text) ? text.split('\n').map(line => '\u200f' + line + '\u200f').join('\n') : text;
  }
  fonts(warm = true): string[] {
    return [...(this.rtl ? [ARABIC_FONT] : this.language === 'hi' ? [HINDI_FONT] : []), ...(warm ? ['Rowshift Fredoka'] : []), 'Arial', 'sans-serif'];
  }
}

/** Review journeys have an independent in-memory preference and never write ordinary personal storage. */
export function personalLanguageStorage(host: Pick<Window, 'location' | 'localStorage'>): LocaleStorage {
  const review = host.location.pathname.startsWith('/__dev/') || new URLSearchParams(host.location.search).get('review') === 'ui';
  const memory = new Map<string, string>();
  return {
    getItem: key => review ? memory.get(key) ?? null : host.localStorage.getItem(key),
    setItem: (key, value) => { if (review) memory.set(key, value); else host.localStorage.setItem(key, value); },
  };
}
const preferred = typeof navigator === 'undefined' ? [] : [...(navigator.languages ?? []), navigator.language];
export const gameLocale = new GameLocale(preferred);
