import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ROCKET_CUTS, ROCKET_GROUPS, ROCKET_MODEL_URL, ROCKET_SEGMENTS } from './rocket';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');

describe('rocket model', () => {
  it('has six int16 per segment', () => {
    expect(statSync(join(publicDir, ROCKET_MODEL_URL)).size).toBe(ROCKET_SEGMENTS * 12);
  });

  it('is covered by the groups without holes', () => {
    let next = 0;
    for (const group of ROCKET_GROUPS) {
      expect(group.start).toBe(next);
      next += group.count;
    }
    expect(next).toBe(ROCKET_SEGMENTS);
  });

  it('has one cut between each two groups', () => {
    expect(ROCKET_CUTS).toHaveLength(ROCKET_GROUPS.length - 1);
  });
});
