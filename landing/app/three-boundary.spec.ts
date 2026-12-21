import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const appDir = dirname(fileURLToPath(import.meta.url));
const threeDir = join(appDir, 'three');
const gsapEntry = join(appDir, 'motion', 'gsap');

/* Static imports and re-exports that survive the build: `import type` and `export type` do not. */
const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^'"();=]*?\bfrom\s+)?['"]([^'"]+)['"]/gm;
const THREE_IMPORT = /(?:from\s+|import\s*\(\s*)['"]three(?:\/[^'"]*)?['"]/;

const collectSourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) return collectSourceFiles(fullPath);
    return /\.(?:ts|vue)$/.test(entry) && !entry.endsWith('.spec.ts') ? [fullPath] : [];
  });

const staticImportsOf = (source: string): string[] =>
  Array.from(source.matchAll(STATIC_IMPORT), (match) => match[1] ?? '');

const targetOf = (file: string, specifier: string): string | null => {
  if (specifier.startsWith('.')) return resolve(dirname(file), specifier);
  if (specifier.startsWith('~/') || specifier.startsWith('@/')) return join(appDir, specifier.slice(2));
  return null;
};

const files = collectSourceFiles(appDir);
const inThree = (path: string) => path === threeDir || path.startsWith(`${threeDir}${sep}`);
const offendersWhere = (test: (file: string, source: string) => boolean) =>
  files.filter((file) => test(file, readFileSync(file, 'utf8'))).map((file) => relative(appDir, file));

describe('landing lazy chunk boundaries', () => {
  it('imports three only inside app/three', () => {
    expect(offendersWhere((file, source) => !inThree(file) && THREE_IMPORT.test(source))).toEqual([]);
  });

  it('reaches app/three from outside only by import type or import()', () => {
    const offenders = offendersWhere(
      (file, source) =>
        !inThree(file) &&
        staticImportsOf(source).some((specifier) => {
          const target = targetOf(file, specifier);
          return target !== null && inThree(target);
        }),
    );
    expect(offenders).toEqual([]);
  });

  it('imports GSAP statically only in motion/gsap.ts, and that file only on demand', () => {
    const offenders = offendersWhere(
      (file, source) =>
        file !== `${gsapEntry}.ts` &&
        staticImportsOf(source).some(
          (specifier) => /^gsap(?:\/|$)/.test(specifier) || targetOf(file, specifier) === gsapEntry,
        ),
    );
    expect(offenders).toEqual([]);
  });

  it('scans real files and its patterns work', () => {
    expect(files).toContain(`${gsapEntry}.ts`);
    expect(files.some(inThree)).toBe(true);

    const sample = [
      "import { Scene } from 'three';",
      'import {',
      '  a,',
      "} from '../three/stage';",
      "import 'gsap/ScrollTrigger';",
      "export * from './gsap';",
      "import type { Object3D } from 'three';",
      "export type { StageMode } from '../three/types';",
      "const stage = await import('../three/stage');",
    ].join('\n');
    expect(staticImportsOf(sample)).toEqual(['three', '../three/stage', 'gsap/ScrollTrigger', './gsap']);

    expect("import { Vector3 } from 'three';").toMatch(THREE_IMPORT);
    expect("await import('three');").toMatch(THREE_IMPORT);
    expect("import { x } from 'threejs-helper';").not.toMatch(THREE_IMPORT);
  });
});
