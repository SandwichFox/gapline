// The languages the app and the overlays come in, without loading any of them.

export const LANGUAGES = ['en', 'de', 'es', 'fr', 'it', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Each language in its own words, for the pickers. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  it: 'Italiano',
  pt: 'Português',
};

/** For dates and numbers. Portuguese is Brazil's, where most of its F1 fans are. */
export const LOCALES: Record<Language, string> = {
  en: 'en-GB',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
  it: 'it-IT',
  pt: 'pt-BR',
};

export const isLanguage = (v: string | null | undefined): v is Language =>
  (LANGUAGES as readonly string[]).includes(v ?? '');

/** The first of the browser's languages the app has, else English. */
export function pickLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base)) return base;
  }
  return 'en';
}
