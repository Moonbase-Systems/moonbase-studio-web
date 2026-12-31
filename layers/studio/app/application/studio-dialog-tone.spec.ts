import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

const componentsIn = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return entry === 'node_modules' || entry.startsWith('.') ? [] : componentsIn(path);
    }
    return entry.endsWith('.vue') ? [path] : [];
  });

/** Every question in a `StudioDialog`: the tone of the dialog and the tones of its answers. */
const questions = ['app', 'layers']
  .flatMap((dir) => componentsIn(join(repoRoot, dir)))
  .flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/<StudioDialog\b([^>]*)>(.*?)<\/StudioDialog>/gs)].map(
      ([, attributes = '', body = '']) => ({
        file: relative(repoRoot, file),
        error: /\stone="error"/.test(attributes),
        answers: [...body.matchAll(/<BaseTextButton\b[^>]*?\stone="(\w+)"/g)].map(([, tone]) => tone),
      }),
    ),
  );

describe('the confirming answer of a dialog', () => {
  it('is red in a dialog with the tone error', () => {
    const red = questions.filter((question) => question.error);

    expect(red).not.toEqual([]);
    expect(red.filter(({ answers }) => answers.join() !== 'error')).toEqual([]);
  });

  it('is never red in any other dialog', () => {
    const others = questions.filter((question) => !question.error);

    expect(others).not.toEqual([]);
    expect(others.filter(({ answers }) => answers.includes('error'))).toEqual([]);
  });
});
