import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const landingDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = join(landingDir, '..');
const configDir = join(repoRoot, 'config');

const IMPORT = /(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g;

const collectSourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      return entry === 'node_modules' || entry.startsWith('.') ? [] : collectSourceFiles(fullPath);
    }
    return /\.(?:ts|vue)$/.test(entry) && !entry.endsWith('.spec.ts') ? [fullPath] : [];
  });

const specifiersOf = (file: string): string[] =>
  Array.from(readFileSync(file, 'utf8').matchAll(IMPORT), (match) => match[1] ?? '');

const isRelative = (specifier: string) => specifier.startsWith('.');

const resolvesInto = (file: string, specifier: string, dir: string) => {
  const target = resolve(dirname(file), specifier);
  return target === dir || target.startsWith(`${dir}${sep}`);
};

const landingFiles = collectSourceFiles(landingDir);
const studioFiles = ['app', 'layers', 'config'].flatMap((dir) => collectSourceFiles(join(repoRoot, dir)));

describe('landing isolation', () => {
  it('landing imports nothing from Studio', () => {
    const offenders = landingFiles
      .filter((file) =>
        specifiersOf(file).some((specifier) => {
          if (specifier.startsWith('#layers/')) return specifier.split('/')[1] !== 'moonbase-core';
          if (specifier === 'pinia' || specifier === 'pixi.js' || specifier.startsWith('@pixi/')) return true;
          if (!isRelative(specifier) || resolvesInto(file, specifier, landingDir)) return false;
          // The one allowed way out: the shared build helpers in config/.
          const isConfigImport =
            file === join(landingDir, 'nuxt.config.ts') && resolvesInto(file, specifier, configDir);
          return !isConfigImport;
        }),
      )
      .map((file) => relative(repoRoot, file));

    expect(offenders).toEqual([]);
  });

  it('Studio imports nothing from the landing', () => {
    const offenders = studioFiles
      .filter((file) =>
        specifiersOf(file).some(
          (specifier) =>
            specifier.startsWith('#layers/landing') ||
            (isRelative(specifier) && resolvesInto(file, specifier, landingDir)),
        ),
      )
      .map((file) => relative(repoRoot, file));

    expect(offenders).toEqual([]);
  });

  it('scans real files and its import pattern works', () => {
    expect(landingFiles.length).toBeGreaterThan(0);
    expect(studioFiles.length).toBeGreaterThan(0);

    const sample = `
      import x from '#layers/studio/app/a';
      const y = await import('../../layers/auth/x');
      export * from '../config';
    `;
    expect(Array.from(sample.matchAll(IMPORT), (match) => match[1])).toEqual([
      '#layers/studio/app/a',
      '../../layers/auth/x',
      '../config',
    ]);
  });
});
