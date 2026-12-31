import { LANGUAGE_COOKIE, type LanguageCode, LANGUAGES } from '../constants/language';

const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

/** The language of Studio. Until the person chooses one, it follows the browser (`LANGUAGE_DETECTION`). */
export function useLanguage() {
  const { locale, setLocale, loadLocaleMessages, getLocaleMessage } = useI18n();
  const cookie = useCookie<string | null>(LANGUAGE_COOKIE, {
    maxAge: COOKIE_MAX_AGE_S,
    sameSite: 'lax',
    path: '/',
    default: () => null,
  });

  const choose = async (code: string) => {
    const language = LANGUAGES.find((item) => item.code === code)?.code;
    if (!language) {
      return;
    }
    // Without a connection the texts do not come. Studio then stays in the language it has, instead of showing keys.
    await loadLocaleMessages(language);
    if (Object.keys(getLocaleMessage(language)).length === 0) {
      return;
    }
    await setLocale(language);
    cookie.value = language;
  };

  return { language: computed<LanguageCode>(() => locale.value), choose };
}
