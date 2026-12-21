import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const localesDir = join(dirname(fileURLToPath(import.meta.url)), 'locales');

const flatten = (value: unknown, prefix = ''): Record<string, unknown> => {
  if (value && typeof value === 'object') {
    return Object.entries(value).reduce<Record<string, unknown>>(
      (all, [key, child]) => ({ ...all, ...flatten(child, prefix ? `${prefix}.${key}` : key) }),
      {},
    );
  }
  return { [prefix]: value };
};

const read = (locale: string, file: string) =>
  flatten(JSON.parse(readFileSync(join(localesDir, locale, file), 'utf8')));

const filesOf = (locale: string) => readdirSync(join(localesDir, locale)).sort();

describe('landing texts', () => {
  it('has the same files in Polish and English', () => {
    expect(filesOf('pl')).toEqual(filesOf('en'));
    expect(filesOf('pl').length).toBeGreaterThan(0);
  });

  it.each(filesOf('pl'))('has the same keys in both languages in %s', (file) => {
    expect(Object.keys(read('pl', file)).sort()).toEqual(Object.keys(read('en', file)).sort());
  });

  it.each(['pl', 'en'])('has no empty text in %s', (locale) => {
    const empty = filesOf(locale).flatMap((file) =>
      Object.entries(read(locale, file))
        .filter(([, value]) => typeof value !== 'string' || value.trim() === '')
        .map(([key]) => `${file}: ${key}`),
    );
    expect(empty).toEqual([]);
  });
});
