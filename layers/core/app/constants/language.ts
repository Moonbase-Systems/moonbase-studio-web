/** The languages of Studio. Names are in the language itself, so a person finds their own. */
export const LANGUAGES = [
  { code: 'pl', language: 'pl-PL', name: 'Polski' },
  { code: 'en', language: 'en-US', name: 'English' },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]['code'];

/** Holds the language only after the person chose one in Options. */
export const LANGUAGE_COOKIE = 'moonbase-language';

/**
 * The saved choice first, then the languages of the browser, then English. The i18n module reads the cookie but does
 * not write it (`useCookie`): it would save what it found on the first visit, and Studio would stop following the browser.
 */
export const LANGUAGE_DETECTION = {
  useCookie: false,
  cookieKey: LANGUAGE_COOKIE,
  fallbackLocale: 'en',
} as const;
