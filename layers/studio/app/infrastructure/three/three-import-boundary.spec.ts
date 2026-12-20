import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const threeDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(threeDir, '..', '..', '..', '..', '..');
const scannedRoots = ['app', 'layers'].map((dir) => join(repoRoot, dir));

const THREE_IMPORT = /(?:from\s+|import\s*\(\s*)['"]three(?:\/[^'"]*)?['"]/;

const collectSourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      return entry === 'node_modules' || entry.startsWith('.') ? [] : collectSourceFiles(fullPath);
    }
    return /\.(?:ts|vue)$/.test(entry) && !entry.endsWith('.spec.ts') ? [fullPath] : [];
  });

describe('three.js import boundary', () => {
  it('imports three only inside infrastructure/three', () => {
    const offenders = scannedRoots
      .flatMap(collectSourceFiles)
      .filter((file) => !file.startsWith(`${threeDir}${sep}`))
      .filter((file) => THREE_IMPORT.test(readFileSync(file, 'utf8')))
      .map((file) => relative(repoRoot, file));

    expect(offenders).toEqual([]);
  });

  it('the renderer is found by the scan pattern', () => {
    const renderer = readFileSync(join(threeDir, 'studio-plan-renderer.ts'), 'utf8');
    expect(renderer).toMatch(THREE_IMPORT);
  });

  it('the scan pattern finds static, dynamic and add-on imports', () => {
    expect("import { Vector3 } from 'three';").toMatch(THREE_IMPORT);
    expect("const three = await import('three');").toMatch(THREE_IMPORT);
    expect("import { OrbitControls } from 'three/addons/controls/OrbitControls.js';").toMatch(THREE_IMPORT);
    expect("import { x } from 'threejs-helper';").not.toMatch(THREE_IMPORT);
  });
});
