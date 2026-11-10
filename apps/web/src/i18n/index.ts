import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { useSettings } from '../lib/ui/settings';
import { isLanguage, pickLanguage, type Language } from './languages';

export { LANGUAGES, LANGUAGE_NAMES, type Language } from './languages';

export function browserLanguage(): Language {
  return pickLanguage(typeof navigator === 'undefined' ? [] : navigator.languages);
}

// Each language is a chunk of its own, loaded when it is used: every one has every English key
// (see i18n.test.ts), so no other language is needed alongside.
const LOAD: Record<Language, () => Promise<{ default: object }>> = {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
  es: () => import('./es.json'),
  fr: () => import('./fr.json'),
  it: () => import('./it.json'),
  pt: () => import('./pt.json'),
};

async function load(lng: Language): Promise<void> {
  if (!i18n.hasResourceBundle(lng, 'translation'))
    i18n.addResourceBundle(lng, 'translation', (await LOAD[lng]()).default);
}

/** The language the page opens in: an overlay's from its URL, the app's from its settings. */
function openingLanguage(): Language {
  // (Unit tests run without a page.)
  if (typeof location === 'undefined') return 'en';
  if (location.pathname.startsWith('/overlay')) {
    const lang = new URLSearchParams(location.search).get('lang');
    return isLanguage(lang) ? lang : 'en';
  }
  const setting = useSettings.getState().language;
  return setting === 'auto' ? browserLanguage() : setting;
}

const opening = openingLanguage();
void i18n.use(initReactI18next).init({
  resources: {},
  lng: opening,
  interpolation: { escapeValue: false },
  returnNull: false,
});

/** Done once the language the page opens in is loaded: the app renders after it. */
export const i18nReady: Promise<void> = load(opening).then(async () => {
  await i18n.changeLanguage(opening);
});

let wanted: Language = opening;
export function applyLanguage(setting: 'auto' | Language): void {
  const lng = setting === 'auto' ? browserLanguage() : setting;
  document.documentElement.lang = lng;
  wanted = lng;
  // The last one asked for wins, if another was asked for while this one loaded.
  if (i18n.language !== lng)
    void load(lng).then(async () => {
      if (wanted === lng) await i18n.changeLanguage(lng);
    });
}

export default i18n;
