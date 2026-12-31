import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';

import { findBrowserLocale } from '../../../../node_modules/@nuxtjs/i18n/dist/runtime/kit/browser.js';
import { LANGUAGE_COOKIE, LANGUAGE_DETECTION, LANGUAGES } from '../constants/language';
import { useLanguage } from './useLanguage';

describe('useLanguage', () => {
  const cookies = new Map<string, ReturnType<typeof ref<string | null>>>();
  const locale = ref('pl');
  let texts: Record<string, object> = {};

  beforeEach(() => {
    cookies.clear();
    locale.value = 'pl';
    texts = { pl: { a: 'b' }, en: { a: 'b' } };
    vi.stubGlobal('computed', computed);
    vi.stubGlobal('useCookie', (name: string) => {
      const cookie = cookies.get(name) ?? ref<string | null>(null);
      cookies.set(name, cookie);
      return cookie;
    });
    vi.stubGlobal('useI18n', () => ({
      locale,
      setLocale: async (code: string) => void (locale.value = code),
      loadLocaleMessages: async () => undefined,
      getLocaleMessage: (code: string) => texts[code] ?? {},
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('saves a choice where the detection reads it, and nothing before one', async () => {
    const { language, choose } = useLanguage();
    expect(language.value).toBe('pl');
    expect(cookies.get(LANGUAGE_DETECTION.cookieKey)?.value).toBeNull();

    await choose('en');
    expect(language.value).toBe('en');
    expect(cookies.get(LANGUAGE_DETECTION.cookieKey)?.value).toBe('en');
    expect(useLanguage().language.value).toBe('en');
  });

  it.each([
    ['a language Studio does not have', 'de', () => undefined],
    ['a language whose texts did not come', 'en', () => void (texts.en = {})],
  ])('keeps the language for %s', async (_, code, prepare) => {
    prepare();
    const { language, choose } = useLanguage();
    await choose(code);
    expect(language.value).toBe('pl');
    expect(cookies.get(LANGUAGE_COOKIE)?.value).toBeNull();
  });
});

describe('the language before a choice', () => {
  // The function the i18n module calls on the server, with the languages of the Accept-Language header.
  // It is not exported by the module, so its path in the import above may change with an update of @nuxtjs/i18n.
  const detected = (...browser: string[]) =>
    findBrowserLocale([...LANGUAGES], browser) || LANGUAGE_DETECTION.fallbackLocale;

  it.each([
    [['pl-PL', 'pl', 'en-US', 'en'], 'pl'],
    [['pl'], 'pl'],
    [['en-GB', 'en', 'pl'], 'en'],
    [['de-DE', 'de'], 'en'],
    [['uk', 'en'], 'en'],
    [[], 'en'],
  ])('is found for a browser with %j', (browser, language) => {
    expect(detected(...browser)).toBe(language);
  });

  it('is not saved by the module, so it follows a change of the browser', () => {
    expect(LANGUAGE_DETECTION.useCookie).toBe(false);
  });
});
