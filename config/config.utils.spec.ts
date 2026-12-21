import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { getFilesForLocale } from './config.utils';

describe('getFilesForLocale', () => {
  let tempDir: string | undefined;

  afterEach(() => {
    if (tempDir) rmSync(tempDir, { force: true, recursive: true });
    tempDir = undefined;
  });

  it('reads the Studio texts from the working directory by default', () => {
    expect(getFilesForLocale('pl').sort()).toEqual(['pl/nav.json', 'pl/studio.json']);
  });

  it('reads another directory and skips files that are not JSON', () => {
    tempDir = mkdtempSync(join(tmpdir(), 'locales-'));
    mkdirSync(join(tempDir, 'pl'));
    writeFileSync(join(tempDir, 'pl', 'a.json'), '{}');
    writeFileSync(join(tempDir, 'pl', 'notes.txt'), '');
    expect(getFilesForLocale('pl', tempDir)).toEqual(['pl/a.json']);
  });
});
