import { describe, expect, it } from 'vitest';

import { parseCubeLut } from '../../../models/effects/cube-lut';
import { lutAtlas, lutTexel } from './lut-atlas';

const cube = (size: number) =>
  parseCubeLut(
    [`LUT_3D_SIZE ${size}`, ...Array.from({ length: size ** 3 }, (_, row) => `${row} ${-row} ${row * 2}`)].join('\n'),
  )!;

describe('lutAtlas', () => {
  it('holds every point of the table in file order, values unclamped', () => {
    const size = 5;
    const { width, height, data } = lutAtlas(cube(size));

    expect(width * height).toBeGreaterThanOrEqual(size ** 3);
    for (const [i, j, k] of [
      [0, 0, 0],
      [4, 0, 0],
      [1, 2, 3],
      [4, 4, 4],
    ] as const) {
      const [x, y] = lutTexel(i, j, k, size, width);
      const row = i + size * j + size * size * k;
      const offset = (y * width + x) * 4;
      expect([...data.slice(offset, offset + 4)]).toEqual([row, -row || 0, row * 2, 1]);
    }
  });

  it('stays small enough for any GPU at the largest size', () => {
    const { width, height } = lutAtlas({ ...cube(2), size: 65, table: new Float32Array(65 ** 3 * 3) });

    expect(Math.max(width, height)).toBeLessThanOrEqual(1024);
  });
});
