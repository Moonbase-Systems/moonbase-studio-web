import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const i18nDir = dirname(fileURLToPath(import.meta.url));
const appDir = join(i18nDir, '../app');

/* Literal keys only; keys built from a template are left out. */
const KEY_PATTERN = /\bt\(\s*'(landing\.[^'`$]+)'/g;

const literalKeys = (source: string) => [...source.matchAll(KEY_PATTERN)].map((match) => match[1] ?? '');

const flattenKeys = (value: unknown, prefix = ''): string[] => {
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) => flattenKeys(child, prefix ? `${prefix}.${key}` : key));
  }
  return [prefix];
};

const sources = (readdirSync(appDir, { recursive: true }) as string[]).filter(
  (file) => /\.(vue|ts)$/.test(file) && !file.endsWith('.spec.ts'),
);

describe('landing text keys', () => {
  const known = new Set(flattenKeys(JSON.parse(readFileSync(join(i18nDir, 'locales/pl/landing.json'), 'utf8'))));

  it('finds the source files of the site', () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  it('only asks for texts that exist', () => {
    const missing = sources.flatMap((file) =>
      literalKeys(readFileSync(join(appDir, file), 'utf8'))
        .filter((key) => !known.has(key))
        .map((key) => `${file}: ${key}`),
    );
    expect(missing).toEqual([]);
  });

  it('reads literal keys and skips built ones', () => {
    const sample = "t('landing.a.b') + t(`landing.c.${d}`) + t(\n  'landing.e', { f }) + at('landing.g')";
    expect(literalKeys(sample)).toEqual(['landing.a.b', 'landing.e']);
  });
});
