import { gameLocale, type GameLocale } from './GameLocale';
import { preloadLocaleFont } from '../presentation/LocaleText';
import type { LocaleStorage } from '@playbridge/core';

export function scopedLanguageStorage(scope: { key: string; verify(): void }, storage: () => LocaleStorage): LocaleStorage {
  return {
    getItem: key => { scope.verify(); return storage().getItem(`${scope.key}:${key}`); },
    setItem: (key, value) => { scope.verify(); storage().setItem(`${scope.key}:${key}`, value); },
  };
}

/** Host selection never overrides a saved manual choice. SDK absence on CG follows its English default. */
export async function applyHostLocale(target: 'crazygames' | 'facebook', value: unknown, locale: GameLocale = gameLocale): Promise<void> {
  locale.setPlatformLocale(value, target === 'crazygames' ? 'default' : 'preferred');
  await preloadLocaleFont(locale.language);
}
