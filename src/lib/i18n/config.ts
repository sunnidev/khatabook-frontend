export const SUPPORTED_LOCALES = ['en', 'ur'] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = 'en';
export const LOCALE_COOKIE_NAME = 'kf_locale';

export function isAppLocale(value: string | undefined | null): value is AppLocale {
  return value === 'en' || value === 'ur';
}

export function normalizeLocale(value: string | undefined | null): AppLocale {
  return isAppLocale(value) ? value : DEFAULT_LOCALE;
}

export function getDirection(locale: AppLocale): 'ltr' | 'rtl' {
  return locale === 'ur' ? 'rtl' : 'ltr';
}
