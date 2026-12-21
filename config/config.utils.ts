import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Studio reads `<cwd>/i18n/locales`. The landing passes its own directory: it is generated from the repository root.
 */
export const getFilesForLocale = (locale: string, localesDir = join(process.cwd(), 'i18n/locales')) => {
  return readdirSync(join(localesDir, locale))
    .filter((file) => file.endsWith('.json'))
    .map((file) => join(locale, file));
};
