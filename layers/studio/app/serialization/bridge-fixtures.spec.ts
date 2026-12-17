import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { bridgeFixtures } from './bridge-fixtures';
import { parseProjectFile } from './project-file';

/** `UPDATE_BRIDGE_FIXTURES=1` (set by `pnpm bridge:fixtures`) writes into the sibling Bridge checkout. */
const outDir = fileURLToPath(
  new URL('../../../../../moonbase-bridge/crates/bridge-project/tests/fixtures/studio/', import.meta.url),
);

describe('Bridge project fixtures', () => {
  const fixtures = bridgeFixtures();

  it.each(Object.entries(fixtures))('%s opens in Studio', (_name, file) => {
    const parsed = parseProjectFile(JSON.stringify(file));
    if (!parsed.ok) {
      throw new Error(JSON.stringify(parsed.error.issues, null, 2));
    }
    expect(parsed.conflicts).toEqual([]);
  });

  it('is the same document on every run', () => {
    expect(JSON.stringify(bridgeFixtures())).toBe(JSON.stringify(fixtures));
  });

  it.runIf(process.env.UPDATE_BRIDGE_FIXTURES)('writes the fixtures for Bridge', () => {
    mkdirSync(outDir, { recursive: true });
    for (const name of readdirSync(outDir)) {
      if (name.endsWith('.json')) {
        rmSync(join(outDir, name));
      }
    }
    for (const [name, file] of Object.entries(fixtures)) {
      writeFileSync(join(outDir, name), `${JSON.stringify(file, null, 2)}\n`);
    }
  });
});
