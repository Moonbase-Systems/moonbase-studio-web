/**
 * How the table of a `.cube` LUT is laid out in a 2D float texture: its points in file order (red
 * fastest), row after row. The shader reads them with `texelFetch` and interpolates itself, so the
 * values stay as written until the result is clamped, as in Program Output.
 */
import type { CubeLut } from '../../../models/effects/cube-lut';

export type LutAtlas = {
  width: number;
  height: number;
  /** RGBA, alpha 1. */
  data: Float32Array;
};

/** The texel of lattice point (i, j, k): red index `i`, green `j`, blue `k`. */
export const lutTexel = (
  i: number,
  j: number,
  k: number,
  size: number,
  width: number,
): readonly [x: number, y: number] => {
  const index = i + size * (j + size * k);
  return [index % width, Math.floor(index / width)];
};

/** About square: 525 texels a side for the largest table. */
export const lutAtlas = ({ size, table }: CubeLut): LutAtlas => {
  const points = size ** 3;
  const width = Math.ceil(Math.sqrt(points));
  const height = Math.ceil(points / width);
  const data = new Float32Array(width * height * 4);
  for (let point = 0; point < points; point += 1) {
    data.set([table[point * 3]!, table[point * 3 + 1]!, table[point * 3 + 2]!, 1], point * 4);
  }
  return { width, height, data };
};
